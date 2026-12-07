/**
 * 分段控件单源守护（node test/segmented-sources.test.mjs · A2 原语推广）。
 * 契约：`.rp-seg` 样式唯一真源是 web/src/ui/segmented.scss（容器胶囊规格 + 项
 * `.rp-seg-btn`，选中态 = 规范共识「暖底 --ui-active-warm + 朱砂字 + 半粗」）；
 * styles/main.scss 不得再定义该家族（含 focus 组旧行）；JSX 中分段控件一律走
 * ui/Segmented（手搓 `<div className="rp-seg">…<button>` 已收编，ResourceModeGroup
 * 为最后一件）；旧选择器 `.rp-seg button` 在样式层清零。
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

const segScss = read('web/src/ui/segmented.scss');
const mainScss = stripComments(read('web/src/styles/main.scss'));
const allCss = stripComments(appCss() + '\n' + previewCss());

/* ① 真源存在且选中态符合规范共识 */
assert.ok(/^\.rp-seg\s*\{/m.test(segScss), 'ui/segmented.scss 必须是 .rp-seg 基础真源');
assert.ok(/\.rp-seg-btn/.test(segScss), '缺少 .rp-seg-btn 项样式');
const activeBlock = segScss.match(/&\.is-active\s*\{([^}]*)\}/);
assert.ok(activeBlock, '缺少 .rp-seg-btn.is-active 选中态');
assert.ok(
	/var\(--ui-active-warm\)/.test(activeBlock[1]) && /var\(--cinnabar\)/.test(activeBlock[1])
		&& /font-weight:\s*600/.test(activeBlock[1]),
	'选中态必须为规范共识：暖底 --ui-active-warm + 朱砂字 + 半粗'
);
console.log('  ok  .rp-seg 真源唯一（ui/segmented.scss），选中态符合规范共识');

/* ② main.scss 不再定义 .rp-seg 家族（含 focus 组旧行） */
assert.ok(!/\.rp-seg[^\w-]/.test(mainScss), 'styles/main.scss 不得再出现 .rp-seg 规则（真源已迁至 ui/segmented.scss）');
assert.ok(!allCss.includes('.rp-seg button'), '样式层残留旧选择器 .rp-seg button');
console.log('  ok  main.scss / 全样式层无 .rp-seg 旧定义');

/* ③ JSX 中 rp-seg 字面只允许出现在原语自身（手搓即回归） */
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

const offenders = [];
for (const f of walkJsx()) {
	if (f === join(root, 'web/src/ui/Segmented.jsx')) continue;
	const lines = readFileSync(f, 'utf8').split('\n');
	lines.forEach((line, i) => {
		if (/rp-seg/.test(line)) offenders.push(f.replace(root + '/', '') + ':' + (i + 1) + ' ' + line.trim());
	});
}
assert.deepEqual(offenders, [], '以下文件仍手搓 rp-seg，请改用 ui/Segmented：\n' + offenders.join('\n'));
console.log('  ok  手搓 rp-seg 清零，仅 ui/Segmented.jsx 自身引用');

/* ④ 最后一件收编点：ResourceModeGroup 走原语 */
const rmg = read('web/src/ResourceModeGroup.jsx');
assert.ok(/<Segmented/.test(rmg), 'ResourceModeGroup 应收编到 <Segmented>');
assert.ok(/ariaLabelledBy="resourceModeLabel"/.test(rmg), '资源来源分组的标签关联应保持（ariaLabelledBy）');
console.log('  ok  ResourceModeGroup 收编完成且标签关联保持');

/* ⑤ 原语 API 契约 */
const segJsx = read('web/src/ui/Segmented.jsx');
assert.ok(/aria-labelledby=\{ariaLabelledBy\}/.test(segJsx), 'Segmented 应支持 ariaLabelledBy');
assert.ok(/role="group"/.test(segJsx), 'Segmented 应输出 role=group');
console.log('  ok  ui/Segmented API（role=group / ariaLabelledBy）');

console.log('分段控件单源守护通过（A2 原语推广）');
