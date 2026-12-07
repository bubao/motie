package api

import (
	"archive/tar"
	"archive/zip"
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"
	"time"
)

func buildZip(t *testing.T, entries map[string][]byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	zw := zip.NewWriter(&buf)
	for name, data := range entries {
		fw, err := zw.Create(name)
		if err != nil {
			t.Fatalf("zip create %s: %v", name, err)
		}
		if _, err := fw.Write(data); err != nil {
			t.Fatalf("zip write %s: %v", name, err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

func buildTarGz(t *testing.T, entries map[string][]byte) []byte {
	t.Helper()
	var buf bytes.Buffer
	gzw := gzip.NewWriter(&buf)
	tw := tar.NewWriter(gzw)
	for name, data := range entries {
		if err := tw.WriteHeader(&tar.Header{Name: name, Mode: 0o755, Size: int64(len(data))}); err != nil {
			t.Fatal(err)
		}
		if _, err := tw.Write(data); err != nil {
			t.Fatal(err)
		}
	}
	if err := tw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := gzw.Close(); err != nil {
		t.Fatal(err)
	}
	return buf.Bytes()
}

/* machOBinary 返回带 Mach-O 头且超过最小体积下限的假二进制。 */
func machOBinary() []byte {
	head := []byte{0xcf, 0xfa, 0xed, 0xfe}
	return append(head, bytes.Repeat([]byte{0x90}, int(minUpdateBinarySize))...)
}

func sha256Hex(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

func TestVerifyChecksum(t *testing.T) {
	data := []byte("payload")
	list := fmt.Sprintf("%s  Motie-0.0.6-macOS-arm64.zip\r\n%s  other.txt\n", sha256Hex(data), strings.Repeat("0", 64))
	if err := verifyChecksum([]byte(list), data, "Motie-0.0.6-macOS-arm64.zip"); err != nil {
		t.Fatalf("匹配行应通过: %v", err)
	}
	// binary-mode 前缀 `*` 也要认
	listStar := fmt.Sprintf("%s *Motie-0.0.6-macOS-arm64.zip\n", sha256Hex(data))
	if err := verifyChecksum([]byte(listStar), data, "Motie-0.0.6-macOS-arm64.zip"); err != nil {
		t.Fatalf("* 前缀应通过: %v", err)
	}
	// 大小写不敏感
	if err := verifyChecksum([]byte(list), data, "motie-0.0.6-macos-arm64.zip"); err != nil {
		t.Fatalf("大小写应不敏感: %v", err)
	}
}

func TestVerifyChecksumMismatch(t *testing.T) {
	data := []byte("payload")
	list := fmt.Sprintf("%s  Motie-0.0.6-macOS-arm64.zip\n", strings.Repeat("a", 64))
	err := verifyChecksum([]byte(list), data, "Motie-0.0.6-macOS-arm64.zip")
	if err == nil || !strings.Contains(err.Error(), "校验和不匹配") {
		t.Fatalf("期望校验和不匹配错误，实际 %v", err)
	}
}

func TestVerifyChecksumMissingEntry(t *testing.T) {
	data := []byte("payload")
	list := fmt.Sprintf("%s  other-file.zip\n", sha256Hex(data))
	err := verifyChecksum([]byte(list), data, "Motie-0.0.6-macOS-arm64.zip")
	if err == nil || !strings.Contains(err.Error(), "未找到") {
		t.Fatalf("期望未找到错误，实际 %v", err)
	}
}

func TestExtractBinaryZip(t *testing.T) {
	want := machOBinary()
	archive := buildZip(t, map[string][]byte{"motie_0.0.6_Linux_x86_64/motie": want})
	got, err := extractBinary(archive, true, "motie")
	if err != nil {
		t.Fatalf("extractBinary: %v", err)
	}
	if !bytes.Equal(got, want) {
		t.Fatal("提取内容与源不一致")
	}
}

func TestExtractBinaryTarGz(t *testing.T) {
	want := machOBinary()
	archive := buildTarGz(t, map[string][]byte{"motie_0.0.6_Linux_arm64/motie": want})
	got, err := extractBinary(archive, false, "motie")
	if err != nil {
		t.Fatalf("extractBinary: %v", err)
	}
	if !bytes.Equal(got, want) {
		t.Fatal("提取内容与源不一致")
	}
}

func TestExtractBinaryRejectsJunk(t *testing.T) {
	junk := bytes.Repeat([]byte("not an executable"), int(minUpdateBinarySize/10))
	archive := buildZip(t, map[string][]byte{"motie": junk})
	if _, err := extractBinary(archive, true, "motie"); err == nil {
		t.Fatal("无可执行头应被拒绝")
	}
	small := []byte{0xcf, 0xfa, 0xed, 0xfe}
	archive = buildZip(t, map[string][]byte{"motie": small})
	if _, err := extractBinary(archive, true, "motie"); err == nil {
		t.Fatal("过小文件应被拒绝")
	}
}

func TestResolveAppBundle(t *testing.T) {
	got, err := resolveAppBundle("/Applications/Motie.app/Contents/MacOS/motie")
	if err != nil {
		t.Fatalf("标准 bundle 应命中: %v", err)
	}
	if got != "/Applications/Motie.app" {
		t.Fatalf("got %q", got)
	}
	// 用户目录下的 bundle 同样有效
	got, err = resolveAppBundle("/Users/bubao/Applications/Motie.app/Contents/MacOS/motie")
	if err != nil || got != "/Users/bubao/Applications/Motie.app" {
		t.Fatalf("~/Applications 应命中，got %q err %v", got, err)
	}
	if _, err := resolveAppBundle("/usr/local/bin/motie"); err == nil {
		t.Fatal("裸二进制路径应被拒绝")
	}
}

/* 造一个标准布局的旧 bundle，返回 exe 路径与 bundle 根。 */
func makeFakeBundle(t *testing.T, root, exeContent string) (string, string) {
	t.Helper()
	exe := filepath.Join(root, "Motie.app", "Contents", "MacOS", "motie")
	if err := os.MkdirAll(filepath.Dir(exe), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(exe, []byte(exeContent), 0o755); err != nil {
		t.Fatal(err)
	}
	return exe, filepath.Join(root, "Motie.app")
}

/* 单二进制替换与非 bundle 拒绝都只发生在 macOS 分支：其余平台允许便携二进制原位替换，
 * 在 Linux CI 上跑这两条会落到 unix 分支（下载/布局语义不同），故按 GOOS 跳过。 */
func TestInstallerInstallDarwin(t *testing.T) {
	if runtime.GOOS != "darwin" {
		t.Skip("仅 macOS 走 .app 单二进制替换分支")
	}
	newBin := append([]byte{'\xcf', '\xfa', '\xed', '\xfe'}, bytes.Repeat([]byte{0x90}, int(minUpdateBinarySize))...)
	archive := buildZip(t, map[string][]byte{
		"Motie.app/Contents/MacOS/motie":        newBin,
		"Motie.app/Contents/Info.plist":         []byte("plist"),
		"Motie.app/Contents/Resources/icon.png": []byte("icon"),
	})

	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/Motie-0.0.6-macOS-arm64.zip":
			_, _ = w.Write(archive)
		case "/checksums-macos.txt":
			_, _ = fmt.Fprintf(w, "%s  Motie-0.0.6-macOS-arm64.zip\n", sha256Hex(archive))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	root := t.TempDir()
	oldExe, bundle := makeFakeBundle(t, root, "old-binary-content")
	/* 单二进制热替换下应保持不变的伴生件：Swift 壳与信息文件 */
	shellPath := filepath.Join(bundle, "Contents", "MacOS", "motie-shell")
	if err := os.WriteFile(shellPath, []byte("shell"), 0o755); err != nil {
		t.Fatal(err)
	}
	plistPath := filepath.Join(bundle, "Contents", "Info.plist")
	if err := os.MkdirAll(filepath.Dir(plistPath), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(plistPath, []byte("plist-old"), 0o644); err != nil {
		t.Fatal(err)
	}

	var resigned string
	in := &Installer{
		client:      srv.Client(),
		currentExe:  func() (string, error) { return oldExe, nil },
		postReplace: func(appDir string) error { resigned = appDir; return nil },
	}
	res, err := in.Install(context.Background(), UpdateAssets{
		BinaryURL:   srv.URL + "/Motie-0.0.6-macOS-arm64.zip",
		ChecksumURL: srv.URL + "/checksums-macos.txt",
	}, "0.0.6")
	if err != nil {
		t.Fatalf("Install: %v", err)
	}
	if res.InstalledVersion != "0.0.6" || !res.NeedRestart {
		t.Fatalf("结果异常: %+v", res)
	}
	got, err := os.ReadFile(filepath.Join(bundle, "Contents", "MacOS", "motie"))
	if err != nil || string(got) != string(newBin) {
		t.Fatalf("新二进制未就位: len=%d err=%v", len(got), err)
	}
	// 伴生件不动：壳与 Info.plist 保持原内容
	shellGot, err := os.ReadFile(shellPath)
	if err != nil || string(shellGot) != "shell" {
		t.Fatalf("Swift 壳被改动: %q err=%v", shellGot, err)
	}
	plistGot, err := os.ReadFile(plistPath)
	if err != nil || string(plistGot) != "plist-old" {
		t.Fatalf("Info.plist 被改动: %q err=%v", plistGot, err)
	}
	// Install 内先 EvalSymlinks（/var → /private/var），按解析后路径比较
	if real, _ := filepath.EvalSymlinks(bundle); resigned != real {
		t.Fatalf("重签钩子未作用在 bundle 上: %q vs %q", resigned, real)
	}
	// 暂存文件与旧内核备份应清理干净
	macosDir := filepath.Join(bundle, "Contents", "MacOS")
	matches, _ := filepath.Glob(filepath.Join(macosDir, ".motie-update-*"))
	if len(matches) != 0 {
		t.Fatalf("临时文件残留: %v", matches)
	}
	matches, _ = filepath.Glob(filepath.Join(macosDir, ".motie.old-*"))
	if len(matches) != 0 {
		t.Fatalf("旧内核备份残留: %v", matches)
	}
}

func TestInstallerInstallChecksumMismatchKeepsTarget(t *testing.T) {
	archive := buildZip(t, map[string][]byte{"Motie.app/Contents/MacOS/motie": []byte("new")})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/Motie-0.0.6-macOS-arm64.zip":
			_, _ = w.Write(archive)
		case "/checksums-macos.txt":
			_, _ = fmt.Fprintf(w, "%s  Motie-0.0.6-macOS-arm64.zip\n", strings.Repeat("b", 64))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	root := t.TempDir()
	oldExe, bundle := makeFakeBundle(t, root, "old")
	resigned := false
	in := &Installer{
		client:      srv.Client(),
		currentExe:  func() (string, error) { return oldExe, nil },
		postReplace: func(appDir string) error { resigned = true; return nil },
	}
	_, err := in.Install(context.Background(), UpdateAssets{
		BinaryURL:   srv.URL + "/Motie-0.0.6-macOS-arm64.zip",
		ChecksumURL: srv.URL + "/checksums-macos.txt",
	}, "0.0.6")
	if err == nil || !strings.Contains(err.Error(), "校验和不匹配") {
		t.Fatalf("期望校验失败，实际 %v", err)
	}
	got, _ := os.ReadFile(filepath.Join(bundle, "Contents", "MacOS", "motie"))
	if string(got) != "old" {
		t.Fatalf("校验失败后目标被改动: %q", got)
	}
	if resigned {
		t.Fatal("校验失败不应触发重签")
	}
}

/* unix 便携安装（Linux 原位替换）：与 macOS 整包替换区分开，保证 Linux CI 有正向覆盖。 */
func TestInstallerInstallUnix(t *testing.T) {
	if runtime.GOOS != "linux" {
		t.Skip("仅 Linux 走 unix 便携替换分支")
	}
	newBin := append([]byte{0x7f, 'E', 'L', 'F'}, bytes.Repeat([]byte{0x90}, int(minUpdateBinarySize))...)
	archive := buildZip(t, map[string][]byte{"motie": newBin})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/motie-0.0.6-linux-amd64.zip":
			_, _ = w.Write(archive)
		case "/checksums-linux.txt":
			_, _ = fmt.Fprintf(w, "%s  motie-0.0.6-linux-amd64.zip\n", sha256Hex(archive))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	root := t.TempDir()
	exe := filepath.Join(root, "motie")
	if err := os.WriteFile(exe, []byte("old"), 0o755); err != nil {
		t.Fatal(err)
	}
	in := &Installer{
		client:     srv.Client(),
		currentExe: func() (string, error) { return exe, nil },
	}
	res, err := in.Install(context.Background(), UpdateAssets{
		BinaryURL:   srv.URL + "/motie-0.0.6-linux-amd64.zip",
		ChecksumURL: srv.URL + "/checksums-linux.txt",
	}, "0.0.6")
	if err != nil {
		t.Fatalf("Install: %v", err)
	}
	if res.InstalledVersion != "0.0.6" || !res.NeedRestart || res.Pending {
		t.Fatalf("结果异常: %+v", res)
	}
	got, err := os.ReadFile(exe)
	if err != nil || !bytes.Equal(got, newBin) {
		t.Fatalf("新二进制未就位: len=%d err=%v", len(got), err)
	}
}

func TestInstallerInstallRejectsNonBundle(t *testing.T) {
	if runtime.GOOS != "darwin" {
		t.Skip("非 .app 路径拒绝仅 macOS 语义")
	}
	root := t.TempDir()
	plain := filepath.Join(root, "motie")
	if err := os.WriteFile(plain, []byte("bin"), 0o755); err != nil {
		t.Fatal(err)
	}
	in := &Installer{currentExe: func() (string, error) { return plain, nil }}
	_, err := in.Install(context.Background(), UpdateAssets{BinaryURL: "https://example.com/x.zip"}, "0.0.6")
	if err == nil || !strings.Contains(err.Error(), "不在 .app 包内") {
		t.Fatalf("非 bundle 应被拒绝，实际 %v", err)
	}
	/* 布局校验失败归类为 validation（422），不应误报成上游网关错误 */
	if got := installErrorStatus(err); got != http.StatusUnprocessableEntity {
		t.Fatalf("状态码 = %d, want 422", got)
	}
}

func TestInstallErrorStatus(t *testing.T) {
	cases := []struct {
		name string
		err  error
		want int
	}{
		{"nil", nil, http.StatusInternalServerError},
		{"network", wrapInstall("network", fmt.Errorf("下载失败")), http.StatusBadGateway},
		{"validation", wrapInstall("validation", fmt.Errorf("校验和不匹配")), http.StatusUnprocessableEntity},
		{"plain-io", fmt.Errorf("permission denied"), http.StatusInternalServerError},
	}
	for _, c := range cases {
		if got := installErrorStatus(c.err); got != c.want {
			t.Errorf("%s: 状态码 = %d, want %d", c.name, got, c.want)
		}
	}
}

func TestHandleUpdateInstallNoAssetStatus(t *testing.T) {
	/* 缓存命中 Latest，避免真实网络请求 */
	u := &Updater{
		cached:   &UpdateInfo{Current: "0.0.5", Latest: "0.0.6", Newer: true, Assets: &UpdateAssets{}},
		cachedAt: time.Now(),
	}
	s := New(Deps{Update: u})
	rr := httptest.NewRecorder()
	req := httptest.NewRequest(http.MethodPost, "/api/update/install", strings.NewReader(`{"version":"0.0.6"}`))
	req.Header.Set("Content-Type", "application/json")
	s.mux.ServeHTTP(rr, req)
	if rr.Code != http.StatusUnprocessableEntity {
		t.Fatalf("状态码 = %d, want 422；body=%s", rr.Code, rr.Body.String())
	}
}

/* 发布包含内核不是可执行格式：安装前即拒绝，旧内核不被触碰（C2 集成缺口补齐）。 */
func TestInstallerInstallDarwinRejectsBadPayload(t *testing.T) {
	if runtime.GOOS != "darwin" {
		t.Skip("仅 macOS 走 .app 单二进制替换分支")
	}
	archive := buildZip(t, map[string][]byte{"Motie.app/Contents/MacOS/motie": []byte("not-a-binary")})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/Motie-0.0.6-macOS-arm64.zip":
			_, _ = w.Write(archive)
		case "/checksums-macos.txt":
			_, _ = fmt.Fprintf(w, "%s  Motie-0.0.6-macOS-arm64.zip\n", sha256Hex(archive))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	root := t.TempDir()
	oldExe, bundle := makeFakeBundle(t, root, "old-binary-content")
	resigned := false
	in := &Installer{
		client:      srv.Client(),
		currentExe:  func() (string, error) { return oldExe, nil },
		postReplace: func(appDir string) error { resigned = true; return nil },
	}
	_, err := in.Install(context.Background(), UpdateAssets{BinaryURL: srv.URL + "/Motie-0.0.6-macOS-arm64.zip"}, "0.0.6")
	if err == nil || !strings.Contains(err.Error(), "可执行") {
		t.Fatalf("期望不可执行负载被拒绝，实际 %v", err)
	}
	got, _ := os.ReadFile(filepath.Join(bundle, "Contents", "MacOS", "motie"))
	if string(got) != "old-binary-content" {
		t.Fatalf("坏负载不应触碰旧内核: %q", got)
	}
	if resigned {
		t.Fatal("坏负载不应触发重签")
	}
}

/* 「tmp→target」改名失败时必须把备份换回原位：注入 renameFile 让第 2 次调用失败，
 * 断言回滚发生、旧内核字节不变、临时文件已清、不触发重签。 */
func TestInstallerInstallDarwinRollbackOnReplaceFailure(t *testing.T) {
	if runtime.GOOS != "darwin" {
		t.Skip("仅 macOS 走 .app 单二进制替换分支")
	}
	newBin := append([]byte{'\xcf', '\xfa', '\xed', '\xfe'}, bytes.Repeat([]byte{0x90}, int(minUpdateBinarySize))...)
	archive := buildZip(t, map[string][]byte{"Motie.app/Contents/MacOS/motie": newBin})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/Motie-0.0.6-macOS-arm64.zip":
			_, _ = w.Write(archive)
		case "/checksums-macos.txt":
			_, _ = fmt.Fprintf(w, "%s  Motie-0.0.6-macOS-arm64.zip\n", sha256Hex(archive))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	root := t.TempDir()
	oldExe, bundle := makeFakeBundle(t, root, "old-binary-content")

	calls := 0
	resigned := false
	in := &Installer{
		client:     srv.Client(),
		currentExe: func() (string, error) { return oldExe, nil },
		postReplace: func(appDir string) error {
			resigned = true
			return nil
		},
		renameFile: func(from, to string) error {
			calls++
			if calls == 2 {
				return errors.New("injected rename failure")
			}
			return os.Rename(from, to)
		},
	}
	_, err := in.Install(context.Background(), UpdateAssets{
		BinaryURL:   srv.URL + "/Motie-0.0.6-macOS-arm64.zip",
		ChecksumURL: srv.URL + "/checksums-macos.txt",
	}, "0.0.6")
	if err == nil || !strings.Contains(err.Error(), "已回滚") {
		t.Fatalf("期望替换失败并回滚，实际 %v", err)
	}
	if calls < 3 {
		t.Fatalf("回滚改名未发生（calls=%d）", calls)
	}
	got, _ := os.ReadFile(filepath.Join(bundle, "Contents", "MacOS", "motie"))
	if string(got) != "old-binary-content" {
		t.Fatalf("回滚后旧内核应原样恢复: %q", got)
	}
	macosDir := filepath.Join(bundle, "Contents", "MacOS")
	if matches, _ := filepath.Glob(filepath.Join(macosDir, ".motie-update-*")); len(matches) != 0 {
		t.Fatalf("临时文件残留: %v", matches)
	}
	if resigned {
		t.Fatal("替换失败不应触发重签")
	}
}

/* 幂等：同一版本归档重复安装两次仍成功，结果一致且不留残留。 */
func TestInstallerInstallDarwinIdempotent(t *testing.T) {
	if runtime.GOOS != "darwin" {
		t.Skip("仅 macOS 走 .app 单二进制替换分支")
	}
	newBin := append([]byte{'\xcf', '\xfa', '\xed', '\xfe'}, bytes.Repeat([]byte{0x90}, int(minUpdateBinarySize))...)
	archive := buildZip(t, map[string][]byte{"Motie.app/Contents/MacOS/motie": newBin})
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/Motie-0.0.6-macOS-arm64.zip":
			_, _ = w.Write(archive)
		case "/checksums-macos.txt":
			_, _ = fmt.Fprintf(w, "%s  Motie-0.0.6-macOS-arm64.zip\n", sha256Hex(archive))
		default:
			http.NotFound(w, r)
		}
	}))
	defer srv.Close()

	root := t.TempDir()
	oldExe, bundle := makeFakeBundle(t, root, "old")
	in := &Installer{
		client:      srv.Client(),
		currentExe:  func() (string, error) { return oldExe, nil },
		renameFile:  os.Rename,
		postReplace: func(appDir string) error { return nil },
	}
	assets := UpdateAssets{
		BinaryURL:   srv.URL + "/Motie-0.0.6-macOS-arm64.zip",
		ChecksumURL: srv.URL + "/checksums-macos.txt",
	}
	for i := 0; i < 2; i++ {
		res, err := in.Install(context.Background(), assets, "0.0.6")
		if err != nil || res.InstalledVersion != "0.0.6" || !res.NeedRestart {
			t.Fatalf("第 %d 次安装异常: %+v err=%v", i+1, res, err)
		}
	}
	got, _ := os.ReadFile(filepath.Join(bundle, "Contents", "MacOS", "motie"))
	if string(got) != string(newBin) {
		t.Fatalf("重复安装后内核不一致: len=%d", len(got))
	}
	macosDir := filepath.Join(bundle, "Contents", "MacOS")
	for _, pattern := range []string{".motie-update-*", ".motie.old-*"} {
		if matches, _ := filepath.Glob(filepath.Join(macosDir, pattern)); len(matches) != 0 {
			t.Fatalf("重复安装残留 %s: %v", pattern, matches)
		}
	}
}

/* 上游故障（HTTP 5xx / 连接拒绝）必须归类为 network（502，可重试），
 * 且不得触碰磁盘上的现有内核。下载阶段先于平台分支，各平台 runner 均应覆盖。 */
func TestInstallerInstallDownloadFailureIsNetwork(t *testing.T) {
	root := t.TempDir()
	oldExe, bundle := makeFakeBundle(t, root, "old-binary-content")

	cases := []struct {
		name string
		url  func(srv *httptest.Server) string
		stop bool
	}{
		{"http-500", nil, false},
		{"connection-refused", nil, true},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				http.Error(w, "boom", http.StatusInternalServerError)
			}))
			url := srv.URL + "/Motie-0.0.6-macOS-arm64.zip"
			if c.stop {
				srv.Close() /* 连接拒绝：端口已关 */
			} else {
				defer srv.Close()
			}

			in := &Installer{
				client:      srv.Client(),
				currentExe:  func() (string, error) { return oldExe, nil },
				renameFile:  os.Rename,
				postReplace: func(appDir string) error { t.Fatal("下载失败不应触发重签"); return nil },
			}
			_, err := in.Install(context.Background(), UpdateAssets{BinaryURL: url}, "0.0.6")
			if err == nil || !strings.Contains(err.Error(), "下载") {
				t.Fatalf("期望下载失败，实际 %v", err)
			}
			if got := installErrorStatus(err); got != http.StatusBadGateway {
				t.Fatalf("下载故障应映射 502，实际 %d", got)
			}
			got, _ := os.ReadFile(filepath.Join(bundle, "Contents", "MacOS", "motie"))
			if string(got) != "old-binary-content" {
				t.Fatalf("下载失败后内核被改动: %q", got)
			}
		})
	}
}
