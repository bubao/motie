// =============================================================================
// packager — 墨帖桌面应用统一打包编排器（Go 驱动，接管原 scripts/package.sh 主干）
//
// 设计参考 slidev-studio cmd/packager：Makefile 只做编排与前置构建，打包流程以强类型
// Go 程序承载，错误处理统一，产物命名 / 版本注入 / syso 清理等边界全部收敛于此。
//
// 用法：
//   go run ./cmd/packager --target=macos              # .app + zip + dmg（arm64+amd64）
//   go run ./cmd/packager --target=macos --arch arm64 # 单架构
//   go run ./cmd/packager --target=macos --debug      # 仅本机调试 .app
//   go run ./cmd/packager --target=windows            # GUI exe + 便携 zip + NSIS（可用时）
//   go run ./cmd/packager --target=linux              # 二进制 amd64+arm64（Linux 宿主附 AppImage）
//   go run ./cmd/packager --target=all                # 全平台
//
// 常用环境变量：
//   APPLE_SIGN_IDENTITY / APPLE_NOTARIZE_EMAIL / APPLE_NOTARIZE_PASSWORD / APPLE_NOTARIZE_TEAM_ID
//   SKIP_FRONTEND=1     显式跳过前端产物校验（仅限「内核已 embed 既有产物、只重出安装包」场景）
// =============================================================================

package main

import (
	"archive/zip"
	"flag"
	"fmt"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"strings"
	"time"

	"motie/internal/buildinfo"
)

var (
	targetFlag       string
	archFlag         string
	versionFlag      string
	debugFlag        bool
	skipFrontendFlag bool
)

const (
	// AppName 为 .app / 产物前缀名；DistDir 恒为 dist-desktop——
	// 仓库根 dist/ 是前端 embed 源（go:embed all:dist），禁止混入桌面产物。
	AppName = "Motie"
	DistDir = "dist-desktop"
)

func main() {
	flag.StringVar(&targetFlag, "target", "", "目标平台: all | macos | windows | linux（默认按当前操作系统）")
	flag.StringVar(&archFlag, "arch", "", "目标架构: all | arm64 | amd64（默认: macOS/Linux 双架构，Windows amd64）")
	flag.StringVar(&versionFlag, "version", "", "软件版本号（默认读 VERSION 文件，再 git tag，兜底 0.0.1）")
	flag.BoolVar(&debugFlag, "debug", false, "仅构建本机架构调试用 .app（跳过 zip/dmg/公证）")
	flag.BoolVar(&skipFrontendFlag, "skip-frontend", false, "复用已构建的前端产物（缺产物即失败；SKIP_FRONTEND=1 显式放行）")
	flag.Parse()

	root, err := os.Getwd()
	if err != nil {
		fatalf("获取工作目录失败: %v", err)
	}
	if _, err := os.Stat(filepath.Join(root, "go.mod")); err != nil {
		fatalf("未在仓库根目录运行（缺少 go.mod）：请在项目根执行 go run ./cmd/packager")
	}

	version := resolveVersion(versionFlag)
	// 单一真相源一致性：打包版本必须与前端 package.json 相同（对齐 release 流程，失败即中止）
	if err := verifyPackageJSONVersion(root, version); err != nil {
		fatalf("%v", err)
	}
	target := normalizeTarget(targetFlag)
	if debugFlag && target != "macos" {
		fatalf("--debug 仅支持 macOS 目标（当前: %s）", target)
	}

	info("开始桌面应用打包: %s v%s（目标: %s）", AppName, version, target)

	// 清理本版本旧产物（防陈旧 chunk 混入），但保留其他版本与其他平台产物——
	// 分平台入口（app-macos / app-windows / app-linux）常分别执行，不能互相清空。
	if err := os.MkdirAll(DistDir, 0o755); err != nil {
		fatalf("创建产物目录失败: %v", err)
	}
	cleanStaleArtifacts(DistDir, version)

	// 前端产物：embed 输入，缺失绝不发空壳。
	if skipFrontendFlag {
		if os.Getenv("SKIP_FRONTEND") == "1" {
			warnf("SKIP_FRONTEND=1：跳过前端产物校验（请确认内核已 embed 可用的 dist/）")
		} else if err := verifyFrontendArtifacts(root); err != nil {
			fatalf("复用前端产物失败: %v（请先 make build-frontend-force）", err)
		}
	} else if err := buildFrontend(root); err != nil {
		fatalf("前端构建失败: %v", err)
	}

	// 品牌资产（图标母版 / ICO / manifest）：平台脚本按需也会兜底生成，这里统一前置。
	if err := generateAssets(root); err != nil {
		fatalf("生成品牌资产失败: %v", err)
	}

	var failed bool
	switch target {
	case "macos":
		if runtime.GOOS != "darwin" {
			fatalf("构建原生 macOS .app / .dmg 必须在 macOS 宿主机上执行")
		}
		if err := packageMacOS(root, version, archFlag, debugFlag); err != nil {
			fatalf("macOS 打包失败: %v", err)
		}
	case "windows":
		if err := packageWindows(root, version); err != nil {
			fatalf("Windows 打包失败: %v", err)
		}
	case "linux":
		if err := packageLinux(root, version, archFlag); err != nil {
			fatalf("Linux 打包失败: %v", err)
		}
	case "all":
		if runtime.GOOS == "darwin" {
			if err := packageMacOS(root, version, "all", false); err != nil {
				warnf("macOS 打包遇阻: %v", err)
				failed = true
			}
		} else {
			warnf("非 macOS 宿主，跳过 .app/.dmg，仅交叉编译裸二进制")
		}
		if err := packageWindows(root, version); err != nil {
			warnf("Windows 打包遇阻: %v", err)
			failed = true
		}
		if err := packageLinux(root, version, "all"); err != nil {
			warnf("Linux 打包遇阻: %v", err)
			failed = true
		}
		if failed {
			fatalf("部分平台打包失败，已中止：拒绝产出可能不完整的发布包")
		}
	default:
		fatalf("未知目标平台: %s（可选: all | macos | windows | linux）", target)
	}

	ok("打包完成，产物位于 %s/", DistDir)
}

