/**
 * 样式令牌守护（B 视觉系统收敛，2026-12-07）。
 * 1. 颜色：样式层不得出现 hex 字面（唯一真源 = css/_palette.scss；_theme/_print 只做变量绑定）。
 * 2. 间距：gap / margin* / padding* 属性不得裸写 6px / 10px（一律 $space-1_5 / $space-2_5）。
 * 3. 字距 / 行高：不得出现裸 px（overlay 内 vmin calc 除外，白名单列举行）。
 * 运行：node test/style-tokens.test.mjs（由 npm test 串联）。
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
function collect(dir) {
	let out = [];
	for (const e of readdirSync(dir, { withFileTypes: true })) {
		const p = join(dir, e.name);
		if (e.isDirectory()) out = out.concat(collect(p));
		else if (e.name.endsWith('.scss')) out.push(p);
	}
	return out;
}

/* 1. hex 字面 */
const HEX_WHITELIST = new Set(['css/_palette.scss']);
const hexHits = [];
for (const f of [...collect(join(ROOT, 'css')), ...collect(join(ROOT, 'web/src'))]) {
	const rel = f.replace(ROOT + '/', '');
	if (HEX_WHITELIST.has(rel)) continue;
	readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
		if (/^\s*(\/\/|\/\*|\*)/.test(line)) return;
		const m = line.match(/#[0-9a-fA-F]{3,8}\b/);
		if (m) hexHits.push(`${rel}:${i + 1}  ${line.trim()}`);
	});
}
check('样式层无游离 hex 字面（色值一律 var(--…)；唯一真源 css/_palette.scss）',
	hexHits.length === 0, hexHits.slice(0, 8).join('，'));

/* 2. 间距裸 6px / 10px */
const spaceHits = [];
for (const f of collect(join(ROOT, 'web/src'))) {
	const rel = f.replace(ROOT + '/', '');
	readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
		const decl = line.match(/^\s*(gap|margin(?:-\w+)?|padding(?:-\w+)?)\s*:\s*(.+?);\s*$/);
		if (!decl) return;
		if (/\b(6|10)px\b/.test(decl[2])) spaceHits.push(`${rel}:${i + 1}  ${line.trim()}`);
	});
}
check('间距属性（gap/margin/padding）无裸 6px / 10px（走 $space-1_5 / $space-2_5）',
	spaceHits.length === 0, spaceHits.slice(0, 8).join('，'));

/* 3. line-height / letter-spacing 裸 px */
const LH_WHITELIST = new Set([
	'css/_sheet.scss:387', /* overlay 大字符号：vmin 驱动的 calc，非字阶档 */
]);
const lhHits = [];
for (const f of [...collect(join(ROOT, 'css')), ...collect(join(ROOT, 'web/src'))]) {
	const rel = f.replace(ROOT + '/', '');
	readFileSync(f, 'utf8').split('\n').forEach((line, i) => {
		if (!/(line-height|letter-spacing)\s*:/.test(line)) return;
		if (!/[0-9.]+px/.test(line)) return;
		if (LH_WHITELIST.has(`${rel}:${i + 1}`)) return;
		lhHits.push(`${rel}:${i + 1}  ${line.trim()}`);
	});
}
check('line-height / letter-spacing 无裸 px（字阶统一 var(--fs-*))',
	lhHits.length === 0, lhHits.slice(0, 8).join('，'));

if (failures.length) {
	console.error('样式令牌守护失败 ' + failures.length + ' 项');
	process.exit(1);
}
console.log('样式令牌守护通过（B 视觉系统收敛）');
