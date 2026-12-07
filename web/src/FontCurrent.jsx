import React from 'react';
import { Button } from './ui/Button.jsx';

/* 当前字体（FontManager）：名称 + 类型标签；非默认时给「恢复默认字体」。 */
export function FontCurrent({ name, tag, isDefault, onReset }) {
	return (
		<div className="rp-field">
			<label htmlFor="currentFont">当前字体</label>
			<p className="rp-font-current" id="currentFont">
				<span className="rp-font-current-name">{name}</span>
				<span className="rp-font-current-tag">{tag}</span>
			</p>
			{!isDefault && (
				<div className="rp-actions">
					<Button onClick={onReset}>恢复默认字体</Button>
				</div>
			)}
		</div>
	);
}
