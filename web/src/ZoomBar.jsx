import React from 'react';

/* 预览区缩放条：右下角浮层（绝对定位，不随纸张列表滚动）；手动缩放后点「适应」恢复自动。 */
export function ZoomBar({ scale, mode, zoomMin, zoomMax, onZoomIn, onZoomOut, onReset }) {
	return (
		<div className="rp-zoombar no-print" role="group" aria-label="预览区缩放">
			<button type="button" className="rp-zoom-btn" onClick={onZoomOut} disabled={scale <= zoomMin + 1e-6} aria-label="缩小" title="缩小（Ctrl + 滚轮）">−</button>
			<button type="button" className={'rp-zoom-pct' + (mode === 'fit' ? ' is-auto' : '')} onClick={onReset} title="点击恢复「适应」">{Math.round(scale * 100)}%</button>
			<button type="button" className="rp-zoom-btn" onClick={onZoomIn} disabled={scale >= zoomMax - 1e-6} aria-label="放大" title="放大（Ctrl + 滚轮）">+</button>
			<span className="rp-zoom-sep" aria-hidden="true"></span>
			<button type="button" className={'rp-zoom-fit' + (mode === 'fit' ? ' is-active' : '')} onClick={onReset} aria-pressed={mode === 'fit'} title="按窗口大小自动适应">适应</button>
		</div>
	);
}
