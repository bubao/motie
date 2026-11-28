package main

import (
	"archive/zip"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"motie/internal/buildinfo"
)

func TestResolveVersion(t *testing.T) {
	dir := t.TempDir()
	t.Chdir(dir)

	if got := resolveVersion(""); got != "0.0.1" {
		t.Errorf("空 VERSION 且无 git 时应回退 0.0.1，实际 %q", got)
	}
	if err := os.WriteFile(filepath.Join(dir, "VERSION"), []byte(" v0.2.3 \n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if got := resolveVersion(""); got != "0.2.3" {
		t.Errorf("应读取并归一 VERSION 文件，实际 %q", got)
	}
	if got := resolveVersion("v9.9.9"); got != "9.9.9" {
		t.Errorf("命令行版本优先并去 v 前缀，实际 %q", got)
	}
}

func TestNormalizeTarget(t *testing.T) {
	cases := map[string]string{"": "", "MACOS": "macos", "Windows": "windows", " linux ": "linux"}
	for in, want := range cases {
		got := normalizeTarget(in)
		if in == "" {
			if got != "macos" && got != "windows" && got != "linux" {
				t.Errorf("空目标应按 GOOS 映射，实际 %q", got)
			}
			continue
		}
		if got != want {
			t.Errorf("normalizeTarget(%q) = %q，期望 %q", in, got, want)
		}
	}
}

func TestMacOSArches(t *testing.T) {
	if got := macOSArches("", false); len(got) != 2 || got[0] != "arm64" || got[1] != "amd64" {
		t.Errorf("默认双架构应为 [arm64 amd64]，实际 %v", got)
	}
	if got := macOSArches("all", true); len(got) != 1 || got[0] != runtime.GOARCH {
		t.Errorf("debug 应仅本机架构 %s，实际 %v", runtime.GOARCH, got)
	}
	if got := macOSArches("amd64", false); len(got) != 1 || got[0] != "amd64" {
		t.Errorf("单架构透传失败：%v", got)
	}
}

func TestAppImageArch(t *testing.T) {
	if got := appImageArch("arm64"); got != "aarch64" {
		t.Errorf("arm64 → aarch64，实际 %q", got)
	}
	if got := appImageArch("amd64"); got != "x86_64" {
		t.Errorf("amd64 → x86_64，实际 %q", got)
	}
}

// 建一棵含普通文件 / 子目录 / 符号链接 / 可执行位的树，归档后逐项校验。
func makeTree(t *testing.T) string {
	t.Helper()
	root := filepath.Join(t.TempDir(), "tree")
	must(os.MkdirAll(filepath.Join(root, "sub"), 0o755))
	must(os.WriteFile(filepath.Join(root, "a.txt"), []byte("alpha"), 0o644))
	must(os.WriteFile(filepath.Join(root, "sub", "b.sh"), []byte("#!/bin/sh\n"), 0o755))
	if runtime.GOOS != "windows" {
		must(os.Symlink("a.txt", filepath.Join(root, "link")))
	}
	return root
}

func must(err error) {
	if err != nil {
		panic(err)
	}
}

func TestZipDirectoryRoundTrip(t *testing.T) {
	src := makeTree(t)
	zipPath := filepath.Join(t.TempDir(), "out.zip")

	if err := zipDirectory(src, zipPath, "Motie.app"); err != nil {
		t.Fatalf("zipDirectory 失败: %v", err)
	}

	r, err := zip.OpenReader(zipPath)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()

	seen := map[string]*zip.File{}
	for _, f := range r.File {
		seen[f.Name] = f
	}
	// rootPrefix（Motie.app）作为前缀出现，不单独建根条目（与 ditto --keepParent 口径一致）
	for _, want := range []string{"Motie.app/a.txt", "Motie.app/sub/", "Motie.app/sub/b.sh"} {
		if _, ok := seen[want]; !ok {
			t.Errorf("缺少条目 %q，实际 %v", want, keys(seen))
		}
	}
	if f := seen["Motie.app/a.txt"]; f != nil {
		rc, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		buf := make([]byte, 5)
		_, _ = rc.Read(buf)
		rc.Close()
		if string(buf) != "alpha" {
			t.Errorf("a.txt 内容损坏：%q", buf)
		}
	}
	if runtime.GOOS != "windows" {
		f, ok := seen["Motie.app/link"]
		if !ok {
			t.Fatalf("缺少符号链接条目，实际 %v", keys(seen))
		}
		rc, err := f.Open()
		if err != nil {
			t.Fatal(err)
		}
		buf := make([]byte, 5)
		n, _ := rc.Read(buf)
		rc.Close()
		if string(buf[:n]) != "a.txt" {
			t.Errorf("符号链接内容应为链接目标 a.txt，实际 %q", buf[:n])
		}
		if f.Mode()&os.ModeSymlink == 0 {
			t.Errorf("符号链接条目未保留 symlink mode：%v", f.Mode())
		}
	}
}

func keys(m map[string]*zip.File) []string {
	out := make([]string, 0, len(m))
	for k := range m {
		out = append(out, k)
	}
	return out
}

func TestZipSingleFile(t *testing.T) {
	dir := t.TempDir()
	src := filepath.Join(dir, "motie.exe")
	must(os.WriteFile(src, []byte("PE..."), 0o755))
	dst := filepath.Join(dir, "portable.zip")

	if err := zipSingleFile(src, dst, "motie.exe"); err != nil {
		t.Fatalf("zipSingleFile 失败: %v", err)
	}
	r, err := zip.OpenReader(dst)
	if err != nil {
		t.Fatal(err)
	}
	defer r.Close()
	if len(r.File) != 1 || r.File[0].Name != "motie.exe" {
		t.Fatalf("条目名应为 motie.exe，实际 %+v", r.File)
	}
}

func TestCleanStaleArtifacts(t *testing.T) {
	dir := t.TempDir()
	// 同版本旧产物应删除；其他版本与其他平台同版本产物保留
	touch := func(name string) {
		must(os.WriteFile(filepath.Join(dir, name), []byte("x"), 0o644))
	}
	touch("Motie-0.0.1-macOS-arm64.zip")
	touch("motie-0.0.1-linux-amd64")
	touch("motie-0.0.2-windows-amd64.exe") // 其他版本：保留
	touch("keep.txt")
	cleanStaleArtifacts(dir, "0.0.1")

	if _, err := os.Stat(filepath.Join(dir, "Motie-0.0.1-macOS-arm64.zip")); !os.IsNotExist(err) {
		t.Error("同版本 macOS zip 应被清理")
	}
	if _, err := os.Stat(filepath.Join(dir, "motie-0.0.1-linux-amd64")); !os.IsNotExist(err) {
		t.Error("同版本 linux 二进制应被清理")
	}
	if _, err := os.Stat(filepath.Join(dir, "motie-0.0.2-windows-amd64.exe")); err != nil {
		t.Error("其他版本产物不应被清理")
	}
	if _, err := os.Stat(filepath.Join(dir, "keep.txt")); err != nil {
		t.Error("无关文件不应被清理")
	}
}

func TestVerifyPackageJSONVersion(t *testing.T) {
	root := t.TempDir()
	must(os.WriteFile(filepath.Join(root, "package.json"), []byte(`{"name":"motie","version":"1.2.3"}`), 0o644))
	if err := verifyPackageJSONVersion(root, "1.2.3"); err != nil {
		t.Fatalf("版本一致时应通过，实际: %v", err)
	}
	if err := verifyPackageJSONVersion(root, "9.9.9"); err == nil {
		t.Fatal("版本不一致时应报错")
	}
}

func TestVerifyFrontendArtifacts(t *testing.T) {
	root := t.TempDir()
	if err := verifyFrontendArtifacts(root); err == nil {
		t.Fatal("缺产物时应报错")
	}
	must(os.MkdirAll(filepath.Join(root, "dist", "vendor"), 0o755))
	must(os.WriteFile(filepath.Join(root, "dist", "index.html"), []byte("<html></html>"), 0o644))
	if err := verifyFrontendArtifacts(root); err != nil {
		t.Fatalf("产物齐全时应通过，实际: %v", err)
	}
}

func TestMakeLdflagsCoversAllKeys(t *testing.T) {
	s := makeLdflags("1.0.0")
	for _, key := range buildinfo.XKeys() {
		if !strings.Contains(s, "-X "+key+"=") {
			t.Errorf("ldflags 缺少注入键 %q：%s", key, s)
		}
	}
}
