# 决策与推进记录（decision log）

`desktop-architecture.md` 的配套时间线：收纳**已被取代的决策**、**评估过但未采纳的方案**、
以及各阶段本机实测的验证口径。架构现状一律以 `desktop-architecture.md` 为准，两者冲突时以后者为准；
发布记录以 `CHANGELOG.md` 为准。

## 自动更新：是否引入下载

- **2026-11-27 评估结论：维持只检查 + 提示下载地址**。理由是 Sparkle 需 HTTPS appcast（ATS）、
  Developer ID 签名与公证、EdDSA 私钥离线保管（sparkle-project.org「Basic Setup」§3），
  而本项目无 appcast / 更新服务器。
- **2026-12-01 决策变更**：采纳 hpic 已验证的自研路线（HTTPS 下载 + checksums 校验 + 原子替换 +
  重启，复用现有 GitHub Release 归档产物），不引入 Sparkle / 证书体系；macOS 整包 zip 热替换 +
  ad-hoc 重签，Windows portable zip + sidecar，Linux tar.gz 直接替换。
  完整方案、接口、平台矩阵与风险处置见 `doc/desktop-architecture.md` §12。

## changelog 展示向 slidev 对齐

- 新增 `internal/changelog`：内容优先读盘 `CHANGELOG.md`、回退 `main.go` 中 `//go:embed`
  注入的内嵌副本；渲染跳过主标题与 `---`，`##` 版本标题青色加粗 / `###` 分类黄色 /
  `-` 条目绿色，`[Unreleased]` 草稿段自动裁掉不展示。
- `main.run()` 前置分发 `motie changelog` / `motie history` 子命令（不启动服务）。
- 原 hpic 式生成器 `scripts/generate-changelog.sh` 与 `make changelog` 目标已按用户要求移除；
  `.goreleaser.yaml` changelog filters 补 `^refactor:`。
- 维护方式：手工更新 `CHANGELOG.md` 的 `[Unreleased]` 草稿段，发版时转正式章节。
- 实测（2026-11-29）：`go run . changelog` 输出仅含 v0.0.1 正式段（草稿不展示），
  仓库外目录运行走内嵌兜底正常，两个子命令退出码均为 0。

## 版本体系与打包链向 slidev / hpic 对齐

- 版本真源：仓库根 `VERSION` 为手写 SSOT；`ResolveVersion` 多级回退
  （ldflags → 内嵌 VERSION → 本地文件 → build info → git describe → 0.0.1），输出无 v 前缀。
- 版本注入键集合由 `internal/buildinfo.XKeys` 单一真相源定义（`main.*` +
  `motie/internal/version.*` 成对同值），经 `cmd/buildldflags` 统一生成 LDFLAGS，
  Makefile / `cmd/packager` / `.goreleaser.yaml` 共用；由 buildinfo parity 测试盯住键集合。
  期间修复过 goreleaser 漏注入 `main.GitCommit` / `main.BuildDate`、`package.sh` 同类漏项
  造成打包产物 commit/date 为 dev/unknown 的缺陷。
- `version_test.go` 守护 `package.json` / `VERSION` / 解析链一致；packager 打包前硬校验
  `VERSION` == `package.json.version`（不一致即中止，对齐 hpic release 流程）。
- `scripts/release.sh`（`make release`）发版向导：测试预检 → 版本推导 → VERSION/package.json
  同步 → Release Notes（优先提取 `CHANGELOG.md` 对应章节，缺失时按 Conventional Commits
  从 git log 生成预览）；向导内 git 动作默认 dry-run 仅打印命令，`--commit` 才写盘并提交 /
  打 Tag / 推送（遵守「未经授权不 commit」约定）。
- `cmd/packager` Go 编排器（原主干 `scripts/package.sh` 现为兼容薄封装）：target/arch/version/
  debug/skip-frontend flag、纯 Go zip 含 symlink 支持、syso defer 清理、按版本号清理旧产物
  （分平台入口分别执行不互删）、Info.plist 版本自检、缺前端产物硬失败 / `SKIP_FRONTEND=1`
  显式放行。
- Makefile：新增 `check-env`（Go >= 1.27 与 go.mod 对齐 + Node / npm 检测，前置
  `build`/`run`/`dist`/`app-*`/`goreleaser*`）；`build-frontend-force`（清空 dist/lite 全新
  全量编译）作为 `package` / `app-*` 前置；`clean` 补 `.goreleaser-dist`；`package.sh`
  macOS 产物自检 `Info.plist == VERSION`（打包链防漂移最后一道闸）。
