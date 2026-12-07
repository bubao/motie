<div align="center">

# 墨帖 · motie

**输入内容（汉字 / 数字 / 字母自由混排），实时生成可打印、可导出 PDF 的练字字帖。**

一套核心，三种形态：浏览器单文件（做字帖）、Kindle 练字版（离线描红）、Go + WebView 桌面版（本机服务 + 原生窗口 + 应用内更新）。

`纯前端单文件` · `核心离线可用` · `无遥测`

<p align="center">
  <a href="https://github.com/bubao/motie/releases"><img src="https://img.shields.io/github/v/release/bubao/motie?style=flat-square&color=3b82f6&logo=github" alt="GitHub Release"></a>
  <a href="https://github.com/bubao/motie/actions"><img src="https://img.shields.io/github/actions/workflow/status/bubao/motie/ci.yml?label=CI&style=flat-square&logo=githubactions" alt="CI"></a>
  <a href="go.mod"><img src="https://img.shields.io/github/go-mod/go-version/bubao/motie?style=flat-square&logo=go&logoColor=white" alt="Go Version"></a>
  <a href="https://github.com/bubao/motie/releases/latest"><img src="https://img.shields.io/badge/macOS-000000?logo=apple&logoColor=F0F0F0" alt="macOS"></a>
  <a href="https://github.com/bubao/motie/releases/latest"><img src="https://custom-icon-badges.demolab.com/badge/Windows-0078D6?logo=windows11&logoColor=white" alt="windows"></a>
  <a href="https://github.com/bubao/motie/releases/latest"><img src="https://img.shields.io/badge/Linux-FCC624?logo=linux&logoColor=black" alt="Linux"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square" alt="License: MIT"></a>
  <a href="#两个版本"><img src="https://img.shields.io/badge/Kindle-Edition-FF9900?logo=amazon&logoColor=white" alt="Kindle Edition"></a>
</p>

![墨帖主界面](screenshots/app-main.png)

*完整版：左侧「内容 / 版式 / 输出 / 字帖库」分区导航 + 设置收在左下角，右侧按真实纸张尺寸与页边距实时预览。*

</div>

## 目录

