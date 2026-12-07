# UI 设计规范 v1（墨帖）

> 版本：v1 · 2026-12-07（A 架构治理 / B 视觉收敛后的基线）
> 口径：本文所有令牌名、路径均为现行真源；与 `doc/architecture.md`、`doc/web-features.md` 互为参照。
> 硬性约束：新增颜色先入 `css/_palette.scss`；间距引用 `$space-*`；层级引用 `$z-*`；
> 字号引用 `--fs-*`。四张守护表见文末「验证命令」。

## 1. 令牌表

### 1.1 颜色（唯一真源 `css/_palette.scss`；运行时绑定于 `css/_theme.scss`）

| CSS 变量 | 亮色 | 深色 | 用途 |
| --- | --- | --- | --- |
| `--paper` | `#F5F2EA` | `#16181C` | 页面底（承载圆点纹理） |
| `--sheet` | `#FFFEF8` | `#1F2227` | 卡片 / 面板 / 字帖纸 |
| `--ink` | `#23262B` | `#E8E6E1` | 正文、标题 |
| `--ink-soft` | `#666D78` | `#A6ACB4` | 次级文字 |
| `--ink-faint` | `#686D75` | `#9CA2AA` | 辅助小字（标签、别名） |
| `--line` | `#E3DCCB` | `#2E3238` | 边框 / 分隔线 |
| `--cinnabar` | `#B03A2C` | `#D96A5B` | 主色（主按钮、选中、焦点环） |
| `--cinnabar-deep` | `#8E2C21` | `#B03A2C` | 悬停 / 深色态主按钮底 |
| `--on-accent` | `#FFFFFF` | `#FFFFFF` | 朱砂实底上的反白（两主题同值） |
| `--ui-subtle` | `#F9FAFB` | `#262A30` | 标签 / 次要底 |
| `--ui-active` | `#F7F7F8` | `#2A2E34` | 选中态底（冷） |
| `--ui-active-warm` | `#FDF3F2` | `#2E1F1D` | 选中态暖底（模板 / 字体卡） |
| `--star` | `#C9930A` | `#DBAC52` | 收藏星标 |
| `--success` | `#2f9e63` | `#46BE86` | toast 成功条 |
| `--info` | `#6b7280` | `#9CA2AA` | toast 信息条 |

补充规则：

- 组件样式只准出现 `var(--…)`，不得写 hex 字面（`test/style-tokens.test.mjs` 强制）。
- 打印（`css/_print.scss`）与纸面控件 `.rp-page-tools` 的「强制亮色」复用 palette 亮色常量插值，
  是「无视当前主题」的语义，不是新色值来源。
- `--ink-rgb` / `--ink-alpha` / `--row-gap` 由 JS 按配置覆盖，不属静态设计色。
- `color-scheme` 随主题切换（light / dark），保证原生控件配色跟随。

### 1.2 字号（运行时 `--fs-*` 定义于 `css/_theme.scss`；SCSS 档 `$fs-*` 一一对应于 `web/src/styles/_tokens.scss`）

| 档 | 值 | 用法 |
| --- | --- | --- |
| `--fs-xs` | 11px | 辅助小字：模板别名、字段提示、标签 |
| `--fs-sm` | 12px | 控件默认：按钮、输入、列表项、页码 |
| `--fs-md` | 13px | 正文级控件：字段标题、折叠标题、面板正文 |
| `--fs-lg` | 15px | 区块标题 / 浮层标题 |
| `--fs-xl` | 16px | 页面标题 / 品牌名 |
| `--fs-2xl` | 22px | 展示用：字体预览 / 空态图标 |

- 预览纸内字号由毫米值派生（`calc`），不入档；`test/font-scale.test.mjs` 强制界面层无游离 px。
- `line-height` / `letter-spacing` 不使用裸 px（`_tokens` 无档，当前无消费）。

### 1.3 间距（`web/src/styles/_tokens.scss` 的 `$space-*`）

4px 基数；间距属性（`gap` / `margin*` / `padding*`）一律引用档位：

| 档 | 值 |
| --- | --- |
| `$space-1` | 4px |
| `$space-1_5` | 6px |
| `$space-2` | 8px |
| `$space-2_5` | 10px |
| `$space-3` | 12px |
| `$space-4` | 16px |
| `$space-5` | 24px |

