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
	for _, want := range []string{"PID=4242", `pkill -f "Contents/MacOS/motie-shell"`, "open -n '/Applications/Motie.app'", "#!/bin/sh"} {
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
	for _, want := range []string{"PID=7", "nohup '/home/u/.local/bin/motie'", "#!/bin/sh"} {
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
	for _, want := range []string{"set PID=99", "tasklist", "move /y", "start \"\""} {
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
