// Package changelog 提供软件更新历史的终端呈现：内容源自仓库根 CHANGELOG.md，
// 由根包 //go:embed 注入（main.init 调 SetSource）；运行期若当前目录存在
// CHANGELOG.md 则优先读盘，便于开发态实时预览，分发后无仓库文件时用内嵌兜底。
//
// 呈现设计参考 slidev-studio internal/cli：跳过主标题与分隔线，版本标题 /
// 三级分类 / 条目分级着色，并裁掉 [Unreleased] 草稿段，聚焦已发布内容。
package changelog

import (
	"fmt"
	"os"
	"strings"
)

// source 为内嵌 CHANGELOG 内容（main.init 注入）。
var source string

// SetSource 注入内嵌 CHANGELOG 内容（由 main.init 调用）。
func SetSource(content string) { source = content }

// Content 返回生效的 CHANGELOG 内容：当前目录可读到 CHANGELOG.md 时优先读盘，
// 否则回退构建期内嵌副本。
func Content() string {
	if disk, err := os.ReadFile("CHANGELOG.md"); err == nil && len(disk) > 0 {
		return string(disk)
	}
	return source
}

// Print 以终端着色格式打印版本历史（标题行为「版本历史与更新日志 (当前版本: x)」）。
func Print(version string) {
	fmt.Printf("\033[1;36m版本历史与更新日志 (当前版本: %s)\033[0m\n", version)

	content := Content()
	if strings.TrimSpace(content) == "" {
		fmt.Println("暂无版本更新历史记录。")
		return
	}
	for _, line := range strings.Split(trimUnreleased(content), "\n") {
		switch {
		case strings.HasPrefix(line, "# "):
			// 跳过文档主标题（本行已是产品信息）
		case strings.HasPrefix(line, "## "):
			fmt.Printf("\n\033[1;36m%s\033[0m\n", line)
		case strings.HasPrefix(line, "### "):
			title := stripEmoji(strings.TrimPrefix(line, "### "))
			fmt.Printf("\n\033[1;33m  * %s\033[0m\n", title)
		case strings.HasPrefix(line, "- "):
			fmt.Printf("    \033[0;32m-\033[0m %s\n", strings.TrimPrefix(line, "- "))
		case strings.TrimSpace(line) != "" && !strings.HasPrefix(line, "---"):
			fmt.Printf("  %s\n", line)
		}
	}
	fmt.Println()
}

// trimUnreleased 裁掉 [Unreleased] 草稿段（保留其后的正式版本内容）。
func trimUnreleased(content string) string {
	idx := strings.Index(content, "## [Unreleased]")
	if idx < 0 {
		return content
	}
	rest := content[idx:]
	end := strings.Index(rest, "\n## [")
	if end < 0 {
		return content // 没有后续版本，原样返回
	}
	return content[:idx] + rest[end+1:]
}

// stripEmoji 去掉三级标题中的常见 emoji 前缀，保持终端极简风格。
func stripEmoji(s string) string {
	for _, emoji := range []string{"✨ ", "🐛 ", "⚡ ", "🎛️ ", "🎨 ", "📝 ", "🔧 ", "🚧 "} {
		s = strings.ReplaceAll(s, emoji, "")
	}
	return s
}
