import React from 'react';

/* 面板分组容器：标题 + 内容，样式单点（rp-group / rp-group-title）。 */
export function Group({ title, children }) {
	return (
		<section className="rp-group">
			<h3 className="rp-group-title">{title}</h3>
			{children}
		</section>
	);
}
