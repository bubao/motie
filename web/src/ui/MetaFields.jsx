/**
 * 元信息字段：姓名 / 每页底部姓名日期 / 页码 / 得分栏 / 落款。
 * 归属「样式 → 页面与元信息」组——这些是纸面外观字段，随版式走（S1 归位，见 doc/decision-log.md）。
 * 字段与存储键同旧 MetaGroup（id 保持一致）。
 */
import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setField } from '../store.js';
import './meta-fields.scss';

export function MetaFields() {
	var config = useSelector(function (s) { return s.config; });
	var dispatch = useDispatch();
	function field(key, value) {
		dispatch(setField({ key: key, value: value }));
	}
	return (
		<div className="rp-ui rp-ui-meta-fields">
			<label className="rp-ui-text-field">
				<span>姓名（可选）</span>
				<input
					id="metaName"
					type="text"
					maxLength={12}
					placeholder="打印 / PDF 每页底部显示"
					value={config.Name}
					onChange={function (e) { field('Name', e.target.value); }}
				/>
			</label>

			<label className="rp-ui-check">
				<input
					id="showMeta"
					type="checkbox"
					checked={config.ShowMeta}
					onChange={function (e) { field('ShowMeta', e.target.checked); }}
				/>
				<span>每页底部显示姓名 / 日期</span>
			</label>
			<label className="rp-ui-check">
				<input
					id="showPageNo"
					type="checkbox"
					checked={config.ShowPageNo}
					onChange={function (e) { field('ShowPageNo', e.target.checked); }}
				/>
				<span>显示页码（屏幕 / 打印 / PDF）</span>
			</label>
			<label className="rp-ui-check">
				<input
					id="showScore"
					type="checkbox"
					checked={config.ShowScore}
					onChange={function (e) { field('ShowScore', e.target.checked); }}
				/>
				<span>显示得分栏（每页底部「得分：＿＿＿＿」）</span>
			</label>
			<label className="rp-ui-check">
				<input
					id="showSignature"
					type="checkbox"
					checked={config.ShowSignature}
					onChange={function (e) { field('ShowSignature', e.target.checked); }}
				/>
				<span>显示落款行（每页右下角小字）</span>
			</label>
			{config.ShowSignature && (
				<label className="rp-ui-text-field">
					<span>落款文本（可选）</span>
					<input
						id="signatureText"
						type="text"
						maxLength={24}
						placeholder="如：甲辰年冬月书于灯下"
						value={config.SignatureText}
						onChange={function (e) { field('SignatureText', e.target.value); }}
					/>
				</label>
			)}
		</div>
	);
}
