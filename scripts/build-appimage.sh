#!/usr/bin/env bash
# =============================================================================
# build-appimage.sh — 构建 Linux AppImage 应用包（由 cmd/packager 在 Linux 宿主调用）
#
# 将 Linux 二进制封装为 AppImage：
#   AppDir/
#     AppRun                # 启动脚本
#     motie                 # 内嵌二进制
#     motie.desktop         # 桌面入口（Exec 指向 AppRun）
#     motie.png             # 图标（取自 hicolor 512x512）
#
# 用法（需 Linux 环境；appimagetool 自动下载到用户缓存）：
#   scripts/build-appimage.sh <version> <binary-path>
#   APPIMAGE_ARCH=x86_64 scripts/build-appimage.sh 0.0.1 dist-desktop/motie-0.0.1-linux-amd64
#
# 可选环境变量：
#   APPIMAGE_ARCH    目标架构标识（默认按 uname -m 推断：x86_64 / aarch64）
#   ICON_OUT_DIR     hicolor 图标目录（默认 build/icons/hicolor）
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

VERSION="${1:?缺少版本号参数}"
BINARY="${2:?缺少 Linux 二进制路径参数}"

if [[ "$(uname -s)" != "Linux" ]]; then
  echo "[ERROR] AppImage 构建需在 Linux 上执行（当前: $(uname -s)）" >&2
  exit 1
fi
[[ -f "${BINARY}" ]] || { echo "[ERROR] 未找到二进制: ${BINARY}" >&2; exit 1; }

# ---- 架构推断 ----
ARCH="${APPIMAGE_ARCH:-}"
if [[ -z "${ARCH}" ]]; then
  case "$(uname -m)" in
    x86_64 | amd64) ARCH="x86_64" ;;
    aarch64 | arm64) ARCH="aarch64" ;;
    *) echo "[ERROR] 无法识别架构: $(uname -m)，请通过 APPIMAGE_ARCH 指定" >&2; exit 1 ;;
  esac
fi

APPIMAGETOOL_VERSION="${APPIMAGETOOL_VERSION:-continuous}"
TMP_DIR="$(mktemp -d)"
trap 'rm -rf "${TMP_DIR}"' EXIT

# ---- 解析或下载 appimagetool（支持系统 PATH 与本地持久缓存）----
APPIMAGETOOL=""
if command -v appimagetool >/dev/null 2>&1; then
  APPIMAGETOOL="$(command -v appimagetool)"
  echo "[appimage] 使用系统已安装的 appimagetool: ${APPIMAGETOOL}"
else
  CACHE_DIR="${XDG_CACHE_HOME:-${HOME}/.cache}/motie"
  CACHED_TOOL="${CACHE_DIR}/appimagetool-${ARCH}-${APPIMAGETOOL_VERSION}.AppImage"
  if [[ -f "${CACHED_TOOL}" && -s "${CACHED_TOOL}" ]]; then
    echo "[appimage] 使用缓存的 appimagetool: ${CACHED_TOOL}"
    APPIMAGETOOL="${CACHED_TOOL}"
  else
    mkdir -p "${CACHE_DIR}"
    echo "[appimage] 下载 appimagetool (${ARCH}) 到缓存 ..."
    curl -fsSL -o "${CACHED_TOOL}" \
      "https://github.com/AppImage/AppImageKit/releases/download/${APPIMAGETOOL_VERSION}/appimagetool-${ARCH}.AppImage"
    chmod +x "${CACHED_TOOL}"
    APPIMAGETOOL="${CACHED_TOOL}"
  fi
fi

# ---- 组装 AppDir ----
APPDIR="${TMP_DIR}/motie-${VERSION}-${ARCH}.AppDir"
mkdir -p "${APPDIR}"
cp "${BINARY}" "${APPDIR}/motie"
chmod +x "${APPDIR}/motie"

cat > "${APPDIR}/AppRun" <<'APPRUN'
#!/bin/sh
HERE="$(dirname "$(readlink -f "$0")")"
exec "${HERE}/motie" "$@"
APPRUN
chmod +x "${APPDIR}/AppRun"

# ---- Desktop Entry（Exec 指向 AppRun）----
DESKTOP_SRC="${ROOT}/packaging/linux/motie.desktop"
[[ -f "${DESKTOP_SRC}" ]] || { echo "[ERROR] 缺少 desktop 文件: ${DESKTOP_SRC}" >&2; exit 1; }
cp "${DESKTOP_SRC}" "${APPDIR}/motie.desktop"
sed -i.bak 's|^Exec=.*|Exec=AppRun %U|' "${APPDIR}/motie.desktop"
rm -f "${APPDIR}/motie.desktop.bak"

# ---- 图标 ----
ICON_SRC="${ICON_OUT_DIR:-build/icons/hicolor}/512x512/apps/motie.png"
if [[ ! -f "${ICON_SRC}" ]]; then
  echo "[appimage] 未找到 512x512 图标，尝试生成 ..."
  ./scripts/gen-linux-icons.sh
fi
[[ -f "${ICON_SRC}" ]] || { echo "[ERROR] 图标生成失败: ${ICON_SRC}" >&2; exit 1; }
cp "${ICON_SRC}" "${APPDIR}/motie.png"

# ---- 生成 AppImage ----
OUTPUT="${ROOT}/dist-desktop/motie-${VERSION}-linux-${ARCH}.AppImage"
mkdir -p "$(dirname "${OUTPUT}")"
rm -f "${OUTPUT}"

echo "[appimage] 运行 appimagetool 生成 ${OUTPUT} ..."
if ! (cd "${TMP_DIR}" && ARCH="${ARCH}" "${APPIMAGETOOL}" "${APPDIR}" "${OUTPUT}"); then
  # 部分环境缺少 FUSE，回退为解包运行模式（无需 FUSE）
  echo "[appimage] 直接运行失败，回退到 --appimage-extract-and-run ..."
  (cd "${TMP_DIR}" && ARCH="${ARCH}" "${APPIMAGETOOL}" --appimage-extract-and-run "${APPDIR}" "${OUTPUT}")
fi

chmod +x "${OUTPUT}"
echo "[appimage] 完成: ${OUTPUT} ($(du -h "${OUTPUT}" | awk '{print $1}'))"
