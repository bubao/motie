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
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strconv"
	"strings"
	"time"
)

/* 更新安装：下载归档 → sha256 校验 → 解档 → 原子替换。
 * 与 hpic updater.go 同构；差异：macOS 整包 .app 替换 + ad-hoc 重签，
 * 并补齐 hpic 缺失的 checksums 强校验。设计见 doc/in-app-update-design.md §4.2。 */

/* installError 给安装失败分类，handler 据此映射 HTTP 状态码：
 * network = 上游下载失败（可重试）→ 502；validation = 归档 / 校验 / 布局问题
 * （数据问题，重试无益）→ 422；未分类的本地 IO 错误 → 500。 */
type installError struct {
	kind string
	err  error
}

func (e *installError) Error() string { return e.err.Error() }
func (e *installError) Unwrap() error { return e.err }

/* wrapInstall 保留原错误文案（前端直接展示），仅附加分类。 */
func wrapInstall(kind string, err error) error {
	if err == nil {
		return nil
	}
	return &installError{kind: kind, err: err}
}

/* installErrorStatus 供 handler 把 Install 的错误映射为语义化状态码。 */
func installErrorStatus(err error) int {
	var ie *installError
	if errors.As(err, &ie) {
		switch ie.kind {
		case "network":
			return http.StatusBadGateway
		case "validation":
			return http.StatusUnprocessableEntity
		}
	}
	return http.StatusInternalServerError
}

const (
	// maxUpdateDownloadSize 是单次下载体的硬上限，防止超大响应撑爆内存。
	maxUpdateDownloadSize int64 = 200 << 20
	// maxUpdateBinarySize 是归档内单个条目解压后的硬上限，防御 zip/tar 炸弹。
	maxUpdateBinarySize int64 = 200 << 20
	// minUpdateBinarySize 是可信二进制的最小体积，低于此体积几乎必然是损坏或伪造产物。
	minUpdateBinarySize int64 = 100 << 10
	// updateHTTPTimeout 覆盖下载 + 校验清单两次往返的总预算。
	updateHTTPTimeout = 120 * time.Second
)

/* InstallResult 描述安装结果。 */
type InstallResult struct {
	InstalledVersion string `json:"installed_version"`
	/* NeedRestart：磁盘已就位，但运行中进程仍是旧版，需重启生效。 */
	NeedRestart bool `json:"need_restart"`
	/* Pending：Windows 运行中无法覆盖，已写 sidecar，等重启后由 helper 覆盖。 */
	Pending bool `json:"pending,omitempty"`
}

/* Installer 执行「下载→校验→解档→替换」。字段均为注入点，便于单测。 */
type Installer struct {
	client     *http.Client
	currentExe func() (string, error)
	/* postReplace 在 macOS 替换完成后执行（去 quarantine + ad-hoc 重签）；
	 * 失败只告警不阻断（同 hpic）。测试注入记录调用。 */
	postReplace func(appDir string) error
}

func newInstaller() *Installer {
	return &Installer{
		client:     &http.Client{Timeout: updateHTTPTimeout},
		currentExe: os.Executable,
		postReplace: func(appDir string) error {
			_ = exec.Command("xattr", "-dr", "com.apple.quarantine", appDir).Run()
			out, err := exec.Command("codesign", "--force", "--deep", "--sign", "-", appDir).CombinedOutput()
			if err != nil {
				return fmt.Errorf("ad-hoc 重签未成功（不影响安装结果）：%v: %s", err, strings.TrimSpace(string(out)))
			}
			return nil
		},
	}
}