// -----------------------------------------------------------------------------
// 版本与目标归一
// -----------------------------------------------------------------------------

// resolveVersion 取值优先级：命令行 > VERSION 文件 > git 精确 tag > git 最近 tag >
// 0.0.1（与 cmd/buildldflags、Makefile 口径一致，去 v 前缀）。
func resolveVersion(cliVersion string) string {
	if cliVersion != "" {
		return strings.TrimPrefix(strings.TrimSpace(cliVersion), "v")
	}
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

func normalizeTarget(raw string) string {
	t := strings.ToLower(strings.TrimSpace(raw))
	if t != "" {
		return t
	}
	switch runtime.GOOS {
	case "darwin":
		return "macos"
	case "windows":
		return "windows"
	default:
		return "linux"
	}
}

func spaceless(s string) string {
	return strings.NewReplacer(" ", "", "\r", "", "\n", "").Replace(s)
}

func stripV(s string) string {
	return strings.TrimPrefix(strings.TrimSpace(s), "v")
}

// macOSArches 归一 macOS 目标架构列表。
func macOSArches(param string, debug bool) []string {
	if param == "" || param == "all" {
		if debug {
			return []string{runtime.GOARCH}
		}
		return []string{"arm64", "amd64"}
	}
	return strings.Fields(param)
}

// makeLdflags 由 internal/buildinfo 生成版本注入参数（键集合单一真相源）。
func makeLdflags(version string, extra ...string) string {
	return buildinfo.LDFlagsString(version, gitCommit(), time.Now().UTC().Format(time.RFC3339), extra...)
}

func gitCommit() string {
	if out, err := exec.Command("git", "rev-parse", "--short", "HEAD").Output(); err == nil {
		if v := strings.TrimSpace(string(out)); v != "" {
			return v
		}
	}
	return "dev"
}

// -----------------------------------------------------------------------------
// 前端产物
// -----------------------------------------------------------------------------

// verifyPackageJSONVersion 校验打包版本与仓库根 package.json 一致（node 不可用时降级跳过）。
func verifyPackageJSONVersion(root, version string) error {
	lookPath, err := exec.LookPath("node")
	if err != nil {
		warnf("未检测到 node，跳过 package.json 版本一致性校验")
		return nil
	}
	cmd := exec.Command(lookPath, "-e", "process.stdout.write(require('./package.json').version)")
	cmd.Dir = root
	out, err := cmd.Output()
	if err != nil {
		return fmt.Errorf("读取 package.json version 失败：%w", err)
	}
	pkgVer := spaceless(string(out))
	if pkgVer != version {
		return fmt.Errorf("VERSION(%s) 与 package.json version(%s) 不一致：请先统一版本号再打包", version, pkgVer)
	}
	return nil
}

// verifyFrontendArtifacts 校验 embed 输入完整：dist/index.html 非空 + dist/vendor/ 离线资源目录。
func verifyFrontendArtifacts(root string) error {
	indexPath := filepath.Join(root, "dist", "index.html")
	st, err := os.Stat(indexPath)
	if err != nil {
		return fmt.Errorf("前端嵌入产物 %s 不存在", indexPath)
	}
	if st.IsDir() || st.Size() == 0 {
		return fmt.Errorf("前端嵌入产物 %s 不可用（目录或空文件）", indexPath)
	}
	vendorDir := filepath.Join(root, "dist", "vendor")
	if st, err := os.Stat(vendorDir); err != nil || !st.IsDir() {
		return fmt.Errorf("离线资源 %s 缺失（需 npm run build -- --vendor 全量构建）", vendorDir)
	}
	return nil
}

func buildFrontend(root string) error {
	info("重新编译前端静态产物 (npm run build -- --vendor)...")
	cmd := exec.Command("npm", "run", "build", "--", "--vendor")
	cmd.Dir = root
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		return fmt.Errorf("npm run build -- --vendor 失败: %w", err)
	}
	if err := verifyFrontendArtifacts(root); err != nil {
		return err
	}
	ok("前端静态资源已生成")
	return nil
}

