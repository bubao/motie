import React, { useRef } from 'react';

/**
 * 文件选择按钮：把透明 <input type="file"> 绝对定位铺满整个 label，
 * 用户真实点击落在 input 元素本身上，由浏览器原生激活文件选择器。
 *
 * 为什么不能「隐藏 input + JS click()」：Chromium / WKWebView 都会把
 * 非用户手势产生的脚本 click() 视为无效激活，选择器不弹出
 * （display:none、1×1 视觉隐藏、label[htmlFor] 转发均被拦）。
 *
 * 样式约定：外层 className 通常传 "rp-btn"（复用现有按钮外观），
 * disabled 时加 is-disabled（透明 input 自身禁用，不弹选择器）。
 */
export default function FilePickButton(props) {
	var inputRef = useRef(null);
	var disabled = !!props.disabled;
	return (
		<label
			className={('rp-file-btn ' + (props.className || '') + (disabled ? ' is-disabled' : '')).trim()}
			style={{ position: 'relative', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
			title={props.title}
		>
			{props.children}
			<input
				ref={inputRef}
				type="file"
				accept={props.accept}
				multiple={!!props.multiple}
				disabled={disabled}
				style={{
					position: 'absolute',
					inset: 0,
					width: '100%',
					height: '100%',
					margin: 0,
					padding: 0,
					border: 0,
					opacity: 0,
					cursor: 'pointer'
				}}
				onChange={function (e) {
					if (props.onChange) props.onChange(e);
				}}
			/>
		</label>
	);
}