/*
Install 下载并就地安装 version 版本。

流程：下载归档 → （有则）sha256 校验 → 定位当前程序 → 平台分支替换。
任一环节失败都不得触碰磁盘上的现有文件（替换阶段自带备份回滚）。
*/
func (in *Installer) Install(ctx context.Context, assets UpdateAssets, version string) (InstallResult, error) {
	if assets.BinaryURL == "" {
		return InstallResult{}, wrapInstall("validation", errors.New("当前平台没有可自动安装的发布包，请前往发布页手动下载"))
	}

	/* 先做本地前置校验（程序位置是否可热替换），再发起网络下载：
	 * 非标准安装直接拒绝，不浪费流量也不给虚假进度 */
	exePath, err := in.currentExe()
	if err != nil || exePath == "" {
		return InstallResult{}, errors.New("无法确定当前程序路径")
	}
	if real, lerr := filepath.EvalSymlinks(exePath); lerr == nil && real != "" {
		exePath = real
	}
	isZip := strings.HasSuffix(strings.ToLower(assetBaseName(assets.BinaryURL)), ".zip")
	var bundle string
	if runtime.GOOS == "darwin" {
		bundle, err = resolveAppBundle(exePath)
		if err != nil {
			return InstallResult{}, wrapInstall("validation", err)
		}
	}

	ctx, cancel := context.WithTimeout(ctx, updateHTTPTimeout)
	defer cancel()

	archiveData, err := in.download(ctx, assets.BinaryURL)
	if err != nil {
		return InstallResult{}, wrapInstall("network", err)
	}
	if assets.ChecksumURL != "" {
		listData, err := in.download(ctx, assets.ChecksumURL)
		if err != nil {
			return InstallResult{}, wrapInstall("network", fmt.Errorf("下载校验清单失败: %w", err))
		}
		if err := verifyChecksum(listData, archiveData, assetBaseName(assets.BinaryURL)); err != nil {
			return InstallResult{}, wrapInstall("validation", err)
		}
	}

	switch runtime.GOOS {
	case "darwin":
		return in.installDarwin(bundle, archiveData, version)
	case "windows":
		return in.installWindows(exePath, archiveData, version, isZip)
	default:
		return in.installUnix(exePath, archiveData, version, isZip)
	}
}

func (in *Installer) download(ctx context.Context, rawURL string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, rawURL, nil)
	if err != nil {
		return nil, fmt.Errorf("构造下载请求失败: %w", err)
	}
	req.Header.Set("User-Agent", "motie-desktop")
	resp, err := in.client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("下载失败: %w", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		return nil, fmt.Errorf("下载服务返回 HTTP %d", resp.StatusCode)
	}
	// 多读 1 字节用于检测「恰好超限」
	data, err := io.ReadAll(io.LimitReader(resp.Body, maxUpdateDownloadSize+1))
	if err != nil {
		return nil, fmt.Errorf("读取下载内容失败: %w", err)
	}
	if int64(len(data)) > maxUpdateDownloadSize {
		return nil, fmt.Errorf("安装包超过 %d MB 上限，已中止", maxUpdateDownloadSize>>20)
	}
	return data, nil
}

/* assetBaseName 取下载 URL 的文件名部分（忽略 query/fragment）。 */
func assetBaseName(rawURL string) string {
	if u, err := url.Parse(rawURL); err == nil && u.Path != "" {
		return filepath.Base(u.Path)
	}
	if i := strings.LastIndexByte(rawURL, '/'); i >= 0 {
		return rawURL[i+1:]
	}
	return rawURL
}

/*
verifyChecksum 按 sha256sum 文本清单核对下载体（每行 "<hash> [*]filename"）。

清单存在目标文件行时强校验；找不到目标行即失败，避免拿别的文件的校验和
张冠李戴。缺整个 ChecksumURL 时由调用方跳过（仅 HTTPS + magic header 兜底）。
*/
func verifyChecksum(listData, archiveData []byte, wantName string) error {
	sum := sha256.Sum256(archiveData)
	actual := hex.EncodeToString(sum[:])
	found := false
	for _, line := range strings.Split(string(listData), "\n") {
		fields := strings.Fields(strings.TrimSpace(line))
		if len(fields) < 2 {
			continue
		}
		name := strings.TrimPrefix(fields[len(fields)-1], "*")
		if !strings.EqualFold(name, wantName) {
			continue
		}
		found = true
		if !strings.EqualFold(fields[0], actual) {
			return fmt.Errorf("校验和不匹配（清单 %s，实际 %s），安装已中止", fields[0], actual)
		}
		return nil
	}
	if !found {
		return fmt.Errorf("校验清单中未找到 %q，无法确认安装包完整性", wantName)
	}
	return nil
}

