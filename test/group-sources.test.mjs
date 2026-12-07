/**
 * Group 单源守护（node test/group-sources.test.mjs · 原语收编）。
 * 契约：分组唯一真源是 web/src/ui/Group.jsx（card / flat 两 variant）+
 * ui/group.scss；web/src/Group.jsx 已删除，任何文件 import Group 必须指向
 * ui/Group.jsx；样式层不得再出现裸 .rp-group 家族；设置框与样式面板子分区
 * 一律 variant="flat"，卡片内部不再有同名重复组标题。
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join, resolve } from 'node:path';
import { appCss } from './lib/css-sources.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

function stripComments(text) {
	return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/* ① 根目录旧组件已删除，单源唯一 */
assert.ok(!existsSync(join(root, 'web/src/Group.jsx')), 'web/src/Group.jsx 应已删除（Group 单源在 ui/Group.jsx）');
console.log('  ok  web/src/Group.jsx 不存在（单源唯一）');

/* ② 样式层无裸 .rp-group 家族（rp-ui-group 除外），注释不计 */
const cssNoComment = stripComments(appCss());
assert.ok(!/\.rp-group(?![\w-])/.test(cssNoComment), '样式层残留裸 .rp-group 规则（真源仅 rp-ui-group）');
const groupScss = read('web/src/ui/group.scss');
assert.ok(/^\.rp-ui-group\s*\{/m.test(groupScss), 'ui/group.scss 必须是 .rp-ui-group 基础真源');
assert.ok(/^\.rp-ui-group--flat\s*\{/m.test(groupScss), '缺少 .rp-ui-group--flat 变体（顶层写法）');
console.log('  ok  .rp-ui-group / --flat 真源在 ui/group.scss，裸 rp-group 清零');

/* ③ JSX import Group 必须指向 ui/Group.jsx */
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
const TARGET = resolve(join(root, 'web/src/ui/Group.jsx'));
const badImports = [];
for (const f of walkJsx()) {
	const lines = readFileSync(f, 'utf8').split('\n');
	lines.forEach((line, i) => {
		const m = line.match(/import\s*\{\s*Group\s*\}\s*from\s*['"]([^'"]+)['"]/);
		if (!m) return;
		const resolved = resolve(dirname(f), m[1]);
		if (resolved !== TARGET) badImports.push(f.replace(root + '/', '') + ':' + (i + 1) + ' -> ' + m[1]);
	});
}
assert.deepEqual(badImports, [], '以下 Group import 未指向 ui/Group.jsx：\n' + badImports.join('\n'));
console.log('  ok  所有 Group import 均指向 ui/Group.jsx');

/* ④ Group 原语自身：variant 分支与 flat 输出 */
const groupJsx = read('web/src/ui/Group.jsx');
assert.ok(/variant\s*=\s*'card'/.test(groupJsx), 'Group 应声明默认 variant card');
assert.ok(/variant\s*===\s*'flat'/.test(groupJsx), 'Group 应有 flat 分支');
assert.ok(/rp-ui-group--flat/.test(groupJsx), 'Group flat 分支应输出 rp-ui-group--flat');
console.log('  ok  ui/Group 支持 card / flat 两 variant');

/* ⑤ flat 消费者齐全且无同名重复组 */
const FLAT_CONSUMERS = [
	['web/src/DataGroup.jsx', '数据'],
	['web/src/ResourceModeGroup.jsx', '资源来源'],
	['web/src/UpdateGroup.jsx', '更新'],
	['web/src/AccessGroup.jsx', '接入'],
	['web/src/PresetGroup.jsx', '预设'],
	['web/src/PageGroup.jsx', '纸张'],
];
for (const [file, title] of FLAT_CONSUMERS) {
	const src = read(file);
	assert.ok(src.includes('<Group title="' + title + '" variant="flat">'), file + ' 的「' + title + '」组应使用 variant="flat"');
}
/* S3：设置数据两卡合一——ConfigJsonField / BackupField 只出 field，不自带 Group */
for (const f of ['web/src/SettingsIO.jsx', 'web/src/BackupGroup.jsx']) {
	assert.ok(!read(f).includes('<Group'), f + ' 不应再包 Group（由 DataGroup 统一收口）');
}
const gridPanel = read('web/src/GridPanel.jsx');
assert.ok(!gridPanel.includes('title="字格"'), 'GridPanel 不应再保留外层「字格」组（与 StylePanel 四卡片同名重复）');
for (const t of ['颜色', '格线']) {
	assert.ok(gridPanel.includes('<Group title="' + t + '" variant="flat">'), 'GridPanel「' + t + '」组应使用 variant="flat"');
}
const textPanel = read('web/src/TextPanel.jsx');
assert.ok(!textPanel.includes('title="文字"'), 'TextPanel 不应再保留外层「文字」组（与 StylePanel 四卡片同名重复）');
console.log('  ok  flat 消费者齐全，样式面板无同名重复组');

console.log('Group 单源守护通过（原语收编）');
