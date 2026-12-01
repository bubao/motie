package api

import "testing"

func asset(name, url string) ReleaseAsset {
	return ReleaseAsset{Name: name, BrowserDownloadURL: url}
}

/* macOS：整包 zip 为 binary，dmg 为 manual，checksums-macos.txt 为校验清单；
 * 跨架构只命中本机 arch（arm64）。 */
func TestMatchUpdateAssetsDarwin(t *testing.T) {
	assets := []ReleaseAsset{
		asset("Motie-0.0.6-macOS-arm64.zip", "https://example.com/arm64.zip"),
		asset("Motie-0.0.6-macOS-amd64.zip", "https://example.com/amd64.zip"),
		asset("Motie-0.0.6-macOS-arm64.dmg", "https://example.com/arm64.dmg"),
		asset("checksums-macos.txt", "https://example.com/checksums-macos.txt"),
		asset("checksums.txt", "https://example.com/checksums.txt"),
	}
	got := matchUpdateAssets(assets, "darwin", "arm64")
	if got.BinaryURL != "https://example.com/arm64.zip" {
		t.Errorf("BinaryURL = %q，期望 arm64.zip", got.BinaryURL)
	}
	if got.ManualURL != "https://example.com/arm64.dmg" {
		t.Errorf("ManualURL = %q，期望 arm64.dmg", got.ManualURL)
	}
	if got.ChecksumURL != "https://example.com/checksums-macos.txt" {
		t.Errorf("ChecksumURL = %q，期望 checksums-macos.txt", got.ChecksumURL)
	}
}

/* Windows amd64：portable zip 优先于 goreleaser 的 _Windows_x86_64.zip；
 * manual 优先 -setup.exe 而非裸 exe。 */
func TestMatchUpdateAssetsWindowsAmd64(t *testing.T) {
	assets := []ReleaseAsset{
		asset("motie_0.0.6_Windows_x86_64.zip", "https://example.com/goreleaser.zip"),
		asset("motie-0.0.6-windows-amd64-portable.zip", "https://example.com/portable.zip"),
		asset("motie-0.0.6-windows-amd64-setup.exe", "https://example.com/setup.exe"),
		asset("motie-0.0.6-windows-amd64.exe", "https://example.com/raw.exe"),
		asset("checksums-windows.txt", "https://example.com/checksums-windows.txt"),
	}
	got := matchUpdateAssets(assets, "windows", "amd64")
	if got.BinaryURL != "https://example.com/portable.zip" {
		t.Errorf("BinaryURL = %q，期望 portable.zip", got.BinaryURL)
	}
	if got.ManualURL != "https://example.com/setup.exe" {
		t.Errorf("ManualURL = %q，期望 setup.exe", got.ManualURL)
	}
	if got.ChecksumURL != "https://example.com/checksums-windows.txt" {
		t.Errorf("ChecksumURL = %q", got.ChecksumURL)
	}
}

/* Linux arm64：tar.gz 命中 arm64 而非 x86_64；deb 作为 manual。 */
func TestMatchUpdateAssetsLinuxArm64(t *testing.T) {
	assets := []ReleaseAsset{
		asset("motie_0.0.6_Linux_x86_64.tar.gz", "https://example.com/x86.tgz"),
		asset("motie_0.0.6_Linux_arm64.tar.gz", "https://example.com/arm64.tgz"),
		asset("motie_0.0.6_arm64.deb", "https://example.com/motie.deb"),
		asset("motie_0.0.6_checksums.txt", "https://example.com/checksums.txt"),
	}
	got := matchUpdateAssets(assets, "linux", "arm64")
	if got.BinaryURL != "https://example.com/arm64.tgz" {
		t.Errorf("BinaryURL = %q，期望 arm64.tgz", got.BinaryURL)
	}
	if got.ManualURL != "https://example.com/motie.deb" {
		t.Errorf("ManualURL = %q，期望 deb", got.ManualURL)
	}
	if got.ChecksumURL != "https://example.com/checksums.txt" {
		t.Errorf("ChecksumURL = %q", got.ChecksumURL)
	}
}

/* 无可热替换归档时 BinaryURL 为空、manual 仍给出（UI 回退「前往下载」）。 */
func TestMatchUpdateAssetsNoBinary(t *testing.T) {
	assets := []ReleaseAsset{
		asset("Motie-0.0.6-macOS-arm64.dmg", "https://example.com/arm64.dmg"),
	}
	got := matchUpdateAssets(assets, "darwin", "arm64")
	if got.BinaryURL != "" {
		t.Errorf("BinaryURL 应为空，实际 %q", got.BinaryURL)
	}
	if got.ManualURL != "https://example.com/arm64.dmg" {
		t.Errorf("ManualURL = %q", got.ManualURL)
	}
}

/* 资产名大小写不敏感（发布链命名曾出现 Windows/Linux 大小写混用）。 */
func TestMatchUpdateAssetsCaseInsensitive(t *testing.T) {
	assets := []ReleaseAsset{
		asset("MOTIE-0.0.6-MACOS-ARM64.ZIP", "https://example.com/up.zip"),
	}
	got := matchUpdateAssets(assets, "darwin", "arm64")
	if got.BinaryURL != "https://example.com/up.zip" {
		t.Errorf("BinaryURL = %q，期望大写 ZIP 也命中", got.BinaryURL)
	}
}
