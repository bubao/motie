#!/usr/bin/env bash
# =============================================================================
# macos-notarize.sh — 公证（Notarize）+ 装订（Staple）macOS 应用与 DMG
#
# 前置：签名阶段已使用 Developer ID 完成签名（APPLE_SIGN_IDENTITY 已设置）。
# 所需环境变量：
#   APPLE_SIGN_IDENTITY        Developer ID 签名身份（如 "Developer ID Application: X (TEAM)"）
#   APPLE_NOTARIZE_EMAIL       Apple ID（邮箱）
#   APPLE_NOTARIZE_PASSWORD    App 专用密码（非 Apple ID 密码）
#   APPLE_NOTARIZE_TEAM_ID     （可选）团队 ID
#
# 用法（由 cmd/packager 在凭据齐备时自动调用）：
#   scripts/macos-notarize.sh <input.zip> <input.app> [input.dmg]
# =============================================================================
set -euo pipefail

ZIP_FILE="${1:?缺少 .app.zip 路径}"
APP_PATH="${2:?缺少 .app 路径}"
DMG_FILE="${3:-}"

IDENTITY="${APPLE_SIGN_IDENTITY:?请设置 APPLE_SIGN_IDENTITY}"
NOTARY_EMAIL="${APPLE_NOTARIZE_EMAIL:?请设置 APPLE_NOTARIZE_EMAIL}"
NOTARY_PASSWORD="${APPLE_NOTARIZE_PASSWORD:?请设置 APPLE_NOTARIZE_PASSWORD}"
NOTARY_TEAM_ID="${APPLE_NOTARIZE_TEAM_ID:-}"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "[ERROR] 公证仅在 macOS 上可用" >&2
  exit 1
fi
[[ -f "${ZIP_FILE}" ]] || { echo "[ERROR] 未找到 ${ZIP_FILE}" >&2; exit 1; }
[[ -d "${APP_PATH}" ]] || { echo "[ERROR] 未找到 ${APP_PATH}" >&2; exit 1; }

# ---- 1. 签名自检 ----
codesign --verify --deep --strict --verbose=2 "${APP_PATH}"
echo "[macos-notarize] .app 签名校验通过"

# ---- 2. 提交公证（--wait 阻塞等待 Apple 处理完成）----
SUBMIT_ARGS=(xcrun notarytool submit "${ZIP_FILE}" --apple-id "${NOTARY_EMAIL}" --password "${NOTARY_PASSWORD}" --wait --timeout 30m)
if [[ -n "${NOTARY_TEAM_ID}" ]]; then
  SUBMIT_ARGS+=(--team-id "${NOTARY_TEAM_ID}")
fi
echo "[macos-notarize] 提交 Apple 公证（最长等待 30 分钟）..."
"${SUBMIT_ARGS[@]}"

# ---- 3. 装订公证凭证（离线环境也可通过 Gatekeeper 校验）----
echo "[macos-notarize] stapling 公证凭证 ..."
xcrun stapler staple "${APP_PATH}"
if [[ -n "${DMG_FILE}" && -f "${DMG_FILE}" ]]; then
  xcrun stapler staple "${DMG_FILE}"
fi

# ---- 4. 结果自检 ----
spctl --assess --type execute --verbose=2 "${APP_PATH}" || true
echo "[macos-notarize] 公证完成 ✔"
