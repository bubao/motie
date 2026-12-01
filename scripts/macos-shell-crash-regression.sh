#!/usr/bin/env bash
# =============================================================================
# macos-shell-crash-regression.sh — macOS 壳「关窗过度释放」回归守护
#
# 背景：NSWindow 默认 isReleasedWhenClosed = true。若壳让窗口真正 close()，
# AppKit 会额外释放一次，而壳又在 windows 数组中另持强引用、稍后再次释放，
# 形成 over-release（线上崩溃报告：EXC_BAD_ACCESS / SIGSEGV，autorelease drain
# 中 objc_release 读野指针 0x20；被释放对象为 NSWindow）。
# 现实现按 slidev 的方式拦截关闭：windowShouldClose -> orderOut + return false。
#
# 本脚本不改动 native_macos/main.swift：仅在临时副本中注入一段自测循环
# （仅 MOTIE_SELFTEST=1 时启用），反复执行「创建窗口 -> performClose」，
# 断言每次关闭后窗口仍存活（未被销毁），并在开启 NSZombie 的情况下运行——
# 一旦出现 over-release，zombie 会立刻把它变成崩溃而非静默内存损坏。
#
# 用法：
#   scripts/macos-shell-crash-regression.sh [轮数] [服务URL]
#
# 依赖：swiftc；本机已有 motie 内核在监听（默认 http://127.0.0.1:39130/）
# 退出码：0 通过；1 失败（崩溃报告新增 / 断言不符 / 超时）
# =============================================================================
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

ROUNDS="${1:-40}"
SERVER_URL="${2:-http://127.0.0.1:39130/}"
WORK_DIR="build/tmp/shell-crash-regression"
SRC="$WORK_DIR/Main.swift"
BIN="$WORK_DIR/shell"
REPORTS_DIR="${HOME}/Library/Logs/DiagnosticReports"

command -v swiftc >/dev/null 2>&1 || { echo "[ERROR] 未找到 swiftc（需 macOS + Xcode Command Line Tools）" >&2; exit 1; }

mkdir -p "$WORK_DIR"

# --- 生成注入自测的临时源码 ---------------------------------------------------
python3 - "$SRC" <<'PY'
import sys
src = open('native_macos/main.swift', encoding='utf-8').read()
anchor = """        makeWindow()
        NSApp.activate(ignoringOtherApps: true)"""
inject = anchor + "\n        runSelfTestIfNeeded()"
assert anchor in src, 'applicationDidFinishLaunching 锚点缺失，请同步更新注入逻辑'
src = src.replace(anchor, inject, 1)

marker = "    /// 点红叉 / ⌘W = 隐藏窗口，而非真正关闭销毁（应用常驻）。"
selftest = '''    // 【自测注入，仅 MOTIE_SELFTEST=1 时生效，不属于发布代码】
    private var stIndex = 0
    private func runSelfTestIfNeeded() {
        guard ProcessInfo.processInfo.environment["MOTIE_SELFTEST"] == "1" else { return }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { [weak self] in self?.stStep() }
    }

    private func stStep() {
        let total = Int(ProcessInfo.processInfo.environment["MOTIE_SELFTEST_ROUNDS"] ?? "40") ?? 40
        if stIndex >= total {
            FileHandle.standardError.write("[selftest] done\\n".data(using: .utf8)!)
            NSApp.terminate(nil)
            return
        }
        let i = stIndex; stIndex += 1
        makeWindow()
        guard let win = windows.last else {
            FileHandle.standardError.write("[selftest] FAIL: makeWindow 未产生窗口\\n".data(using: .utf8)!)
            NSApp.terminate(nil)
            return
        }
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            win.performClose(nil) // 走 windowShouldClose：应拦截为隐藏而非销毁
            let alive = self?.windows.contains(where: { $0 === win }) ?? false
            let visible = win.isVisible
            FileHandle.standardError.write(
                String(format: "[selftest] #%d alive=%@ visible=%@\\n", i, alive ? "true" : "false", visible ? "true" : "false")
                    .data(using: .utf8)!)
            guard alive, !visible else {
                FileHandle.standardError.write("[selftest] FAIL: 窗口被真正关闭（alive=\\(alive) visible=\\(visible)）\\n".data(using: .utf8)!)
                NSApp.terminate(nil)
                return
            }
            self?.stStep()
        }
    }

'''
assert marker in src, 'windowShouldClose 锚点缺失，请同步更新注入逻辑'
src = src.replace(marker, selftest + marker, 1)
open(sys.argv[1], 'w', encoding='utf-8').write(src)
PY

echo "[INFO] 编译自测壳（$ROUNDS 轮）..."
swiftc -O -o "$BIN" "$SRC"

# --- 运行 ---------------------------------------------------------------------
base_reports=$(ls "$REPORTS_DIR"/*.ips 2>/dev/null | wc -l | tr -d ' ')
start_ts=$(date +%s)

MOTIE_SELFTEST=1 MOTIE_SELFTEST_ROUNDS="$ROUNDS" NSZombieEnabled=YES \
  "$BIN" "$SERVER_URL" >"$WORK_DIR/run.log" 2>&1 &
pid=$!

# 等待自然结束（自测完成会 terminate），超时兜底
for _ in $(seq 1 60); do
  kill -0 "$pid" 2>/dev/null || break
  sleep 1
done
if kill -0 "$pid" 2>/dev/null; then
  echo "[ERROR] 自测壳 60s 内未退出，判定失败" >&2
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  exit 1
fi
wait "$pid" 2>/dev/null || true
rc=$?
elapsed=$(( $(date +%s) - start_ts ))

# --- 判定 ---------------------------------------------------------------------
ok_count=$(grep -c '\[selftest\] #.*alive=true visible=false' "$WORK_DIR/run.log" || true)
fail_lines=$(grep -c '\[selftest\] FAIL' "$WORK_DIR/run.log" || true)
overrelease=$(grep -cE '\*\*\* -\[' "$WORK_DIR/run.log" || true)
sleep 2 # 崩溃报告落盘有延迟
new_reports=$(ls "$REPORTS_DIR"/*.ips 2>/dev/null | wc -l | tr -d ' ')
new_count=$(( new_reports - base_reports ))

echo "[INFO] 用时 ${elapsed}s | 成功关闭 $ok_count/$ROUNDS | FAIL 行 $fail_lines | zombie 命中 $overrelease | 新增崩溃报告 $new_count"

if [ "$fail_lines" -ne 0 ]; then
  echo "[ERROR] 关闭语义断言失败（窗口被销毁）" >&2
  grep '\[selftest\] FAIL' "$WORK_DIR/run.log" | head -3 >&2
  exit 1
fi
if [ "$ok_count" -ne "$ROUNDS" ]; then
  echo "[ERROR] 完成轮数不足（$ok_count/$ROUNDS）" >&2
  exit 1
fi
if [ "$overrelease" -ne 0 ] || [ "$new_count" -ne 0 ]; then
  echo "[ERROR] 检测到过度释放 / 新增崩溃报告（zombie 命中 $overrelease，新增报告 $new_count）" >&2
  exit 1
fi
if [ "$rc" -ne 0 ]; then
  echo "[ERROR] 自测壳退出码非 0（$rc）" >&2
  exit 1
fi

echo "[OK] 关窗拦截回归守护通过（$ROUNDS 次关闭均未触发过度释放）"
