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

## 更新方案对齐 hpic：macOS 单二进制热替换（2026-12-07）

- 用户明确偏好 hpic 式更新路线。hpic 做法：zip/tar.gz 中只提取核心可执行文件
  （hpic-desktop）原子替换进 .app/Contents/MacOS，保留 Swift 启动器不动，再对 bundle
  做一次 `codesign --force --deep --options runtime --sign -`。
- Motie.app 同形（motie 内核 12MB + motie-shell 壳 117KB），决定 macOS 由「整包 zip
  替换」改为「只换内核二进制 + 保留壳」，替换面更小、回滚只需换回一个文件；资产命名、
  下载/checksums/去 quarantine 逻辑不变。风险为壳-内核契约漂移，靠既有版本闸 +
  契约只增不改 + 真机端到端缓解。
- 体验对齐：启动即查 + 每 10 分钟静默轮询 + 发现新版提醒 + markdown changelog 展示。
- 全部事项（含能力短板 A–D 方案与「明确不做」清单）曾记录在加固跟踪文档中，
  随做随勾、做完删除；该文档已于 2026-12-07 完成后删除，结论以本日志为准。

## 更新体验对齐落地（2026-12-07，承接「体验对齐，能在 app 上更新软件自身」）

- macOS `installDarwin` 改为单二进制热替换：zip 中只提取 `Contents/MacOS/motie`，
  原子替换 + 失败回滚 + 去 quarantine + ad-hoc 重签；删除整包解压路径（`extractAppBundle`）。
  伴生件不动由 `TestInstallerInstallDarwin` 断言（壳 / Info.plist 保持原内容、临时与备份文件清零）。
- 前端新增 `hooks/useAutoUpdateCheck.js`（挂载即查 + 10min 轮询；同版本只提醒一次，
  会话 ref + localStorage 双去重；仅 http 模式生效，本地 mock 不请求）与
  `ui/UpdateNotes.jsx`（markdown 轻渲染：标题 / 列表 / 代码块 / 粗体 / 链接；不用 innerHTML）。
- App.jsx 挂载 hook；UpdateGroup notes 改用结构化渲染。验收：vitest 315 passed（+3 用例）、
  `go test ./...` / `go vet` 通过、`npm test` exit=0。

## 更新链路真机预验（2026-12-07）

- 背景：需真机端到端验证更新链路；采用不发布、不覆盖安装的本地等价路径。
- 方法：`go build -ldflags="$(go run ./cmd/buildldflags -version 0.0.5)"` 造旧内核；复制
  /Applications/Motie.app 为 /tmp/motie-a1/Motie.app、换入 0.0.5 内核并 ad-hoc 重签；
  `launchctl setenv HTTPS_PROXY` 注入代理后 `open -n` 启动；经本机 REST（127.0.0.1:39130，
  与 GUI 按钮同一 handler）触发 `/api/update/latest` 与 `/api/update/install`。
- 结果：latest 命中真实 v0.0.6（arm64 zip + checksums-macos.txt）→ 安装返回 0.0.6，
  内核由 44MB 本地构建体替换为 12MB 发布体、无 `.motie-update-*` / `.old-*` 残留、
  codesign 为 adhoc；重启副本后 `/api/config` version=0.0.6。失败注入（HTTPS_PROXY 指向
  不可达端口）：latest 返回网络错误、install 返回 502、内核 md5 前后一致。测试环境
  与 launchctl 代理变量均已清理。
- 结论：A1 残余仅「正式覆盖 /Applications 后复核 Gatekeeper」；GUI 点击路径未走（REST 等价
  触发同一 handler，前端按钮已有组件用例），坏 checksum 资产注入无法在线上构造（单测已覆盖）。

## CI 冒烟 workflow 草稿（2026-12-07，A2/C3）

- 新增独立 `.github/workflows/native-shell-smoke.yml`：手动 dispatch + release published 触发，
  不复用 quality-gate，避免影响主 CI / Release 链。linux job 覆盖 apt 依赖 → 编壳 → 交叉编
  内核 → MOTIE_NO_WINDOW 无头自检 /api/config → Xvfb 拉起壳复检；windows job 先覆盖
  dotnet publish + 产物校验（起窗交互随 runner 实跑观察）。
