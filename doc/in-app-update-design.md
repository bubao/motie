# 应用内更新设计（检查 → 下载 → 校验 → 热替换 → 重启）

状态：已实现（2026-12-02 随 `23e530a` 落地检查扩展 / install / restart；
`internal/api/update*.go` + `restart_spawn_*.go`、`web/src/ipc/client.ts`
与 `UpdateGroup.jsx` 全链路上线，单测覆盖见 §7。发版前手工端到端
（httptest 假 Release → install → restart，macOS 覆盖 / 重签 / 去 quarantine
真机核对）待 v0.0.7 发布时执行，见 §8 第 6 条）
参考先例：`hpic`（internal/api/version.go、updater.go、restart.go；前端 UpdateModal）、
`slidev-studio`（internal/version/update.go 的检查/缓存口径）

## 1. 背景与决策变更

`doc/desktop-architecture.md` §12（2026-11-27）曾定论：更新只做「检查 + 提示下载地址」，
不做应用内下载/安装，理由是缺乏签名/公证/appcast 基础设施。

2026-12-01 决策变更：**在维持无 Sparkle、不引入 Apple Developer ID 的前提下**，采纳
hpic 已验证的自研路线——「HTTPS 下载 + checksums 校验 + 原子替换 + 重启」。
理由：

- 用户实际痛点是「每次更新都要到浏览器找链接、手动拖安装」（v0.0.3 → v0.0.5 期间
  连版本都没感知到）。
- hpic 已在同仓库群（同作者、同分发形态、ad-hoc 签名）稳定运行该模式，风险可控。
- macOS 侧不追求「无人值守静默升级」，仍保留用户点击确认；替换后重签 ad-hoc，
  与现有分发口径一致。

**不变更的部分**：不接 Sparkle（无证书/公证通道）、不自研 appcast、Win/Linux 与
macOS 同一套「下载归档包 + 就地替换」逻辑，不维护服务器端。

## 2. 现状

| 位置 | 现状 |
| :--- | :--- |
| internal/api/update.go | `UpdateInfo{current,latest,url,published_at,newer}`；只解析 tag_name/html_url；10min 成功缓存 + 5min 负缓存 |
| internal/api/api.go:187 | `GET /api/update/latest` |
| web/src/ipc/client.ts:25,633 | `checkUpdate()` 镜像类型 |
| web/src/UpdateGroup.jsx `UpdateGroup` | 「检查更新 / 前往下载（a[href=GitHub Release HTMLURL]）」 |
| 发布产物 | macOS：`Motie-<v>-macOS-<arch>.zip`（整包 .app）+ `.dmg` + `checksums-macos.txt`；Windows：`motie-<v>-windows-amd64-portable.zip` / `-setup.exe` + `checksums-windows.txt`；Linux：goreleaser `motie_<v>_Linux_<arch>.tar.gz` / `.deb` / `.rpm` + `checksums.txt` |

缺口：无 assets 解析、无下载/替换代码、无重启机制、无 checksums 校验（hpic 同样没做，
本设计补上）。

## 3. 目标与非目标

目标：设置页内完成「检查 → 显示新版 → 下载（校验）→ 替换 → 重启生效」全链路；
macOS / Windows / Linux 行为对齐；替换失败可回退（旧文件保留至成功替换）。

非目标：静默后台自动更新（必须用户点击）、差量/断点续传、签名体系（Developer ID /
公证 / EdDSA）、服务端（appcast/更新 API）。

## 4. 方案设计

### 4.1 检查（扩展现有 Updater）

`GET /api/update/latest` 响应扩展为：

```jsonc
{
  "current": "0.0.5", "latest": "0.0.6", "newer": true,
  "url": "https://github.com/bubao/motie/releases/tag/v0.0.6",
  "published_at": "...", "notes": "…release body…",
  "assets": {
    "binaryUrl":  "…/Motie-0.0.6-macOS-arm64.zip",     // 可热替换归档（见 §4.2 匹配表）
    "manualUrl":  "…/Motie-0.0.6-macOS-arm64.dmg",     // 手动安装包（binaryUrl 缺失时的回退引导）
    "checksumUrl":"…/checksums-macos.txt"
  }
}
```