- [快速开始](#快速开始)
- [两个版本](#两个版本)
- [功能特性](#功能特性)
- [从源码构建](#从源码构建)
- [文档](#文档)
- [说明与安全](#说明与安全)

## 快速开始

**桌面版（推荐）** — 到 [Releases](https://github.com/bubao/motie/releases) 下载对应系统安装包：macOS `.dmg` / `.zip`、Windows 便携 zip / NSIS 安装器、Linux tar.gz / deb / rpm。打开即用，支持应用内检查更新与一键下载安装（macOS / Windows / Linux 策略不同）。

**浏览器版（免安装）** — 构建后把整个 `dist/` 目录拷到本地或任意静态托管：

```bash
npm install
npm run build        # 生成 dist/index.html 与 dist/lite/
open dist/index.html # 直接双击或拖进浏览器亦可，file:// 可正常工作
```

`index.html` 与 `lite/` 必须同目录：老设备打开入口会自动跳转练字版，只拷单文件会 404。

**给 Kindle** — 只拷贝 `lite/index.html` 单个文件到设备，用实验浏览器打开即可：固定逐字描红、无任何外部依赖。

**本地开发**：

```bash
# 终端 1：起 Go 内核（含已嵌入的前端；只想跑服务就去掉窗口）
MOTIE_NO_WINDOW=1 make run        # 监听 127.0.0.1:39130

# 终端 2：前端热更新
npm run dev                      # Vite 开发服务器 http://127.0.0.1:5173/
```

dev 页面会把 `/api` **同源代理**到本机内核（端口取自 Go `DefaultPort`，无需配置），因此字帖库 / PDF / 字体服务等内核能力在开发态同样可用，且不受 CORS 与 Origin 校验影响；未起内核时自动落本地 Mock 模式。ServiceWorker 仅在构建产物形态注册，dev 下不注册。

## 两个版本

|  | 完整版 `dist/index.html` | 练字版 `lite/index.html` |
| --- | --- | --- |
| 定位 | **做字帖**（生成 / 打印 / 导出 PDF），也可练字 | **练字**（离线，黑白墨水屏精简） |
| 适用环境 | 现代浏览器（Chrome / Edge / Firefox / Safari） | Kindle 实验浏览器及其他老式浏览器 |
| 技术形态 | React 18 + Redux + Vite，构建为单文件 | ES5 + 常规 CSS，单文件自包含 |
| 体积 | 约 500 KB（默认构建；笔顺 / 拼音走 CDN，PDF 由桌面内核组装） | 约 43 KB，无外部依赖 |
| 偏好存储 | localStorage（键 `zitie.config`，两版共用） | 同键，仅内容 / 字格样式 / 字体地址 |

老设备会由入口脚本自动选择练字版，见[浏览器识别](doc/browser-detect.md)。

<div align="center">

![练字版界面](screenshots/lite-main.png)

*练字版：顶栏分组 + 状态栏 + 逐字描红，空临格同样补满整行。*

</div>

### 功能对照

| 功能 | 完整版 | 练字版 |
| --- | --- | --- |
| 排版模板 | ✓ 范字临摹 / 逐字描红 / 一字三描红 / 首字范字 / 重复练习 / 节奏描红 / 纯临写 | ✗ 固定逐字描红 |
| 字格 | 7 种样式 × 3 种颜色，56–120 px | 其中 4 种，固定灰色 80px |
| 文字颜色 / 深浅 | ✓ 朱砂 / 墨色 / 赭石，15%–100% | ✗ 固定墨色描红 |
| 样式微调 | ✓ 每行格数 / 行距 / 标题 | ✗ 固定版式，无标题 |
| 空格子 | ✓ 空格即空临格，行尾自动补满 | ✓ 同左 |
| 拼音标注 | ✓ pinyin-pro（联网按需加载） | ✗ |
| 笔顺动画 | ✓ HanziWriter（点击字格逐笔演示） | ✗ |
| 自定义字体 | ✓ 本地字体库 + 网络地址 | ✓ 地址 + 服务字体列表 |
| 导出 PDF | ✓ A4（桌面版由 Go 内核组装落盘） | ✗ |
| 字数上限 | 5000 | 5000 |

两个版本都能练字：练字版固定「逐字描红」（汉字浅色、字格灰色），打印后照着练；完整版可在「样式」里切换模板达到同样效果。做字帖、需要笔顺演示或导出 PDF 时用完整版。

## 功能特性

- **排版模板**：范字临摹（全深色范字）、逐字描红、一字三描红（每行前 N 格深色范字 + 其余浅色）、首字范字、重复练习、节奏描红、纯临写；完整版在「样式 · 整体风格」用缩略图点选，进阶组保留全部模板键与参数直调。
- **字格**：田字格 / 米字格 / 米字格加回字框 / 回字格 / 拼音格 / 作文格 / 数字格，背景由代码生成 SVG data URI，零图片请求。
- **文字与页面**：文字颜色、深浅独立于字格颜色；每行格数（0 = 按纸张自适应均分铺满，锁定后整行居中）、行距、内容标题（打印与 PDF 同步）；姓名 / 日期 / 页码 / 落款等纸面字段在「样式 · 页面与元信息」。
- **空临格铺满**：内容里的空格即空临格，与有字格同一套字格；每行末尾补满到整行格数，每页也铺满整页行数，打开就是完整字帖纸。相邻字格共享边界线，屏幕 / 打印 / PDF 均为单线。真空行 = 分页，只含空格的行 = 一整行空临格。
- **拼音与笔顺**：拼音格上显示带声调拼音（仅「拼音格」，字帖本体不显示）；单击字格编辑单字，双击 / 空格放大并逐笔演示，加载失败自动降级为静态放大，Esc / 点击遮罩关闭。
- **真实预览与输出**：预览纸宽与页边距按毫米以 96 dpi 换算，打印交还 `@page`，所见即所得；打印 / 导出自动隐藏操作面板与装饰。桌面版额外提供字帖库（本机 txt / md 索引：打开、另存、重命名、删除、搜索）与 A4 PDF 导出。
- **设置持久化与分享**：内容、模板、字格、文字自动保存到浏览器本地（兼容旧键 `zitie-lite.config`）；设置预设可生成分享链接。
- **桌面版**：Go 内核 REST/SSE + 内嵌 React + 平台原生 WebView 壳，默认只监听回环地址，支持应用内更新。

## 从源码构建

```bash
npm install          # 安装构建依赖（Vite / React / esbuild 等）
npm run dev          # Vite 开发服务器（http://localhost:5173）
npm run build        # 生成 dist/（完整版单文件 + 练字版）；加 -- --vendor 构建离线部署包
npm run build:react  # 仅完整版多文件产物（dist-react/，http 部署）
npm run build:lite   # 仅重新生成 lite/index.html（练字版）
npm run vendor       # 下载 hanzi-writer / pinyin-pro 到 vendor/
```

供 Kindle 等老设备经 HTTP 访问时，用 Go 内核作服务器（内嵌前端产物）：`make run`（或 `MOTIE_NO_WINDOW=1 make run` 只起服务不拉窗口）。标准版打开 `http://<本机IP>:<端口>/index.html`，练字版 `http://<本机IP>:<端口>/lite/index.html`；在字体管理器「发布」后，练字版刷新即可在网络字体列表看到。

桌面版打包用 `make app-macos / app-windows / app-linux`（或 `make goreleaser-snapshot`）；发版走 `make release`（向导默认 dry-run 只打印待执行命令，`make release ARGS=--commit` 才真实提交并打 Tag 推送）。

**示例字体（`font/`）不随仓库分发**（约 39 MB，已 gitignore）。新克隆构建出的 `dist/font/` 为空，「本地字体」模式没有内置示例；如需内置，自行把 ttf / otf / woff 放入 `font/` 后重新 `npm run build`（构建时会给出显式警告）。用户自己的字体走字体管理器导入，不受影响。

## 文档

- [技术说明](doc/architecture.md)：框架 / 构建、共享核心、模块清单、打印与目录结构
- [网页功能设计](doc/web-features.md)：功能地图、关键口径与数据 / 存储设计
- [桌面版架构设计](doc/desktop-architecture.md)：Go 内核 + 内嵌 React + 平台 WebView 壳（含落地状态）
- [UI 设计规范](doc/ui-design-spec.md)：颜色 / 字号 / 间距 / 层级令牌与组件基线
- [练字版（Kindle）说明](doc/lite-kindle.md)：定位与交互、服务模式（字体发布 / 列表）
- [浏览器识别](doc/browser-detect.md)：能力探测、UA 特征与 URL 覆盖参数
- [常见问题](doc/faq.md)
- [更新日志](CHANGELOG.md)：手工维护的版本变更记录（未发布变更先记入 [Unreleased] 段；终端查看已发布历史用 `motie changelog`）

## 说明与安全

- 浏览器单文件形态为纯静态、无后端、无遥测，偏好保存在本机浏览器；桌面版增加本机服务（默认仅监听回环地址），配置与字帖数据存放在本机应用数据目录，同样无遥测。写操作校验 `Origin`，文件写路径限制在用户选择的目录或应用数据目录内。
- 自定义字体地址仅接受 http(s) 或相对路径，避免 CSS 注入；本地字体走 IndexedDB 导入。
- 第三方库均来自公开 CDN（jsDelivr），也可 `npm run vendor` 本地化；PDF 导出不依赖前端 JS 合成库（逐页光栅化为 JPEG，由桌面内核直通嵌入组装）。
- **离线边界**：默认构建的拼音 / 笔顺动画按需从 CDN 加载，离线时自动降级；排版 / 打印完全离线可用，桌面版导出 PDF 亦完全离线（纯浏览器单文件无内核，导出入口置灰，可用系统打印「另存为 PDF」替代）。需要完全离线时执行 `npm run vendor` 并以 local 模式托管。**注意**：`--vendor` 产物若用浏览器 `file://` 直接打开，其中的 ES module 会被浏览器 CORS 策略拦截而降级——完全离线的单文件请用桌面版或本地服务（Go 内核 / 任意静态服务器）；练字版 `lite/index.html` 零依赖、`file://` 直开不受影响。
- **Linux 运行依赖**：GTK3 与 WebKit2GTK 由系统提供，deb / rpm 未声明为自动依赖；Debian / Ubuntu 请先安装 `libgtk-3-0` 与 `libwebkit2gtk-4.1-0`（其他发行版包名略有差异），否则无法启动窗口。
- **macOS 签名与首次打开**：GitHub Releases 的 macOS 安装包在配置 Apple 签名凭据前为 ad-hoc 签名（当前口径，v0.0.6 即为 ad-hoc）。首次打开如被 Gatekeeper 拦截（提示来自身份不明的开发者），属预期：右键点按 Motie.app 选「打开」并在弹窗确认，或在「系统设置 → 隐私与安全性」中点「仍要打开」。凭据齐备后发布链会自动 Developer ID 签名 + 公证 + stapler 装订（见 `scripts/macos-notarize.sh`）。
- 本项目以 [MIT](LICENSE) 协议开源。