- 本地校验：YAML 可解析、触发与 job 结构正确、`uses:` 引用均为仓库既有 action；
  linux `run` 块过 `bash -n`；actionlint 1.7.12（官方 darwin_arm64 二进制，/tmp 用完即删）
  实跑 RC=0。外部前提出处已核实：ubuntu-latest=26.04 镜像预装 file/curl/xvfb/gcc/make
  （runner-images Ubuntu2604-Readme）；libwebkit2gtk-4.1-dev 存在于 resolute main
  （packages.ubuntu.com/resolute）；WebView2 Runtime 随镜像 Edge 附带（runner-images #9538）。
  runner 实跑随发版触发；如首跑报错按日志修正。

## 版本历史功能落地（2026-12-07，D2 收尾 + hpic 对齐）

- 动机：hpic UpdateModal 有 history tab（完整发布记录）；墨帖此前只有 latest + notes。
  用户明确偏好 hpic 式体验，D2 又标注「版本历史后置」，故补齐。
- 后端：`internal/api/update_history.go` 新增 `GET /api/update/history`——GitHub Releases
  列表接口（per_page=30，倒序），过滤 prerelease（与 latest 语义一致），复用 Updater 的
  10min 成功缓存 / 5min 负缓存；无 Release 视为空历史（非错误）。DTO `UpdateHistoryEntry`
  经 cmd/typegen 注册并重新生成 types.ts / samples.json / meta.json（未手写）。
- 前端：client.ts 加 updateHistory()；MockTransport 加 setUpdateHistory 与 GET 分支；
  UpdateGroup 加「版本历史」折叠区（展开才拉取，失败显示后端文案，本地模式不出现），
  样式 rp-update-hist*（嵌套 UpdateNotes 去外框避免双重滚动）。CHANGELOG Unreleased 已记。
- 验收：vitest 319 passed（+4）；go vet/test ./... 全绿（Go +3 用例）；npm test NPM_CODE=0。

## 重启链路与 hpic 逐项对比（2026-12-07，D4）

- 动机：对齐 hpic 更新体验（下载 / 安装 / 历史已对齐）；把 `restart.go`
  与墨帖 `update_restart.go` + `restart_spawn_{unix,windows}.go` 逐项比对，找断裂点。
- 确认并修复的两处：
  1. **命令行参数丢失**。hpic `RestartApp` 取 `os.Args[1:]` 透传给重开实例；墨帖直接丢弃。
     墨帖支持 `--port` / `--bind`（main.go），丢失后重开实例回落到配置默认值——端口漂移、
     监听地址变化（如 `--bind 0.0.0.0` 丢失会退回仅本机）。修复：`restartParams.args`
     携带参数，darwin 走 `open -n -a <bundle> --args ...`、linux 拼到 `nohup` 后、
     windows 拼到 `start ""` 后；引用测试三平台各一条。
  2. **待重启卡片会话内即丢失**。墨帖 `SettingsDialog` 关闭时整体卸载（`if (!open) return null`），
     UpdateGroup 的 pending 状态随之消失；用户取消倒计时重启后关掉设置再打开，只会看到
     「检查更新」按钮，再点一次会重复下载同一版本。hpic 把 pending 放 ref 且 modal 保活
     （组件不卸载，仅渲染 null），所以会话内不丢。修复不改动对话框结构，改为
     `web/src/update/pendingRestart.js` 持久化 localStorage（TTL 2h，与 hpic 同口径）：
     挂载恢复卡片 + 立即重启入口；重启触发即清除；当前版本已等于记录版本（已生效）、
     超 TTL、检查发现更高版本（对账）均自动清除。顺带覆盖跨会话（退出重开）场景。
- 评估后判定**不适用**的差异：hpic `SetExitCleanup`/`runExitCleanup`（注册主进程退出钩子
  清理 UI 子进程）——墨帖壳由内核 `exec.CommandContext(parent, ...)` 持有，内核退出即点名
  终止，且 macOS 重启脚本另有 `pkill motie-shell` 兜底，无孤儿壳问题；hpic 的多路径同步
  （~/.local/bin、~/Applications、/Applications、NSIS 目录）——墨帖是单包分发，只换自身内核；
  hpic 的 `.hpic_update_pending` sidecar 也是会话内内存变量记录路径，其「pending」语义与
  墨帖一致（Windows 运行中锁定 → 重启脚本覆盖），并非更完善。