- **未采纳**：hpic / slidev 的 `web/index.html` 文件依赖式增量前端构建（源未变跳过 npm build）
  ——vendor 校验与双产物链路踩坑面大于收益，列为可选后续。
- 配套脚本：`scripts/macos-notarize.sh`（签名自检 → notarytool submit --wait → stapler staple，
  凭据齐备才执行、失败中止）；`scripts/build-appimage.sh`（Linux 宿主 AppImage，
  appimagetool 自动缓存下载，失败仅降级）。
- 本机实测（2026-11-28 / 11-29）：Linux amd64/arm64 静态 ELF + hicolor 9 尺寸图标生成成功；
  Windows PE32+ GUI exe（rsrc 为纯 Go 工具链注入图标 / 清单，**无需 mingw**）+ 便携 zip 成功；
  macOS 双架构 Motie.app zip 成功（arm64 校验：内核 + swift 壳均 arm64、ad-hoc 签名有效、
  版本 0.0.1、`MOTIE_NO_WINDOW=1` 冒烟 root/config/lite 全 200）；DMG 由升级后的
  `scripts/macos-dmg.sh` 生成（Swift 生成宣纸风 Retina 背景 → dmgbuild 优先注入 .DS_Store →
  AppleScript Finder 布局回退 + UDZO 三次重试）；NSIS 安装器 makensis v3.13 在本机对该脚本
  Abort trap（std::bad_alloc），降级便携包；非交互会话下 hdiutil 仍可能被系统拒绝（TCC 限制），
  需终端交互会话重试。AppImage / 公证需 Linux 宿主与 Apple 凭据，未实机验证。

## 构建链契约闸（2026-12-03）

- 修复打包链「契约闸失效 + 顺序倒置」：`package-contract` 原为 `generate check-contract`
  （check 在读回刚写的内容，恒通过），且 `app-*` 中 `build-frontend-force`（vite 内嵌
  `web/src/generated/*`）先于 `generate`——改了 Go `DefaultConfig` 未先 generate 就打包会
  静默产出旧 samples.json 的分发包。现改为 `check-contract generate`，并把 `generate`
  前置进 `build-frontend`。
- 实测（探测值法）：改 `DefaultConfig().Theme` 后 `make check-contract` exit=2、
  `package-contract` 中止且未刷新 samples.json；`generate && npm run build -- --vendor`
  后 dist 命中探测值；还原后闸通过。

## 契约镜像与真源收口（2026-12-03）

- MockTransport 失败分支对齐 Go：favorite `id<=0` → 400 `id is required`；fonts rename/tags
  空 id → 400 `invalid json`、不存在 → 404 `字体不存在`；presets rename 先校新名 → 400
  `预设名称无效`；pdf/build 补 filename / 宽高 / 页数 / JPEG 魔数五类校验。新增
  `test/fixtures/error-paths.js` 8 条对照用例，真实内核 e2e 验证 realE2E 子集。
- 移除死字段 `ResourceMode`（Go 侧无消费者、三处语义不一致）：只保留前端 ConfigSchema /
  DEFAULTS / localStorage，不入 `PREFS_KEYS`。
- 端口真源收口：`cmd/typegen` 输出 `web/src/generated/meta.json`
  （appName / defaultPort / bindAddr），vite dev 代理与前端 `DEFAULT_BACKEND_PORT` /
  `BACKEND_APP_NAME` 改读该文件，删除 vite 的正则解析；Swift 壳保留字面量，由
  `internal/config/server_port_parity_test.go` 断言同值。
- CSS 双轨打印规则去耦：`css/main.css` 的 `@media print` 中 `html[data-theme]` 变量覆盖原先与暗色定义
  **同特异性**（html + 一个属性选择器），仅靠源码顺序取胜（注释误称「特异性更高」）；现全部加
  `!important`，任何主题定义与加载顺序都无法压过打印白底，并修正注释。`web/src/styles.css` 的打印块
  移除重复的 `.no-print`（统一由 main.css 负责），仅保留 `.rp-count`；`main.jsx` 注明两个 CSS 的层次
  与顺序契约。Chrome headless 实测（CDP Emulation.setEmulatedMedia=print）：修复前后 `print/dark`
  均输出亮色变量；对照实验注入「更晚加载、同权重、无 !important」的暗色声明时，修复前会被压过、
  修复后恒为 `#F5F2EA`。`test/contrast.test.mjs` 增加回归断言（打印覆盖块每条声明必须带 !important）。
  边界：lite-src 无 data-theme 暗色变量，不存在同类耦合。
