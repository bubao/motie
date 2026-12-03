package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net"
	"net/http"
	"strconv"
	"time"

	"motie/internal/app"
)

/* Options：CLI 覆盖优先于配置文件的默认值。 */
type Options struct {
	Port int    // 0 = 配置 DefaultPort（39130）
	Bind string // 空 = 配置 BindAddr（127.0.0.1）
}

var ErrAlreadyRunning = errors.New("已有一个 motie 实例在运行")

/* AlreadyRunningError：携带已运行实例的实际端口与版本。
 * 首实例可能因默认端口被占而顺延（见 ListenAvailable），此时新进程需要知道
 * 真正提供服务的端口才能为其打开窗口，而不是只报「已在运行」。
 * Version 供调用方做交接前的版本一致性校验（旧实例可能还在跑修复前的构建）。 */
type AlreadyRunningError struct {
	Port    int
	Version string
}

func (e *AlreadyRunningError) Error() string {
	return "已有一个 motie 实例在运行（端口 " + strconv.Itoa(e.Port) + "）"
}

func (e *AlreadyRunningError) Is(target error) bool { return target == ErrAlreadyRunning }

const probeTimeout = 400 * time.Millisecond

/* InstanceInfo 描述一个已运行的 motie 实例（端口 + 自报版本）。 */
type InstanceInfo struct {
	Port    int
	Version string
}

/* probeInstance 探测目标端口是否已是 motie 实例（GET /api/config 的 app == "motie"），
 * 顺带带出其自报版本；版本缺失时按空串处理（不阻塞交接判断）。 */
func probeInstance(bind string, port int) (InstanceInfo, bool) {
	url := fmt.Sprintf("http://%s/api/config", net.JoinHostPort(clientHost(bind), strconv.Itoa(port)))
	client := &http.Client{Timeout: probeTimeout}
	resp, err := client.Get(url)
	if err != nil {
		return InstanceInfo{}, false // 连接失败 = 无实例
	}
	defer resp.Body.Close()
	var meta struct {
		App     string `json:"app"`
		Version string `json:"version"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&meta); err != nil {
		return InstanceInfo{}, false
	}
	if meta.App != "motie" {
		return InstanceInfo{}, false
	}
	return InstanceInfo{Port: port, Version: meta.Version}, true
}

/* DetectRunning 探测目标端口是否已是 motie 实例。 */
func DetectRunning(bind string, port int) (bool, error) {
	_, ok := probeInstance(bind, port)
	return ok, nil
}

/* FindRunning 在 preferred..preferred+9 区间（与 ListenAvailable 同区间）探测已有的
 * motie 实例，返回其实际端口与版本。首实例可能因默认端口被占而顺延运行，只探测首选端口
 * 会漏掉它——新进程将另起一个服务并破坏单实例语义。 */
func FindRunning(bind string, preferred int) (InstanceInfo, bool, error) {
	for p := preferred; p <= preferred+9; p++ {
		if inst, ok := probeInstance(bind, p); ok {
			return inst, true, nil
		}
	}
	return InstanceInfo{}, false, nil
}

/* ListenAvailable 从 preferred 起向后顺延（最多 10 个），返回可用 listener 与实际端口。 */
func ListenAvailable(bind string, preferred int) (net.Listener, int, error) {
	var lastErr error
	for p := preferred; p <= preferred+9; p++ {
		ln, err := net.Listen("tcp", net.JoinHostPort(bind, strconv.Itoa(p)))
		if err == nil {
			return ln, p, nil
		}
		lastErr = err
	}
	return nil, 0, fmt.Errorf("端口 %d-%d 均不可用：%w", preferred, preferred+9, lastErr)
}

/* Run 启动 HTTP 服务并在 ctx 取消（信号 / 窗口退出钩子）后统一收尾。
 * onReady 在监听就绪后调用（用于拉起窗口），传入实际端口。 */
func Run(ctx context.Context, a *app.App, opts Options, onReady func(port int)) error {
	cfg, err := a.Config.Get()
	if err != nil {
		return err
	}
	bind := opts.Bind
	if bind == "" {
		bind = cfg.BindAddr
	}
	if bind == "" {
		bind = "127.0.0.1"
	}
	if bind != "127.0.0.1" && bind != "::1" && bind != "localhost" {
		fmt.Printf("警告：监听地址 %s 非回环，服务将对本机网络可见\n", bind)
	}
	preferred := opts.Port
	if preferred == 0 {
		preferred = cfg.DefaultPort
	}

	running, found, err := FindRunning(bind, preferred)
	if err != nil {
		return err
	}
	if found {
		return &AlreadyRunningError{Port: running.Port, Version: running.Version}
	}

	ln, port, err := ListenAvailable(bind, preferred)
	if err != nil {
		return err
	}
	a.Server.SetPort(port)
	fmt.Printf("motie v%s 已启动：http://%s\n", a.Version(), net.JoinHostPort(bind, strconv.Itoa(port)))

	httpSrv := &http.Server{
		Handler:           a.Server.Handler(),
		BaseContext:       func(net.Listener) context.Context { return a.Ctx() },
		ReadHeaderTimeout: 10 * time.Second,
	}

	serveErr := make(chan error, 1)
	go func() {
		if err := httpSrv.Serve(ln); err != nil && !errors.Is(err, http.ErrServerClosed) {
			serveErr <- err
		}
		close(serveErr)
	}()

	if onReady != nil {
		onReady(port)
	}

	select {
	case <-ctx.Done():
	case err := <-serveErr:
		if err != nil {
			return err
		}
	}

	shutdownCtx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	if err := httpSrv.Shutdown(shutdownCtx); err != nil {
		return fmt.Errorf("shutdown: %w", err)
	}
	return a.Close()
}
