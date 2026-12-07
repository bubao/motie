/**
 * 输出面板（M4 T4.1）：输出动作区。
 * 「输出」=「怎么交出去」：打印 / PDF / PNG / 分享 / 缩放与范围集中于一区。
 * 姓名 / 日期 / 页码 / 落款等纸面字段已归「样式 → 页面与元信息」（S1 归位，见 doc/decision-log.md）。
 * hooks（usePdfExport/useImageExport/usePrint）与链接编码不动，busy/progress/回调由 App 透传。
 */
import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setField } from '../store.js';
import { ConfigSchema } from '../core/index.js';
	import { Slider } from './Slider.jsx';
import { Button } from './Button.jsx';
import { Group } from './Group.jsx';
import useBackendOnline from '../useBackendOnline.js';
import './output-panel.scss';

export function OutputPanel({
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
	var dispatch = useDispatch();
	var config = useSelector(function (s) { return s.config; });
	var online = useBackendOnline();
	/* 三类光栅化 / 打印互斥：避免并发生成时重复占用 CPU 与预览画布 */
	var exporting = pdfBusy || pngBusy;
	/* 滑杆连续变化一步撤销（与原 SchemaRange 行为一致） */
	function coalesced(key, value) {
		dispatch(setField({ key: key, value: value }, { coalesce: true }));
	}
	return (
		<div className="rp-ui rp-ui-output">
			{/* 统一 Group 分区语言：动作 / 打印参数 / 导出参数三段，参数归属不再混排 */}
			<Group title="输出方式" variant="flat">
				<div className="rp-ui-output-primary">
					<Button variant="primary" loading={pdfBusy} disabled={exporting || !online} onClick={onExportPdf}
						title={online ? undefined : 'PDF 导出需连接桌面内核（详见「本地模式」说明）'}>
						{pdfBusy && pdfProgress && pdfProgress.total
							? `正在生成 PDF… ${pdfProgress.done}/${pdfProgress.total}`
							: pdfBusy ? '正在生成 PDF…' : '导出 PDF'}
					</Button>
					<Button disabled={exporting} onClick={onPrint || function () { window.print(); }}>打印</Button>
				</div>
				<div className="rp-ui-output-secondary">
					<Button loading={pngBusy} disabled={exporting} onClick={onExportPng}
						title="把每页导出为 PNG 图片，便于手机保存与群内分享">
						{pngBusy && pngProgress && pngProgress.total
							? `正在生成 PNG… ${pngProgress.done}/${pngProgress.total}`
							: pngBusy ? '正在生成 PNG…' : '导出 PNG'}
					</Button>
					<Button onClick={onShareLink} title="把内容与当前版式编码进链接，复制发给朋友打开即可练">分享链接</Button>
					<Button onClick={function (e) { onShareQr(e); }} title="生成二维码，手机扫码即可打开该链接">分享二维码</Button>
				</div>
			</Group>

			<Group title="打印" subtitle="缩放与页码范围" variant="flat">
				<Slider
					id="printScale"
					label="打印缩放"
					value={config.PrintScale}
					min={ConfigSchema.PrintScale.min}
					max={ConfigSchema.PrintScale.max}
					step={ConfigSchema.PrintScale.step || 5}
					format={function (v) { return v === 0 ? '自动' : (v + '%'); }}
					onChange={function (v) { coalesced('PrintScale', v); }}
				/>
				<p className="rp-ui-output-hint">自动按约 200mm 可打印宽度估算；用更大纸张或需原尺寸请设为 100%。</p>

				<label className="rp-ui-text-field rp-ui-output-range">
					<span>打印范围</span>
					<input
						id="printRange"
						type="text"
						value={printRangeValue || ''}
						placeholder="留空打印全部，如 2 或 1,3-5"
						onChange={function (e) { if (onPrintRangeChange) onPrintRangeChange(e.target.value); }}
					/>
				</label>
				<p className="rp-ui-output-hint">仅打印选中页；留空打印全部。</p>
			</Group>

			<Group title="导出" subtitle="PDF / PNG 光栅化精度" variant="flat">
				<Slider
					id="pdfDpi"
					label="PDF 分辨率"
					value={config.PdfDpi}
					min={ConfigSchema.PdfDpi.min}
					max={ConfigSchema.PdfDpi.max}
					step={ConfigSchema.PdfDpi.step || 48}
					format={function (v) { return v + ' dpi'; }}
					onChange={function (v) { coalesced('PdfDpi', v); }}
				/>
				<p className="rp-ui-output-hint">96–384dpi；越高越清晰，文件体积与生成耗时同步上升。</p>

				<Slider
					id="pngDpi"
					label="PNG 分辨率"
					value={config.PngDpi}
					min={ConfigSchema.PngDpi.min}
					max={ConfigSchema.PngDpi.max}
					step={ConfigSchema.PngDpi.step || 48}
					format={function (v) { return v + ' dpi'; }}
					onChange={function (v) { coalesced('PngDpi', v); }}
				/>
				<p className="rp-ui-output-hint">96–384dpi；越高越清晰，文件体积与生成耗时同步上升。</p>
			</Group>

			{!online ? (
				<p className="rp-ui-output-warn">当前为本地模式：可打印或导出 PNG；「导出 PDF」需连接桌面内核（见「设置 → 接入」）。</p>
			) : null}
		</div>
	);
}
