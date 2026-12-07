/**
 * 界面字号档守卫（F2）：web/src/ 样式层不得出现游离 px 字号，一律引用 css/ :root 的 --fs-* 档位。
 * （M8 样式组件化后真源经 lib/css-sources.mjs 按目录收集：css/** 、web/src/**）
 * 运行：node test/font-scale.test.mjs（由 npm test 串联）。
 */
'use strict';

import { appCss, previewCss } from './lib/css-sources.mjs';

var failures = [];

function check(name, cond, detail) {
	if (cond) {
		console.log('  ok  ' + name);
	} else {
		failures.push(name + (detail ? '：' + detail : ''));
		console.log('  FAIL ' + name + (detail ? '：' + detail : ''));
	}
}

var appScss = appCss();        /* web/src/**（原 styles.css + 组件 scss） */
var previewScss = previewCss(); /* css/**（原 main.css） */

/* 1. 档位变量齐全且取值有限 */
var SCALE = { '--fs-xs': '11px', '--fs-sm': '12px', '--fs-md': '13px', '--fs-lg': '15px', '--fs-xl': '16px', '--fs-2xl': '22px' };
		/* 注：:root 内允许出现插值花括号（#{pal.$…}），不能用非贪 .*?\} 截块 */
	var rootIdx = previewScss.indexOf(':root {');
	var rootEnd = rootIdx >= 0 ? previewScss.indexOf('\n}', rootIdx) : -1;
	var rootBlock = rootIdx >= 0 && rootEnd > rootIdx ? previewScss.slice(rootIdx, rootEnd) : '';
Object.keys(SCALE).forEach(function (name) {
	var m = rootBlock.match(new RegExp(name.replace('--', '\\-\\-') + '\\s*:\\s*([^;]+);'));
	check('css/ :root 定义 ' + name + ' = ' + SCALE[name], !!m && m[1].trim() === SCALE[name],
		m ? '实际=' + m[1].trim() : '未找到');
});

/* 2. web/src/ 样式层无游离 px 字号（预览纸内字号由毫米值派生，只在 JSX inline style，不入样式层） */
var literal = [];
appScss.split('\n').forEach(function (line, i) {
	var m = line.match(/font-size:\s*([0-9.]+)px/);
	if (m) literal.push((i + 1) + ':' + m[0]);
});
	check('web/src/ 样式层无游离 px 字号', literal.length === 0, literal.join('，'));

/* 3. 引用的档位必须在已定义集合内 */
var used = {};
(appScss.match(/var\((--fs-[a-z0-9-]+)\)/g) || []).forEach(function (raw) {
	var name = raw.slice(4, -1);
	used[name] = (used[name] || 0) + 1;
});
var unknown = Object.keys(used).filter(function (name) { return !(name in SCALE); });
	check('web/src/ 样式层引用的 --fs-* 均已定义', unknown.length === 0, unknown.join('，'));
console.log('  字号档用量：' + Object.keys(used).map(function (k) { return k + '×' + used[k]; }).join(' '));

if (failures.length) {
	console.error('字号档守卫失败 ' + failures.length + ' 项');
	process.exit(1);
}
console.log('字号档守卫通过（F2）');
