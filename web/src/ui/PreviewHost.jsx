/**
 * 预览区容器（新 UI 层，M1 T1.7）：舞台槽。
 * 舞台内容自 M2 起放既有 <Preview/>——其纸张 DOM 契约（.rp-page / .rp-page-sheet 等）不变，
 * 本组件只提供布局外壳与 .rp-ui 作用域，不触碰预览内部结构。
 */
import React from 'react';
import './preview-host.scss';

export function PreviewHost({ children }) {
	return (
		<section className="rp-ui rp-ui-preview">
			<div className="rp-ui-preview-stage">{children}</div>
		</section>
	);
}
