package api

import (
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
)

/* 更新重启：生成一次性 helper 脚本，等旧进程退出后完成平台收尾并重开应用。
 *
 * 与 hpic restart.go 同构（运行时生成脚本而非静态资源）：
 *   - darwin：等旧内核退出 → 关闭残留的原生壳（pkill motie-shell）→ open -n 新实例
 *   - windows：等旧内核退出 → 覆盖 sidecar 待更新文件（运行中锁定的补偿）→ start
 *   - linux  ：等旧内核退出 → nohup 重开
 * Win/Linux 的浏览器 --app 窗口由前端在收到重启响应后自行 window.close()。
 * 设计见 doc/in-app-update-design.md §4.3。 */

/* restartParams 是生成 helper 脚本所需的运行时信息。 */
type restartParams struct {
	pid        int
	exePath    string // 解析符号链接后的当前可执行文件
	sidecar    string // windows：install 写出的 .motie_update_pending（可空）
	bundlePath string // darwin：.app bundle 根
}

/*
startRestartHelper 生成并后台启动 helper；helper 独立于内核进程，
在内核退出后继续执行重开动作。
*/
func (s *Server) startRestartHelper() error {
	exe, err := os.Executable()
	if err != nil || exe == "" {
		return fmt.Errorf("无法确定当前程序路径: %w", err)
	}
	if real, lerr := filepath.EvalSymlinks(exe); lerr == nil && real != "" {
		exe = real
	}
	p := restartParams{pid: os.Getpid(), exePath: exe}
	switch runtime.GOOS {
	case "darwin":
		bundle, berr := resolveAppBundle(exe)
		if berr != nil {
			return fmt.Errorf("无法定位 .app bundle: %w", berr)
		}
		p.bundlePath = bundle
	case "windows":
		p.sidecar = filepath.Join(filepath.Dir(exe), ".motie_update_pending")
	}

	content, interpreter, err := restartScript(p)
	if err != nil {
		return err
	}
	pattern := "motie-restart-*.sh"
	if runtime.GOOS == "windows" {
		pattern = "motie-restart-*.bat"
	}
	f, err := os.CreateTemp("", pattern)
	if err != nil {
		return fmt.Errorf("创建重启脚本失败: %w", err)
	}
	scriptPath := f.Name()
	if _, err := f.WriteString(content); err != nil {
		_ = f.Close()
		_ = os.Remove(scriptPath)
		return fmt.Errorf("写入重启脚本失败: %w", err)
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(scriptPath)
		return fmt.Errorf("关闭重启脚本失败: %w", err)
	}
	if err := os.Chmod(scriptPath, 0o700); err != nil {
		_ = os.Remove(scriptPath)
		return err
	}
	if err := spawnDetached(interpreter, scriptPath); err != nil {
		_ = os.Remove(scriptPath)
		return fmt.Errorf("启动重启脚本失败: %w", err)
	}
	return nil
}

/*
restartScript 按当前平台生成「等旧进程退出 → 收尾 → 重开」脚本。

等待上限 30 秒：旧进程若卡死则强杀后继续，保证总能重开。
*/
func restartScript(p restartParams) (string, string, error) {
	return restartScriptFor(runtime.GOOS, p)
}

/* restartScriptFor 为测试与跨平台复核暴露按指定平台生成脚本的能力。 */
func restartScriptFor(goos string, p restartParams) (string, string, error) {
	switch goos {
	case "darwin":
		script := fmt.Sprintf(`#!/bin/sh
# 由 motie 内核生成：等旧进程退出后重开应用（一次性脚本）。
PID=%d
i=0
while kill -0 "$PID" 2>/dev/null && [ "$i" -lt 60 ]; do
  sleep 0.5
  i=$((i+1))
done
if kill -0 "$PID" 2>/dev/null; then
  kill -9 "$PID" 2>/dev/null
fi
# 关闭更新前的原生壳（其加载的仍是旧版页面）
pkill -f "Contents/MacOS/motie-shell" 2>/dev/null
sleep 0.3
open -n %s
`, p.pid, shellQuote(p.bundlePath))
		return script, "/bin/sh", nil

	case "windows":
		moveLine := ""
		if p.sidecar != "" {
			moveLine = fmt.Sprintf("if exist %s move /y %s %s\r\n", quoteWin(p.sidecar), quoteWin(p.sidecar), quoteWin(p.exePath))
		}
		script := fmt.Sprintf(`@echo off
rem 由 motie 内核生成：等旧进程退出后重开应用（一次性脚本）。
set PID=%d
set N=0
:wait
tasklist /FI "PID eq %%PID%%" 2>nul | find " %%PID%% " >nul
if not errorlevel 1 (
  set /a N+=1
  if %%N%% geq 30 goto force
  timeout /t 1 /nobreak >nul
  goto wait
)
goto go
:force
taskkill /F /PID %%PID%% >nul 2>&1
:go
%sstart "" %s
`, p.pid, moveLine, quoteWin(p.exePath))
		return script, "cmd", nil

	default: // linux 及类 Unix
		script := fmt.Sprintf(`#!/bin/sh
# 由 motie 内核生成：等旧进程退出后重开应用（一次性脚本）。
PID=%d
i=0
while kill -0 "$PID" 2>/dev/null && [ "$i" -lt 60 ]; do
  sleep 0.5
  i=$((i+1))
done
if kill -0 "$PID" 2>/dev/null; then
  kill -9 "$PID" 2>/dev/null
fi
if [ -f %s ]; then
  nohup %s >/dev/null 2>&1 &
fi
`, p.pid, shellQuote(p.exePath), shellQuote(p.exePath))
		return script, "/bin/sh", nil
	}
}

/* shellQuote 以单引号包裹路径（' 替换为 '\''），用于 POSIX shell 字面量。 */
func shellQuote(s string) string {
	return "'" + strings.ReplaceAll(s, "'", `'\''`) + "'"
}

/* quoteWin 以双引号包裹路径（bat 字面量；路径含 % 时由调用方保证已转义场景可控）。 */
func quoteWin(s string) string {
	return `"` + strings.ReplaceAll(s, `"`, `""`) + `"`
}