- 验收：`go test ./...` 全绿（新增参数透传 2 例）；`npm test` CODE=0，vitest 324 passed
  （新增持久化 5 例）；CHANGELOG Unreleased 已记两条。

## 重启链路真机复验 + 临时脚本残留修复（2026-12-07，D4 收尾）

- 动机：参数透传此前仅有单测；发布前用本地副本真机路径复验，并顺便核查重启 helper
  是否还有残留物。方法：复制 /Applications/Motie.app 为 /tmp 副本、换入当前源码
  构建的内核、ad-hoc 重签，`open -n -a <副本> --args '--port' '39131'` 启动后经本机 REST
  触发 `/api/update/restart`（与 GUI「立即重启」同一 handler）。
- 结果：旧内核退出（约 0.8s）→ helper 等待 → `open -n -a bundle --args '--port' '39131'`
  拉起新实例（PID 35442 → 35769），`/api/config` 自报 port=39131、默认端口 39130 无人监听
  ——**参数透传真机生效**；壳被重新拉起（motie-shell 加载同一 URL）。
- 顺带发现真实缺陷：helper 脚本不自删，`/var/folders/.../T/motie-restart-*.sh` 每次重启
  残留一份（hpic restart.go 显式 `rm -f "$0"` 自删）。已修：三平台脚本末尾自删
  （sh `rm -f "$0"`，bat `del "%~f0"`），测试补充断言；复验重启后临时目录无残留。
- 静态核对（无代码改动）：三平台**实际发布资产命名 ↔ matchUpdateAssets 规则**逐条对上了
  （macOS `Motie-<v>-macOS-<arch>.zip`；Windows `-portable.zip` rank0 优先于 goreleaser
  `_Windows_x86_64.zip`；Linux `_Linux_<arch>.tar.gz` + `motie_<v>_checksums.txt`），
  且 macOS bundle `CFBundleExecutable=motie` 与 installDarwin/extractBinary 的
  basename 假设一致，portable zip 内为单个 `motie.exe`。
- 验收：`go test ./...` CODE=0；真机复验含清理（进程已退、/tmp 副本与临时脚本已删）。

## 设置入口回归左侧栏底部（2026-12-07，用户指示）

- 现象：右上角顶栏「设置」触发钮的展开指示（`.rp-menu-trigger::after` 零尺寸 + border 三角）
  在真实 WKWebView 窗口中渲染到文字上方近按钮顶边，视觉上「样式崩了」。
- 取证：repo `dist/`（21:14 构建）经静态服务在真实 motie-shell（WKWebView）复现——截窗口放大后
  三角位于文字上方；同页在 Chrome 下 CDP 量取 trigger `display:inline-block`、text range
  高约 16px，`::after` 为 inline、`vertical-align:baseline`，属按钮内部匿名盒对 inline
  pseudo 的基线对齐差异（WebKit 与 Blink 表现不同）。顶栏源码本身无改动，非旧内嵌副本问题。
- 处置：按用户指示把设置入口移回左侧栏底部（旧版「更多」位置）——SideRail 新增
  `.rp-ui-rail-foot`（`margin-top:auto` 沉底）+ 齿轮「设置」项，点击打开 SettingsDialog；
  顶栏移除 Menu 分支，仅保留品牌 / 文档 / 主题。Menu 组件与 menu.scss 保留（ui-controls 测试
  仍覆盖其行为），外壳暂不接入。
- 同步：`doc/ui-design-spec.md` §1.5/§2/§3；测试改为断言顶栏无设置菜单、侧栏设置入口存在且
  不占分区选中态，a11y e2e 打开方式改为点击 `data-page="settings"`。

## 设置重组：四分区 + 本地模式 chip 可点击（2026-12-07）

- 背景：设置入口移位（见上一条）只是治标。设置对话框原样承载六件不同性质的事——设置
  导入导出 / 接入内核 / 完整备份 / 检查更新 / 资源来源 / 关于，用户找一项要在五组里翻；
  顶栏「本地模式」是只读 chip，看到异常也无法自救（文件行号取证）。
