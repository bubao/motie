# 更新日志

本项目所有显著变更均记录于此文档。

格式基于 [Keep a Changelog 1.1.0](https://keepachangelog.com/zh-CN/1.1.0/)，
并遵循 [语义化版本 2.0.0 (SemVer)](https://semver.org/lang/zh-CN/) 规范。

变更分组：**新增** / **变更** / **弃用** / **移除** / **修复** / **安全**。
本文件同时是 `motie changelog` / `history` 子命令的数据源：进行中的变更先写入
[Unreleased] 段（终端展示时自动跳过），发版时转为带版本号与日期的章节。

---

## [Unreleased]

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

[Unreleased]: https://github.com/bubao/motie/compare/v0.0.2...HEAD
[v0.0.2]: https://github.com/bubao/motie/compare/v0.0.1...v0.0.2
[v0.0.1]: https://github.com/bubao/motie/releases/tag/v0.0.1