// generateAssets 代码化生成品牌资产（图标母版 / ICO / 清单）。
func generateAssets(root string) error {
	cmd := exec.Command("go", "run", "./scripts/gen-assets.go", root)
	cmd.Dir = root
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	return cmd.Run()
}

// -----------------------------------------------------------------------------
// macOS 打包
// -----------------------------------------------------------------------------

func packageMacOS(root, version, archParam string, debug bool) error {
	arches := macOSArches(archParam, debug)
	for _, arch := range arches {
		info("[macOS] 构建 darwin/%s ...", arch)

		outDir := filepath.Join(root, "build", "macos-"+arch)
		if debug {
			outDir = filepath.Join(root, "build", "debug-app")
		}
		_ = os.RemoveAll(outDir)
		_ = os.MkdirAll(outDir, 0o755)

		binPath := filepath.Join(outDir, "motie")
		if err := goBuild(root, "darwin", arch, binPath, makeLdflags(version)); err != nil {
			return fmt.Errorf("编译 darwin/%s 失败: %w", arch, err)
		}

		// 原生窗口启动器（可选）：swiftc 缺失 / 失败时运行期回退 Chromium --app。
		swiftUIDir := filepath.Join(outDir, "swift-ui")
		_ = os.MkdirAll(swiftUIDir, 0o755)
		swiftBin := filepath.Join(swiftUIDir, "motie-shell")
		if err := exec.Command("swiftc", "-O", "-o", swiftBin, filepath.Join(root, "native_macos", "main.swift")).Run(); err != nil {
			warnf("swiftc 编译失败，运行期将回退 Chromium --app 模式 (%s)", arch)
		}

		bundleCmd := exec.Command("bash", "./scripts/macos-app-bundle.sh", binPath, version, "darwin", arch)
		bundleCmd.Dir = root
		bundleCmd.Stderr = os.Stderr
		if isRegularFile(swiftBin) {
			bundleCmd.Env = append(os.Environ(), "SWIFT_UI_BIN="+swiftBin)
			ok("原生窗口启动器就绪 (%s)", arch)
		} else {
			bundleCmd.Env = os.Environ()
		}
		// bundle 脚本末行 stdout 为 .app 路径；解析失败时回退约定位置。
		bundleOut, err := bundleCmd.Output()
		if err != nil {
			return fmt.Errorf("封装 .app 失败: %w（输出: %s）", err, strings.TrimSpace(string(bundleOut)))
		}
		appSrc := filepath.Join(outDir, AppName+".app")
		if lines := strings.Split(strings.TrimSpace(string(bundleOut)), "\n"); len(lines) > 0 {
			if p := strings.TrimSpace(lines[len(lines)-1]); p != "" {
				appSrc = p
			}
		}
		if fi, err := os.Stat(appSrc); err != nil || !fi.IsDir() {
			return fmt.Errorf(".app 产物不存在: %s", appSrc)
		}

		// Developer ID 签名（可选；否则保持 bundle 脚本写入的 ad-hoc）。
		if identity := strings.TrimSpace(os.Getenv("APPLE_SIGN_IDENTITY")); identity != "" {
			info("[macOS] 使用 Developer ID 签名 .app: %s", identity)
			sign := exec.Command("codesign", "--force", "--deep", "--options", "runtime", "--sign", identity, appSrc)
			sign.Stdout = os.Stdout
			sign.Stderr = os.Stderr
			if err := sign.Run(); err != nil {
				return fmt.Errorf("Developer ID 签名失败: %w", err)
			}
		}

		// 产物版本自检：Info.plist 必须与打包版本一致（防漂移闸）。
		plistVer := readPlistVersion(appSrc)
		if plistVer != version {
			return fmt.Errorf("产物版本漂移：%s Info.plist=%q，期望 %q", appSrc, plistVer, version)
		}

		if debug {
			targetApp := filepath.Join(DistDir, AppName+".app")
			_ = os.RemoveAll(targetApp)
			if err := copyDir(appSrc, targetApp); err != nil {
				return err
			}
			_ = exec.Command("codesign", "--force", "--deep", "--options", "runtime", "--sign", "-", targetApp).Run()
			ok("本机调试应用已就绪: %s（可直接 open）", targetApp)
			return nil
		}

		zipName := fmt.Sprintf("%s-%s-macOS-%s.zip", AppName, version, arch)
		zipPath := filepath.Join(DistDir, zipName)
		info("[macOS] 生成 zip: %s", zipName)
		if err := zipDirectory(appSrc, zipPath, AppName+".app"); err != nil {
			return fmt.Errorf("打包 zip 失败: %w", err)
		}

		dmgName := fmt.Sprintf("%s-%s-macOS-%s.dmg", AppName, version, arch)
		dmgPath := filepath.Join(DistDir, dmgName)
		info("[macOS] 生成 DMG: %s", dmgName)
		dmgCmd := exec.Command("bash", "./scripts/macos-dmg.sh", appSrc, dmgPath, AppName)
		dmgCmd.Dir = root
		dmgCmd.Stdout = os.Stdout
		dmgCmd.Stderr = os.Stderr
		if err := dmgCmd.Run(); err != nil {
			warnf("DMG 生成失败（zip 可用）；若在非交互会话中运行属已知系统限制")
		}

		// 公证 + 装订：签名身份与 Apple 公证凭据齐备时执行；否则明确提示未公证。
		if notarizeConfigured() {
			info("[macOS] 提交 Apple 公证并装订: %s", zipName)
			notarizeCmd := exec.Command("bash", "./scripts/macos-notarize.sh", zipPath, appSrc, dmgPath)
			notarizeCmd.Dir = root
			notarizeCmd.Stdout = os.Stdout
			notarizeCmd.Stderr = os.Stderr
			if err := notarizeCmd.Run(); err != nil {
				return fmt.Errorf("Apple 公证失败: %w", err)
			}
		} else {
			warnf("未配置 Apple 公证凭据（APPLE_SIGN_IDENTITY/EMAIL/PASSWORD），产物未经公证")
		}
	}
	return nil
}