- 几何尺寸（宽高、轨道）、边框宽、`outline-offset` 不属间距档，允许字面。
- 负偏移用 `(0 - $space-1_5)` 形式（Sass 不接受 `-t.$space-1_5`）。

### 1.4 圆角与阴影（`css/_theme.scss`）

| 令牌 | 值 |
| --- | --- |
| `--radius` | 6px（卡片 / 按钮 / 输入） |
| `--shadow`（亮） | `0 1px 2px rgba(35,38,43,.05), 0 10px 30px rgba(35,38,43,.07)` |
| `--shadow`（暗） | `0 1px 2px rgba(0,0,0,.4), 0 10px 30px rgba(0,0,0,.5)` |

滚动条滑块圆角 5px 属原生细化，不设档。

### 1.5 层级 z（唯一真源 `web/src/styles/_tokens.scss` 的 `$z-*`）

| 档 | 值 | 场景 |
| --- | --- | --- |
| `$z-zoom-under` | 15 | 窄屏：缩放条沉于抽屉遮罩之下 |
| `$z-scrim` | 20 | 窄屏抽屉遮罩 |
| `$z-shell` | 25 | 外壳容器 |
| `$z-zoombar` | 25 | 宽屏右下角缩放条（与 shell 同层） |
| `$z-rail` | 26 | 窄屏：浮于遮罩之上的 rail |
| `$z-topbar` | 27 | 顶栏 |
| `$z-float` | 30 | 面板抽屉 / 大预览层 / 通用模态遮罩 |
| `$z-modal` | 50 | 模态框（设置 / 分享二维码 / 预设导入） |
| `$z-toast` | 60 | 轻提示 |
| `$z-overlay` | 100 | 单字放大预览 |
| `$z-menu` | 120 | 下拉菜单浮层（Menu 组件） |
| `$z-skip` | 300 | 跳转链接：必须最高 |

- 样式中禁止裸写 z-index；定义↔消费双向完备由 `test/ui-primitives.test.mjs` 强制。

## 2. 组件清单与状态

新 UI 一律 `.rp-ui` 作用域（co-location：jsx 与 scss 同目录 `web/src/ui/`）。

| 组件 | 文件 | 类根 | 变体 / 状态 |
| --- | --- | --- | --- |
| Button | `ui/Button.jsx` | `rp-btn` | `rp-btn--primary`（朱砂实底白字）；`loading`（禁用 + spinner + 文案）；`disabled` |
| Select | `ui/Select.jsx` | `rp-select-field` / `rp-select` | `disabled`；label + hint |
| Slider | `ui/Slider.jsx` | `rp-slider-field` / `rp-range` | 数值气泡；禁用 = 降权色 + `not-allowed` |
| Field | `ui/Field.jsx` | `rp-field` | label + hint（可单独用于纯文本字段） |
| Group | `ui/Group.jsx` | `rp-ui-group` | `variant="card"`（默认，可折叠：`is-collapsed`、`aria-expanded`、`persistKey` 持久化）；`variant="flat"`（静态小标题子分区，左朱砂竖条；卡片内部子分区与设置框各组使用；标题 `tabIndex=-1` 可程序化聚焦） |
| Menu | `ui/Menu.jsx` | `rp-menu` / `rp-menu-pop` | item `is-danger`；Esc 关闭并返还焦点（组件保留，外壳暂未接入；设置入口见 SideRail） |
| Segmented | `ui/Segmented.jsx` | `rp-seg` | `rp-seg--sm`；项 `is-active`（`role="group"`） |
| PanelFrame | `ui/PanelFrame.jsx` | `rp-ui-panel` | head（title + sub）+ body + actions |
| Modal | `ui/SettingsDialog.jsx`、`ui/ShareQrModal.jsx` | `rp-ui-settings*` / `rp-ui-qr*` | scrim + 焦点陷阱 + Esc + `aria-modal` |
| Toast | `ToastHost.jsx` | `rp-toast` | `success` / `error` / `info`（左色条 + 文案） |
| Drawer（窄屏） | `ui/app-shell.scss` | `rp-panel-scrim` / `rp-ui-panel` | ≤720px 覆盖式抽屉 |

