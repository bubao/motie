/**
 * 字段包装（新 UI 层，M1 T1.6）：标题 + hint + 控件插槽。
 * htmlFor 时标题渲染为 <label>（与控件建立读屏关联）；否则降级 <span>（纯文本字段）。
 */
import React from 'react';
import './field.scss';

export function Field({ label, hint, htmlFor, children, className = '' }) {
	var labelEl = label
		? (htmlFor
			? <label className="rp-field-label" htmlFor={htmlFor}>{label}</label>
			: <span className="rp-field-label">{label}</span>)
		: null;
	return (
		<div className={'rp-field' + (className ? ' ' + className : '')}>
			{labelEl}
			{children}
			{hint ? <p className="rp-field-hint">{hint}</p> : null}
		</div>
	);
}