/*
resolveAppBundle 从当前可执行文件路径反推 .app bundle 根目录。

要求标准布局 <name>.app/Contents/MacOS/<exe>；不在 bundle 内（如 go run、
PATH 上的裸二进制）一律拒绝热替换，引导手动安装。
*/
func resolveAppBundle(exePath string) (string, error) {
	parts := strings.Split(filepath.ToSlash(exePath), "/")
	for i := 0; i+2 < len(parts); i++ {
		if parts[i] != "Contents" || parts[i+1] != "MacOS" {
			continue
		}
		bundle := strings.Join(parts[:i], "/")
		if bundle != "" && strings.HasSuffix(bundle, ".app") {
			return bundle, nil
		}
		break
	}
	return "", fmt.Errorf("当前程序不在 .app 包内（%q），不支持自动安装，请手动下载覆盖", exePath)
}

/* installDarwin：整包替换（备份 → 移动 → 清理；失败回滚）+ 去隔离 + ad-hoc 重签。
 * bundle 已由 Install 预先解析（非 .app 布局在安装前即拒绝）。 */
func (in *Installer) installDarwin(bundle string, archiveData []byte, version string) (InstallResult, error) {
	parent := filepath.Dir(bundle)
	/* 暂存目录建在同一父目录下：保证后续 rename 同卷原子，不跨设备 */
	staging, err := os.MkdirTemp(parent, ".motie-update-*")
	if err != nil {
		return InstallResult{}, fmt.Errorf("创建暂存目录失败: %w", err)
	}
	defer os.RemoveAll(staging)

	newBundle, err := extractAppBundle(archiveData, staging)
	if err != nil {
		return InstallResult{}, wrapInstall("validation", err)
	}

	backup := filepath.Join(parent, "."+filepath.Base(bundle)+".old-"+strconv.FormatInt(time.Now().UnixNano(), 36))
	if err := os.Rename(bundle, backup); err != nil {
		return InstallResult{}, fmt.Errorf("备份旧版本失败: %w", err)
	}
	if err := os.Rename(newBundle, bundle); err != nil {
		_ = os.Rename(backup, bundle)
		return InstallResult{}, fmt.Errorf("替换新版本失败（已回滚）: %w", err)
	}
	_ = os.RemoveAll(backup)
	// 重签失败不回滚：签名问题不应让更新作废（同 hpic）
	_ = in.postReplace(bundle)
	return InstallResult{InstalledVersion: version, NeedRestart: true}, nil
}

/* installWindows：优先直接替换；运行中锁定失败则写 sidecar，重启后由 helper 覆盖。 */
func (in *Installer) installWindows(exePath string, archiveData []byte, version string, isZip bool) (InstallResult, error) {
	bin, err := extractBinary(archiveData, isZip, "motie.exe")
	if err != nil {
		return InstallResult{}, wrapInstall("validation", err)
	}
	dir := filepath.Dir(exePath)
	tmp, err := os.CreateTemp(dir, ".motie-update-*")
	if err != nil {
		return InstallResult{}, fmt.Errorf("创建临时文件失败: %w", err)
	}
	tmpName := tmp.Name()
	if _, err := tmp.Write(bin); err != nil {
		_ = tmp.Close()
		_ = os.Remove(tmpName)
		return InstallResult{}, fmt.Errorf("写入临时文件失败: %w", err)
	}
	_ = tmp.Close()
	_ = os.Chmod(tmpName, 0o755)

	if err := atomicReplaceFile(tmpName, exePath); err == nil {
		return InstallResult{InstalledVersion: version, NeedRestart: true}, nil
	}
	_ = os.Remove(tmpName)
	sidecar := filepath.Join(dir, ".motie_update_pending")
	if err := os.WriteFile(sidecar, bin, 0o755); err != nil {
		return InstallResult{}, fmt.Errorf("写入待更新文件失败: %w", err)
	}
	return InstallResult{InstalledVersion: version, NeedRestart: true, Pending: true}, nil
}