// cleanStaleArtifacts 删除产物目录中与本次版本同名的旧文件（命名含 "-<version>-"
// 或以 "-<version>" 结尾），保留其他版本 / 其他平台产物。目录不存在时视为空操作。
func cleanStaleArtifacts(dir, version string) {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return
	}
	for _, e := range entries {
		name := e.Name()
		if strings.Contains(name, "-"+version+"-") || strings.HasSuffix(name, "-"+version) {
			_ = os.RemoveAll(filepath.Join(dir, name))
		}
	}
}

func notarizeConfigured() bool {
	return strings.TrimSpace(os.Getenv("APPLE_SIGN_IDENTITY")) != "" &&
		strings.TrimSpace(os.Getenv("APPLE_NOTARIZE_EMAIL")) != "" &&
		strings.TrimSpace(os.Getenv("APPLE_NOTARIZE_PASSWORD")) != ""
}

// readPlistVersion 读取 .app 的 CFBundleShortVersionString（失败返回空串）。
func readPlistVersion(appSrc string) string {
	out, err := exec.Command("/usr/libexec/PlistBuddy", "-c", "Print :CFBundleShortVersionString",
		filepath.Join(appSrc, "Contents", "Info.plist")).Output()
	if err != nil {
		return ""
	}
	return strings.TrimSpace(string(out))
}

