/**
 * 窄屏布局不变量（node test/responsive.test.mjs · U2）。
 * 层级与断点的真源：web/src/ui/app-shell.scss（M8 把遮罩 / 缩放条层级从 styles/main.scss 收归外壳）
 * + web/src/App.jsx 的 matchMedia。旧 Panel.jsx / 旧 rail 样式已删（M8），不再作为断言对象。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { appCss } from './lib/css-sources.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = appCss();
const appShell = readFileSync(join(root, 'web/src/ui/app-shell.scss'), 'utf8');
const appJsx = readFileSync(join(root, 'web/src/App.jsx'), 'utf8');
const tokensScss = readFileSync(join(root, 'web/src/styles/_tokens.scss'), 'utf8');

function blockOf(text, selector) {
	const start = text.indexOf(selector);
	assert.ok(start >= 0, '未找到规则 ' + selector);
	const end = text.indexOf('\n}', start);
	return text.slice(start, end < 0 ? text.length : end);
}

function zIndexOf(block) {
	let m = block.match(/z-index:\s*(\d+)/);
	if (m) return Number(m[1]);
	/* A2 起层级一律引用 tokens（web/src/styles/_tokens.scss 为唯一真源），此处解析 token 取值 */
	m = block.match(/z-index:\s*t\.(\$z-[\w-]+)/);
	assert.ok(m, '规则缺少 z-index：' + block.slice(0, 60));
	const tm = tokensScss.match(new RegExp('\\' + m[1] + '\\s*:\\s*(\\d+)'));
	assert.ok(tm, 'token 未定义：' + m[1]);
	return Number(tm[1]);
}

/* 窄屏媒体块整体取出（外壳是真源） */
const mediaStart = appShell.indexOf('@media (max-width: 720px) {');
assert.ok(mediaStart >= 0, 'app-shell.scss 缺少 720px 断点');
const mediaEnd = appShell.indexOf('\n}', mediaStart);
const media = appShell.slice(mediaStart, mediaEnd);

/* JS 侧 matchMedia 与 CSS 断点必须一致，否则出现「逻辑窄屏 / 视觉宽屏」错配 */
assert.ok(appJsx.includes("'(max-width: 720px)'"), 'App.jsx 的 matchMedia 断点与 app-shell.scss 不一致');

/* 层级：遮罩压住预览区与缩放条，但不得盖住 rail / 顶栏 / 抽屉面板
 * （否则抽屉打开后无法切分类、导出，或面板被自己的遮罩挡住） */
const scrimZ = zIndexOf(blockOf(media, '.rp-panel-scrim'));
const shellZ = zIndexOf(blockOf(media, '.rp-shell'));
const railZ = zIndexOf(blockOf(media, '.rp-ui-rail'));
const topbarZ = zIndexOf(blockOf(media, '.rp-ui-topbar'));
const panelZ = zIndexOf(blockOf(media, '.rp-ui-panel'));
const zoomZ = zIndexOf(blockOf(media, '.rp-zoombar'));

assert.ok(shellZ > scrimZ, `shell 层级(${shellZ})必须高于抽屉遮罩(${scrimZ})`);
assert.ok(railZ > scrimZ, `rail 层级(${railZ})必须高于抽屉遮罩(${scrimZ})，否则打开后无法切分类`);
assert.ok(topbarZ > scrimZ, `顶栏层级(${topbarZ})必须高于抽屉遮罩(${scrimZ})，否则打开后无法导出/打印`);
assert.ok(panelZ > scrimZ, `面板层级(${panelZ})必须高于抽屉遮罩(${scrimZ})`);
assert.ok(zoomZ < scrimZ, `缩放条层级(${zoomZ})应低于遮罩(${scrimZ})，避免浮在暗化层上`);

console.log(`  遮罩 ${scrimZ} / shell ${shellZ} / rail ${railZ} / 顶栏 ${topbarZ} / 面板 ${panelZ} / 缩放条 ${zoomZ}`);
console.log('窄屏布局不变量通过（层级关系 + 断点一致）');

/* WebKit（macOS 壳）专属回归：示例卡片是 <button> + column flex，其 UA 样式会让子项
 * 按内容定宽/居中而非拉伸到卡片宽度；缺少 align-items:stretch 与 min-width:0 时，
 * 长预览文字会撑出卡片与面板（Chrome 下恰好不触发，只有 app 端可见）。 */
const sampleMain = blockOf(css, '.rp-sample-main {');
assert.ok(/align-items:\s*stretch/.test(sampleMain), '.rp-sample-main 必须显式 align-items: stretch（WebKit button UA 默认不拉伸子项）');

for (const sel of ['.rp-sample-name {', '.rp-sample-text {']) {
	const b = blockOf(css, sel);
	assert.ok(/min-width:\s*0/.test(b), `${sel} 必须显式 min-width: 0，否则 WebKit 按 min-content 撑开盒子`);
}

console.log('示例卡片 WebKit 收缩规则通过（align-items + min-width）');

/* rail 折叠重排：.rp-shell 作为 flex item 必须可收缩。
 * WebKit 对 automatic minimum size 的计算与 Chrome 不同，缺 min-width:0 时
 * rail 已折成 32px、但 shell 与面板位置不动（app 端现象「侧边栏没缩回去」）。 */
const shellBlock = blockOf(css, '.rp-shell {');
assert.ok(/min-width:\s*0/.test(shellBlock), '.rp-shell 必须显式 min-width: 0，否则 WebKit 下折叠后侧栏不随 rail 左移');