实现要点：

- `releases/latest` 响应解析 `assets[].{name,browser_download_url}`，按
  `runtime.GOOS/GOARCH` 匹配（纯函数 `matchUpdateAssets(assets, goos, goarch)`，可单测）。
- 匹配表（名字以实际发布为准，匹配用「平台 + 架构 + 用途」规则而非精确名）：

  | 平台 | binaryUrl（热替换） | manualUrl（仅引导） |
  | :--- | :--- | :--- |
  | darwin | `Motie-<v>-macOS-<arm64\|amd64>.zip`（整包 .app） | `*.dmg` |
  | windows | `motie-<v>-windows-amd64-portable.zip` | `*-setup.exe` |
  | linux | `motie_<v>_Linux_<x86_64\|arm64>.tar.gz` | `*.deb` / `*.rpm` |

- `assets.binaryUrl` 为空（未匹配到）时仅返回 manualUrl，UI 回退「前往下载」旧行为。
- `notes` 取 release `body`（纯文本，前端原样换行展示，不引 markdown 依赖）。

### 4.2 安装（新增）

`POST /api/update/install`，请求 `{ "version": "0.0.6" }`：

1. 复用 Updater 的资产解析拿到 `binaryUrl` / `checksumUrl`（防止前端伪造任意 URL；
   版本必须等于 `info.latest`）。
2. 下载（超时 60s，内存上限 200MB，`io.LimitReader` 硬截断，防 zip 炸弹）。
3. 按 `checksumUrl` 拉取校验清单（<1MB），对下载体做 sha256 比对；失败 → 删除并返回
   错误「校验和不匹配，已中止」。任一环节失败都不得触碰磁盘上的现有文件。
4. 解档提取（沿用 hpic updater.go 的边界：条目声明体积预检 + 实际解压截断 + 可执行
   文件 magic header 校验）：
   - darwin zip → 得到 `Motie.app/` 整包；
   - windows zip → 得到 `motie.exe`；
   - linux tar.gz → 得到 `motie`。
5. 替换（原子、可回退）：
   - **定位**：以 `os.Executable()` 为准（EvalSymlinks 去符号链接）。darwin 要求
     `<bundle>/Contents/MacOS/motie` 形态（上溯三级得 bundle 根），否则视为「非标准
     安装」→ 拒绝热替换，返回 manualUrl 让用户手动安装。
   - **darwin**：整包替换——先把旧 `Motie.app` 移到同目录临时名（备份），再把新包
     从解档临时目录 `mv` 到位；成功后删除备份，失败则回滚移回。到位后
     `xattr -dr com.apple.quarantine`（如可用）+ `codesign --force --deep --sign -`
     （ad-hoc 重签，保持与现有分发一致；失败仅告警不阻断）。
   - **linux**：新二进制写入同目录隐藏临时文件 → `rename` 覆盖（Unix inode 语义，
     运行中进程不受影响）。
   - **windows**：运行中 exe 被锁 → 写 sidecar `.motie_update_pending`（新二进制），
     返回 `need_restart`，由重启 helper 在进程退出后覆盖。
6. 响应 `{ "need_restart": true, "installed_version": "0.0.6" }`。

### 4.3 重启（新增）

`POST /api/update/restart`：

1. 内核生成一次性 helper 脚本（运行时写 `os.TempDir()`，参考 hpic restart.go）：
   shell（darwin/linux）/ bat（windows），内容 = 轮询等待旧 PID 退出（上限 30s，超时强杀）→
   平台收尾 → 重开：
   - darwin：`pkill -f Contents/MacOS/motie-shell`（关闭仍显示旧页面的原生壳）→ `open -n <app>`；
   - windows：`move /y sidecar 目标 exe` → `start "" exe`；
   - linux：`nohup <bin> &`。
2. helper 以 detached 方式后台启动（Setsid，独立于内核进程组），随后内核
   **复用统一收尾路径**（触发注入的 `onShutdown` 回调 = 取消主 Context，
   经 `serve.Run` 关服务、`App.Close` 幂等收尾）退出——不引入新的退出通道；
