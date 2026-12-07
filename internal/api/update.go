// 更新检查：查 GitHub Releases 的 latest tag 并与当前版本比较。
//
// 只查询「是否有新版 + 可热替换归档地址」，不自动下载/安装；
// 安装 / 重启由显式的 POST /api/update/install、/api/update/restart 触发
// （设计见 doc/desktop-architecture.md §12）。
package api

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"runtime"
	"strconv"
	"strings"
	"sync"
	"time"
)

/* 仓库标识（与 .goreleaser.yaml 的 homepage 保持一致）。 */
const UpdateRepo = "bubao/motie"

/* UpdateInfo 是 /api/update/latest 的响应体。 */
type UpdateInfo struct {
	Current     string `json:"current"`
	Latest      string `json:"latest"`
	URL         string `json:"url,omitempty"`
	PublishedAt string `json:"published_at,omitempty"`
	Notes       string `json:"notes,omitempty"`
	Newer       bool   `json:"newer"`
	/* Assets 为按当前 GOOS/GOARCH 匹配出的发布资产（binaryUrl 为空表示该平台
	 * 无可热替换归档，UI 回退「前往下载」）。 */
	Assets *UpdateAssets `json:"assets,omitempty"`
}

/* UpdateHistoryEntry 是 /api/update/history 的单条记录（设置「更新」页版本历史列表）。 */
type UpdateHistoryEntry struct {
	Version     string `json:"version"`
	PublishedAt string `json:"published_at,omitempty"`
	Notes       string `json:"notes,omitempty"`
}

/* UpdateAssets 是按平台匹配出的 Release 资产。 */
type UpdateAssets struct {
	BinaryURL   string `json:"binaryUrl"`
	ManualURL   string `json:"manualUrl,omitempty"`
	ChecksumURL string `json:"checksumUrl,omitempty"`
}

/* ReleaseAsset 是 GitHub Release assets[] 的解析形状（只取匹配所需字段）。 */
type ReleaseAsset struct {
	Name               string `json:"name"`
	BrowserDownloadURL string `json:"browser_download_url"`
}

const (
	updateCacheTTL = 10 * time.Minute
	/* updateErrorCacheTTL 为失败结果的负缓存时长（对齐 slidev）：
	 * 网络抖动 / GitHub 限流时避免每次启动或刷新都重打 API；
	 * 远短于成功缓存，恢复后很快自动重试。 */
	updateErrorCacheTTL = 5 * time.Minute
)

// Updater 带内存短缓存，避免用户反复点击时打爆 GitHub 接口。
type Updater struct {
	repo    string
	current string
	apiBase string
	client  *http.Client

	mu       sync.Mutex
	cached   *UpdateInfo
	cachedAt time.Time
	/* errCache 记录最近一次失败（含错误对象），TTL 内直接复用同一错误 */
	errCache   *cachedFailure
	errCacheAt time.Time

	cachedHistory   []UpdateHistoryEntry
	cachedHistoryAt time.Time
	historyErrCache *cachedHistoryFailure
	historyErrAt    time.Time
}

type cachedFailure struct {
	info UpdateInfo
	err  error
}

type cachedHistoryFailure struct {
	entries []UpdateHistoryEntry
	err     error
}

func NewUpdater(repo, current string) *Updater {
	return &Updater{
		repo:    repo,
		current: current,
		apiBase: "https://api.github.com",
		/* 零值 Transport = http.DefaultTransport，已启用 ProxyFromEnvironment：
		 * 检查更新随环境变量 HTTPS_PROXY / HTTP_PROXY 走代理（无应用内代理项）。 */
		client: &http.Client{Timeout: 8 * time.Second},
	}
}

