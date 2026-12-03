// motie 桌面版入口：embed 前端产物、装配组合根、启动 HTTP 内核并拉起窗口壳。
//
// 构建注入版本：go build -ldflags "-X main.Version=<version> ..."；
// 版本真相源为仓库根 VERSION 文件，多源解析见 internal/version。
package main

import (
	"context"
	"embed"
	"errors"
	"flag"
	"fmt"
	"io/fs"
	"net"
	"os"
	"os/signal"
	"strconv"
	"strings"
	"syscall"

	"motie/internal/app"
	"motie/internal/changelog"
	"motie/internal/version"
)

//go:embed all:dist
var distFS embed.FS

//go:embed VERSION
var embeddedVersion string

// embeddedChangelog 供 `motie changelog` 子命令在分发副本（无仓库文件）下回退读取。
//
//go:embed CHANGELOG.md
var embeddedChangelog string

/* 动态构建信息，编译时可通过 -ldflags 覆盖注入（-X main.Version=v0.0.2）。 */
var (
	Version   = ""
	GitCommit = "dev"
	BuildDate = "unknown"
)

func init() {
	if Version == "" || Version == "dev" || Version == "unknown" {
		Version = version.ResolveVersion(embeddedVersion)
	}
	/* 双包同值：internal/version 的解析结果供 updater / 元信息统一读取 */
	version.Version = Version
	version.GitCommit = GitCommit
	version.BuildDate = BuildDate

	changelog.SetSource(embeddedChangelog)
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, "motie:", err)
		os.Exit(1)
	}
}

/* checkEmbeddedAssets 拦截「embed 空壳」：dist 目录存在但只含 .gitkeep（裸
 * go build / go run . 时常见）会让服务正常启动、所有页面静默 404。启动前显式
 * 校验关键产物，直接给出修复命令，避免误判为内核或端口问题。 */
func checkEmbeddedAssets(sub fs.FS) error {
	var missing []string
	for _, name := range []string{"index.html", "lite/index.html"} {
		if _, err := fs.Stat(sub, name); err != nil {
			missing = append(missing, name)
		}
	}
	if len(missing) == 0 {
		return nil
	}
	return fmt.Errorf("内嵌前端产物不完整（缺 %s）：直接 go build / go run . 不会构建前端，请先运行 make build-frontend",
		strings.Join(missing, "、"))
}

func run() error {
	/* Windows GUI 子系统下重指标准流到父终端，保证日志可见（非 Windows 为空操作）。 */
	attachParentConsole()

	/* CLI 子命令（changelog / history）：打印版本历史后退出，不启动服务。 */
	if name := firstPositionalArg(); name == "changelog" || name == "history" {
		changelog.Print(Version)
		return nil
	}

	port := flag.Int("port", 0, "监听端口（默认取配置，再回退 39130）")
	bind := flag.String("bind", "", "监听地址（默认取配置 127.0.0.1）")
	flag.Parse()

	rootCtx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM, syscall.SIGHUP)
	defer stop()
	ctx, cancel := context.WithCancel(rootCtx)
	defer cancel()

	sub, err := fs.Sub(distFS, "dist")
	if err != nil {
		return fmt.Errorf("内嵌前端产物缺失（先 npm run build）：%w", err)
	}
	if err := checkEmbeddedAssets(sub); err != nil {
		return err
	}
	a, err := app.New(app.Options{WebFS: sub, Version: Version})
	if err != nil {
		return err
	}
	defer func() { _ = a.Close() }()
	/* 本机原生壳退出前会 POST /api/shutdown，这里把 main 的 cancel 交给它触发统一收尾；
	 * 缺此接线时壳退而内核留守，端口被孤儿进程占用（见 internal/app.SetShutdownHandler）。 */
	a.SetShutdownHandler(cancel)

	opts := Options{Port: *port, Bind: *bind}
	err = Run(ctx, a, opts, func(readyPort int) {
		url := windowURL(effectiveBind(*bind, a), readyPort)
		/* MOTIE_NO_WINDOW=1：CI / 自动化冒烟只起服务不拉窗口 */
		if os.Getenv("MOTIE_NO_WINDOW") != "" {
			fmt.Println("motie: 已跳过拉起窗口（MOTIE_NO_WINDOW）：", url)
			return
		}
		proc, werr := openWindow(ctx, url)
		if werr != nil {
			fmt.Fprintln(os.Stderr, "motie: 打开窗口失败：", werr, "（可手动访问 "+url+"）")
			return
		}
		watchExit(ctx, proc, cancel)
	})
	if errors.Is(err, ErrAlreadyRunning) {
		/* 已有实例：为其打开新窗口后退出（服务由既有实例继续提供）。
		 * 实例可能因默认端口被占而顺延运行，优先用错误携带的实际端口构造地址。 */
		runPort := effectivePort(*port, a)
		var already *AlreadyRunningError
		if errors.As(err, &already) {
			runPort = already.Port
			/* 交接前校验版本：旧实例可能还在跑修复前的构建，直接开窗口会让用户
			 * 看到旧界面并误判新版未生效（见 checkInstanceVersion）。 */
			if verr := checkInstanceVersion(a.Version(), already.Version); verr != nil {
				return verr
			}
		}
		serveURL := windowURL(effectiveBind(*bind, a), runPort)
		fmt.Fprintf(os.Stderr, "motie: 已有一个 motie 实例在运行（端口 %d）：%s\n", runPort, serveURL)
		/* 与首进程一致：MOTIE_NO_WINDOW 时只报告不拉窗口（CI / 无头环境语义统一） */
		if os.Getenv("MOTIE_NO_WINDOW") != "" {
			fmt.Println("motie: 已跳过为既有实例拉起窗口（MOTIE_NO_WINDOW）")
			return nil
		}
		_, werr := openWindow(context.Background(), serveURL)
		return werr
	}
	return err
}