// -----------------------------------------------------------------------------
// Windows 打包
// -----------------------------------------------------------------------------

func packageWindows(root, version string) error {
	const arch = "amd64"
	info("[Windows] 生成 PE 资源（图标 + 清单）...")
	resCmd := exec.Command("bash", "./scripts/gen-windows-resources.sh")
	resCmd.Dir = root
	resCmd.Env = append(os.Environ(), "RSRC_ARCH="+arch)
	resCmd.Stdout = os.Stdout
	resCmd.Stderr = os.Stderr
	if err := resCmd.Run(); err != nil {
		return fmt.Errorf("生成 Windows PE 资源失败: %w", err)
	}
	// syso 仅在构建期间需要；defer 确保任何退出路径都不残留污染工作区。
	sysoPath := filepath.Join(root, "motie_windows_"+arch+".syso")
	defer func() { _ = os.Remove(sysoPath) }()

	exeName := fmt.Sprintf("motie-%s-windows-%s.exe", version, arch)
	exePath := filepath.Join(DistDir, exeName)
	info("[Windows] 构建 GOOS=windows/amd64（ldflags -H=windowsgui）...")
	if err := goBuild(root, "windows", arch, exePath, makeLdflags(version, "-H=windowsgui")); err != nil {
		return err
	}
	ok("Windows GUI 程序: %s", exePath)

	portableZip := filepath.Join(DistDir, fmt.Sprintf("motie-%s-windows-%s-portable.zip", version, arch))
	if err := zipSingleFile(exePath, portableZip, "motie.exe"); err != nil {
		warnf("制作便携包失败: %v", err)
	} else {
		ok("便携包: %s", portableZip)
	}

	if _, err := exec.LookPath("makensis"); err == nil {
		setupExe := filepath.Join(DistDir, fmt.Sprintf("motie-%s-windows-%s-setup.exe", version, arch))
		// makensis 的 File / OutFile 相对路径基准不是本进程 CWD（实测相对 EXE_SRC 会报
		// no files found），统一转绝对路径后再传给 -D。
		if abs, err := filepath.Abs(exePath); err == nil {
			exePath = abs
		}
		if abs, err := filepath.Abs(setupExe); err == nil {
			setupExe = abs
		}
		info("[Windows] 编译 NSIS 安装器...")
		nsisArgs := []string{
			"-DVERSION=" + version,
			"-DEXE_SRC=" + exePath,
			"-DOUT_FILE=" + setupExe,
		}
		// 安装器 / 卸载器图标复用 PE 资源同源的品牌 .ico（缺失时 NSIS 用默认图标）。
		if ico, err := filepath.Abs(filepath.Join(root, "build", "app.ico")); err == nil {
			if _, statErr := os.Stat(ico); statErr == nil {
				nsisArgs = append(nsisArgs, "-DICO="+ico)
			}
		}
		// -D 开关必须放在脚本文件之前：放在其后时 makensis 不生效（实测退回 !ifndef 默认值，
		// 导致「Error while loading icon ... can't open file」并中止编译）。
		nsisArgs = append(nsisArgs, "scripts/installer.nsi")
		nsisCmd := exec.Command("makensis", nsisArgs...)
		nsisCmd.Dir = root
		// 接入输出：makensis 的具体报错（缺图标 / 语法 / 编码）必须进日志，
		// 否则 CI 上只剩一行「编译失败」，无法定位。
		nsisCmd.Stdout = os.Stdout
		nsisCmd.Stderr = os.Stderr
		if err := nsisCmd.Run(); err == nil {
			ok("安装器: %s", setupExe)
		} else {
			warnf("NSIS 编译失败，已降级使用便携包分发（详见上方 makensis 输出）")
		}
	} else {
		warnf("未检测到 makensis，已降级使用便携包分发")
	}
	return nil
}