/* 示例名可断行：长串（含无空格）在 WebKit 下按 min-content 撑开溢出卡片 */
const sampleName = blockOf(css, '.rp-sample-name {');
assert.ok(/overflow-wrap:\s*(break-word|anywhere)/.test(sampleName), '.rp-sample-name 需 overflow-wrap 断词，避免长名撑出卡片');

console.log('rail 折叠重排与示例名断词规则通过');

/* 侧栏折叠语义：宽屏 shell.is-collapsed 收起 .rp-ui-panel；窄屏抽屉模式下必须恢复显示 */
assert.ok(/display:\s*none/.test(blockOf(css, '.rp-shell.is-collapsed .rp-ui-panel')),
	'.rp-shell.is-collapsed .rp-ui-panel 必须 display:none（宽屏收起设置面板）');
assert.ok(/\.rp-shell\.is-collapsed \.rp-ui-panel\s*\{[^}]*display:\s*block/.test(media),
	'窄屏媒体块内必须恢复 .rp-shell.is-collapsed .rp-ui-panel 显示，否则抽屉打不开');

/* 示例卡片 WebKit 定宽：button 在 WebKit 下按内容定宽会撑出卡片，需显式 100% */
for (var ws of ['.rp-sample-main {', '.rp-sample-name {', '.rp-sample-text {']) {
	assert.ok(/width:\s*100%/.test(blockOf(css, ws)), ws + ' 必须 width: 100%（WebKit button 不定宽会被内容撑开）');
}

console.log('侧栏折叠语义与示例卡片定宽规则通过');

/* dev 联调：/api 必须同源代理到本机内核，且端口取自 typegen 产物 meta.json
 * （由 Go internal/config 生成；不写死、也不正则解析 Go 源码）；
 * 否则探测会直连内核触发 CORS，写请求被 sameOrigin 403 */
const viteCfg = readFileSync(join(root, 'vite.config.mjs'), 'utf8');
assert.ok(/generated\/meta\.json/.test(viteCfg),
	'vite.config.mjs 应从 web/src/generated/meta.json 读取后端端口，不得写死');
assert.ok(!/DefaultPort\s*=/.test(viteCfg),
	'vite.config.mjs 不应再解析 Go 源码取端口（改用 meta.json）');
assert.ok(/server\s*:\s*\{[\s\S]*proxy\s*:\s*\{[\s\S]*\/api/.test(viteCfg),
	'dev server 必须把 /api 代理到本机内核（同源，避免 CORS）');

console.log('dev 同源代理与端口单一来源规则通过');

/* 打印排除（CDP 实测回归）：外壳（shell / skip link）必须带 no-print。
 * 丢失后浏览器打印会把侧栏 / 面板打进 PDF，且 shell 高度把字帖纸张推过 A4
 * 可打印区、溢出成第二页（页码落在第 2 页底）；skip link 为 fixed，打印流位置不可控。 */
assert.ok(/rp-shell no-print/.test(appJsx), '.rp-shell 必须带 no-print（打印 / PDF 只输出字帖纸张）');
assert.ok(/rp-skip-link no-print/.test(appJsx), '.rp-skip-link 必须带 no-print（fixed 元素不进打印流）');

console.log('打印外壳排除规则通过');

/* D 走查修复回归（CDP 实测定位）：
 * ① 抽屉遮罩必须跟随开合状态——基础 display:none，窄屏仅 .is-open 才显示。
 *    旧实现窄屏无条件 display:block，未开抽屉也常驻暗化预览区。 */
const scrimBase = blockOf(appShell, '.rp-panel-scrim {');
assert.ok(/display:\s*none/.test(scrimBase), '.rp-panel-scrim 基础规则必须 display:none');
const scrimMedia = blockOf(media, '.rp-panel-scrim.is-open');
assert.ok(/display:\s*block/.test(scrimMedia), '窄屏遮罩只能在 .is-open 时 display:block');
assert.ok(!/\.rp-panel-scrim\s*\{[^}]*display:\s*block/.test(media),
	'窄屏媒体块内不得有无条件 display:block 的 .rp-panel-scrim（未开抽屉会暗化预览）');
assert.ok(/rp-panel-scrim.*is-open/.test(appJsx) && /drawerOpen/.test(appJsx),
	'App.jsx 遮罩需按 drawerOpen 状态拼接 is-open 类');

console.log('抽屉遮罩状态化规则通过');

/* ② 窄屏顶栏折行后高度交给内容：固定 56px 时次行操作溢出容器、压到纸张上（实测 scrollH 79 > 56） */
const topbarMedia = blockOf(media, '.rp-ui-topbar');
assert.ok(/height:\s*auto/.test(topbarMedia), '窄屏顶栏必须 height:auto（折行约 79px，固定 56px 会溢出）');

console.log('窄屏顶栏折行高度规则通过');

/* ③ 缩放条降层选择器必须带 .rp-ui 提权：main.scss 的基础 .rp-zoombar 在产物中晚于此文件，
 *    同权重会被它覆盖回 25，导致缩放条浮在抽屉面板之上（实测 elementFromPoint 命中 rp-zoom-btn） */
assert.ok(/\.rp-ui \.rp-zoombar\s*\{/.test(media),
	'窄屏缩放条降层规则必须写作 .rp-ui .rp-zoombar（提权防 main.scss 覆盖）');

console.log('窄屏缩放条降层提权规则通过');