- 状态正确性：`store.js` 的「连续编辑合并」元数据由模块级变量移入 state（reducer 恢复纯粹），
  `flushNow` 与防抖回调合并为共用的 `persistAndMirror`。

## 组件纯逻辑抽取（2026-12-03）

- `Preview.jsx`（823 → 708 行）/ `FontManager.jsx`（589 → 525 行）业务规则泄露在组件内：
  新增 `web/src/core/sheet-geometry.js`（毫米换算、缩放步长、可见页判定、控笔格计数、
  格位查找与下一可编辑格导航）与 `web/src/core/font-rules.js`（标签解析/收集、筛选排序、
  当前来源文案、预览字体栈、导入校验、发布文件名派生），经 `core/index.js` 集中导出；
  组件只保留状态 / DOM / 事件绑定与 online/backend 分支，**UI 结构与交互路径未动**。
- 新增 `test/sheet-geometry.test.jsx`（14 例）与 `test/font-rules.test.jsx`（16 例）：
  守护格位编号与 `ContentModel.replaceHanAt` 的口径一致（english 逐字母、单元重复 src 回溯）、
  可见页几何计入页间距、标签 / 名称上限、排序稳定性、发布名非法字符回退等分支。
- 实测：`npm run test:unit` 全绿（vitest 252 例，含既有 151 组件测试与 lite-parity 717 项）；
  `npm run build -- --vendor` 通过；`smoke` + `real-backend.e2e`（真实 Go 内核下预览 / 字体面板
  渲染、系统字体出现在 UI）通过。lite-src 不含 React 组件逻辑，parity 对照范围不受影响。

### 展示层抽取（同日续做）

- 在不动状态 / 副作用 / online 分支的前提下，把渲染块搬进独立组件：
  `Preview.jsx` 708 → 556 行，页面卡片（缩放层 / 纸张 / 行格 / 落款 / 页码 / PageTools）
  移入 `web/src/SheetPage.jsx`（纯 props 驱动，几何 / 取音 / 笔顺坐标自行从 core 导入）；
  `FontManager.jsx` 的本地字体列表移入 `web/src/LocalFontList.jsx`（交互经回调上抛）。
- 键盘路径收敛：格子 `onKeyDown` 统一走父组件的 `handleCellKeyDown(e, key)` → `findCell`
  反查后再交给 `onCellKeyDown`，鼠标 / 键盘两条路径共用同一套编辑语义。
- 实测：`npm run build -- --vendor`、`npm run test:unit`（252 例）、`smoke`、
  `real-backend.e2e` 全部通过。

## typegen 契约生成硬失败（2026-12-03）

- 遗留问题：`scalarTS` 未映射 `int64`，`FontEntry.size` / `DocumentEntry.id` 在
  `web/src/generated/types.ts` 中退化为 `unknown /* int64 */`（samples.json 对应为 `{}`）；
  且 `typeOrder` 白名单里的名字若在源码中不存在，`genTypesTS` 静默 `continue`，契约会悄悄缺接口。
- 改造：`scalarTS` 补 `int64 → number`；`genTypesTS` 返回错误——白名单缺项即报
  「白名单与 Go 结构已漂移」，并在生成结果中扫描 `unknown` 退化标记，出现即报未映射类型。
  `cmd/typegen -check` 因此同时覆盖这两类漂移。
- 单测：`TestGeneratedTypesTSContract` 断言 `size/id: number`；新增 `TestGenTypesTSHardFails`
  覆盖两条硬失败路径（临时注入白名单缺项 / 抽掉标量映射）。
- 实测：`go vet` / `go test ./...` 全绿；`make check-contract`、`npm run test:unit`、
  `npm run build -- --vendor`、`smoke` 均通过；另以临时改源码方式实证两条报错文案后还原。

## embed 空壳启动兜底（2026-12-03）

- 现象：裸 `go build` / `go run .` 时 `dist/` 只有 `.gitkeep`，`//go:embed all:dist` 编译通过，
  服务正常启动但所有页面静默 404（`serveStatic` 回退 index.html 失败），易误判为内核 / 端口问题。