3. Win/Linux 的浏览器 `--app` 窗口由前端在收到重启响应后 `window.close()`
   自行关闭（脚本打开的 app 窗口允许自关；无需也不应误伤用户其他浏览器窗口）。

幂等与安全：sidecar 仅存于可写目录；重复调用 restart 不产生副作用累积。

### 4.4 壳配合：不需要改动（实现期修正）

初稿曾计划给 `native_macos/main.swift` 的 JS 桥加 `quit` action 由内核收壳。
实现期评估后放弃：**内核无法直接向 WKWebView 发消息**，且常驻壳会由 4.3 的
helper 脚本精确清理（`pkill motie-shell`），前端侧页面用 `window.close()` 自关。
不动 Swift 壳即少一处回归面（该壳刚经历 over-release 修复，见 §6 验收 6）。

### 4.5 前端（web/src）

- `ipc/client.ts`：`UpdateInfo` 镜像扩展 `assets`；新增 `installUpdate(version)`、
  `restartUpdate()`。
- `web/src/UpdateGroup.jsx`：
  - 有新版且 `assets.binaryUrl` → 主按钮「下载并安装」，点击后转圈（文案「正在下载…」），
    成功后出现「立即重启」按钮（附 5 秒倒计时自动重启，hpic 同款）；
  - 无 `binaryUrl` → 保持现「前往下载」；
  - 新增 Release Notes 折叠区（纯文本）。
- 顶栏常驻更新角标：一期不做，列为后续可选（保持左栏改动最小）。

## 5. 发布链改动

- 无需新增 macOS 产物：`Motie-<v>-macOS-<arch>.zip` 直接作为 binaryUrl。
- Windows/Linux 沿用现有 portable zip / tar.gz。
- release header 文案更新：删除「应用内检查更新仅提示新版」，改为说明应用内可下载安装。
- `cmd/packager`、`.goreleaser.yaml` 无需改结构；如后续加 darwin tar.gz 仅为命名统一，
  非必需。

## 6. 风险与回退

| 风险 | 处置 |
| :--- | :--- |
| 无签名体系，无法验证发布者身份 | HTTPS（GitHub）+ sha256 checksums 校验；UI 明示「安装包来自 GitHub Release」 |
| macOS 首次打开被 Gatekeeper 拦 | 替换后去 quarantine + ad-hoc 重签；文档说明「仍属未公证分发」 |
| 替换过程中断电/崩溃 | 先备份旧文件、成功后才删；失败自动回滚 |
| 内核正在被壳加载页面时使用 | 替换的是磁盘文件；Unix 下运行中进程用旧 inode，重启流程保证版本一致 |
| Windows 运行中无法覆盖 | sidecar + 重启 helper，与 hpic 一致 |

## 7. 验收

- 单测：`go test -race ./...`
  - 资产匹配（三平台 × 命中/缺 manual/全缺）；checksums 解析与比对（命中/不匹配/文件缺失）。
  - 归档提取边界（体积上限、magic header、zip/tar.gz 两种）。
  - 替换回滚路径（备份→失败→回滚）以临时目录 fixture 验证。
- 前端：`cd web && npm test`（UpdateGroup 交互断言：binaryUrl 有无两种分支、安装失败提示）。
- 契约：`make check-contract`（UpdateInfo DTO 漂移）。
- 手工端到端（发版前）：构造本地假 Release（httptest server + 真实 zip 产物）跑
  install→restart；真机验证 macOS 覆盖 / 重签 / 去 quarantine / 重开后版本号正确。

## 8. 实施分期

1. 后端：Updater 扩展（assets/notes）+ 纯函数单测。
2. 后端：install（下载/校验/解档/替换）+ 单测；restart + helper。
3. 壳：quit 桥（darwin；win/linux 按需）。
4. 前端：类型 + UpdateGroup 交互 + 测试。
5. 文档与发布文案同步（§12、CHANGELOG、release header）。
6. 手工端到端 + 重新打包验证（顺带解决 v0.0.3 旧壳的退出崩溃与示例卡样式问题）。
