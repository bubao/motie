import React from 'react';

/* 网络字体地址（FontManager）：URL 输入 + 应用 / 恢复默认 + 结果提示。 */
export function FontUrlField({ value, hint, busy, onChange, onApply, onReset }) {
	return (
		<div className="rp-field">
			<label htmlFor="fontURL">网络字体地址（可选）</label>
			<input
				id="fontURL"
				className="rp-input"
				value={value}
				placeholder="https://…/kaiti.woff2"
				onChange={function (e) { onChange(e.target.value); }}
			/>
			<div className="rp-actions">
				<button type="button" className="rp-btn rp-btn-primary" disabled={busy} onClick={onApply}>应用字体</button>
				<button type="button" className="rp-btn" onClick={onReset}>恢复默认</button>
			</div>
			{hint && <p className="rp-hint-note">{hint}</p>}
		</div>
	);
}
