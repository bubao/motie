import React from 'react';

/* 预览字样输入（FontManager）：字样同步用于下方字体预览；留空显示「永」。
 * family/weight 由父级按当前字体栈计算后传入（inline style）。 */
export function FontPreviewInput({ value, family, weight, onChange }) {
	return (
		<div className="rp-field">
			<label htmlFor="previewText">预览字样</label>
			<input
				id="previewText"
				className="rp-input rp-font-preview-input"
				style={{ fontFamily: family, fontWeight: weight }}
				maxLength={40}
				placeholder="天地玄黄，宇宙洪荒"
				value={value}
				onChange={function (e) { onChange(e.target.value); }}
			/>
			<p className="rp-hint-note">字样同步用于下方字体预览；留空显示「永」。</p>
		</div>
	);
}