- 处置：
  - `SettingsDialog` body 重排为四个 `section[data-settings-group]`：data（SettingsIO +
    BackupGroup，共同小标题「数据」）→ access（AccessGroup）→ update（UpdateGroup）→
    about（ResourceModeGroup + 版本文案）；新增 `focusGroup` prop，打开时把对应组的
    `.rp-ui-group-title` `scrollIntoView({block:'center'})` 后 `focus()`。flat 组标题在
    `Group.jsx` 加 `tabIndex=-1`（可程序化聚焦、不进 Tab 序；焦点陷阱 FOCUSABLE 选择器
    本就排除 `[tabindex="-1"]`）。
  - `TopBar` 的本地模式 chip 由 `<span>` 改 `<button type="button">`，新增 `onLocalClick`；
    App 增 `settingsFocus` state：chip 点击 = `setSettingsFocus('access') + setSettingsOpen(true)`，
    关闭与侧栏入口均清空定位（避免下次打开停在上次分区）。
  - 术语收尾：删 `App.jsx` 死配置 `SECTION_HEADS.more`（rail SECTIONS 无 more，page 不可达）；
    README「文字与页面细节」→「文字与页面」，纸面字段指向「样式 · 页面与元信息」。
- 同步：`doc/ui-design-spec.md` §2 Group / §3 TopBar + SettingsDialog 骨架；`doc/web-features.md`
  §4 关键口径新增「设置分组」；README 功能特性条目。数据两卡合一见下条。
- 验收：`npx vitest run test/components.test.jsx test/ui-skeleton.test.jsx`（新增四分区顺序 /
  focusGroup 聚焦 / chip 可点三条用例）全绿；a11y e2e 与 tab-order e2e 复跑；完整 `npm test`。

## 数据迁移两卡合一：设置「数据」组（2026-12-07）

- 背景：设置重组后数据区仍有两张卡——「设置」（配置 JSON）与「数据备份」（完整备份），
  用户分不清两个导出该点哪个（「导入导出」一词四义）；合并为一张卡、文案上
  明确区分「配置 JSON / 完整备份 / 预设导出」。
- 处置：
  - 新建 `web/src/DataGroup.jsx`：`<Group title="数据" variant="flat">` 内收两个 field——
    `ConfigJsonField`（原 SettingsIO，按钮「导出配置 / 导入配置」）与 `BackupField`
    （原 BackupGroup，按钮「导出备份 / 导入备份」，online 时隐藏）。两文件保留文件名、
    去掉自身 Group 包裹（group-sources 加否定断言防回归），底层 API 与导入语义不变。
  - 分区小标题（`.rp-ui-settings-sec-title`）随之删除：数据两卡合一后「数据」组标题
    与分区名重复，四区统一由 flat Group 标题承担分区语义；scss 同步删样式。
  - 术语统一（P4）：App 分享兜底 toast 与 ShareQrModal 引导「设置 → 导出 JSON / 导入 JSON」
    改为「导出配置 / 导入配置」；PresetGroup 按钮「导出 JSON」改为「导出预设 JSON」，
    与设置内的两个导出彻底区分。
- 同步：`doc/ui-design-spec.md` §3 SettingsDialog 骨架、`doc/web-features.md` §4 设置分组；
  测试更新四分区用例（断言 Group 标题序列）、备份用例（四动作同卡 + http 隐藏备份），
  新增 UI 层「导出配置 → 导入配置」往返用例（含旧版无 ModeStates 文件兼容）。
- 验收：`npx vitest run` 全绿（新增 1 条往返用例）；`npm test` 全链复跑；旧格式 JSON
  （无 ModeStates）导入后类型记忆清空的行为有用例守护。
- 附带修复（既有测试脆弱点，非本批引入）：sw.e2e 中 openTarget 失败时 rejection 无人处理，
  会以 uncaught AbortError 拖垮整条 npm test（设置重组与数据合并两批全链各遇一次，均在 file:// 场景）。
  A/B/C 三处补外层 catch：失败记 FAIL 并放行，不再挂死。修复后 `npm test` RESULT=PASS
  （vitest 334 + 全部 node 守护与 e2e）。

## 统计默认折叠确认 + 版本历史/CHANGELOG 联动核对（2026-12-07）

- 内容页统计卡：`web/src/ContentPanel.jsx` 重复字统计 Group 为 `defaultCollapsed={true}`
  且无 persistKey（每次进内容页都折叠）；补 vitest 用例守护
  （标题 aria-expanded false → 点击后 true）。
