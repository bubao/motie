import React from 'react';

/* 空态：未输入内容时不渲染空页，给出开始引导（打印时随 no-print 隐藏）。 */
export function PreviewEmpty({ onGoContent }) {
	return (
		<div className="rp-empty no-print">
			<div className="rp-empty-icon" aria-hidden="true">帖</div>
			<p className="rp-empty-title">输入汉字，开始制作字帖</p>
			<p className="rp-empty-sub">在左侧「内容」页输入文字，或从「示例库」挑一个开始</p>
			<button type="button" className="rp-btn rp-btn-primary rp-empty-btn" onClick={onGoContent} title="切到左侧「内容」页并聚焦输入框">去输入内容</button>
		</div>
	);
}
