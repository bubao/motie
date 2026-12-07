/**
 * 分享二维码浮层（M4 T4.3）：canvas 绘制 + 焦点圈定 + Esc 关闭内聚在本组件。
 * 链接编码（share/presetShare/qrShare）不动；returnRef 由调用方指向触发按钮。
 */
import React, { useEffect, useRef } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap.js';
import { drawQrCanvas } from '../core/index.js';
import { Button } from './Button.jsx';
import './share-qr-modal.scss';

export function ShareQrModal({ qr, onClose, returnRef }) {
	var canvasRef = useRef(null);
	var boxRef = useRef(null);

	useFocusTrap({ ref: boxRef, active: !!qr, onClose: function () { onClose(); }, initialSelector: '.rp-ui-qr-close', returnRef });

	/* 绘制二维码（canvas 就绪后） */
	useEffect(function () {
		if (!qr) return;
		drawQrCanvas(canvasRef.current, qr.matrix);
	}, [qr]);

	if (!qr) return null;
	return (
		<div className="rp-ui rp-ui-qr-scrim" onClick={function () { onClose(); }}>
			<div ref={boxRef} className="rp-ui rp-ui-qr" role="dialog" aria-modal="true" aria-label="分享二维码"
				onClick={function (e) { e.stopPropagation(); }}>
				<h3 className="rp-ui-qr-title">扫码打开字帖</h3>
				<canvas ref={canvasRef} className="rp-ui-qr-canvas" width="260" height="260"></canvas>
				{!qr.matrix.ok && (
					<p className="rp-ui-qr-note rp-ui-qr-warn">链接过长，二维码无法容纳；请使用「分享链接」或「设置 → 导出 JSON」。</p>
				)}
				{qr.matrix.ok && <p className="rp-ui-qr-note">约 {qr.chars} 字 · 链接长 {qr.url.length} 字符</p>}
				<Button variant="primary" className="rp-ui-qr-close" onClick={function () { onClose(); }}>关闭</Button>
			</div>
		</div>
	);
}
