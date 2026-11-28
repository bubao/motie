// Command buildldflags 输出版本注入用的 -ldflags 字符串，供 Makefile、cmd/packager
// 与打包脚本复用，避免各入口各自拼装 -X 列表（键集合的单一真相源为
// internal/buildinfo）。
//
// 用法：
//
//	go run ./cmd/buildldflags [-version v] [-commit c] [-date d]
//
// 取值优先级：命令行 flag > 环境变量（VERSION / GIT_COMMIT / BUILD_DATE）>
// VERSION 文件 / git / 当前时间。默认链与 Makefile 的 VERSION / GIT_COMMIT /
// BUILD_DATE 回退保持一致。
package main

import (
	"flag"
	"fmt"
	"os"
	"os/exec"
	"strings"
	"time"

	"motie/internal/buildinfo"
)

func envOr(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

// defaultVersion 复刻 Makefile 的回退链：VERSION 文件 → git 精确 tag →
// git 最近 tag → "0.0.1"；并去掉 v 前缀（与 VERSION 变量口径一致）。
func defaultVersion() string {
	if b, err := os.ReadFile("VERSION"); err == nil {
		if v := stripV(spaceless(string(b))); v != "" {
			return v
		}
	}
	for _, args := range [][]string{
		{"describe", "--tags", "--exact-match"},
		{"describe", "--tags", "--abbrev=0"},
	} {
		if out, err := exec.Command("git", args...).Output(); err == nil {
			if v := stripV(spaceless(string(out))); v != "" {
				return v
			}
		}
	}
	return "0.0.1"
}

func defaultCommit() string {
	if out, err := exec.Command("git", "rev-parse", "--short", "HEAD").Output(); err == nil {
		if v := strings.TrimSpace(string(out)); v != "" {
			return v
		}
	}
	return "dev"
}

// spaceless 等价于 Makefile 的 `tr -d '\r\n '`：删除所有空白与换行。
func spaceless(s string) string {
	return strings.NewReplacer(" ", "", "\r", "", "\n", "").Replace(s)
}

func stripV(s string) string {
	return strings.TrimPrefix(strings.TrimSpace(s), "v")
}

func main() {
	version := flag.String("version", envOr("VERSION", defaultVersion()), "软件版本号（不含 v 前缀）")
	commit := flag.String("commit", envOr("GIT_COMMIT", defaultCommit()), "Git 提交短哈希")
	date := flag.String("date", envOr("BUILD_DATE", time.Now().UTC().Format("2006-01-02T15:04:05Z")), "构建时间（RFC3339）")
	flag.Parse()

	fmt.Println(buildinfo.LDFlagsString(*version, *commit, *date, flag.Args()...))
}
