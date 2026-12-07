# 技术说明

## 框架与构建

- **完整版**：React 18 + Redux Toolkit（设置状态单一 store），Vite 构建；`npm run build` 用 `vite-plugin-singlefile` 产出单文件 `dist/index.html`（CSS / JS 全部内联），`file://` 直开可用；`npm run build:react` 保留多文件产物，便于 http 部署。
- **练字版**：ES5 + 常规 CSS，esbuild 打包为单文件 IIFE，离线可用。
- **版本号**：构建时从 `package.json` 注入产物——完整版 head 带 `<meta name="zitie-version">`、顶栏品牌旁显示版本；练字版同 meta。

## 共享核心

标准版核心全部在 `web/src/core/`（纯逻辑 ESM，无全局命名空间）：`config.js`（配置读写、模板 / 颜色常量、字体清洗、类型快照与快捷形态）、`content.js`（内容解析 / 分页 / 混排 cell.kind / 模板角色）、`sheet-layout.js`（版式真源：折行 / 分页 / 标题占位）、`sheet-geometry.js`（预览几何与编辑导航纯函数）、`zg-bg.js`（字格 SVG，7 种样式）、`font-store.js` / `font.js` / `font-rules.js`（字体仓库、注入与管理规则）、`assets.js`（HanziWriter / 拼音的 CDN 与本地 vendor 来源管理）、`pinyin.js`（拼音标注）、`stroke-order.js`（笔顺动画与字形数据封装；与 `stroke-library.js` 的笔画剪影图案库区分）、`control.js`（控笔图形 SVG）、`paper.js`（纸张底色 / 纹理派生）、`share.js` / `presetShare.js` / `qrShare.js`（分享链接、预设分享与二维码载荷）、`print-scale.js` / `printRange.js`（打印缩放与页码范围）、`pdf.js`（A4 PDF 导出）、`backup.ts`（整包备份编解码与合并）。组件与 hooks 一律通过 `web/src/core/index.js` 显式 `import`。

练字版不引用 `web/src/core/`，而是在 `lite-src/vendor/` 保留四个独立副本（config / content / zg-bg / font），由 `lite-src/main.js` 顶部 import；两版共用内容解析、字格渲染与字体加载实现，练字版固定逐字描红，不使用模板 / 拼音 / 颜色相关逻辑。

**排版模板**由 `SheetLayout.compute()` 统一计算，屏幕预览（`web/src/Preview.jsx`）、PDF 导出（`web/src/core/pdf.js`）与打印（`css/` 与 `web/src/styles/` 的 `@media print`）三处同源。

内容框接受汉字 / 数字 / 字母 / 带调拼音 / 笔画名自由混排：每个单元携带 `kind`
（han / text / stroke / control / blank），贯穿 parse → paginate → sheet-layout →
SheetPage / pdf；屏幕预览的点击编辑、逐字替换与静态笔顺均按 `cell.kind` 判定。

## 模块清单

**页面级**（`web/src/`）：`App`（信息架构编排）、`Preview`（按需渲染 + 打印几何）、`SheetPage`（单页卡片）、`BigPreview`（单字放大浮层）。

**`ui/`（`.rp-ui` 容器前缀，jsx 与 scss co-location）**：

- 外壳：`TopBar`（主题分段 / 设置菜单 / 本地模式徽标）、`SideRail`（四区导航；窄屏 ≤720px 变 44px 图标 rail + 覆盖式抽屉）、`PanelFrame`（标题 / 说明 / 动作槽）、`PreviewHost`（预览工具条槽 + 舞台）、`StartEmptyState`（首屏快速开始）、`SettingsDialog` / `ShareQrModal`（浮层）。
- 面板：`ContentPanel`（类型 tabs + `content/SourceSamples` + `content/ContentToolbox`）、`StylePanel`（`style/PracticeGallery` + `LayoutFields` + `TemplateAdvanced`）、`OutputPanel`（`MetaFields` + 输出动作）、`LibraryPanel`（搜索 / 重命名 / 收藏）。
- 共享基础件：`Button` / `Select` / `Slider` / `Field` / `Group` / `Menu` / `Segmented`。

