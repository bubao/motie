# 更新日志

本项目所有显著变更均记录于此文档。

格式基于 [Keep a Changelog 1.1.0](https://keepachangelog.com/zh-CN/1.1.0/)，
并遵循 [语义化版本 2.0.0 (SemVer)](https://semver.org/lang/zh-CN/) 规范。

变更分组：**新增** / **变更** / **弃用** / **移除** / **修复** / **安全**。
本文件同时是 `motie changelog` / `history` 子命令的数据源：进行中的变更先写入
[Unreleased] 段（终端展示时自动跳过），发版时转为带版本号与日期的章节。

---

## [Unreleased]

（暂无待发布变更。）

## [v0.0.6] - 2026-12-03

### 新增

- 应用内更新设计文档 `doc/in-app-update-design.md`：由「只检查 + 提示下载地址」变更为
  应用内下载 + checksums 校验 + 原子热替换 + 重启（参考 hpic 自研路线，不引入 Sparkle）；
  覆盖 macOS / Windows / Linux 平台矩阵、接口契约与风险处置。
- 应用内下载并安装更新（`POST /api/update/install`）：按平台匹配 GitHub Release 资产
  （macOS 整包 zip、Windows portable zip、Linux tar.gz），下载后经 SHA-256 清单校验，
  再原子替换；macOS 整包覆盖 `.app` 并 ad-hoc 重签、去 quarantine，Windows 文件占用时
  写 sidecar 留待重启覆盖，校验失败保留原版本不受影响。
- 应用内重启生效（`POST /api/update/restart`）：内核复用统一收尾退出，另起 detached
  helper 等待旧进程退出后完成平台收尾并自动重开（macOS 清理残留壳窗口后以 `open -n`
  启动新包；Windows 覆盖 sidecar；Linux `nohup` 拉起）。
- 「更多」页更新组支持一键下载安装、发布说明展示、5 秒倒计时自动重启与错误提示；
  无可用安装包时回退「前往下载」链接。

### 维护

- 前端巨型组件结构治理（T3）：`web/src/Panel.jsx` 由 2627 行降至 326 行，`Preview.jsx`
  （833 → 823）、`DocsPage.jsx`（388 → 252）、`FontManager.jsx`（770 → 589）同步瘦身；
  累计新增 30+ 个独立组件 / 工具模块（预设、字格、版式、文字、内容与元信息分组、字体管理
  各行与筛选、字帖库行与工具条、输出操作、更新组、分享浮层等）。页面级组件只做状态编排，
  纯 UI 块由父级持有状态、经 props 上抛回调，DOM 结构与交互零漂移；`sanitizeFileName`
  等重复实现收敛到 `web/src/fileUtils.js`。
- 契约收口（T1 / T2）：`cmd/typegen` 默认收录 `internal/domain` 与 `internal/api` 双源码
  目录，api DTO 统一生成进 `generated/types.ts` 并由 `client.ts` 导入；`MockTransport`
  语义对齐真实后端（含 install 校验分支与 `injectFault` 失败注入），并补错误路径用例
  （`test/error-paths.test.mjs`）与 api-contract 响应字段抽样。
- 许可证改为 MIT：新增 `LICENSE`，取代原「未附授权文件、仅限个人学习交流」口径；
  README（徽章 + 说明）、`scripts/macos-app-bundle.sh` 的 Info.plist 版权串、
  `.goreleaser.yaml` 的 `license:`（Proprietary → MIT）同步更新。
- 新增跨端端口一致性测试（参考 slidev-studio 的 parity 做法）：以 Go `config.DefaultPort`
  为单一真相源，校验 `web/src/ipc/client.ts` 的 `DEFAULT_BACKEND_PORT`、
  `native_macos/main.swift` 的 `defaultServerURL` 同值，并阻止 `vite.config.mjs` 写死
  代理端口，避免改端口时漏改一端。
- dev 联调修复：Vite 增加 `/api` → 本机内核的同源代理（端口解析自 `internal/config/config.go`），
  改写 Origin 以通过后端 sameOrigin；本地接管 OPTIONS 预检返回 204；dev 下补服构建态静态资源
  （`manifest.webmanifest` / `icon.png` / `sw.js`）并跳过 ServiceWorker 注册。修复开发态
  探测直连内核导致的 CORS 拦截、写请求 403、manifest/MIME 报错与 sw.js 噪音。

### 修复

- 示例库长预览文字在 macOS WebKit 下撑出卡片：`.rp-sample-main` / `.rp-sample-text`
  显式 `min-width:0;width:100%`（父级补 `align-items:stretch`），列表补 `overflow-x:hidden`
  消除星标命中区外扩带来的横向滚动余量；已用真机 WKWebView 多视口探针实测修复前后差异。
- 单实例交接版本闸：检测到已运行实例时带出其自报版本，与当前构建不一致则拒绝接管窗口，
  避免「打开新版却显示旧界面 / 旧版本号」（旧内核仍在运行导致）。

## [v0.0.5] - 2026-12-01

### 新增

- macOS 应用菜单补充「隐藏其他（⌥⌘H）」与「全部显示」两项系统标准条目（已实测菜单
  结构与快捷键修饰键正确），与其他原生应用行为一致。
- macOS 应用菜单补充完整「编辑」菜单（撤销 / 重做 / 剪切 / 复制 / 粘贴 / 全选）：
  自定义 mainMenu 后 AppKit 不再自动补编辑菜单，显式声明以保证字帖文本框内的编辑
  快捷键可用（已实测菜单项与键位）。

### 变更

- 新增 macOS 壳关窗回归守护：`scripts/macos-shell-crash-regression.sh` 与
  `make shell-crash-regression`。脚本在临时副本中注入自测循环（仅 `MOTIE_SELFTEST=1`
  生效，不改动发布源码），反复执行「创建窗口 → performClose」，断言每次关闭都被
  拦截为隐藏而非销毁，并在 `NSZombieEnabled` 下运行以即时暴露过度释放类缺陷；
  正向（40 轮全过）与反向（把 windowShouldClose 改为 return true 模拟回归，正确失败）
  均已实测。
- 打包链路新增 `make package-contract` 前置（`generate` + `check-contract`），并挂到
  `package` / `app-macos` / `app-windows` / `app-linux` / `app` 目标：契约校验不过即中止
  打包，避免跳过类型生成直接打包导致 embed 产物与 Go struct 漂移（对齐 slidev 的做法）。
- CI 的格式检查由写盘式 `fmt` 改为只读的 `fmt-check`（`gofmt -l` 列出未格式化文件即失败），
  语义与 CI 场景匹配。
- macOS 壳导航策略收敛（对齐 slidev）：仅拦截「用户点击激活」的非本地链接，脚本跳转与
  页面子资源照常放行，避免远程图片 / 字体被误交给系统浏览器而加载失败；同时禁止页面
  静默开窗（`javaScriptCanOpenWindowsAutomatically = false`，与 window.open 拦截双保险）。
- macOS 壳窗口增加最小尺寸 720×520，贴合前端响应式断点；壳日志统一 `[motie-ui]` 前缀并
  同步写 stderr，便于无终端场景排查。

### 修复

- 修复 macOS 壳「关闭窗口 / 退出时崩溃」（系统弹窗「墨帖意外退出」，崩溃报告为
  EXC_BAD_ACCESS / SIGSEGV、autorelease drain 中 `objc_release` 读野指针 0x20）：
  原实现让窗口真正 `close()`，而 `NSWindow` 默认 `isReleasedWhenClosed = true`，
  close() 时 AppKit 会额外释放一次，壳又在 `windows` 数组中持有强引用、稍后再次释放，
  计数失衡形成过度释放（实测反复开关窗口必现，被释放对象为 `NSWindow`）。
  现与 slidev 一致地拦截关闭：`windowShouldClose` 中 `orderOut` 隐藏并返回 false，
  窗口与 WKWebView 实例保留、应用常驻，重开时直接显示（压力脚本 40 次关闭零崩溃）。
- macOS 壳（WKWebView）下「内容」页示例卡片的长预览文字会撑出卡片与面板、溢出到窗口：
  示例卡是 `<button>` + column flex，WebKit 的按钮 UA 样式让子项按内容定宽而非拉伸到卡片宽度
  （Chrome 恰好不触发，故只在 app 端可见）。补 `align-items: stretch` 与 `min-width: 0`
  并加回归断言（responsive.test.mjs）。
- 修复 Windows 安装器自 v0.0.3 起一直编译失败、只降级为便携包分发的问题：
  makensis 的 `-D` 开关必须位于脚本文件之前、`File` / `OutFile` 需绝对路径（相对路径基准
  不是打包进程 CWD），且 makensis 输出此前被吞掉无法定位；现已实测在 Ubuntu 下产出
  `motie-<版本>-windows-amd64-setup.exe`。

## [v0.0.4] - 2026-11-30

### 修复

- 字体索引冷启动并发加载改为 double-check 写锁：原实现持读锁回写 `s.index`，属数据竞争
  （-race 可稳定复现，切片头撕裂严重时可致 runtime fatal）；同时返回值改为深拷贝。
- 字体新增保存失败时同步回滚内存索引，不再残留指向已删文件的幽灵条目。
- 最近文件列表 `recents.json` 与工作区内容源（`PUT /api/files`）均改原子写（temp + rename）：
  原 O_TRUNC 直写在进程被杀或并发写同一文件时可能留下半截内容，导致下次启动解析失败或内容损坏。
- 设置保存（`PUT /api/config`）读-改-写整体串行化：并发 patch 都基于旧配置合并时会互相覆盖，
  出现「改了 A 又丢 B」的丢更新。
- 本机 Origin 校验放行 `::1` / `localhost`：监听地址为 IPv6 回环或 localhost 时，页面所有
  写请求会被误判跨域 403（原实现写死 127.0.0.1）。
- 三平台窗口壳与浏览器 opener 子进程补 `Wait` 回收，避免僵尸进程 / 句柄滞留；
  watchExit 的 goroutine 改为随主 Context 一并释放。
- 退出收口：macOS 原生壳「退出墨帖」前先通知 Go 内核（`POST /api/shutdown`，仅回环来源），
  由内核走统一收尾后退出。此前壳退而内核留守，端口被孤儿进程占用——下次启动只会
  走「已有实例」分支，Dock 图标也一直常驻。请求失败或超时不阻断退出。

### 维护

- CI 与 release 的 test job 安装 google-chrome-stable，并给各 e2e 及产物冒烟补齐 Linux
  浏览器候选路径（`/usr/bin/google-chrome*`、`chromium*`）：此前 ubuntu-latest 无浏览器，
  整层浏览器 e2e（产物 DOM 冒烟 / a11y / tab-order / real-backend / sw / detect / lite）
  在 CI 上一直静默跳过，测试闸形同虚设；现已全部真实执行。
- release workflow 增加版本源硬闸（tag / VERSION / package.json / package-lock.json 必须同值），
  并在 macOS 产物校验中比对 `Info.plist` 版本，避免「先发后败」或错版发布。
- 打包归档过滤 `.DS_Store` 等 Finder / Spotlight 噪声条目；Release 说明补 macOS 资产行与
  校验和清单说明。
- `PUT /api/files` / `PUT /api/config` 补请求体上限（超限返回 413），不再无上限读取 body；
  归档 zip 改为逐文件即时关闭句柄（原 `defer` 在遍历内累积 fd，大目录可能耗尽句柄）。
- `make lint` 的跨平台 vet 去掉 `|| true`，失败即中断——此前交叉编译检查报错也会被吞掉。
- Windows NSIS 安装器 / 卸载器使用品牌图标（复用 PE 资源同源 `build/app.ico`）；
  rsrc 工具由 `@latest` 锁到正式 release `v0.10.2`，构建可重复性不再随主干漂移。
- 更新检查对齐 slidev：失败结果加 5min 负缓存（不再网络抖动时反复请求）、版本比较改为
  SemVer（含预发布语义 `x.y.z-beta < x.y.z`），并注明检查请求随环境变量代理（HTTPS_PROXY）。
---

## [v0.0.3] - 2026-11-30

### 新增

- 图标体系统一到线性图标语言：rail 与工具入口改用 `kubai-icons-react`；新增
  `OpIcon` 操作图标组件（字体管理器、字帖页列表共用，配 title / aria-label 提示）
  与 `FilePickButton`（隐藏原生 file input，导入 txt / JSON 等场景统一为按钮外观）。
- 字体管理器列表行内操作图标化；字帖页内容源导入改用 `FilePickButton`。

### 修复

- 分享二维码浮层不再错位：canvas 先锁定 CSS 尺寸再按 devicePixelRatio 放大位图，
  多次开关与窗口缩放后保持正方形且不溢出容器。
- 「输入框 + 按钮」同行样式稳定：数字输入框 `.rp-input-num` 提升为双类选择器
  （宽度 96px、不被相邻按钮挤压）；「按字数截取」按钮固定不伸缩，行内对齐一致。
- 键盘焦点可见性补全：主题色板、分段控件、滑杆、示例分类等补 `:focus-visible`
  朱砂描边；被 overflow 裁剪的分段容器改用内描边避免轮廓被裁。
- 字格卡片名称列等高居中，长短名称不再高低不齐。
- 删除字体增加二次确认（行内确认条，与字帖页一致）；字帖库搜索加防抖与请求竞态守卫。
- 预览分页几何计入页间距；打印 `@page` 规则收敛为单一注入点；控笔 / 笔画格改为
  `role="img"` 不再进入 Tab 序列；快捷形态高亮判据改为对 apply 结果全字段比对。
- 字号令牌对齐：正文走 `--fs-lg`（16px）、关闭按钮走 `--fs-2xl`，打印浅墨色在
  深色模式下保持可读。

### 维护

- CI 构建口径与分发统一：test job 改用 `--vendor` 构建，覆盖 `dist/vendor` 与
  `ResourceMode=local`（与 goreleaser hooks、Makefile 打包产物同源）。
- 发版脚本修复：git 提交清单补齐 `package-lock.json`（此前 lock 的版本变更不会随发版提交）。
- Release 说明补全 Windows NSIS 安装器条目（原文误称「无独立安装器」）。
- macOS 发布校验容忍 DMG 缺席（zip 为底线产物），不再因 sha256sum 通配符无匹配误报失败。
- release 各 job 补 `timeout-minutes`；windows-installer 去掉与 packager 重复的前端构建。
- 许可证口径统一：仓库不提供授权文件、仅限个人学习交流；macOS 产物版权串移除
  「MIT License」表述，与 nfpms `Proprietary` 一致。

---

## [v0.0.2] - 2026-11-29

### 新增

- 左侧分类栏可折叠为 18px 细条（顶部 « / » 钮，纯图标 + 悬停提示），状态跨会话
  记忆；当前项以左侧朱砂指示条标记；窄屏抽屉模式不生效。

### 修复

- 按钮类控件补 `font: inherit`：示例库分类 chips、推荐搭配、模板 / 字格选择器等
  不再回退到系统默认字体导致「样式崩」。

### 移除

- 输出页「导出 Kindle 版」入口下线（原行为是复制内置单文件到导出目录，命名与
  语义不符）：前后端全链路移除（`PUT /api/kindle`、`internal/kindle` 服务、
  `ipc/client.ts` exportKindle、`app.Options.LiteFS`）；
  `/lite/` 页面托管与 lite 单文件本身保留。

### 维护

- 打包链向 slidev-studio 模式对齐：新增 `internal/buildinfo`（ldflags 键集合单一
  真相源）、`cmd/buildldflags` 与 `cmd/packager` 纯 Go 打包编排器；
  `scripts/package.sh` 收敛为薄封装，Makefile 仅做目标编排；
- macOS 公证接线（`scripts/macos-notarize.sh`）与 Linux AppImage 构建
  （`scripts/build-appimage.sh`）；`make app` 一键产出本机调试 .app；
- changelog 展示向 slidev 方案对齐：`motie changelog` / `history` 子命令
  （CHANGELOG.md 经 go:embed 注入、优先读盘）。

---

## [v0.0.1] - 2026-11-25

首个版本：纯前端字帖工具 + 桌面版（Go 内核 + WebView 壳）。

### 新增

- **排版模板**：正常（全深色范字）、整页描红、一字三描红、首字范字、空临格；
- **字格**：田字格 / 米字格 / 米字格加回字框 / 回字格 / 拼音格 / 作文格 / 数字格，
  另支持字格大小与宽高比自定义；背景为代码生成 SVG，零图片请求；
- **内容模式**：汉字 / 笔画 / 数字 / 拼音 / 英文 / 控笔，各模式示例库（搜索 + 分类 + 收藏）；
- **输出**：一键打印 / 导出 PDF（逐页光栅化，桌面内核组装），另支持导出 PNG、
  分享链接与二维码；姓名 / 日期 / 页码 / 得分栏等打印元信息；
- **字帖库（桌面版）**：本机 txt / md 内容源索引（标题 / 字数 / 收藏 / 时间），
  打开、另存、重命名、删除、搜索一体；PDF 由 Go 内核落盘；
- **练字版（Kindle）**：面向黑白墨水屏 / 老式浏览器的单文件精简版，
  空临格补满口径与标准版对齐；
- **桌面版**：macOS 原生 WKWebView 启动器（独立菜单栏、关窗隐藏）、
  Windows / Linux 原生壳源码就位（WebView2 / WebKitGTK，需目标机验收）；
- **PWA**：完整版支持 Service Worker（仅后端在线模式注册），离线边界与降级策略见 README。

### 修复

- 标准版空临格基线对齐（`vertical-align: top`），与有字格视觉统一。

### 维护

- 前端架构迁移：`js/` IIFE → `web/src/core` React ESM，面板重设计落地
  （shadcn/ui + Tailwind v4）；
- 打包与版本体系：仓库根 `VERSION` SSOT、`internal/version` 多源解析、
  双包 ldflags 注入、发版向导与 DMG / NSIS / AppImage 分发链（详见 `doc/desktop-architecture.md`）；
- CI：Node 24、GoReleaser before hooks 补 `npm ci`、embed 占位产物保留。

[Unreleased]: https://github.com/bubao/motie/compare/v0.0.5...HEAD
[v0.0.5]: https://github.com/bubao/motie/compare/v0.0.4...v0.0.5
[v0.0.4]: https://github.com/bubao/motie/compare/v0.0.3...v0.0.4
[v0.0.3]: https://github.com/bubao/motie/compare/v0.0.2...v0.0.3
[v0.0.2]: https://github.com/bubao/motie/compare/v0.0.1...v0.0.2
[v0.0.1]: https://github.com/bubao/motie/releases/tag/v0.0.1
