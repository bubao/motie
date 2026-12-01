import React, { useEffect, useRef } from 'react';
import { useFocusTrap } from './hooks/useFocusTrap.js';
import { drawQrCanvas } from './core/index.js';

/* 分享二维码浮层（D4）：canvas 绘制 + 焦点圈定 + Esc 关闭内聚在本组件。
 * returnRef 由调用方指向触发按钮（jsdom / 程序化点击下 activeElement 未必可靠）。 */
export function ShareQrModal({ qr, onClose, returnRef }) {
	const canvasRef = useRef(null);
	const boxRef = useRef(null);

	useFocusTrap({ ref: boxRef, active: !!qr, onClose: function () { onClose(); }, initialSelector: '.rp-shareqr-close', returnRef });

	/* 绘制二维码（canvas 就绪后） */
	useEffect(function () {
		if (!qr) return;
		drawQrCanvas(canvasRef.current, qr.matrix);
	}, [qr]);

	if (!qr) return null;
	return (
		<div className="rp-scrim" onClick={function () { onClose(); }}>
			<div ref={boxRef} className="rp-modal" role="dialog" aria-modal="true" aria-label="分享二维码" onClick={function (e) { e.stopPropagation(); }}>
				<h3 className="rp-modal-title">扫码打开字帖</h3>
				<canvas ref={canvasRef} className="rp-shareqr-canvas" width="260" height="260" />
				{!qr.matrix.ok && (
					<p className="rp-shareqr-note rp-shareqr-warn">链接过长，二维码无法容纳；请使用「分享链接」或「更多 → 导出 JSON」。</p>
				)}
				{qr.matrix.ok && <p className="rp-shareqr-note">约 {qr.chars} 字 · 链接长 {qr.url.length} 字符</p>}
				<button type="button" className="rp-btn rp-btn-primary rp-shareqr-close" onClick={function () { onClose(); }}>关闭</button>
			</div>
		</div>
	);
}
