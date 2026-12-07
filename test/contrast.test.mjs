/**
 * 主题对比度回归（node test/contrast.test.mjs · U1）。
 * 解析 css/ 的 SCSS 设计变量（亮色 :root / 暗色 html[data-theme=dark]，经 lib/css-sources.mjs 按目录收集）；
 * 颜色字面值真源在 css/_palette.scss，_theme 只做「常量 → CSS 变量」插值绑定，
 * 此处把插值引用解析回 palette 常量后按 WCAG 2.x 相对亮度公式计算「文本色 vs 背景色」，
 * 正文级要求 ≥4.5（AA）。变量调整时必须保持全表达标，避免无痕引入低对比。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { appCss, previewCss } from './lib/css-sources.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const css = previewCss();
const appText = appCss();

/* palette 常量表（插值写法的解析依据） */
const PAL = {};
const palText = readFileSync(join(ROOT, 'css/_palette.scss'), 'utf8');
for (const m of palText.matchAll(/\$([\w-]+)\s*:\s*(#[0-9a-fA-F]{3,6})/g)) PAL[m[1]] = m[2].toUpperCase();

/* 提取某个选择器块内的 --name: <hex | #{pal.$xxx}> 变量 */
function varsOf(selector) {
	const start = css.indexOf(selector + ' {');
	assert.ok(start >= 0, '未找到选择器 ' + selector);
	let end = css.indexOf('\n}', start);
	if (end < 0) end = css.length;
	const block = css.slice(start, end);
	const out = {};
	for (const m of block.matchAll(/(--[\w-]+)\s*:\s*(?:#\{pal\.(\$\S+?)\}|(#[0-9a-fA-F]{6}))\s*[;!]/g)) {
		const val = m[3] ? m[3] : PAL[m[2].replace('$', '')];
		assert.ok(val, selector + ' 内插值无法解析：' + m[0]);
		out[m[1]] = val.toUpperCase();
	}
	return out;
}

const light = varsOf(':root');
const dark = varsOf('html[data-theme="dark"]');

function luminance(hex) {
	const h = hex.replace('#', '');
	const ch = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
	const f = (c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
	return 0.2126 * f(ch[0]) + 0.7152 * f(ch[1]) + 0.0722 * f(ch[2]);
}

function ratio(a, b) {
	const la = luminance(a);
	const lb = luminance(b);
	const hi = Math.max(la, lb);
	const lo = Math.min(la, lb);
	return (hi + 0.05) / (lo + 0.05);
}

/* 解析某选择器块里的 background，并把 var(--x) 解析为该主题的变量值 */
function bgOf(text, selector, vars) {
	const start = text.indexOf(selector);
	assert.ok(start >= 0, '未找到选择器 ' + selector);
	const end = text.indexOf('\n}', start);
	const block = text.slice(start, end < 0 ? text.length : end);
	const m = block.match(/background:\s*([^;]+);/);
	assert.ok(m, selector + ' 缺少 background');
	let val = m[1].trim();
	const v = val.match(/^var\((--[\w-]+)\)$/);
	if (v) {
		assert.ok(vars[v[1]], '主题缺少变量 ' + v[1]);
		val = vars[v[1]];
	}
	return val;
}

/* 正文文本色（AA 4.5）与主按钮白字（AA 4.5）在各主题背景上的组合 */
const cases = [
	['--ink', ['--paper', '--sheet']],
	['--ink-soft', ['--paper', '--sheet', '--ui-subtle']],
	['--ink-faint', ['--paper', '--sheet']],
	['--cinnabar', ['--paper', '--sheet']],
	/* 强调态：当前项 / 激活 chip 的朱砂字压在暖底上（axe 曾在深色下报 3.99，此处固化） */
	['--cinnabar', ['--ui-active-warm']]
];

let failed = 0;
for (const [themeName, vars] of [['light', light], ['dark', dark]]) {
	for (const [fgKey, bgKeys] of cases) {
		const fg = vars[fgKey];
		assert.ok(fg, themeName + ' 缺少变量 ' + fgKey);
		for (const bgKey of bgKeys) {
			const bg = vars[bgKey];
			assert.ok(bg, themeName + ' 缺少变量 ' + bgKey);
			const r = ratio(fg, bg);
			const ok = r >= 4.5;
			if (!ok) failed++;
			console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${themeName.padEnd(5)} ${fgKey.padEnd(13)} on ${bgKey.padEnd(12)} ${r.toFixed(2)}`);
		}
	}
	/* 主按钮：白字压在实际生效的按钮底色上（暗色另有覆盖规则） */
	const btnBg = themeName === 'dark'
		? bgOf(css, 'html[data-theme="dark"] .rp-btn--primary', dark)
		: bgOf(appText, '.rp-btn--primary {', light);
	const btn = ratio('#FFFFFF', btnBg);
	if (btn < 4.5) failed++;
	console.log(`  ${btn >= 4.5 ? 'ok  ' : 'FAIL'} ${themeName.padEnd(5)} #FFFFFF      on ${btnBg}        ${btn.toFixed(2)}`);
}

assert.strictEqual(failed, 0, failed + ' 组对比度低于 AA 4.5');
console.log('');
console.log('对比度检查通过（明 / 暗两套主题，正文与按钮均 ≥4.5）');

/* 打印白底回归：@media print 的 html[data-theme] 覆盖块必须用 !important。
 * 该块与暗色定义同特异性（html + 一个属性选择器），只靠源码顺序取胜时，
 * 一旦 dark 定义被后加载（如构建产物顺序变化）打印就会输出深色纸张；
 * !important 使打印覆盖恒胜（2026-12-03 修复，Chrome 实测对照验证）。 */
const printStart = css.indexOf('@media print');
assert.ok(printStart >= 0, 'css/ 缺少 @media print');
const printBlock = css.slice(printStart);
const overrideStart = printBlock.indexOf('html[data-theme] {');
assert.ok(overrideStart >= 0, '@media print 内缺少 html[data-theme] 变量覆盖块');
const overrideEnd = printBlock.indexOf('\n}', overrideStart);
const override = printBlock.slice(overrideStart, overrideEnd < 0 ? printBlock.length : overrideEnd);
const decls = override.match(/--[\w-]+\s*:\s*[^;]+;/g) || [];
assert.ok(decls.length > 0, '打印变量覆盖块为空');
for (const d of decls) {
	assert.ok(/!\s*important/.test(d), '打印覆盖声明缺少 !important（会被同权重的暗色定义压过）：' + d.trim());
}
console.log('打印变量覆盖检查通过（' + decls.length + ' 条均带 !important）');