/* installUnix：Linux（及类 Unix）二进制原子替换（rename 语义，运行中进程不受影响）。 */
func (in *Installer) installUnix(exePath string, archiveData []byte, version string, isZip bool) (InstallResult, error) {
	bin, err := extractBinary(archiveData, isZip, "motie")
	if err != nil {
		return InstallResult{}, wrapInstall("validation", err)
	}
	dir := filepath.Dir(exePath)
	tmp, err := os.CreateTemp(dir, ".motie-update-*")
	if err != nil {
		return InstallResult{}, fmt.Errorf("创建临时文件失败: %w", err)
	}
	tmpName := tmp.Name()
	if _, err := tmp.Write(bin); err != nil {
		_ = tmp.Close()
		_ = os.Remove(tmpName)
		return InstallResult{}, fmt.Errorf("写入临时文件失败: %w", err)
	}
	_ = tmp.Close()
	_ = os.Chmod(tmpName, 0o755)

	if err := atomicReplaceFile(tmpName, exePath); err != nil {
		_ = os.Remove(tmpName)
		return InstallResult{}, fmt.Errorf("替换二进制失败: %w", err)
	}
	return InstallResult{InstalledVersion: version, NeedRestart: true}, nil
}

/* atomicReplaceFile 以 rename 语义原子替换目标（临时文件与目标同目录，必同卷）。 */
func atomicReplaceFile(src, dst string) error {
	return os.Rename(src, dst)
}

/* extractAppBundle 解压 zip 整包到 dest，返回其中的 .app 目录。 */
func extractAppBundle(archiveData []byte, dest string) (string, error) {
	zr, err := zip.NewReader(bytes.NewReader(archiveData), int64(len(archiveData)))
	if err != nil {
		return "", fmt.Errorf("打开 zip 失败: %w", err)
	}
	var total int64
	for _, f := range zr.File {
		if f.UncompressedSize64 > uint64(maxUpdateBinarySize) {
			return "", fmt.Errorf("zip 条目 %q 声明体积超过上限，已中止", f.Name)
		}
		total += int64(f.UncompressedSize64)
		if total > maxUpdateDownloadSize {
			return "", errors.New("zip 解压后总体积超过上限，已中止")
		}
		name := filepath.Clean(f.Name)
		if filepath.IsAbs(name) || name == ".." || strings.HasPrefix(name, "../") {
			return "", fmt.Errorf("zip 条目 %q 含非法路径，已中止", f.Name)
		}
		target := filepath.Join(dest, name)
		if f.FileInfo().IsDir() {
			if err := os.MkdirAll(target, 0o755); err != nil {
				return "", err
			}
			continue
		}
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return "", err
		}
		rc, err := f.Open()
		if err != nil {
			return "", err
		}
		werr := writeBounded(rc, target, maxUpdateBinarySize, f.Name)
		_ = rc.Close()
		if werr != nil {
			_ = os.Remove(target)
			return "", werr
		}
	}

	entries, err := os.ReadDir(dest)
	if err != nil {
		return "", err
	}
	for _, e := range entries {
		if e.IsDir() && strings.HasSuffix(e.Name(), ".app") {
			appDir := filepath.Join(dest, e.Name())
			if st, serr := os.Stat(filepath.Join(appDir, "Contents", "MacOS")); serr == nil && st.IsDir() {
				return appDir, nil
			}
		}
	}
	return "", errors.New("压缩包内未找到含 Contents/MacOS 的 .app 应用包")
}

