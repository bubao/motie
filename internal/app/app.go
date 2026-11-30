// Package app 是组合根：集中装配 config / files / pdf / print 服务与 api.Server，
// 新增实现只改这里；Close 幂等并注销进程级回调。
package app

import (
	"context"
	"errors"
	"io/fs"
	"path/filepath"
	"sync"

	"motie/internal/api"
	"motie/internal/config"
	"motie/internal/domain"
	"motie/internal/files"
	"motie/internal/fonts"
	"motie/internal/library"
	"motie/internal/pdf"
	"motie/internal/version"
	"motie/internal/workspace"
)

type Options struct {
	WebFS        fs.FS // //go:embed dist
	Version      string
	ExportDir    string   // PDF 落盘目录（空 → 配置目录/pdf）
	RecentsAt    string   // 最近文件列表路径（空 → 配置目录/recents.json）
	LibraryAt    string   // 字帖索引库路径（空 → 配置目录/library/motie.db）
	FontsSysDirs []string // 系统字体扫描目录（空 → fonts.SystemFontDirs()，非 darwin 为空）
	PresetsAt    string   // 预设 JSON 路径（空 → 配置目录/workspace/presets.json）
	ConfigHome   string   // 配置根目录（测试注入；空 → os.UserConfigDir()/motie）
}

type configService struct {
	dir string // 配置根目录（注入，便于测试）
	bus *api.Bus
}

/* Get/Set 即 api.ConfigService 契约；Set 成功后在总线上广播 config.changed。 */
func (s *configService) Get() (domain.Config, error) { return config.LoadFrom(s.dir) }

func (s *configService) Set(c domain.Config) error {
	if err := config.SaveTo(s.dir, c); err != nil {
		return err
	}
	s.bus.Publish(domain.EventConfigChanged, c)
	return nil
}

type App struct {
	opts Options

	ctx    context.Context
	cancel context.CancelFunc
	bus    *api.Bus

	Config  *configService
	Files   *files.Service
	PDF     *pdf.Service
	Fonts   *fonts.Service
	Presets *workspace.PresetService
	Library *library.Store
	Server  *api.Server

	closeOnce sync.Once
	closeErr  error
}

/* New 装配全部依赖；失败时不留半初始化状态。 */
func New(opts Options) (*App, error) {
	if opts.Version == "" {
		opts.Version = version.ResolveVersion()
	}
	base := opts.ConfigHome
	if base == "" {
		var err error
		base, err = config.AppConfigDir()
		if err != nil {
			return nil, err
		}
	}
	exportDir := opts.ExportDir
	if exportDir == "" {
		exportDir = filepath.Join(base, "pdf")
	}
	recentsAt := opts.RecentsAt
	if recentsAt == "" {
		recentsAt = filepath.Join(base, "recents.json")
	}
	presetsAt := opts.PresetsAt
	if presetsAt == "" {
		presetsAt = filepath.Join(base, "workspace", "presets.json")
	}
	sysDirs := opts.FontsSysDirs
	if sysDirs == nil {
		sysDirs = fonts.SystemFontDirs()
	}

	ctx, cancel := context.WithCancel(context.Background())
	bus := api.NewBus()

	/* 文件服务受控子树：应用数据目录下的 workspace / export（前端只传相对路径）。 */
	fileSvc, err := files.NewScoped(
		files.FileRecentStore{Path: recentsAt},
		base,
		[]string{"workspace", "export"},
	)
	if err != nil {
		cancel()
		return nil, err
	}

	libraryAt := opts.LibraryAt
	if libraryAt == "" {
		libraryAt = filepath.Join(base, "library", "motie.db")
	}
	lib, err := library.Open(libraryAt)
	if err != nil {
		cancel()
		return nil, err
	}
	if err := lib.Migrate(); err != nil {
		lib.Close()
		cancel()
		return nil, err
	}
	/* 启动时把现有 recents.json 并入索引（幂等，已有条目不动）。 */
	if _, err := lib.ReindexFromRecents(fileSvc.ListRecent()); err != nil {
		lib.Close()
		cancel()
		return nil, err
	}

	a := &App{
		opts:    opts,
		ctx:     ctx,
		cancel:  cancel,
		bus:     bus,
		Config:  &configService{dir: base, bus: bus},
		Files:   fileSvc,
		PDF:     pdf.New(exportDir),
		Fonts:   fonts.New(filepath.Join(base, "fonts"), filepath.Join(base, "fonts", "index.json"), sysDirs),
		Presets: workspace.NewPresetService(presetsAt),
		Library: lib,
	}
	a.Server = api.New(api.Deps{
		Config:  a.Config,
		Files:   a.Files,
		PDF:     a.PDF,
		Fonts:   a.Fonts,
		Presets: a.Presets,
		Library: a.Library,
		Update:  api.NewUpdater(api.UpdateRepo, opts.Version),
		WebFS:   opts.WebFS,
		Bus:     bus,
		Version: opts.Version,
	})
	return a, nil
}

/* Ctx 作为 http.Server.BaseContext 的根；Close 后所有在途请求一并取消。 */
func (a *App) Ctx() context.Context { return a.ctx }

/* SetShutdownHandler 注入「本机壳退出前请求关闭」（POST /api/shutdown）的回调：
 * main 传入自己的 cancel，让 serve.Run 走统一收尾（关服务、关索引库），
 * 避免原生壳退出后 Go 内核变孤儿进程继续占用端口。 */
func (a *App) SetShutdownHandler(fn func()) { a.Server.SetOnShutdown(fn) }

/* Version 与启动日志、REST 元信息口径一致。 */
func (a *App) Version() string { return a.opts.Version }

/* Close 幂等：取消根 Context、关闭索引库与事件总线订阅。 */
func (a *App) Close() error {
	a.closeOnce.Do(func() {
		a.cancel()
		if a.Library != nil {
			if err := a.Library.Close(); err != nil {
				a.closeErr = errors.Join(a.closeErr, err)
			}
		}
	})
	return a.closeErr
}

var ErrNotRunning = errors.New("not running")