- 处理：`main.run()` 在装配前调 `checkEmbeddedAssets(sub)`，校验 `index.html` 与
  `lite/index.html`，缺失即返回带修复命令的错误（先运行 make build-frontend）；
  `main_test.go` 以 fstest.MapFS 覆盖空壳 / 缺 lite / 完整三态。
- 实测：`go test ./...` 全绿；构建后以 `MOTIE_NO_WINDOW=1` 真机启动，`/` 返回 200。

## CI / Release 质量闸合并（2026-12-03）

- `ci.yml` 的 `gate` 与 `release.yml` 的 `test` job 原先各维护一份相同步骤（checkout / Go+Node setup /
  gofmt / vet / 契约校验 / race / gen-assets / Chrome / npm ci+vendor+build+test），口径已出现漂移
  （如契约校验一处直接跑 typegen、一处走 `make check-contract`）。
- 现抽出可复用 workflow `.github/workflows/quality-gate.yml`（`on: workflow_call`）：两处只声明
  `uses` 与少量输入；release 经 `ref` + `tag-name` 保留 tag 检出与「版本源同值」硬闸，
  并在调用 job 上把权限收窄回 `contents: read`。改命令只需改 gate 一处。
- 本地按 gate 顺序复现全序列（gofmt → vet → check-contract → `go test -race` → gen-assets →
  vendor → build --vendor → npm test 含 Chrome e2e）通过；期间 gate 的 gofmt 检查拦下了
  P1-2 / P2-1 改动后未格式化的三个 Go 文件（`cmd/typegen/main.go`、`internal/config/config.go`、
  `internal/domain/domain.go`），已 `gofmt -w` 修复并回归测试。GitHub Actions 实跑未验证。

## 示例预览文字「撑出来」复盘：旧内嵌副本 + 列表横向余量（2026-12-03）

- 用户反馈 `.rp-sample-text` 仍撑出卡片。真 WebKit 取证（`dist-desktop/Motie.app` 壳 +
  逐宽度 iframe 探针，8 个视口）显示**当前构建不溢出**；对比发现 `/Applications/Motie.app`
  虽同为 v0.0.5，其内嵌 `dist/index.html` 仍是修复前 CSS（`.rp-sample-text` 无
  `min-width:0/width:100%`，`.rp-sample-main` 无 `width/align-items`）。
- 用同一套探针加载已安装副本（经代理 `/up/`）：1180–720px 各宽度下 8 条样本中 6 条
  文字越出面板，最大 +102px——即用户所见确为旧副本，非新构建回归。
- 结论：修复本身有效，问题在安装副本未更新；需以 `dist-desktop/Motie.app` 覆盖安装
  （待授权），或直接从 dist-desktop 运行。
- 顺带收敛：`.rp-sample-star::after{inset:-3px}` 的命中区外扩使 `.rp-sample-list`
  `scrollWidth = clientWidth + 2`，在经典滚动条平台会诱发多余横向滚动；补
  `overflow-x: hidden`（保留纵向滚动），实测新构建各宽度溢出 0 条、冒烟通过。

## 单实例交接的版本闸（2026-12-03）

- 现象：打包新版打开后仍显示 v0.0.3 与旧样式。根因是单实例交接——旧内核仍在
  39130 运行，新进程检测到后直接把窗口接到旧实例 URL，无任何版本校验。
- 取证：旧实例 `/api/config` 自报 `version:"0.0.3"`，其内嵌页面为修复前 CSS；
  磁盘上的 `/Applications/Motie.app` 已是 0.0.5/修复版，但运行中的进程早于替换启动。
- 处理：`probeInstance`/`FindRunning` 带出实例自报版本（`InstanceInfo`），
  `AlreadyRunningError` 增加 `Version`；`main` 在交接前调 `checkInstanceVersion`，
  两侧版本已知且不一致时拒绝开窗口并提示先退出旧实例（避免静默显示旧界面）。
  任一侧版本未知时放行，保持兼容。
- 实测：以运行中的 0.0.3 实例为目标，新二进制输出「已运行实例版本 v0.0.3 与当前
  v0.0.5 不一致…」并 exit 1；同版本二次启动仍正常交接（exit 0）；
  `go vet` / `go test ./...` 全绿；已重新 `make app` 并启动 dist-desktop 实例，
  `/api/config` 返回 0.0.5、页面含修复后 CSS。

