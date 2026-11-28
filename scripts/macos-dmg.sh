#!/usr/bin/env bash
# =============================================================================
# macos-dmg.sh — 生成 macOS 拖拽安装 .dmg（参考 slidev/hpic 方案）
#
# 优先：dmgbuild（直接注入标准 .DS_Store + Retina 背景）
# 回退：UDRW 临时镜像 + AppleScript Finder 布局 → UDZO（zlib-9 只读），转换带重试
# 非交互 / 权限受限环境下允许失败退出，由调用方（package.sh）兜底为提示，不阻断 zip。
#
# 参数：
#   $1 - .app 路径
#   $2 - 输出 .dmg 路径
#   $3 - 卷标名（默认 Motie）
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
APP_PATH="$1"
DMG_PATH="$2"
VOLUME_NAME="${3:-Motie}"

if [[ "$(uname -s)" != "Darwin" ]]; then
    echo "[ERROR] DMG 生成仅在 macOS 上可用" >&2
    exit 1
fi
[[ -d "${APP_PATH}" ]] || { echo "[ERROR] 未找到 .app: ${APP_PATH}" >&2; exit 1; }

warn() { printf '[WARN] %s\n' "$*"; }

APP_PATH="$(cd "$(dirname "${APP_PATH}")" && pwd)/$(basename "${APP_PATH}")"
mkdir -p "$(dirname "${DMG_PATH}")"
DMG_DIR="$(cd "$(dirname "${DMG_PATH}")" && pwd)"
DMG_NAME="$(basename "${DMG_PATH}")"
DMG_PATH="${DMG_DIR}/${DMG_NAME}"
APP_BUNDLE_NAME="$(basename "${APP_PATH}")"

echo "[macos-dmg] 准备打包: ${DMG_NAME} (卷标: ${VOLUME_NAME})"

# -----------------------------------------------------------------------------
# 1. 视觉资源：背景图（缺失时用 Swift 生成器衍生）与卷标图标
# -----------------------------------------------------------------------------
BG_PNG="${ROOT}/build/dmg/background.png"
if [[ ! -f "${BG_PNG}" ]] && command -v swift >/dev/null 2>&1 \
    && [[ -f "${ROOT}/scripts/gen-dmg-background.swift" ]]; then
    echo "[macos-dmg] 生成 Retina 背景图 ..."
    mkdir -p "${ROOT}/build/dmg"
    swift "${ROOT}/scripts/gen-dmg-background.swift" "${BG_PNG}" || true
fi

ICNS_PATH="${APP_PATH}/Contents/Resources/AppIcon.icns"
[[ -f "${ICNS_PATH}" || -f "${ROOT}/build/AppIcon.icns" ]] || ICNS_PATH=""
[[ -n "${ICNS_PATH}" && ! -f "${ICNS_PATH}" ]] && ICNS_PATH="${ROOT}/build/AppIcon.icns"

# -----------------------------------------------------------------------------
# 2. 优先：dmgbuild（需 dmgbuild + settings + 背景图齐备）
# -----------------------------------------------------------------------------
resolve_dmgbuild() {
    if command -v dmgbuild >/dev/null 2>&1; then command -v dmgbuild; return 0; fi
    for cand in "${HOME}/.local/bin/dmgbuild" /usr/local/bin/dmgbuild /opt/homebrew/bin/dmgbuild; do
        [[ -x "${cand}" ]] && { echo "${cand}"; return 0; }
    done
    return 1
}

DMGBUILD_BIN="$(resolve_dmgbuild || true)"
if [[ -n "${DMGBUILD_BIN}" && -f "${ROOT}/scripts/dmg-settings.py" && -f "${BG_PNG}" ]]; then
    echo "[macos-dmg] 使用 dmgbuild 注入 .DS_Store 与背景 ..."
    rm -f "${DMG_PATH}"
    if "${DMGBUILD_BIN}" \
        -s "${ROOT}/scripts/dmg-settings.py" \
        -D app_path="${APP_PATH}" \
        -D bg_path="${BG_PNG}" \
        -D icns_path="${ICNS_PATH}" \
        -D volume_name="${VOLUME_NAME}" \
        "${VOLUME_NAME}" \
        "${DMG_PATH}" >/tmp/motie-dmgbuild.log 2>&1; then
        echo "[OK] DMG 已生成: ${DMG_PATH} ($(du -sh "${DMG_PATH}" | awk '{print $1}'))"
        exit 0
    fi
    warn "dmgbuild 失败（多为非交互会话下 hdiutil 被系统拒绝），转入 AppleScript 回退链"
    tail -3 /tmp/motie-dmgbuild.log || true
    rm -f "${DMG_PATH}" /tmp/motie-dmgbuild.log
fi

