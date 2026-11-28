#!/usr/bin/env bash
# =============================================================================
# package.sh — 兼容入口（打包主干已迁移至 cmd/packager）
#
# 保留旧调用姿势作为薄封装：参数原样转发给 Go 编排器，行为与
# `go run ./cmd/packager` 完全一致，不再维护第二套打包逻辑。
#
# 用法：
#   scripts/package.sh <macos|windows|linux|all> [version] [arch]
#
# 版本号省略时由 packager 按 VERSION 文件 → git tag → 0.0.1 解析；
# 环境变量（APPLE_SIGN_IDENTITY / APPLE_NOTARIZE_* / SKIP_FRONTEND）透传。
#
# 产物（dist-desktop/）：
#   macOS   Motie-<version>-macOS-<arch>.zip / .dmg（ad-hoc 签名；可经 APPLE_SIGN_IDENTITY 覆盖）
#   Windows motie-<version>-windows-amd64.exe / -portable.zip / -setup.exe（NSIS 可用时）
#   Linux   motie-<version>-linux-<arch>（Linux 宿主另出 .AppImage）
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

TARGET="${1:-all}"
VERSION_ARG="${2:-}"
ARCH_ARG="${3:-}"

case "$TARGET" in
  macos | windows | linux | all) ;;
  *) echo "[ERROR] 未知目标: $TARGET（可选: macos / windows / linux / all）" >&2; exit 1 ;;
esac

args=(go run ./cmd/packager "--target=${TARGET}")
[[ -n "${VERSION_ARG}" ]] && args+=("--version=${VERSION_ARG}")
[[ -n "${ARCH_ARG}" && "${TARGET}" == "macos" ]] && args+=("--arch=${ARCH_ARG}")

exec "${args[@]}"