## 前端重设计的验证口径与打印回归复盘（2026-12-07）

- 口径：交付收尾阶段「人工遗留」项不靠目检了事，统一用可复现的工具链代验，
  并把能转成断言的尽量固化进常规测试。手段：headless Chrome（`--remote-debugging-port=0`
  + `DevToolsActivePort` 取动态端口）+ Node 24 全局 WebSocket/fetch 直连 CDP。
- A4 打印曾发现真回归：M8 前端重写丢失 v0.0.6 的 no-print 契约（`.rp-shell` /
  `.rp-skip-link`），实测打印 PDF 混入界面文字、外壳高度把纸张推过 A4 可打印区并溢出第二页
  （`Emulation.setEmulatedMedia({media:'print'})` 测得 .rp-shell flex 高 1571px）。
  修复 = 两处 className 恢复 no-print；不以模拟为准，最终以真实 `Page.printToPDF` 产物复验
  （pdfplumber 按页统计：单页、仅「永」+页码、rects 2290）。
- 首次启动健康：干净 `--user-data-dir`（零 localStorage）采集 exceptionThrown /
  console.error / log.error，file:// 协议边界已知项白名单（探测失败自动落本地模式、
  PWA manifest CORS）；已固化进 `test/smoke.test.mjs`（无 Chrome / 旧运行时则 skip，不伪装通过）。
- 三层防线收口：源码 class 守护（responsive.test.mjs 正则断言 rp-shell/rp-skip-link 带
  no-print）、首启 console 守护（smoke）、运行时打印媒体可见性（a11y e2e 的
  setEmulatedMedia 场景，断言 shell computed display=none 且 #printContent 可见）。
- 顺带清理：两个浏览器 e2e 的临时 profile 目录改为用后即清，不再在 /tmp 累积。

## 内容输入逻辑重设计：混排与 tabs 收敛（2026-12-07）

- 决策：内容框从「先选类型、只能写该类型字符」改为「一个框随便写、逐字识别类型」。
  cell 增加 `kind`（han / text / stroke / control / blank），贯穿 parse → paginate →
  sheet-layout → SheetPage / pdf；渲染、点击编辑与笔顺均按 cell.kind 判定，不再被全局
  Mode 绑死（english / control 因词折行与图案阵列语义保留专用过滤）。
- 依据：用户明确需求是汉字 / 数字 / 字母自由穿插的自定义字帖；number / pinyin 在 mixed
  解析下与 hanzi 等价，没有独立成类型的必要。
- tabs 收敛为 4 个语义入口（混合 / 英文 / 笔画 / 控笔），但 **MODES 枚举保留不删**：
  normalizeModeStates / MODE_ZG / 备份键遍历依赖它，删除会丢旧备份的类型记忆；number /
  pinyin 由「快捷形态」预置与备份 / 分享恢复进入。
- 恢复链路核查：分享 `#s=` 快照（pickModeSnapshot）含 Mode；备份 config 块整体覆盖并
  同步主键 zitie.config。两者对 number / pinyin 均无损，已补回归锁定
  （components.test.jsx 往返用例 + backup.test.jsx 合并用例 + file:// 真机验证）。
- 验收：shared 118 / vitest 311 / lite-parity 717 / npm test 全量绿；CDP 实测混排逐字编辑、
  控笔 / 笔画剪影格不可编辑、以分享链接启动恢复数字模式全通过。

## 文档清理：一次性设计稿下线、需求文档收口（2026-12-07）

- 删除 `doc/in-app-update-design.md`：其中的一期方案已全部落地为代码
  （`/api/update/install` 下载 + checksums + 原子替换、`/api/update/restart`
  detached helper、前端「下载并安装 / 立即重启」），一次性设计稿已完成使命；
  现行口径统一并入 `doc/desktop-architecture.md` §12（含 updater 缓存 / SemVer /
  发布前手工端到端要求），代码与测试注释中的引用同步改指。
- 编号式需求清单 `doc/next-features-todo.md` 此前已删除；本次清理其遗留引用
  （代码 / 测试注释改指 `web-features.md` 功能地图条目），并把 `doc/web-features.md`
  重写为「设计原则 + 渲染核心约束 + 功能地图 A–G + 关键口径 + 数据与存储」，
  不再逐条标注「已实现 / 日期」。
- 中间态跟踪文档按惯例直接删除而非归档；本次清理不涉及任何行为改动，
  `npm test` 全量复跑通过。