// -----------------------------------------------------------------------------
// Linux 打包
// -----------------------------------------------------------------------------

func packageLinux(root, version, archParam string) error {
	arches := []string{"amd64", "arm64"}
	if archParam != "" && archParam != "all" {
		arches = strings.Fields(archParam)
	}

	info("[Linux] 生成桌面图标...")
	iconCmd := exec.Command("bash", "./scripts/gen-linux-icons.sh")
	iconCmd.Dir = root
	iconCmd.Stdout = os.Stdout
	iconCmd.Stderr = os.Stderr
	if err := iconCmd.Run(); err != nil {
		warnf("生成 Linux 桌面图标遇阻: %v", err)
	}

	for _, arch := range arches {
		info("[Linux] 构建 linux/%s ...", arch)
		binName := fmt.Sprintf("motie-%s-linux-%s", version, arch)
		binPath := filepath.Join(DistDir, binName)
		if err := goBuild(root, "linux", arch, binPath, makeLdflags(version)); err != nil {
			return err
		}
		ok("Linux 二进制: %s", binPath)

		// AppImage 只能在 Linux 本机生成（appimagetool 依赖 Linux 运行环境）。
		if runtime.GOOS == "linux" {
			if err := buildAppImage(root, version, arch, binPath); err != nil {
				warnf("生成 Linux AppImage 遇阻: %v", err)
			}
		}
	}
	return nil
}

// appImageArch 把 Go 架构名映射为 appimagetool 使用的架构标识。
func appImageArch(arch string) string {
	if arch == "arm64" {
		return "aarch64"
	}
	return "x86_64"
}

func buildAppImage(root, version, arch, binPath string) error {
	cmd := exec.Command("bash", "./scripts/build-appimage.sh", version, binPath)
	cmd.Dir = root
	cmd.Env = append(os.Environ(), "APPIMAGE_ARCH="+appImageArch(arch))
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	return cmd.Run()
}

// -----------------------------------------------------------------------------
// Go 构建与归档工具
// -----------------------------------------------------------------------------

func goBuild(root, goos, goarch, outPath, ldflags string) error {
	args := []string{"build", "-ldflags=" + ldflags, "-o", outPath, "."}
	cmd := exec.Command("go", args...)
	cmd.Dir = root
	cmd.Env = append(os.Environ(), "GOOS="+goos, "GOARCH="+goarch, "CGO_ENABLED=0")
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	return cmd.Run()
}

/* isPackNoise 判断归档路径是否为 macOS Finder / Spotlight 生成的噪声条目
 * （tools/build.js 对 dist 侧早已跳过 .DS_Store，这里对齐到打包产物）。 */
func isPackNoise(rel string) bool {
	for _, seg := range strings.Split(filepath.ToSlash(rel), "/") {
		switch {
		case seg == ".DS_Store",
			strings.HasPrefix(seg, "._"), // AppleDouble 伴随文件
			seg == "__MACOSX",            // 其他工具产出的解压残留目录
			seg == ".Spotlight-V100",
			seg == ".Trashes",
			seg == ".fseventsd",
			seg == ".TemporaryItems":
			return true
		}
	}
	return false
}

