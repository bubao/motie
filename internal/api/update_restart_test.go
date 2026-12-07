package api

import (
	"strings"
	"testing"
)

func TestRestartScriptDarwin(t *testing.T) {
	content, interpreter, err := restartScriptFor("darwin", restartParams{
		pid:        4242,
		exePath:    "/tmp/old/Motie.app/Contents/MacOS/motie",
		bundlePath: "/Applications/Motie.app",
	})
	if err != nil || interpreter != "/bin/sh" {
		t.Fatalf("interpreter=%q err=%v", interpreter, err)
	}
	for _, want := range []string{"PID=4242", `pkill -f "Contents/MacOS/motie-shell"`, "open -n -a '/Applications/Motie.app'", "#!/bin/sh", `rm -f "$0"`} {
		if !strings.Contains(content, want) {
			t.Errorf("脚本缺少 %q:\n%s", want, content)
		}
	}
}

func TestRestartScriptLinux(t *testing.T) {
	content, interpreter, err := restartScriptFor("linux", restartParams{
		pid:     7,
		exePath: "/home/u/.local/bin/motie",
	})
	if err != nil || interpreter != "/bin/sh" {
		t.Fatalf("interpreter=%q err=%v", interpreter, err)
	}
	for _, want := range []string{"PID=7", "nohup '/home/u/.local/bin/motie'", "#!/bin/sh", `rm -f "$0"`} {
		if !strings.Contains(content, want) {
			t.Errorf("脚本缺少 %q:\n%s", want, content)
		}
	}
	if strings.Contains(content, "motie-shell") {
		t.Error("linux 脚本不应清理 mac 壳")
	}
}

func TestRestartScriptWindows(t *testing.T) {
	content, interpreter, err := restartScriptFor("windows", restartParams{
		pid:     99,
		exePath: `C:\Users\u\AppData\Local\Programs\motie\motie.exe`,
		sidecar: `C:\Users\u\AppData\Local\Programs\motie\.motie_update_pending`,
	})
	if err != nil || interpreter != "cmd" {
		t.Fatalf("interpreter=%q err=%v", interpreter, err)
	}
	for _, want := range []string{"set PID=99", "tasklist", "move /y", "start \"\"", `del "%~f0"`} {
		if !strings.Contains(content, want) {
			t.Errorf("脚本缺少 %q:\n%s", want, content)
		}
	}
}

/* 路径含空格时 shellQuote 仍生成合法 POSIX 字面量。 */
func TestShellQuote(t *testing.T) {
	got := shellQuote("/Applications/My App.app")
	if got != `'/Applications/My App.app'` {
		t.Fatalf("got %q", got)
	}
	// 单引号转义：'\'' 序列
	if q := shellQuote("/a'b"); q != `'/a'\''b'` {
		t.Fatalf("quote = %q", q)
	}
}

/* 重启脚本必须透传原进程命令行参数（--port / --bind 等），否则更新重启后
 * 回落到配置默认值。三平台分别验证 quoting 与挂载位置。 */
func TestRestartScriptPropagatesArgs(t *testing.T) {
	args := []string{"--port", "40000", "--bind", "127.0.0.1"}

	darwin, _, err := restartScriptFor("darwin", restartParams{
		pid: 1, exePath: "/tmp/Motie.app/Contents/MacOS/motie", bundlePath: "/Applications/Motie.app", args: args,
	})
	if err != nil {
		t.Fatalf("darwin: %v", err)
	}
	if want := "open -n -a '/Applications/Motie.app' --args '--port' '40000' '--bind' '127.0.0.1'"; !strings.Contains(darwin, want) {
		t.Errorf("darwin 脚本缺少参数透传 %q:\n%s", want, darwin)
	}

	linux, _, err := restartScriptFor("linux", restartParams{pid: 1, exePath: "/home/u/.local/bin/motie", args: args})
	if err != nil {
		t.Fatalf("linux: %v", err)
	}
	if want := "nohup '/home/u/.local/bin/motie' '--port' '40000' '--bind' '127.0.0.1'"; !strings.Contains(linux, want) {
		t.Errorf("linux 脚本缺少参数透传 %q:\n%s", want, linux)
	}

	windows, _, err := restartScriptFor("windows", restartParams{
		pid: 1, exePath: `C:\Programs\motie\motie.exe`, sidecar: `C:\Programs\motie\.motie_update_pending`, args: args,
	})
	if err != nil {
		t.Fatalf("windows: %v", err)
	}
	if want := `start "" "C:\Programs\motie\motie.exe" "--port" "40000" "--bind" "127.0.0.1"`; !strings.Contains(windows, want) {
		t.Errorf("windows 脚本缺少参数透传 %q:\n%s", want, windows)
	}
}

/* 无参数时不产生空的 --args / 多余空白。 */
func TestRestartScriptWithoutArgs(t *testing.T) {
	darwin, _, err := restartScriptFor("darwin", restartParams{pid: 1, bundlePath: "/Applications/Motie.app"})
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(darwin, "--args") || strings.HasSuffix(strings.TrimSpace(darwin), "-a '/Applications/Motie.app' ") {
		t.Errorf("无参数不应出现 --args：\n%s", darwin)
	}
}