/* checkInstanceVersion 单实例交接前的版本闸：已运行实例与当前构建版本都已知且不一致时拒绝交接，
 * 避免把新版窗口静默接到旧版内核（用户会看到旧界面 / 旧样式，误以为打包未生效）。
 * 任一侧版本未知（开发构建 / 旧实例未自报）时放行，保持既有兼容行为。 */
func checkInstanceVersion(current, running string) error {
	if current == "" || running == "" || current == running {
		return nil
	}
	return fmt.Errorf("已运行实例版本 v%s 与当前 v%s 不一致；为避免显示旧版界面，请先完全退出正在运行的 Motie 后重新打开", running, current)
}

/* watchExit 窗口关闭即取消主 Context，让服务随之收尾，避免孤儿进程。
 * select 同时监听 ctx：主流程已收尾时 goroutine 立即释放（不再阻塞到子进程退出）。 */
func watchExit(ctx context.Context, proc *windowProc, cancel context.CancelFunc) {
	if proc == nil {
		return
	}
	go func() {
		select {
		case <-proc.Done():
			cancel()
		case <-ctx.Done():
		}
	}()
}

/* firstPositionalArg 返回首个非 flag 参数（用于识别 changelog / history 子命令）。 */
func firstPositionalArg() string {
	for _, arg := range os.Args[1:] {
		if strings.HasPrefix(arg, "-") {
			continue
		}
		return arg
	}
	return ""
}

func effectiveBind(flagBind string, a *app.App) string {
	if flagBind != "" {
		return flagBind
	}
	cfg, err := a.Config.Get()
	if err != nil || cfg.BindAddr == "" {
		return "127.0.0.1"
	}
	return cfg.BindAddr
}

func effectivePort(flagPort int, a *app.App) int {
	if flagPort != 0 {
		return flagPort
	}
	cfg, err := a.Config.Get()
	if err != nil || cfg.DefaultPort == 0 {
		return 39130
	}
	return cfg.DefaultPort
}

/* clientHost 把监听地址映射为客户端可直连的主机名，供窗口 URL 与实例探测共用：
 *   - 通配监听 0.0.0.0 / :: → 具体回环地址（0.0.0.0 作为目的地址在部分平台不可达，
 *     且 IPv6 通配应对应 IPv6 回环，避免双栈差异）；
 *   - localhost → 127.0.0.1（避免解析到 ::1 与 IPv4 监听不匹配）；
 *   - 明确的 ::1 / [::1] 保持 IPv6 族（原实现把 ::1 转成 127.0.0.1，连不上纯 IPv6 监听）。 */
func clientHost(bind string) string {
	switch bind {
	case "", "localhost", "0.0.0.0":
		return "127.0.0.1"
	case "::", "::1", "[::1]":
		return "::1"
	}
	return bind
}

func windowURL(bind string, port int) string {
	return fmt.Sprintf("http://%s/", net.JoinHostPort(clientHost(bind), strconv.Itoa(port)))
}