// zipDirectory 把 srcDir 整体归档为 destZip，条目以 rootPrefix 开头。
// 保留 Unix 权限位；符号链接以链接目标字符串写入（Store），解压后仍为符号链接。
func zipDirectory(srcDir, destZip, rootPrefix string) error {
	outFile, err := os.Create(destZip)
	if err != nil {
		return err
	}
	w := zip.NewWriter(outFile)
	walkErr := filepath.Walk(srcDir, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(srcDir, path)
		if err != nil {
			return err
		}
		if rel == "." {
			return nil
		}
		/* 跳过 Finder / Spotlight 噪声：本机打开过 .app 再打包会把 .DS_Store 等
		 * 封进（已签名的）产物；tools/build.js 对 dist 侧早有此约定，这里对齐。 */
		if isPackNoise(rel) {
			return nil
		}
		zipPath := filepath.ToSlash(filepath.Join(rootPrefix, rel))

		header, err := zip.FileInfoHeader(info)
		if err != nil {
			return err
		}
		header.Name = zipPath
		header.SetMode(info.Mode())

		if info.IsDir() {
			header.Name += "/"
			_, err = w.CreateHeader(header)
			return err
		}

		// 符号链接：内容写链接目标（相对 / 绝对由 os.Readlink 原样给出）。
		if info.Mode()&os.ModeSymlink != 0 {
			linkTarget, err := os.Readlink(path)
			if err != nil {
				return err
			}
			writer, err := w.CreateHeader(header)
			if err != nil {
				return err
			}
			_, err = writer.Write([]byte(linkTarget))
			return err
		}

		writer, err := w.CreateHeader(header)
		if err != nil {
			return err
		}
		file, err := os.Open(path)
		if err != nil {
			return err
		}
		// 显式关闭：Walk 期间 defer 会把所有打开的文件句柄累积到遍历结束，大目录可能耗尽 fd。
		_, copyErr := io.Copy(writer, file)
		closeErr := file.Close()
		if copyErr != nil {
			return copyErr
		}
		return closeErr
	})
	if walkErr != nil {
		_ = w.Close()
		_ = outFile.Close()
		return walkErr
	}
	if err := w.Close(); err != nil {
		_ = outFile.Close()
		return err
	}
	return outFile.Close()
}

// zipSingleFile 把单个文件归档为 destZip（条目名 nameInZip）。
func zipSingleFile(srcFile, destZip, nameInZip string) error {
	outFile, err := os.Create(destZip)
	if err != nil {
		return err
	}
	w := zip.NewWriter(outFile)

	info, err := os.Stat(srcFile)
	if err != nil {
		_ = w.Close()
		_ = outFile.Close()
		return err
	}
	header, err := zip.FileInfoHeader(info)
	if err != nil {
		_ = w.Close()
		_ = outFile.Close()
		return err
	}
	header.Name = nameInZip
	header.SetMode(info.Mode())

	writer, err := w.CreateHeader(header)
	if err != nil {
		_ = w.Close()
		_ = outFile.Close()
		return err
	}
	file, err := os.Open(srcFile)
	if err != nil {
		_ = w.Close()
		_ = outFile.Close()
		return err
	}
	defer file.Close()
	if _, err := io.Copy(writer, file); err != nil {
		_ = w.Close()
		_ = outFile.Close()
		return err
	}
	if err := w.Close(); err != nil {
		_ = outFile.Close()
		return err
	}
	return outFile.Close()
}

func copyDir(src, dst string) error {
	return filepath.Walk(src, func(path string, info os.FileInfo, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}
		target := filepath.Join(dst, rel)
		if info.IsDir() {
			return os.MkdirAll(target, info.Mode())
		}
		if info.Mode()&os.ModeSymlink != 0 {
			linkTarget, err := os.Readlink(path)
			if err != nil {
				return err
			}
			return os.Symlink(linkTarget, target)
		}
		in, err := os.Open(path)
		if err != nil {
			return err
		}
		defer in.Close()
		out, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, info.Mode())
		if err != nil {
			return err
		}
		defer out.Close()
		_, err = io.Copy(out, in)
		return err
	})
}

func isRegularFile(path string) bool {
	st, err := os.Stat(path)
	return err == nil && st.Mode().IsRegular()
}

// -----------------------------------------------------------------------------
// 日志
// -----------------------------------------------------------------------------

func info(format string, a ...interface{}) {
	fmt.Printf("\033[0;34m[INFO]\033[0m "+format+"\n", a...)
}

func ok(format string, a ...interface{}) {
	fmt.Printf("\033[0;32m[OK]\033[0m "+format+"\n", a...)
}

func warnf(format string, a ...interface{}) {
	fmt.Printf("\033[0;33m[WARN]\033[0m "+format+"\n", a...)
}

func fatalf(format string, a ...interface{}) {
	fmt.Printf("\033[0;31m[ERROR]\033[0m "+format+"\n", a...)
	os.Exit(1)
}