- 版本历史 ↔ CHANGELOG 联动核对（真机内核 + GitHub Releases 实证）：**结论为两条轨，从未联动**。
  - UI「更新 → 版本历史」展示的是 GitHub Release body（`/api/update/history` 直取 Releases
    API，见 `internal/api/update_history.go`）；v0.0.6 的 notes 以「## 下载与安装」资产矩阵开头。
  - 该 body 由发版链生成：`.goreleaser.yaml` `changelog.use: git`（提交列表）+
    `release.header`（L152-158 资产矩阵）；推 tag 后 `.github/workflows/release.yml` 调
    goreleaser 创建 Release。
  - `CHANGELOG.md` 不进入线上 notes：`scripts/release.sh` L175-233 会从 CHANGELOG 提取
    `[vX]` 章节，但仅作**本地预览**——该脚本不创建 Release，提取结果从未发布。断裂点即
    「脚本预览口径（CHANGELOG）」与「实际发布口径（goreleaser git log）」不一致，属设计现状，
    非本批引入的回归。
  - 实证：notes(v0.0.6, 1186B) ≠ changelog@tag(2200B) ≠ changelog@worktree(193B)。
    CHANGELOG [v0.0.6] 段落在 53fe7bb「精简 CHANGELOG」被压缩（11→4 条），方向符合
    「changelog 只留用户向内容」的既定口径，但已发布版本的段落自此与 tag 时刻不再一致。
- 处置：本次只记录结论，不动发版链。若日后要真正联动，两条路均需单独立项（涉及线上行为）：
  ① release.yml 在 goreleaser 建 Release 后用 CHANGELOG 段覆盖 body（gh api PATCH）；
  ② 反向对齐——release.sh 预览改用 goreleaser 同源口径，CHANGELOG 退回纯叙事定位。
  UI 直接展示发版产物（含下载矩阵）本身对用户有效，不阻塞当前版本。
- 验收：vitest 335 passed（新增折叠用例）；本机内核 `/api/update/history` count=6 top=0.0.6。

## 加固收尾核对（2026-12-07）

- 界面归位的五个决策点均已在代码中落地（附证据行号）：
  元信息→版式·页面（StylePanel.jsx:53）、快捷形态→版式·整体风格（StylePanel.jsx:38）、
  字帖区独立第 4 区（SideRail SECTIONS）、「插入」组合并（ContentPanel.jsx:231）、
  设置顺序 数据→接入→更新→关于。
- 剩余 A2/A3/C3（CI runner 实跑、真机验收）随 v0.0.7 发布触发。

## CI 冒烟 workflow 本地预检：修复「内嵌空前端」假通过缺口（2026-12-07）

- 背景：Win/Linux 壳 CI 冒烟需在 runner 实跑才能闭环；先做不依赖 runner 的本地预检，
  把首跑的未知面尽量压缩。
- 发现（实测复现）：`git archive HEAD` 的干净 checkout 中 `dist/` 仅有 `.gitkeep`，直接
  `CGO_ENABLED=0 GOOS=linux go build` **编译成功**（main.go `//go:embed all:dist` 不失败），
  但产物内嵌空前端——`/api/config` 照常应答、壳加载到的页面全空，冒烟判据会假通过。
  根因：native-shell-smoke.yml 原 Setup Go 步骤注释假设「内核构建无前端工具链依赖」，
  而内核 embed 恰以 dist 为内容源；quality-gate 与 goreleaser before hooks 均在编译前
  构建前端，该 workflow 漏了同一步。
- 修复：两 job 在交叉编译内核前插入 `actions/setup-node@v4`（node 24 + npm cache）与
  「资产生成 + vendor 构建」（`go run ./scripts/gen-assets.go && npm ci && npm run vendor
  && npm run build -- --vendor`，对齐 goreleaser before hooks 与 quality-gate 口径）；
  顺带修正 Setup Go 的 cache:false 注释（原表述错误，改为「跑一次即弃不缓存模块」）。
- 验证：干净 checkout 全链复现通过（gen-assets → npm ci → vendor → build -- --vendor →
  GOOS=linux 交叉编译，产物 strings 命中前端标记）；workflow YAML 解析 OK、
  actionlint 1.7.12 RC=0；改动仅限 .github/workflows/native-shell-smoke.yml。
- 剩余：runner 实跑（随发版 push 触发）、WebView2/WebKit 起窗交互、真机验收。

## A3 前置事实核查：发布包实为 ad-hoc，补 README/FAQ 首次打开指引（2026-12-07）

