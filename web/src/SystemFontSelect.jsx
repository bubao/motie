import React from 'react';
import { Button } from './ui/Button.jsx';

/* 系统字体选择（FontManager，仅桌面模式）：macOS 系统字体扫描（仅名称）；
 * 屏幕 / 打印 / PDF 同源生效。 */
export function SystemFontSelect({ fonts, value, busy, onChange, onApply }) {
	return (
		<div className="rp-field">
			<label htmlFor="systemFont">系统字体</label>
			<div className="rp-row">
			<select
				id="systemFont"
				className="rp-input"
				value={value}
				onChange={function (e) { onChange(e.target.value); }}
			>
				<option value="">选择系统字体…</option>
				{fonts.map(function (f) {
					return <option key={f.name} value={f.name}>{f.name}</option>;
				})}
			</select>
			<Button disabled={busy || !value} onClick={function () { if (value) onApply(value); }} variant="primary">
				应用
			</Button>
			</div>
			<p className="rp-hint-note">来自 macOS 系统字体扫描（仅名称）；屏幕 / 打印 / PDF 同源生效。</p>
		</div>
	);
}
