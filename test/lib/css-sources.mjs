/**
 * SCSS 源码收集器（M1 T1.5）：样式组件化后守护测试改为按目录递归拼接 *.scss。
 * 不解析 @use 依赖图——引入顺序由 Vite 编译保证；此处只做正则级文本检查。
 * 口径：preview = css/**（原 main.css）；app = web/src/**（原 styles.css + 组件 scss）。
 */
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

function collect(absDir) {
	const parts = [];
	(function walk(dir) {
		const entries = readdirSync(dir, { withFileTypes: true })
			.sort((a, b) => a.name.localeCompare(b.name));
		for (const e of entries) {
			const p = join(dir, e.name);
			if (e.isDirectory()) walk(p);
			else if (e.isFile() && e.name.endsWith('.scss')) parts.push(readFileSync(p, 'utf8'));
		}
	})(absDir);
	return parts.join('\n');
}

/** 预览渲染层（css/，原 main.css 拆分产物） */
export function previewCss() {
	return collect(join(ROOT, 'css'));
}

/** 界面层（web/src/，原 styles.css 与全部组件 scss） */
export function appCss() {
	return collect(join(ROOT, 'web/src'));
}
