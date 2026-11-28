// Package buildinfo 统一管理编译期版本注入（-ldflags -X）的键集合与参数生成。
//
// 单一真相源：XKeys / LDFlags。Makefile、cmd/packager、scripts/package.sh 均由此派生；
// .goreleaser.yaml 无法在模板中调用 Go，由本包的 parity 测试校验其 ldflags 键集合
// 与 XKeys 一致，防止新增注入项时漏改。
package buildinfo

import "strings"

// versionPkgPath 是 internal/version 的模块内 import path，
// 编译期注入时与该包内的同名变量一一对应。
const versionPkgPath = "motie/internal/version"

// XKeys 返回版本注入目标（-X 的 importpath.name），顺序即注入顺序。
//
// main.* 供 CLI / REST / MCP 读取；motie/internal/version.* 供内部版本链解析，
// 两者必须同名同值（见 main.init）。
func XKeys() []string {
	return []string{
		"main.Version",
		"main.GitCommit",
		"main.BuildDate",
		versionPkgPath + ".Version",
		versionPkgPath + ".GitCommit",
		versionPkgPath + ".BuildDate",
	}
}

// xValues 按 XKeys 顺序给出版本 / 提交 / 日期三值的展开。
func xValues(version, commit, date string) []string {
	return []string{version, commit, date, version, commit, date}
}

// LDFlags 返回完整 -ldflags 参数：strip 指令（-w -s）+ 版本注入 + 平台附加项
// （如 Windows 的 -H=windowsgui）。
func LDFlags(version, commit, date string, extra ...string) []string {
	keys := XKeys()
	vals := xValues(version, commit, date)
	flags := []string{"-w", "-s"}
	for i, key := range keys {
		// 单参数形式 "-X path=value"：既可拼接为 -ldflags 字符串，也可直接作 exec 参数。
		flags = append(flags, "-X "+key+"="+vals[i])
	}
	return append(flags, extra...)
}

// LDFlagsString 返回可直接传给 go build -ldflags= 的单行字符串。
func LDFlagsString(version, commit, date string, extra ...string) string {
	return strings.Join(LDFlags(version, commit, date, extra...), " ")
}