# -----------------------------------------------------------------------------
# 3. 回退：UDRW 暂存镜像 + AppleScript 布局 + UDZO 转换
# -----------------------------------------------------------------------------
STAGE_DIR="$(mktemp -d)"
TMP_DMG="$(mktemp -u "${TMPDIR:-/tmp}/motie-rw-XXXXXX.dmg")"
cleanup() { rm -rf "${STAGE_DIR}"; rm -f "${TMP_DMG}"; }
trap cleanup EXIT

cp -R "${APP_PATH}" "${STAGE_DIR}/"
ln -s /Applications "${STAGE_DIR}/Applications"
if [[ -f "${BG_PNG}" ]]; then
    mkdir -p "${STAGE_DIR}/.background"
    cp "${BG_PNG}" "${STAGE_DIR}/.background/background.png"
    xattr -c "${STAGE_DIR}/.background/background.png" 2>/dev/null || true
    SetFile -a V "${STAGE_DIR}/.background" 2>/dev/null || true
fi
HAS_CUSTOM_ICON=0
if [[ -n "${ICNS_PATH}" && -f "${ICNS_PATH}" ]]; then
    cp "${ICNS_PATH}" "${STAGE_DIR}/.VolumeIcon.icns"
    SetFile -c icnC "${STAGE_DIR}/.VolumeIcon.icns" 2>/dev/null || true
    HAS_CUSTOM_ICON=1
fi

rm -f "${TMP_DMG}" "${DMG_PATH}"
if ! hdiutil create -srcfolder "${STAGE_DIR}" -volname "${VOLUME_NAME}" \
    -fs HFS+ -format UDRW -ov "${TMP_DMG}" >/dev/null 2>&1; then
    echo "[ERROR] DMG 创建失败：多见于非交互 / 权限受限会话（hdiutil 被系统拒绝）。请在终端交互会话重试，或先用 zip 分发。" >&2
    exit 1
fi

ATTACH_OUT="$(hdiutil attach -readwrite -noautoopen -noverify "${TMP_DMG}")"
MOUNT_DIR="$(printf '%s' "${ATTACH_OUT}" | grep -E '/Volumes/' | sed -E 's|^.*(/Volumes/.*)$|\1|' | head -n 1)"
DEV_NAME="$(printf '%s' "${ATTACH_OUT}" | grep -E '^/dev/' | head -n 1 | awk '{print $1}')"
VOL_DISK_NAME="$(basename "${MOUNT_DIR}")"

detach_device() {
    if [[ -n "${DEV_NAME:-}" ]]; then
        sync
        hdiutil detach "${DEV_NAME}" -quiet 2>/dev/null \
            || (sleep 2 && hdiutil detach "${DEV_NAME}" -force -quiet 2>/dev/null) || true
        DEV_NAME=""
    fi
}

if osascript << EOF
tell application "Finder"
    tell disk "${VOL_DISK_NAME}"
        open
        set current view of container window to icon view
        set toolbar visible of container window to false
        set statusbar visible of container window to false
        set pathbar visible of container window to false
        set the bounds of container window to {200, 150, 860, 550}
        set theViewOptions to the icon view options of container window
        set icon size of theViewOptions to 120
        set arrangement of theViewOptions to not arranged
        try
            set bgFile to POSIX file "${MOUNT_DIR}/.background/background.png" as alias
            set background picture of theViewOptions to bgFile
        on error errMsg
            log "Warning: background picture setting: " & errMsg
        end try
        set position of item "${APP_BUNDLE_NAME}" of container window to {165, 195}
        set position of item "Applications" of container window to {495, 195}
        update without registering applications
        delay 1
        close
    end tell
end tell
EOF
then
    echo "[macos-dmg] Finder 布局已注入"
else
    echo "[macos-dmg] Finder 布局受限（无头环境），按基础布局继续"
fi

if [[ "${HAS_CUSTOM_ICON}" -eq 1 && -n "${ICNS_PATH}" && -f "${ICNS_PATH}" ]]; then
    cp "${ICNS_PATH}" "${MOUNT_DIR}/.VolumeIcon.icns"
    SetFile -c icnC "${MOUNT_DIR}/.VolumeIcon.icns" 2>/dev/null || true
    SetFile -a C "${MOUNT_DIR}" 2>/dev/null || true
fi
sync; sleep 1
detach_device

# UDZO 转换（3 次重试）
DMG_OK=0
for attempt in 1 2 3; do
    if [[ "${attempt}" -gt 1 ]]; then echo "[macos-dmg] 第 ${attempt} 次重试转换 ..."; sleep 2; fi
    if hdiutil convert "${TMP_DMG}" -format UDZO -o "${DMG_PATH}" -quiet; then DMG_OK=1; break; fi
done
[[ "${DMG_OK}" -eq 1 ]] || { echo "[ERROR] UDZO 转换失败" >&2; exit 1; }

echo "[OK] DMG 已生成: ${DMG_PATH} ($(du -sh "${DMG_PATH}" | awk '{print $1}'))"
