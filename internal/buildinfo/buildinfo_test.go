package buildinfo

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// wantKeys 是期望的注入键顺序：main.* 与 internal/version.* 必须同名成对出现。
func wantKeys() []string {
	return []string{
		"main.Version",
		"main.GitCommit",
		"main.BuildDate",
		"motie/internal/version.Version",
		"motie/internal/version.GitCommit",
		"motie/internal/version.BuildDate",
	}
}

func TestXKeys(t *testing.T) {
	got := XKeys()
	want := wantKeys()
	if len(got) != len(want) {
		t.Fatalf("XKeys 数量 = %d，期望 %d：%v", len(got), len(want), got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("XKeys[%d] = %q，期望 %q", i, got[i], want[i])
		}
	}
}

func TestLDFlagsPairs(t *testing.T) {
	flags := LDFlags("1.2.3", "abc1234", "2026-01-02T03:04:05Z")
	if len(flags) != 2+len(wantKeys()) {
		t.Fatalf("LDFlags 长度 = %d，期望 %d：%v", len(flags), 2+len(wantKeys()), flags)
	}
	if flags[0] != "-w" || flags[1] != "-s" {
		t.Errorf("strip 指令应为 [-w -s]，实际 %v", flags[:2])
	}
	for i, key := range wantKeys() {
		got := flags[2+i]
		wantVal := map[string]string{
			"main.Version": "1.2.3", "main.GitCommit": "abc1234", "main.BuildDate": "2026-01-02T03:04:05Z",
			"motie/internal/version.Version": "1.2.3", "motie/internal/version.GitCommit": "abc1234",
			"motie/internal/version.BuildDate": "2026-01-02T03:04:05Z",
		}[key]
		if got != "-X "+key+"="+wantVal {
			t.Errorf("注入项 %d = %q，期望 %q", i, got, "-X "+key+"="+wantVal)
		}
	}
}

func TestLDFlagsExtraAppended(t *testing.T) {
	flags := LDFlags("0.0.1", "dev", "unknown", "-H=windowsgui")
	last := flags[len(flags)-1]
	if last != "-H=windowsgui" {
		t.Fatalf("平台附加项应位于末尾，实际末尾为 %q", last)
	}
}

func TestLDFlagsStringRoundTrip(t *testing.T) {
	s := LDFlagsString("0.0.1", "dev", "unknown", "-H=windowsgui")
	if !strings.HasPrefix(s, "-w -s ") {
		t.Fatalf("字符串应以 strip 指令开头：%q", s)
	}
	for _, key := range wantKeys() {
		if !strings.Contains(s, "-X "+key+"=") {
			t.Errorf("字符串缺少注入键 %q：%q", key, s)
		}
	}
}

// TestGoreleaserParity 锁定 .goreleaser.yaml 的 ldflags 键集合与 XKeys 一致：
// goreleaser 模板无法调用 Go，手工维护漂移（漏注入）时此测试失败。
func TestGoreleaserParity(t *testing.T) {
	path := filepath.Join("..", "..", ".goreleaser.yaml")
	b, err := os.ReadFile(path)
	if err != nil {
		t.Fatalf("读取 %s 失败：%v", path, err)
	}
	content := string(b)
	for _, key := range wantKeys() {
		if !strings.Contains(content, "-X "+key+"=") {
			t.Errorf(".goreleaser.yaml 缺少版本注入键 %q；请与 internal/buildinfo.XKeys 对齐", key)
		}
	}
}
