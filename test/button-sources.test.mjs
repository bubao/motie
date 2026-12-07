/**
 * 按钮体系单源守护（node test/button-sources.test.mjs · A1 原语推广）。
 * 契约：`.rp-btn` 样式唯一真源是 web/src/ui/button.scss（迁移前实际生效的旧规格 +
 * BEM 变体 `--primary` / `--sm`）；styles/main.scss 不得再定义该家族；
 * JSX 中通用按钮一律走 ui/Button（仅 Menu 触发钮因需 ref 保留复合类白名单）；
 * 旧名 `rp-btn-primary` / `rp-btn-sm` 全库清零。
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { appCss, previewCss } from './lib/css-sources.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

/* 去注释，避免注释里的类名被当规则命中 */
function stripComments(text) {
	return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

const buttonScss = read('web/src/ui/button.scss');
const mainScss = stripComments(read('web/src/styles/main.scss'));
const allCss = appCss() + '\n' + previewCss();

/* ① 真源存在且变体齐全 */
assert.ok(/^\.rp-btn\s*\{/m.test(buttonScss), 'ui/button.scss 必须是 .rp-btn 基础真源');
assert.ok(/^\.rp-btn--primary\s*\{/m.test(buttonScss), '缺少 .rp-btn--primary 变体（顶层写法）');
assert.ok(/^\.rp-btn--sm\s*\{/m.test(buttonScss), '缺少 .rp-btn--sm 变体（顶层写法）');

/* ② main.scss 不再定义 .rp-btn 家族（基础 / 变体 / 上下文覆写） */
assert.ok(!/\.rp-btn[^\w-]/.test(mainScss), 'styles/main.scss 不得再出现 .rp-btn 规则（真源已迁至 ui/button.scss）');

/* ③ 旧变体名全库清零（scss + jsx） */
const oldNames = ['rp-btn-primary', 'rp-btn-sm'];
for (const name of oldNames) {
	assert.ok(!allCss.includes(name), '样式层残留旧变体名 ' + name);
		const hit = walkJsx().find((f) => readFileSync(f, 'utf8').includes(name));
		assert.ok(!hit, 'jsx 残留旧变体名 ' + name + '（' + hit + '）');
}
console.log('  ok  .rp-btn 真源唯一（ui/button.scss），旧变体名清零');

/* ④ 裸 <button> 且类含 rp-btn 的，只允许 Menu 触发钮（需 ref，无法收编） */
var jsxFilesCache = null;
function walkJsx() {
	if (jsxFilesCache) return jsxFilesCache;
	const out = [];
	(function walk(dir) {
		for (const name of readdirSync(dir)) {
			const p = join(dir, name);
			if (statSync(p).isDirectory()) walk(p);
			else if (name.endsWith('.jsx')) out.push(p);
		}
	})(join(root, 'web/src'));
	jsxFilesCache = out;
	return out;
}

const ALLOWED_COMBO = ['rp-menu-trigger', 'rp-btn'];
const offenders = [];
for (const f of walkJsx()) {
	const lines = readFileSync(f, 'utf8').split('\n');
	lines.forEach((line, i) => {
		if (!/<button/.test(line)) return;
		const tag = line;
		const m = tag.match(/className="([^"]*)"/);
		if (!m || !/\brp-btn\b/.test(m[1])) return;
		const classes = m[1].trim().split(/\s+/).filter(Boolean);
		const allowed = classes.length === ALLOWED_COMBO.length
			&& ALLOWED_COMBO.every((c) => classes.includes(c));
		if (!allowed) offenders.push(f.replace(root + '/', '') + ':' + (i + 1) + ' ' + m[1]);
	});
}
assert.deepEqual(offenders, [], '以下裸 <button> 仍在裸用 rp-btn，请改用 ui/Button：\n' + offenders.join('\n'));
console.log('  ok  裸 <button> 的 rp-btn 用法仅剩 Menu 触发钮白名单');

/* ⑤ Button 原语自身输出契约 */
const btnJsx = read('web/src/ui/Button.jsx');
assert.ok(/rp-btn--primary/.test(btnJsx) && /rp-btn--sm/.test(btnJsx), 'Button 应输出 BEM 变体类');
console.log('  ok  ui/Button 输出 rp-btn / --primary / --sm');

console.log('按钮体系单源守护通过（A1 原语推广）');