- 实测 `/Applications/Motie.app`：版本 0.0.6，`codesign` = adhoc + runtime，
  `com.apple.quarantine` 值为 `...;Chrome;...`（Chrome 下载来源），mtime 2026-12-04 05:01
  与 v0.0.6 发布同日——证实 GitHub Release v0.0.6 的 macOS 包为 **ad-hoc 签名**。
  对应 release.yml L208-209/L268 口径：未配置 `APPLE_CERTIFICATE` 等 Secret 时走 ad-hoc。
- 口径修正：此前假设「发布包有 Developer ID 签名，自更新重签后失效」；实际当前
  发布包本就是 ad-hoc，自更新后仍为 ad-hoc，二者签名层级一致。因此「自更新后是否再次
  触发 Gatekeeper」与「是否配置签名凭据」是两个独立问题。
- 已补文档：README「说明与安全」新增「macOS 签名与首次打开」条
  （披露 ad-hoc 现状 + 右键/系统设置两种放行方式，措辞为条件式）；`doc/faq.md`
  新增对应问答（含「自动更新重新签名后如再现提示按同方式处理」）。
- 后续：正式覆盖安装后的 Gatekeeper 行为复验，按结果微调措辞或补更详细指引。

## 界面一致性收尾（2026-12-07）

- 删 `TopBar.jsx` 静态「已保存」（无 dirty 状态机，恒真误导）；删 `SourceSamples` 的
  `bare` prop 分支与 `PreviewHost` 的 `toolbar` slot（均未接线）。统计卡副标题改为随
  模式切换（字母→「出现 2 次及以上的字母」/ 笔画→「…笔画」/ 重复字→「…字」）。
  `ui-skeleton.test.jsx` 对应用例同步。
- 内容工具副标题从「快捷 · 备份 · 样本 · 插入 · 打开」改为实际动作集
  「打开 · 插入 · 清洗 · 导出 · 清空」。
- `OutputPanel.jsx` 由单 section 改为三个 flat Group——「输出方式 / 打印（缩放 + 页码
  范围）/ 导出（PDF·PNG 分辨率）」；`output-panel.scss` 删 `.rp-ui-output-actions` /
  `.rp-ui-output-label`（外壳归 Group）。
- 内容页「插入」组 `defaultCollapsed` 置 true（样本库 / 笔画库只在需要时展开）；
  「内容工具」「统计」保持折叠；设置框内子分区一律 flat。
- 同步文档：`doc/ui-design-spec.md`（顶栏 / 输出 / 预览）、`doc/web-features.md` §4
  新增「输出分区」「打开 txt 双入口」两条。
- 验收：vitest 18 文件 / 335 测试全绿；a11y / tab-order e2e 随 `npm test` 全链 RC=0。

## v0.0.7 发布（2026-12-08）

- 发布内容：设置四区重组与数据两卡合一、输出面板三段分区、示例库 / 笔画库默认折叠、
  顶栏假「已保存」移除、统计副标题随模式、`/api/update/history` 与版本历史、
  待重启持久化与重启参数透传；文档去除中间态表述；CHANGELOG [Unreleased] → [v0.0.7]。
- 流程：内容提交 ef0b95c → `scripts/release.sh --commit`（VERSION/package.json/
  package-lock 同步 0.0.7、提交 75d3c8b、tag v0.0.7、push master+tag）→ CI Release。
- **CI 首跑失败**：gate 的 vitest 2 例失败——待重启持久化用例把 seed/checkUpdate 版本号
  写死（0.0.6/0.0.7/0.0.8），本机在旧版本号（0.0.6）下全绿，v0.0.7 检出时
  「记录版本 == 当前版本」卡片被按设计清除，断言落空。修复 f401272：改用
  `bump(__ZITIE_VERSION__)` 相对构造 NEWER/NEWEST，任何版本下语义不变；本地在
  0.0.7 环境下复验 335 passed。tag 删除重打指向 f401272，重跑 Release 8m19s 成功，
  GitHub Release 资产矩阵齐全（macOS dmg/zip×2 架构、Win setup/portable/exe、
  Linux tar/deb/rpm + 校验和）。
- 注：`release.sh` 的 CHANGELOG 提取预览在当前双引号转义下会把历史章节一并带出，
  仅影响本地预览打印；GitHub Release notes 走 goreleaser `changelog.use: git`
  （feat/fix 提交过滤 + header 矩阵），不读 CHANGELOG.md。
