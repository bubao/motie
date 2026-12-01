import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setField } from './store.js';
import { Group } from './Group.jsx';

export function MetaGroup() {
	const config = useSelector(function (s) { return s.config; });
	const dispatch = useDispatch();
	function field(key, value) {
		dispatch(setField({ key: key, value: value }));
	}
	return (
		<Group title="元信息">
			<div className="rp-field">
				<label htmlFor="metaName">姓名（可选）</label>
				<input
					id="metaName"
					className="rp-input"
					maxLength={12}
					placeholder="打印 / PDF 每页底部显示"
					value={config.Name}
					onChange={function (e) { field('Name', e.target.value); }}
				/>
			</div>
			<div className="rp-field rp-check">
				<input
					id="showMeta"
					type="checkbox"
					checked={config.ShowMeta}
					onChange={function (e) { field('ShowMeta', e.target.checked); }}
				/>
				<label htmlFor="showMeta">每页底部显示姓名 / 日期</label>
			</div>
			<div className="rp-field rp-check">
				<input
					id="showPageNo"
					type="checkbox"
					checked={config.ShowPageNo}
					onChange={function (e) { field('ShowPageNo', e.target.checked); }}
				/>
				<label htmlFor="showPageNo">显示页码（屏幕 / 打印 / PDF）</label>
			</div>
			<div className="rp-field rp-check">
				<input
					id="showScore"
					type="checkbox"
					checked={config.ShowScore}
					onChange={function (e) { field('ShowScore', e.target.checked); }}
				/>
				<label htmlFor="showScore">显示得分栏</label>
			</div>
			{/* 说明另起一行：长括注在 239px 列宽内换行后下划线串悬挂，拆成独立提示 */}
			{config.ShowScore && (
				<p className="rp-hint-note">每页底部显示「得分：＿＿＿＿」，便于记录成绩。</p>
			)}
			{/* 落款行（B4）：每页右下角小字；文本留空按未开启处理 */}
			<div className="rp-field rp-check">
				<input
					id="showSignature"
					type="checkbox"
					checked={config.ShowSignature}
					onChange={function (e) { field('ShowSignature', e.target.checked); }}
				/>
				<label htmlFor="showSignature">显示落款行（每页右下角）</label>
			</div>
			{config.ShowSignature && (
				<div className="rp-field">
					<label htmlFor="signatureText">落款文本（可选）</label>
					<input
						id="signatureText"
						className="rp-input"
						maxLength={24}
						placeholder="如：甲辰年冬月书于灯下"
						value={config.SignatureText}
						onChange={function (e) { field('SignatureText', e.target.value); }}
					/>
				</div>
			)}
		</Group>
	);
}

