/**
 * 窄屏布局不变量（node test/responsive.test.mjs · U2）。
 * 遮挡缺陷的根因是「遮罩与 rail / 顶栏在同一条层叠上下文里比层级」，
 * 这里把关键层级关系与断点一致性固化成断言，避免改样式时无声回归。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = readFileSync(join(root, 'web/src/styles.css'), 'utf8');
const panelJsx = readFileSync(join(root, 'web/src/Panel.jsx'), 'utf8');

function blockOf(text, selector) {
	const start = text.indexOf(selector);
	assert.ok(start >= 0, '未找到规则 ' + selector);
	const end = text.indexOf('\n}', start);
	return text.slice(start, end < 0 ? text.length : end);
}

function zIndexOf(block) {
	const m = block.match(/z-index:\s*(\d+)/);
	assert.ok(m, '规则缺少 z-index：' + block.slice(0, 60));
	return Number(m[1]);
}

/* 窄屏媒体块整体取出 */
const mediaStart = css.indexOf('@media (max-width: 720px) {');
assert.ok(mediaStart >= 0, 'styles.css 缺少 720px 断点');
const mediaEnd = css.indexOf('\n}', mediaStart);
const media = css.slice(mediaStart, mediaEnd);

/* JS 侧 matchMedia 与 CSS 断点必须一致，否则出现「逻辑窄屏 / 视觉宽屏」错配 */
assert.ok(panelJsx.includes("'(max-width: 720px)'"), 'Panel.jsx 的 matchMedia 断点与 styles.css 不一致');

const scrimZ = zIndexOf(blockOf(media, '.rp-panel-scrim'));
const railZ = zIndexOf(blockOf(media, '.rp-rail'));
const topbarZ = zIndexOf(blockOf(media, '.rp-topbar'));
const zoomZ = zIndexOf(blockOf(media, '.rp-zoombar'));

assert.ok(railZ > scrimZ, `rail 层级(${railZ})必须高于抽屉遮罩(${scrimZ})，否则打开后无法切分类`);
assert.ok(topbarZ > scrimZ, `顶栏层级(${topbarZ})必须高于抽屉遮罩(${scrimZ})，否则打开后无法导出/打印`);
assert.ok(zoomZ < scrimZ, `缩放条层级(${zoomZ})应低于遮罩(${scrimZ})，避免浮在暗化层上`);

console.log(`  遮罩 ${scrimZ} / rail ${railZ} / 顶栏 ${topbarZ} / 缩放条 ${zoomZ}`);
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

/* 侧栏折叠语义：宽屏 shell.is-collapsed 收起 .rp-panel；窄屏抽屉模式下必须恢复显示 */
assert.ok(/display:\s*none/.test(blockOf(css, '.rp-shell.is-collapsed .rp-panel')),
	'.rp-shell.is-collapsed .rp-panel 必须 display:none（宽屏收起设置面板）');
assert.ok(/\.rp-shell\.is-collapsed \.rp-panel\s*\{[^}]*display:\s*block/.test(media),
	'窄屏媒体块内必须恢复 .rp-shell.is-collapsed .rp-panel 显示，否则抽屉打不开');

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