**设置分组**（顶层 jsx，由设置对话框消费）：`PresetGroup`、`GridPanel`、`TextPanel`、`PageGroup`、字体管理（`FontManager` + `FontRow` / `FontCurrent` / `FontPreviewInput` / `FontUrlField` / `LocalFontControls` / `LocalFontList` / `SystemFontSelect`）、导入导出 `SettingsIO`、接入 `AccessGroup`、备份 `BackupGroup`、检查更新 `UpdateGroup`、资源来源 `ResourceModeGroup`。

**hooks / 工具 / 状态**：`hooks/`（useSheetLayout / useZgBackground / useFocusTrap）、`store.js` + `toastSlice.mjs`、`ipc/`（client.ts + generated 契约）、`fileUtils.js`、`controls.jsx`、`useImageExport.js` / `usePdfExport.js` / `usePrint.js` / `useBackendOnline.js`。

## 第三方库

HanziWriter 2.2.2（笔顺，CDN / vendor）、pinyin-pro 3.29.5（拼音，CDN / vendor）。jsPDF 曾用于前端 PDF 合成，已改由 Go 内核组装（JPEG 直通 DCTDecode），依赖已移除。`pinyin-util` 曾为练字版内联依赖，T5 精简后已不再使用，依赖已从 `package.json` 移除。

## 打印

`@page` 设置 A4 边距；预览界面（`.no-print`）在打印时隐藏，只输出字帖内容；分页用 `break-after: page`，文字颜色用 `print-color-adjust: exact` 保留。

屏幕预览纸张按 96dpi 真实像素显示（宽 `Page.width`、页边距 `Margin` 均按 mm→px 内联），窄区横向滚动；打印时宽度 / 内边距交还 `@page`，保证屏幕 / 打印 / PDF 三端一致。

## 目录结构

```text
zitie/
├── web/              # 完整版源码（React + Redux，Vite root）
│   ├── index.html    # 入口（内联浏览器检测，老设备自动跳练字版）
│   └── src/
│       ├── core/     # 纯逻辑 ESM 核心（config / content / sheet-layout / sheet-geometry / zg-bg / font(-rules/-store) / assets / pinyin / stroke-order / stroke-library / control / paper / share / presetShare / qrShare / print-scale / printRange / pdf / backup）
│       ├── hooks/    # useSheetLayout / useZgBackground / useFocusTrap
│       ├── ipc/ generated/  # IPC 客户端（client.ts）与契约生成物（types.ts / meta.json / samples.json）
│       ├── *.jsx      # 页面级 Preview/SheetPage/BigPreview/App + 设置分组等（见模块清单）
│       ├── ui/        # UI 层（jsx 与 scss co-location，.rp-ui 前缀）
│       ├── fileUtils.js / controls.jsx / useImageExport.js / usePdfExport.js / usePrint.js / useBackendOnline.js
│       └── store.js / toastSlice.mjs / styles/main.scss（共享基础层）
├── css/              # 主题变量 / 字格 / 分页 / 打印样式（main + _palette/_theme/_sheet/_print，SCSS，两版共用）
├── dist/             # 完整版构建产物（单文件；核心离线，拼音 / 笔顺走 CDN；gitignore）
├── dist-react/       # 完整版多文件产物（gitignore）
├── lite/             # 练字版构建产物（gitignore）
│   └── index.html    # 单文件（离线可用）
├── lite-src/         # 练字版源码（构建输入）
│   ├── main.js       # ES5 主逻辑（import ./vendor/ 独立副本）
│   ├── vendor/       # 与 web/src/core 同源的四个独立副本（config / content / zg-bg / font）
│   ├── style.css
│   └── template.html
├── tools/
│   ├── build.js      # 产物构建：dist/（完整版单文件 + 练字版，可选 vendor）
│   ├── build-lite.js # 练字版单文件打包（esbuild）
│   └── vendor.js     # 下载第三方库到 vendor/
├── doc/              # 设计文档
└── README.md
```
