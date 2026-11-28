package changelog

import (
	"os"
	"strings"
	"testing"
)

func TestTrimUnreleased(t *testing.T) {
	t.Run("无 Unreleased 段时原样返回", func(t *testing.T) {
		in := "# 更新日志\n## [v0.0.1] - 2026-11-25\n- 首个版本"
		if got := trimUnreleased(in); got != in {
			t.Fatalf("期望原样返回，实际:\n%s", got)
		}
	})

	t.Run("裁掉草稿段并保留后续正式版本", func(t *testing.T) {
		in := "# 更新日志\n\n## [Unreleased]\n### 新增\n- 打包链对齐\n\n## [v0.0.1] - 2026-11-25\n- 首个版本\n"
		got := trimUnreleased(in)
		if strings.Contains(got, "[Unreleased]") || strings.Contains(got, "打包链对齐") {
			t.Fatalf("草稿段未裁净:\n%s", got)
		}
		if !strings.Contains(got, "## [v0.0.1] - 2026-11-25") || !strings.Contains(got, "- 首个版本") {
			t.Fatalf("正式版本内容丢失:\n%s", got)
		}
	})

	t.Run("仅有草稿段无正式版本时原样返回", func(t *testing.T) {
		in := "## [Unreleased]\n- 进行中"
		if got := trimUnreleased(in); got != in {
			t.Fatalf("期望原样返回，实际:\n%s", got)
		}
	})
}

func TestStripEmoji(t *testing.T) {
	if got := stripEmoji("✨ 新增"); got != "新增" {
		t.Fatalf("emoji 未剥离: %q", got)
	}
	if got := stripEmoji("修复"); got != "修复" {
		t.Fatalf("无 emoji 不应改动: %q", got)
	}
}

func TestContentPrefersDiskThenFallsBackToEmbedded(t *testing.T) {
	t.Chdir(t.TempDir()) // 空目录：无 CHANGELOG.md
	SetSource("# 内嵌\n## [v9.9.9] - 2030-01-01\n- 嵌入内容")
	if got := Content(); !strings.Contains(got, "嵌入内容") {
		t.Fatalf("应回退内嵌副本，实际:\n%s", got)
	}

	// 写盘后优先读盘
	if err := os.WriteFile("CHANGELOG.md", []byte("# 磁盘\n## [v1.0.0] - 2026-01-01\n- 磁盘内容\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := Content(); !strings.Contains(got, "磁盘内容") {
		t.Fatalf("应优先读盘，实际:\n%s", got)
	}
}
