import React from 'react';
import { useSelector } from 'react-redux';
import { Group } from './Group.jsx';
import { SchemaRange } from './controls.jsx';
import useBackendOnline from './useBackendOnline.js';

/* 输出动作（P2-7）：导出 / 打印从顶栏移入「输出」页，名实相符。
 * busy / 进度与回调由 Panel 透传（与 App 的生成链衔接），配置直读 store。 */
export function OutputActions({
	pdfBusy,
	pdfProgress,
	onExportPdf,
	pngBusy,
	pngProgress,
	onExportPng,
	onPrint,
	printRangeValue,
	onPrintRangeChange,
	onShareLink,
	onShareQr
}) {
	const online = useBackendOnline();
	const config = useSelector(function (s) { return s.config; });
	/* 三类光栅化 / 打印互斥：避免并发生成时重复占用 CPU 与预览画布 */
	var exporting = pdfBusy || pngBusy;
	return (
		<Group title="输出动作">
			{/* 打印缩放（C-f）：页宽超出常见 A4 可打印宽度时自动等比缩小，避免右侧裁切 */}
			<div className="rp-field">
				<label htmlFor="printScale">打印缩放</label>
				<SchemaRange schemaKey="PrintScale" aria-valuetext={config.PrintScale === 0 ? '自动' : (config.PrintScale + '%')} display={config.PrintScale === 0 ? '自动' : (config.PrintScale + '%')} />
				<p className="rp-hint-note">自动按约 200mm 可打印宽度估算；用更大纸张或需原尺寸请设为 100%。</p>
			</div>
			{/* 打印范围（D3）：仅打印选中页；打印时未选中页临时隐藏 */}
			<div className="rp-field">
				<label htmlFor="printRange">打印范围</label>
				<input
					id="printRange"
					className="rp-input"
					value={printRangeValue || ''}
					placeholder="留空打印全部，如 2 或 1,3-5"
					onChange={function (e) { if (onPrintRangeChange) onPrintRangeChange(e.target.value); }}
				/>
				<p className="rp-hint-note">仅打印选中页；留空打印全部。</p>
			</div>
			{/* PNG 导出分辨率（C-e）：仅影响 PNG，PDF 固定 1.5× */}
			<div className="rp-field">
				<label htmlFor="pngDpi">PNG 分辨率</label>
				<SchemaRange schemaKey="PngDpi" aria-valuetext={config.PngDpi + ' dpi'} display={config.PngDpi + ' dpi'} />
				<p className="rp-hint-note">96–384dpi；越高越清晰，文件体积与生成耗时同步上升。</p>
			</div>
			<div className="rp-actions">
				<button type="button" className="rp-btn" onClick={onShareLink} title="把内容与当前版式编码进链接，复制发给朋友打开即可练">
					分享链接
				</button>
				<button type="button" className="rp-btn" onClick={function (e) { onShareQr(e); }} title="生成二维码，手机扫码即可打开该链接">
					分享二维码
				</button>
				<button type="button" className="rp-btn" disabled={exporting || !online} onClick={onExportPdf}
					title={online ? undefined : 'PDF 导出需连接桌面内核（详见「本地模式」说明）'}>
					{pdfBusy
						? <><span className="rp-spinner" aria-hidden="true" />正在生成 PDF{pdfProgress && pdfProgress.total ? `… ${pdfProgress.done}/${pdfProgress.total}` : '…'}</>
						: '导出 PDF'}
				</button>
				<button type="button" className="rp-btn" disabled={exporting} onClick={onExportPng}
					title="把每页导出为 PNG 图片，便于手机保存与群内分享">
					{pngBusy
						? <><span className="rp-spinner" aria-hidden="true" />正在生成 PNG{pngProgress && pngProgress.total ? `… ${pngProgress.done}/${pngProgress.total}` : '…'}</>
						: '导出 PNG'}
				</button>
				<button type="button" className="rp-btn rp-btn-primary" disabled={exporting} onClick={onPrint || function () { window.print(); }}>打印</button>
			</div>
			{!online ? (
				<p className="rp-hint-note">当前为本地模式：可打印或导出 PNG；「导出 PDF」需连接桌面内核（见「更多 → 接入」）。</p>
			) : null}
		</Group>
	);
}