跨组件状态约定：

- **忙碌**：禁用 + `rp-spinner` + 文案变化（导出三键 / 字体导入 / 列表刷新 / 检查更新等）。
- **聚焦**：`:focus-visible` = 2px 朱砂外描边（`@include m.focus-ring()`）；
  父级 `overflow:hidden` 会裁外描边时传 `-2px` 改内描边（分段控件等）。
- **选中**：朱砂描边语义（暖底 + 朱砂字 + 半粗），全 app 统一，不用实心填充。

## 3. 布局骨架（断点 720px，CSS 与 JS `matchMedia` 一致）

- **TopBar**：高 56px；seal（28×28 朱砂印章，点击回内容页）+ 品牌名/版本 +
  本地模式 chip（灰点标记；可点击，直达设置·接入并定位「接入」组）+ 当前字帖名 + 主题分段（浅色/深色/跟随系统）。
  （无保存态：Redux persist 同步落盘，产品无「未保存」概念，不显示任何保存指示。）
- **SideRail**：宽屏 88px（图标 + 文字标签）；底部固定区 = 设置入口（齿轮，打开 SettingsDialog）
  + 折叠钮（双 chevron，折叠即收起面板，仅留 rail）；窄屏 44px 纯图标条常驻。
- **SettingsDialog**（应用级）：按生命周期四分区，顺序固定——
  数据（一张卡四动作：配置 JSON 导出 / 导入 + 完整备份导出 / 导入；备份仅本地模式显示）/
  接入（本机内核端口固定与测试）/ 更新（检查更新 + 版本历史）/ 关于（资源来源 + 版本文案）；
  分区语义由 flat Group 标题承担（数据两卡合一为一张卡，不设分区小标题）。
  顶栏 chip 传入 `focusGroup="access"` 滚动并聚焦该区组标题（flat 组标题 `tabIndex=-1`
  支持程序化聚焦、不进 Tab 序）；侧栏入口不定位。
- **PanelFrame**：宽屏定宽 320px 右侧面板；窄屏转为覆盖式抽屉（点 rail 开、点遮罩 / Esc 关），
  scrim 暗化预览区。面板内容按任务分层：rail 四区 = 内容 / 版式 / 输出 / 字帖库；
  纸面字段（姓名 / 日期 / 页码 / 落款）归版式·页面与元信息，一键版式套用（快捷形态）归版式·整体风格；
  「输出」分区固定为三段 flat Group：输出方式（按钮区）/ 打印（缩放 + 页码范围）/
  导出（PDF / PNG 分辨率）；参数不再混排。
- **PreviewHost**：仅舞台槽；纸张卡片宽度由版式（毫米）决定，
  超出横向滚动；宽屏右下角缩放条（`- / % / +` 与「适应」）。
- 层级归属见 §1.5：外壳 25 / rail 26 / 顶栏 27 / 抽屉与遮罩 20–30 / 模态 50 / 菜单 120。

## 4. 无障碍基线（WCAG 2.1 AA）

- 对比度：正文与按钮组合全量 ≥4.5（`test/contrast.test.mjs`，明 / 暗 23 组）；
  真实页面 axe-core 违规清零（`test/a11y.e2e.test.mjs`）。
- 键盘：Tab 序由 DOM 序决定并经 `test/tab-order.e2e.test.mjs` 锁定；焦点可见性统一（§2）。
- 读屏：装饰性 svg 一律 `aria-hidden`；icon-only 按钮带 `aria-label`；dialog 标 `aria-modal`；
  浮层 `useFocusTrap` 圈定 + Esc 关闭 + 焦点返还；`.rp-skip-link` 直跳预览主区。
- 不只靠颜色：本地模式配灰点、选中态带描边、禁用滑杆降权 + 光标变化。

## 附：验证命令

```bash
npm test            # 10 个 node 守护 + vitest + 8 个 e2e
npm run build       # 单文件构建（含 lite）
```

守护与本文的对应：颜色/间距/行高 → `test/style-tokens.test.mjs`；字号 → `test/font-scale.test.mjs`；
ui 死件与 z 契约 → `test/ui-primitives.test.mjs`；窄屏结构 → `test/responsive.test.mjs`；
对比度 → `test/contrast.test.mjs`。
