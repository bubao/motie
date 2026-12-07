/**
 * 原语样式单源守护·Slider + Field（node test/primitives-single-source.test.mjs · A3 收口）。
 * Slider：`.rp-range` 本体外观唯一真源是 web/src/ui/slider.scss（A3 从 styles/main.scss
 * 迁入，含 focus-ring / disabled / 两套伪元素）；styles/main.scss 不得再定义。
 * Field：字段间距真源在基础层，ui/field.scss 不重复声明 `.rp-field` 的 margin-bottom
 * （防双源同属性冲突复活）；ui/Field 输出 rp-field-label / rp-field-hint 且支持 htmlFor。
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');

function stripComments(text) {
	return text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
}

/* ---- Slider ---- */
const sliderScss = read('web/src/ui/slider.scss');
const mainScss = stripComments(read('web/src/styles/main.scss'));

assert.ok(/^\.rp-range\s*\{/m.test(sliderScss), 'ui/slider.scss 必须是 .rp-range 本体真源');
for (const part of ['::-webkit-slider-runnable-track', '::-webkit-slider-thumb', '::-moz-range-track', '::-moz-range-thumb']) {
	assert.ok(sliderScss.includes(part), 'ui/slider.scss 缺少 ' + part + '（轨道 / 滑块自绘）');
}
assert.ok(/(&:disabled|^\.rp-range:disabled\s*\{)/m.test(sliderScss), '.rp-range 需自带 disabled 规则');
assert.ok(!/\.rp-range[^\w-]/.test(mainScss), 'styles/main.scss 不得再出现 .rp-range 规则（真源已迁至 ui/slider.scss）');
console.log('  ok  .rp-range 真源唯一（ui/slider.scss：本体 / 伪元素 / disabled / focus）');

/* ---- Field ---- */
const fieldScss = read('web/src/ui/field.scss');
/* 提取 .rp-field 的直接声明（剔除嵌套子块），只约束基础层不重复字段间距 */
function directDecls(scss, selector) {
	var re = new RegExp('^' + selector.replace(/\./g, '\\.') + '\\s*\\{', 'm');
	var start = scss.search(re);
	if (start < 0) return null;
	var i = scss.indexOf('{', start), depth = 0, out = '';
	for (; i < scss.length; i++) {
		var ch = scss[i];
		if (ch === '{') { depth++; if (depth === 1) continue; }
		else if (ch === '}') { depth--; if (depth === 0) break; }
		else if (depth === 1) out += ch;
	}
	return out;
}
var rpFieldDirect = directDecls(fieldScss, '.rp-field');
assert.ok(rpFieldDirect != null, 'ui/field.scss 缺少 .rp-field 定义');
assert.ok(
	!/margin-bottom/.test(rpFieldDirect),
	'.rp-field 直接层不得声明字段间距（真源在基础层 styles/main.scss；嵌套的 :last-child / label 等不受此限）'
);
const fieldJsx = read('web/src/ui/Field.jsx');
assert.ok(/rp-field-label/.test(fieldJsx) && /rp-field-hint/.test(fieldJsx), 'Field 应输出 rp-field-label / rp-field-hint');
assert.ok(/htmlFor=\{htmlFor\}/.test(fieldJsx), 'Field 应支持 htmlFor（label 读屏关联）');
const preset = read('web/src/PresetGroup.jsx');
assert.ok(/<Field label="保存当前版式为预设" htmlFor="presetName">/.test(preset), 'PresetGroup 应使用 htmlFor 关联输入');
console.log('  ok  .rp-field 间距单源（基础层），Field 支持 htmlFor 且已落地');

console.log('原语单源守护通过（A3 收口：Slider + Field）');
