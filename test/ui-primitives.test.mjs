/**
 * ui 原语与层级契约守护（A 架构治理，2026-12-07）。
 * 1. ui/ 下每个组件至少被一个外部文件引用（无死件）。
 * 2. z-index 全量 token 化：样式中无裸数字值；t.$z-* 引用均在 _tokens.scss 有定义；
 *    每个 $z-* token 至少被引用一次（无摆设 token）。真源：web/src/styles/_tokens.scss。
 * 运行：node test/ui-primitives.test.mjs（由 npm test 串联）。
 */
'use strict';

import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const failures = [];
function check(name, cond, detail) {
	if (cond) console.log('  ok  ' + name);
	else { failures.push(name + (detail ? '：' + detail : '')); console.log('  FAIL ' + name + (detail ? '：' + detail : '')); }
}

/* ---------- 1. ui/ 组件无死件 ---------- */
function walkJsx(dir) {
	let out = [];
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) out = out.concat(walkJsx(p));
		else if (/\.(jsx|tsx)$/.test(e.name)) out.push({ name: p, text: readFileSync(p, 'utf8') });
	}
	return out;
}
const all = walkJsx(join(ROOT, 'web/src'));
const uiDir = join(ROOT, 'web/src/ui');
const uiFiles = readdirSync(uiDir).filter((f) => f.endsWith('.jsx'));
const consumers = new Map();
for (const f of uiFiles) consumers.set(f, []);
for (const { name, text } of all) {
	for (const f of uiFiles) {
		if (name === join(uiDir, f)) continue;
		if (text.includes('/' + f) || text.includes('./' + f) || text.includes('../' + f)) consumers.get(f).push(name);
	}
}
/* 保留未接入组件（有测试覆盖、外壳暂未消费）：
 * Menu.jsx——WKWebView 下 .rp-menu-trigger 展开指示对齐异常，设置入口已回归
 * SideRail 底部，见 doc/decision-log.md（2026-12-07）。勿在壳内偷偷引回来。 */
const KEPT_UNWIRED = ['Menu.jsx'];
const dead = [];
for (const [f, cs] of consumers) if (!cs.length && !KEPT_UNWIRED.includes(f)) dead.push(f);
check('ui/ 每个组件都有外部消费者（无死件，白名单 ' + KEPT_UNWIRED.join('/') + '）',
	dead.length === 0, dead.join('，'));

/* ---------- 2. z 层级契约 ---------- */
const tokensScss = readFileSync(join(ROOT, 'web/src/styles/_tokens.scss'), 'utf8');
const defined = new Set();
for (const m of tokensScss.matchAll(/(\$z-[a-z-]+)\s*:\s*\d+/g)) defined.add(m[1]);

function collectScss(dir) {
	let parts = [];
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) parts = parts.concat(collectScss(p));
		else if (e.name.endsWith('.scss')) parts.push(readFileSync(p, 'utf8'));
	}
	return parts;
}
const styleText = collectScss(join(ROOT, 'css')).concat(collectScss(join(ROOT, 'web/src'))).join('\n');

const literal = [...styleText.matchAll(/z-index:\s*(\d+)/g)].map((m) => m[0]);
check('样式层 z-index 全部 token 化（无裸数字）', literal.length === 0, literal.slice(0, 5).join('，'));

const used = new Set();
for (const m of styleText.matchAll(/t\.(\$z-[a-z-]+)/g)) used.add(m[1]);
const undefinedRefs = [...used].filter((t) => !defined.has(t));
check('引用的 $z-* token 均已定义', undefinedRefs.length === 0, undefinedRefs.join('，'));
const unusedTokens = [...defined].filter((t) => !used.has(t));
check('每个 $z-* token 均有消费者（无摆设层级）', unusedTokens.length === 0, unusedTokens.join('，'));

if (failures.length) {
	console.error('ui 原语 / 层级契约守护失败 ' + failures.length + ' 项');
	process.exit(1);
}
console.log('ui 原语与层级契约守护通过（A 架构治理）');
