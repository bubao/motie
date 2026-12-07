# 更新日志

本项目所有显著变更均记录于此文档。

格式基于 [Keep a Changelog 1.1.0](https://keepachangelog.com/zh-CN/1.1.0/)，
并遵循 [语义化版本 2.0.0 (SemVer)](https://semver.org/lang/zh-CN/) 规范。

变更分组：**新增** / **变更** / **弃用** / **移除** / **修复** / **安全**。
本文件同时是 `motie changelog` / `history` 子命令的数据源：进行中的变更先写入
[Unreleased] 段（终端展示时自动跳过），发版时转为带版本号与日期的章节。

---

## [Unreleased]

### 新增

- 界面整体重设计落地：左侧四区导航（内容 / 样式 / 输出 / 字帖库）替代原 7 页签；
  窄屏（≤720px）改为 44px 图标 rail + 覆盖式抽屉，遮罩点击 / Esc / 关闭钮均可收起，
  Esc 关闭后焦点返还触发按钮。
- 内容面板重写：字帖类型 tabs 文案化，新增示例库（搜索 / 分类 / 收藏）、笔画库、
  内容工具（清洗排版 / 按字数截取 / 插入空白页，均走应用内撤销）与重复字统计。
- 样式面板重写：整体风格（练习方式四卡——范字临摹 / 逐字描红 / 节奏描红 / 纯临写，
  进阶组保留全部模板键，标签直觉化 + 白话说明）、字格 / 文字 / 页面细节四组折叠，
  展开态跨会话记忆；缩略图与预览同源 `Layout.cellRole`，不引入运行时元数据。
- 首屏空态改快速开始：大输入框直接成帖 + 三张场景卡（写一段话 / 笔画入门 / 打开 txt）
  + 最近使用（与字帖库同源，按更新时间取前 5）。
- 顶栏「设置…」对话框收编原「更多」页五组（导入导出 / 接入 / 数据备份 / 关于 / 检查更新），
  useFocusTrap 初始聚焦关闭钮。
- 分享二维码浮层（canvas 绘制 + 焦点圈定 + Esc / 遮罩关闭）。

### 变更

- 信息架构收敛：7 页 → 4 区；「更多」页取消，能力并入顶栏设置。
- 术语归一：「单元重复」→「重复练习」、「空临格」→「纯临写」、模板 normal「正常」→「范字临摹」、
  trace「整页描红」→「逐字描红」（`TEMPLATES` 与内容形态预置 `CONTENT_FORMS` 双处归一，
  lite vendor 副本同步、parity 守护覆盖）；此前进阶组「全部模板」与内容页「快捷形态」
  仍显示旧名的问题一并消除。收尾复查又补齐两处漏网：`CONTENT_FORMS` 的 repeat 名
  统一为「重复练习」（原仅 TEMPLATES 改名，「全部模板」/「快捷形态」两处仍两名并存）、
  lite 入口 meta description 的「整页描红」改为「逐字描红」。
  文档口径同步：README（功能对照表 / 特性列表 / 主界面截图更新为 M8 后新 UI）、doc/architecture
  模块清单与目录结构、desktop-architecture / web-features / faq / lite-kindle 中「更多」页与
  旧术语表述改为现行口径。
- 输出页重建：元信息组（默认折叠）+ 输出动作区（PDF / 打印 / PNG / 分享链接 / 分享二维码），
  打印缩放 / 范围 / PNG dpi 参数化；导出 hooks 与内核接口零改动。
- 字帖库重写（LibraryPanel）：行内重命名 / 删除二次确认 / 收藏星标 / 空态三态，
  搜索防抖 + 请求竞态守卫；常规链路由 ui-library-panel 单测覆盖。
- 本地字体管理器新外观（当前字体卡 / 导入 / 网络地址 / 系统字体三类来源结构不变）。
- 样式体系：SCSS token 层 + `_mixins`，新 UI 全部 `.rp-ui` 容器前缀、jsx 与 scss co-location。
- 分段控件收编（原语推广 A2）：设置对话框「第三方资源来源」的手搓分段改用
  `ui/Segmented`（标签关联改 `ariaLabelledBy`），与顶栏主题分段统一；选中态按
  《UI 设计规范》共识收敛为「暖底 + 朱砂字 + 半粗」（原顶栏白底、设置页暖底两套
  视觉并存），旧竖分隔线 / hover 底色残留随 `main.scss` 双源移除一并消除。
- 内容模型支持混合排版：汉字 / 数字 / 字母 / 带调字母 / 笔画名可在同一内容框逐字混排，
  每格携带 `kind`（han / text / stroke / control / blank）贯穿 parse → paginate →
  sheet-layout → 屏幕预览 / PDF；english / control 因词折行与图案阵列语义保留专用过滤。
- 内容页类型页签由 6 项收敛为 4 个语义入口（混合 / 英文 / 笔画 / 控笔）：数字 / 拼音
  解析已与汉字一致（混排），不再占独立 tab，可由「快捷形态」与备份恢复进入；`MODES`
  枚举保留以兼容旧备份的类型记忆，仅 UI 白名单 `CONTENT_TABS` 收敛。
- 屏幕预览的格子交互改为按 `cell.kind` 判定：逐字编辑的草稿过滤改用
  `isMixedRenderable`（任何可渲染字符可替换文本格），点击 / 双击 / 键盘进入编辑仅
  对控笔、笔画剪影格禁用（混排中其余格照常）；静态笔顺只收集 `kind === 'han'` 的字，
  不再受全局 Mode 排除。`findCellByKey` 返回值补 `kind`，`nextEditableKey` 跳过剪影格。
- 加固 number / pinyin 模式（无独立 tab，由快捷形态 / 备份恢复进入）的端到端回归：
  分享链接 `#s=` 往返与备份导入合并后模式、内容、推荐字格、类型记忆保持（含草稿策略
  不变）；真机验证 file:// 以分享链接启动恢复数字模式的完整链路。产物冒烟的
  file:// 已知边界补充「离线 vendor 构建的本地 ESM CORS 拦截」（浏览器直开降级，
  非缺陷；桌面壳同源注入不经此路径）。

### 移除

- 删除被替换的旧组件群（Panel / DocsPage / DocRow / DocsToolbar / DocsSaveBox /
  DocsEmptyState / LayoutPanel / MetaGroup / ModeTabs / OutputActions / ContentTools /
  旧 ContentPanel / SideRail / ShareQrModal / PreviewEmpty，共 15 个文件），
  删除前以 import 闭包核对零活件引用。
- 样式双源收编：`css/main.css` 拆为 SCSS（main + _theme/_sheet/_print）、
  `web/src/styles.css` 职责移交 `web/src/styles/main.scss`，两文件随重构移除。
- 重设计后的口径残留清理：守护与源码注释中旧样式文件名（main.css / styles.css）
  统一到现行真源（`css/**`、`web/src/**`，经 `test/lib/css-sources.mjs` 收集），
  涉及 font-scale / contrast / sheet-geometry 三处守护与 font.js / App.jsx 等注释，
  doc/web-features、desktop-architecture 同步；decision-log 作为时间线保留当时文件名。
- 清理无发射方的 `zitie:go-content` 事件监听（空态引导改走 store dispatch）。

### 修复

- 窄屏抽屉 Esc 关闭后焦点丢失到 body：rail 从未把触发按钮传给外壳，`triggerRef`
  恒为空使焦点返还未生效；现 `onChange(key, trigger)` 贯通并在单测锁定。
- 设置 / 分享二维码两个浮层的 `z-index: var(--layer-modal)` 引用了未定义 CSS 变量
  （整条声明被丢弃，弹层 DOM 在但视觉不可见），改用已定义 token。
- 字帖库搜索词未清空时另存 / 重命名导致条目不可见：保存的新帖名或改名后的标题不匹配当前
  搜索词时，列表按过滤刷新后该条目消失（保存成功却看不到）；现 doSave / doRename 成功后
  清空搜索词再刷新，保证结果立即可见，并补两条回归用例。
- 字帖库「打开中」的行仍显示 hover 反馈（禁用态不一致），hover 规则排除 `:disabled`。
- 宽屏面板被内容撑宽、UI 样式静默失效：M1 起 ui 样式误用 `.rp-ui` 祖先前缀而外壳
  根节点不带该类，统一改直接类选择器并在浏览器探针复核。
- 浏览器「打印」输出混入界面且字帖溢出成第二页：M8 重写外壳时 `.rp-shell` 与
  `.rp-skip-link` 丢了 v0.0.6 的 `no-print` 契约，侧栏 / 面板进入打印流并把纸张
  推过 A4 可打印区（CDP printToPDF 实测 2 页、页码落在第 2 页底）；现恢复排除并补
  防回归断言，复测为单页纯字帖（仅保留 ShowPageNo 配置的页码）。
- 本地模式持久化缺统一真源，config 双键双写引发四项实测缺陷：纯编辑后直接导出完整备份
  提示「没有可导出的本地数据」（快照键未写过）、已有备份只含上次 API 触发时刻的旧配置
  （产物丢失最新编辑）、导入备份包后设置类字段不生效（只进 mock 快照、配置主键未同步）、
  编辑内容后切字帖库等触发 mock 接口的操作会用内存态旧配置覆盖配置主键导致刷新丢内容。
  现统一以 `zitie.config` 为配置唯一真源：备份读取与合并以其为准、合并后同步回写主键，
  MockTransport.persist 不再反向覆盖；补 4 条 vitest 回归用例，CDP 四场景复测全绿。
- 「重复练习」模板下列数锁定为描红数 + 1，「每行格数」滑杆却仍可拖动（改了不生效，
  与已禁用的「格子大小」处理不一致）；现 repeat 态一并禁用并保留原提示文案，补回归断言。
- 快捷形态高亮非唯一：子集形态会被超集形态同时命中——套用「英文单词」（声明
  Mode/ZgType/Template/EngPairCase/CharScale）后「英文字母」（只声明 Mode+Template）
  也显示高亮，与原注释「避免英文三形态同时高亮」相悖；`formActive` 增补「超集遮蔽」
  判定（存在同样命中且 apply 键集合严格包含本形态的其他形态时不点亮），保证最多一个
  高亮，补回归用例（套用后仅「英文单词」active）。
- 英文词行的字母 span 缺列表 key，渲染含英文内容的字帖时控制台刷 React
  `unique "key"` 警告（CDP 实测捕获）；现补 `key={wordKey-ci}`，并以 vitest 监听
  console.error 断言渲染 `.eng-word` 时无该警告。
- 内容框「只能写当前类型字符」导致自定义字帖无法混排：汉字模式下 `1/2/a` 被静默丢弃
  （输入「天1地2a」预览只剩「天地」）；现按混合可渲染集逐字判定，数字 / 字母 / 带调
  字母按文本格绘制，number / pinyin / 笔画页签同步放宽（english / control 除外）。
- 控笔图案点击只改默认图案、不写入内容（「点了也没录入到内容里面」）：现点击在图形序列
  光标处插入对应图形字符，保持焦点与选区，并补单测断言 textarea 同步。
- 设置对话框底部设置项被裁切且无滚动提示：加高首屏（常规视口完整呈现全部分组），
  滚动区常显细滚动条 + `min-height:0` 收缩契约，矮视口仍可靠滚动到达。
- 控笔 / 笔画按钮被通用 `.rp-tpl button{width:100%}` 拉成通栏（`:hover` 态同分覆盖）：
  以更高特异性还原 38×34 / 58×46 网格，含 `:hover` 规则。

### 维护

- 回归体系升级：9 项 node 守护（含 responsive / 交互一致性 / lite-parity / api-contract）
  + vitest 298 例 + 8 项浏览器 e2e（a11y / tab-order / real-backend / sw / lite-serve 等），
  守护断言对象由构建产物改为源码真源，避免删旧件后守护陪葬。
- 基础样式层 `web/src/styles/main.scss` 保留（仍服务全站基础类），仅将外壳职责的
  遮罩 / 缩放条层级收归 `ui/app-shell.scss`，消除双源。
- 两个浏览器 e2e（探测闭环 / lite 服务模式）的 Chrome `--user-data-dir` 改为用后即清，
  不再按 PID 在 /tmp 累积 profile 目录（对齐其余 e2e 的自洁做法）。
- a11y e2e 增补打印媒体场景：`Emulation.setEmulatedMedia({media:'print'})` 下断言外壳
  （.rp-shell）与跳转链接 computed display=none、字帖纸张可见，并先切深色主题验证
  纸张仍为亮色底（#FFFEF8——深色模式做字帖、打印 / PDF 必须白纸黑字的交叉契约）；
  与源码 class 守护（responsive）、首启 console 守护（smoke）共同构成打印契约的守护网。
- 同文件增补「跟随系统」场景：模拟 prefers-color-scheme 深色 / 浅色，断言默认主题
  Theme='system' 下 data-theme 解析正确且随系统切换实时更新（此前仅覆盖手动两态）。
- smoke 首启健康扩展为双轮：`bootHealth()` 对完整版与练字版单文件各起一次干净 profile，
  练字版额外断言 file:// 直开渲染出字格（Kindle 等价入口；其 `/api/fonts` CORS 降级
  列入已知白名单）。
- 架构治理（UI/架构阶段 A）：z 层级重立为 `web/src/styles/_tokens.scss` 单一真源
  （12 个语义 token 替代原 9 个名实不符项 + `utils/layers.ts` 死引用；样式层 15 处裸
  z-index 全量 token 化），`responsive.test.mjs` 同步按 token 取值断言层级关系。
- 架构治理·死件清除：`main.scss` 中 M8 迁移后残留的 50 个 jsx 零消费类
  （顶栏 / rail / panel / docs / shareqr 等）逐块删除，2456 → 1675 行；判定以
  「jsx 子串零消费 + 人工复核拼接写法」双证，宽屏 / 窄屏截图复验无视觉回归。
- 新增守护 `test/ui-primitives.test.mjs` 并入 `npm test`：ui/ 组件无死件、
  z-index 无裸值、token 定义↔消费双向完备；`ui/Group` 类名前缀化收口双 Group 撞车。
- 视觉系统收敛（UI/架构阶段 B）：颜色字面值收敛到唯一真源 `css/_palette.scss`
  （亮 / 暗常量），`_theme.scss` 改为「常量 → CSS 变量」插值绑定，打印与纸面控件的
  强制亮色复用同一常量；新增反白档 `--on-accent`，组件内 5 处 `#fff` 归一。
- 间距补档：`_tokens.scss` 增 `$space-1_5: 6px / $space-2_5: 10px`，样式层 50 处
  6/10px 裸值 token 化；新增守护 `test/style-tokens.test.mjs`（无游离 hex /
  间距无裸 6/10px / 行高字距无裸 px）并入 `npm test`。
- 新增 `doc/ui-design-spec.md`《UI 设计规范 v1》：令牌表（颜色 / 字号 / 间距 / 圆角阴影 /
  层级 z）、组件清单与状态约定、布局骨架尺寸、无障碍基线；文中路径 / 令牌经脚本抽查存在。
- 体验打磨 pass（阶段 D，CDP 逐屏走查）：① 窄屏抽屉遮罩改为跟随开合状态
  （基础 `display:none`，仅 `.is-open` 显示），消除未开抽屉也常驻暗化预览区；
  ② 窄屏顶栏折行后改 `height:auto`，次行操作不再溢出压到纸张；
  ③ 缩放条降层规则提权为 `.rp-ui .rp-zoombar`，避免被 `main.scss` 基础规则覆盖回
  高层级、浮在抽屉面板之上。三项均在 `responsive.test.mjs` 配回归断言。
- 按钮体系收编（原语推广 A1）：取证发现 `ui/Button` 的样式与裸 `rp-btn` 并不等价
  （产物中 main.scss 旧基础规则位置更晚、实际生效，覆盖 ui/button.scss 新规格），
  且变体命名双轨（`rp-btn-primary` / `rp-btn-sm` 与 BEM `--primary` 并存）。现以
  `web/src/ui/button.scss` 为按钮唯一真源，基础规格按「迁移前实际生效」迁入
  （视觉零变化），变体统一为 `.rp-btn--primary` / `.rp-btn--sm`，暗色覆盖同步改名；
  53 处静态类裸 `<button class="rp-btn…">` 收编为 `<Button>`（Menu 触发钮 /
  FilePickButton label 等特殊交互件登记保留）；新增守护 `test/button-sources.test.mjs`
  （单源 + 旧名清零 + 裸 button 白名单）并入 `npm test`。
- 分段控件单源（承 A1）：`.rp-seg` 家族从 `styles/main.scss` 迁入 `ui/segmented.scss`
  （含 focus 组旧行），手搓用法清零；新增守护 `test/segmented-sources.test.mjs`
  （真源 / 旧选择器清零 / jsx 手搓清零 / ResourceModeGroup 收编点）并入 `npm test`。
- 原语推广收口（A3）：`.rp-range` 本体外观整套（含伪元素轨道/滑块、disabled）从
  `styles/main.scss` 迁入 `ui/slider.scss`，focus 由 `m.focus-ring` 承担；
  字段间距去双源——`ui/field.scss` 的 `.rp-field` 不再重复声明 margin-bottom
  （间距真源在基础层），`ui/Field` 增 `htmlFor` 支持并在预设字段落地（label 读屏关联）。
  新增守护 `test/primitives-single-source.test.mjs` 并入 `npm test`。
  经勘察登记保留：Select 裸用（sort select 与相邻输入框刻意配套、进阶区灰底为次级
  层次）、Field 手搓件（hint 类混杂 / rp-check 顺序特殊，视觉已统一，不收编）。
- 分组组件单源（原语推广）：取证发现双 Group 并存——根 `web/src/Group.jsx`（静态
  `.rp-group`，14 处引用）与 `ui/Group.jsx`（折叠卡片 `.rp-ui-group`），且样式面板出现
  同名双标题（卡片「字格」内嵌静态「字格」、卡片「文字」内嵌静态「文字」）。现删除根
  组件、收编为 `ui/Group` 的 `variant="card" | "flat"` 两形态（flat 规格逐值照搬原
  main.scss 规则、视觉零变化）；GridPanel / TextPanel 删除外层同名组包裹（内部
  「颜色」「格线」改 flat），设置框五组与预设 / 纸张组改 flat variant；样式真源迁至
  `ui/group.scss`。新增守护 `test/group-sources.test.mjs`（根组件不存在 / import 指向
  ui / 裸 rp-group 清零 / flat 消费者齐全）并入 `npm test`。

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
