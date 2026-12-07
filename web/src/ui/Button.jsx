/**
 * 按钮（新 UI 层，M1 T1.6；A1 起为 .rp-btn 唯一消费者）。
 * variant=primary|default；size='sm' 紧凑档；loading 时禁用并显示 spinner（复用 .rp-spinner）。
 * 样式真源为同目录 button.scss（基础规格与迁移前一致，视觉不变）。
 */
import React from 'react';
import './button.scss';

export function Button({ variant = 'default', size = '', loading = false, className = '', children, disabled, ...rest }) {
	var cls = 'rp-btn'
		+ (variant === 'primary' ? ' rp-btn--primary' : '')
		+ (size === 'sm' ? ' rp-btn--sm' : '')
		+ (className ? ' ' + className : '');
	return (
		<button type="button" className={cls} disabled={disabled || loading} {...rest}>
			{loading ? <span className="rp-spinner" aria-hidden="true"></span> : null}
			{children}
		</button>
	);
}