/*
extractBinary 从 zip / tar.gz 中提取 basename 命中的可执行文件并做体积与 magic header 校验。
wantNames 为候选basename（小写比较）。
*/
func extractBinary(archiveData []byte, isZip bool, wantNames ...string) ([]byte, error) {
	matched := func(base string) bool {
		base = strings.ToLower(base)
		for _, w := range wantNames {
			if base == w {
				return true
			}
		}
		return false
	}

	if isZip {
		zr, err := zip.NewReader(bytes.NewReader(archiveData), int64(len(archiveData)))
		if err != nil {
			return nil, fmt.Errorf("打开 zip 失败: %w", err)
		}
		for _, f := range zr.File {
			if !matched(filepath.Base(f.Name)) {
				continue
			}
			if f.UncompressedSize64 > uint64(maxUpdateBinarySize) {
				return nil, fmt.Errorf("zip 条目 %q 声明体积超过上限，已中止", f.Name)
			}
			rc, err := f.Open()
			if err != nil {
				return nil, err
			}
			data, rerr := readBounded(rc, maxUpdateBinarySize, f.Name)
			_ = rc.Close()
			if rerr != nil {
				return nil, rerr
			}
			return validateExecutableBinary(data)
		}
		return nil, fmt.Errorf("zip 中未找到可执行文件（%s）", strings.Join(wantNames, "/"))
	}

	gzr, err := gzip.NewReader(bytes.NewReader(archiveData))
	if err != nil {
		return nil, fmt.Errorf("打开 tar.gz 失败: %w", err)
	}
	defer gzr.Close()
	tr := tar.NewReader(gzr)
	for {
		h, err := tr.Next()
		if err == io.EOF {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("读取 tar.gz 失败: %w", err)
		}
		if !matched(filepath.Base(h.Name)) {
			continue
		}
		if h.Size > maxUpdateBinarySize {
			return nil, fmt.Errorf("tar 条目 %q 声明体积超过上限，已中止", h.Name)
		}
		data, err := readBounded(tr, maxUpdateBinarySize, h.Name)
		if err != nil {
			return nil, err
		}
		return validateExecutableBinary(data)
	}
	return nil, fmt.Errorf("tar.gz 中未找到可执行文件（%s）", strings.Join(wantNames, "/"))
}

func readBounded(r io.Reader, limit int64, name string) ([]byte, error) {
	data, err := io.ReadAll(io.LimitReader(r, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) > limit {
		return nil, fmt.Errorf("条目 %q 解压后超过上限，已中止", name)
	}
	return data, nil
}

func writeBounded(r io.Reader, dst string, limit int64, name string) error {
	f, err := os.OpenFile(dst, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o755)
	if err != nil {
		return err
	}
	defer f.Close()
	n, err := io.Copy(f, io.LimitReader(r, limit+1))
	if err != nil {
		return err
	}
	if n > limit {
		return fmt.Errorf("条目 %q 解压后超过上限，已中止", name)
	}
	return nil
}

/* validateExecutableBinary 校验负载是否为可识别的可执行格式（PE / ELF / Mach-O），
 * 并拒绝异常小的伪装产物。 */
func validateExecutableBinary(data []byte) ([]byte, error) {
	if int64(len(data)) < minUpdateBinarySize {
		return nil, fmt.Errorf("提取的可执行文件过小（%d 字节），安装已中止", len(data))
	}
	magics := [][]byte{
		{'M', 'Z'},               // Windows PE
		{0x7f, 'E', 'L', 'F'},    // ELF
		{0xfe, 0xed, 0xfa, 0xce}, // Mach-O 32-bit BE
		{0xfe, 0xed, 0xfa, 0xcf}, // Mach-O 64-bit BE
		{0xce, 0xfa, 0xed, 0xfe}, // Mach-O 32-bit LE
		{0xcf, 0xfa, 0xed, 0xfe}, // Mach-O 64-bit LE
		{0xca, 0xfe, 0xba, 0xbe}, // Mach-O fat / Java class
	}
	for _, m := range magics {
		if bytes.HasPrefix(data, m) {
			return data, nil
		}
	}
	return nil, errors.New("提取的文件无可识别的可执行文件头，安装已中止")
}