// Latest 返回最新版本信息；10 分钟内的重复调用走成功缓存，
// 失败结果另有 updateErrorCacheTTL 负缓存（复用同一错误对象）。
func (u *Updater) Latest(ctx context.Context) (UpdateInfo, error) {
	u.mu.Lock()
	if u.cached != nil && time.Since(u.cachedAt) < updateCacheTTL {
		info := *u.cached
		u.mu.Unlock()
		return info, nil
	}
	if u.errCache != nil && time.Since(u.errCacheAt) < updateErrorCacheTTL {
		f := *u.errCache
		u.mu.Unlock()
		return f.info, f.err
	}
	u.mu.Unlock()

	req, err := http.NewRequestWithContext(ctx, http.MethodGet,
		u.apiBase+"/repos/"+u.repo+"/releases/latest", nil)
	if err != nil {
		return u.cacheFailure(UpdateInfo{Current: u.current}, fmt.Errorf("查询更新失败: %w", err))
	}
	req.Header.Set("Accept", "application/vnd.github+json")
	req.Header.Set("User-Agent", "motie-desktop")

	resp, err := u.client.Do(req)
	if err != nil {
		return u.cacheFailure(UpdateInfo{Current: u.current}, fmt.Errorf("查询更新失败: %w", err))
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		/* 仓库还没有任何 Release：视为「尚未发布」，不是错误（不进负缓存） */
		info := UpdateInfo{Current: u.current}
		u.mu.Lock()
		u.cached = &info
		u.cachedAt = time.Now()
		u.mu.Unlock()
		return info, nil
	}
	if resp.StatusCode != http.StatusOK {
		return u.cacheFailure(UpdateInfo{Current: u.current},
			fmt.Errorf("查询更新失败: GitHub 返回 %s", resp.Status))
	}

	var payload struct {
		TagName     string         `json:"tag_name"`
		HTMLURL     string         `json:"html_url"`
		PublishedAt string         `json:"published_at"`
		Body        string         `json:"body"`
		Assets      []ReleaseAsset `json:"assets"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return u.cacheFailure(UpdateInfo{Current: u.current}, fmt.Errorf("解析更新信息失败: %w", err))
	}

	latest := strings.TrimPrefix(strings.TrimSpace(payload.TagName), "v")
	assets := matchUpdateAssets(payload.Assets, runtime.GOOS, runtime.GOARCH)
	info := UpdateInfo{
		Current:     u.current,
		Latest:      latest,
		URL:         payload.HTMLURL,
		PublishedAt: payload.PublishedAt,
		Notes:       payload.Body,
		Newer:       compareVersions(latest, u.current) > 0,
		Assets:      &assets,
	}

	u.mu.Lock()
	u.cached = &info
	u.cachedAt = time.Now()
	u.mu.Unlock()
	return info, nil
}

/*
	 compareVersions 按 SemVer 规则比较（移植自 slidev，对齐 §12 updater 语义）：

		v 前缀可选；缺失段按 0 计；预发布版本低于同名正式版（1.2.3-beta < 1.2.3）；
		预发布标识符按数字 / 字母序比较（数字 < 字母）；build metadata（+xxx）不参与；
		任一侧无法解析时保守返回 0（视为相等 → Newer=false）。
*/
func compareVersions(a, b string) int {
	sa, oka := parseSemver(a)
	sb, okb := parseSemver(b)
	if !oka || !okb {
		return 0
	}
	return compareSemver(sa, sb)
}

type semver struct {
	major, minor, patch int
	pre                 string
}

func parseSemver(raw string) (semver, bool) {
	s := strings.TrimSpace(raw)
	s = strings.TrimPrefix(s, "v")
	s = strings.TrimPrefix(s, "V")
	if s == "" {
		return semver{}, false
	}
	// build metadata（+xxx）不参与优先级
	if i := strings.IndexByte(s, '+'); i >= 0 {
		s = s[:i]
	}
	var pre string
	if i := strings.IndexByte(s, '-'); i >= 0 {
		pre = s[i+1:]
		s = s[:i]
	}
	if s == "" {
		return semver{}, false
	}
	parts := strings.Split(s, ".")
	var nums [3]int
	for i, part := range parts {
		if i >= len(nums) {
			break
		}
		n, err := strconv.Atoi(part)
		if err != nil || n < 0 {
			return semver{}, false
		}
		nums[i] = n
	}
	return semver{major: nums[0], minor: nums[1], patch: nums[2], pre: pre}, true
}

func compareSemver(a, b semver) int {
	if a.major != b.major {
		return cmpInt(a.major, b.major)
	}
	if a.minor != b.minor {
		return cmpInt(a.minor, b.minor)
	}
	if a.patch != b.patch {
		return cmpInt(a.patch, b.patch)
	}
	if a.pre == b.pre {
		return 0
	}
	if a.pre == "" {
		return 1 // 正式版 > 同名预发布版
	}
	if b.pre == "" {
		return -1
	}
	return comparePrerelease(a.pre, b.pre)
}

func comparePrerelease(a, b string) int {
	as := strings.Split(a, ".")
	bs := strings.Split(b, ".")
	for i := 0; i < len(as) && i < len(bs); i++ {
		if c := compareIdentifier(as[i], bs[i]); c != 0 {
			return c
		}
	}
	return cmpInt(len(as), len(bs))
}

func compareIdentifier(a, b string) int {
	an, aerr := strconv.Atoi(a)
	bn, berr := strconv.Atoi(b)
	switch {
	case aerr == nil && berr == nil:
		return cmpInt(an, bn)
	case aerr == nil:
		return -1 // 数字标识符优先级低于字母数字标识符
	case berr == nil:
		return 1
	}
	return strings.Compare(a, b)
}

func cmpInt(a, b int) int {
	switch {
	case a < b:
		return -1
	case a > b:
		return 1
	}
	return 0
}

/*
matchUpdateAssets 按 GOOS/GOARCH 从 Release 资产中挑出「可热替换归档 / 手动安装包 / 校验清单」。

匹配规则基于发布链实际命名（cmd/packager、.goreleaser.yaml、release.yml）：
  - darwin ：binary = Motie-<v>-macOS-<arch>.zip（整包 .app）；manual = *.dmg；checksums-macos.txt
  - windows：binary = motie-<v>-windows-<arch>-portable.zip，或 goreleaser 的 *_Windows_x86_64.zip；
    manual = -setup.exe（优先）/ 裸 .exe；checksums-windows.txt
  - linux  ：binary = motie_<v>_Linux_<x86_64|arm64>.tar.gz；manual = .deb/.rpm；
    checksum = *_checksums.txt 或 checksums.txt

一律大小写不敏感比较；binary / manual / checksum 均按 rank 取最优候选。
*/
func matchUpdateAssets(assets []ReleaseAsset, goos, goarch string) UpdateAssets {
	var out UpdateAssets
	type assetPick struct {
		url  string
		rank int // 越小越优先
	}
	var binPick, manualPick, sumPick *assetPick
	consider := func(dst **assetPick, url string, rank int) {
		if *dst == nil || rank < (*dst).rank {
			*dst = &assetPick{url: url, rank: rank}
		}
	}

	archAlts := map[string][]string{
		"amd64": {"amd64", "x86_64"},
		"arm64": {"arm64", "aarch64"},
	}[goarch]

	hasArch := func(name string) bool {
		if len(archAlts) == 0 {
			return true
		}
		for _, alt := range archAlts {
			if strings.Contains(name, alt) {
				return true
			}
		}
		return false
	}

	for _, a := range assets {
		name := strings.ToLower(strings.TrimSpace(a.Name))
		switch goos {
		case "darwin":
			switch {
			case strings.HasSuffix(name, ".zip") && strings.HasPrefix(name, "motie-") && hasArch(name):
				consider(&binPick, a.BrowserDownloadURL, 0)
			case strings.HasSuffix(name, ".dmg"):
				consider(&manualPick, a.BrowserDownloadURL, 0)
			case name == "checksums-macos.txt":
				consider(&sumPick, a.BrowserDownloadURL, 0)
			}
		case "windows":
			switch {
			case strings.HasSuffix(name, "-portable.zip") && hasArch(name):
				// portable 为明确的单文件便携包，优先于 goreleaser 归档
				consider(&binPick, a.BrowserDownloadURL, 0)
			case strings.HasSuffix(name, ".zip") && strings.Contains(name, "_windows_"):
				consider(&binPick, a.BrowserDownloadURL, 1)
			case strings.HasSuffix(name, "-setup.exe"):
				consider(&manualPick, a.BrowserDownloadURL, 0)
			case strings.HasSuffix(name, ".exe"):
				consider(&manualPick, a.BrowserDownloadURL, 1)
			case name == "checksums-windows.txt":
				consider(&sumPick, a.BrowserDownloadURL, 0)
			}
		case "linux":
			switch {
			case strings.HasSuffix(name, ".tar.gz") && strings.Contains(name, "_linux_") && hasArch(name):
				consider(&binPick, a.BrowserDownloadURL, 0)
			case strings.HasSuffix(name, ".deb"), strings.HasSuffix(name, ".rpm"):
				consider(&manualPick, a.BrowserDownloadURL, 0)
			case strings.HasSuffix(name, "_checksums.txt"):
				consider(&sumPick, a.BrowserDownloadURL, 0)
			case name == "checksums.txt":
				consider(&sumPick, a.BrowserDownloadURL, 1)
			}
		}
	}

	if binPick != nil {
		out.BinaryURL = binPick.url
	}
	if manualPick != nil {
		out.ManualURL = manualPick.url
	}
	if sumPick != nil {
		out.ChecksumURL = sumPick.url
	}
	return out
}

/* cacheFailure 写入失败负缓存并返回 (info, err)。 */
func (u *Updater) cacheFailure(info UpdateInfo, err error) (UpdateInfo, error) {
	u.mu.Lock()
	u.errCache = &cachedFailure{info: info, err: err}
	u.errCacheAt = time.Now()
	u.mu.Unlock()
	return info, err
}
