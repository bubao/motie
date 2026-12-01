import React from 'react';

/* 页级微调（Z3）：删除本页内容 / 与下页合并（不打印、可撤销）。
   末页用 aria-disabled 而非 disabled：保留悬停说明与点击反馈（guard 会提示原因）。 */
export function PageTools({ isLast, onDelete, onMerge }) {
	return (
		<div className="rp-page-tools no-print">
			<button type="button" className="rp-link" onClick={onDelete}>删去本页</button>
			<button
				type="button"
				className={'rp-link' + (isLast ? ' is-disabled' : '')}
				aria-disabled={isLast || undefined}
				title="把本页内容并入下一页（不打印、可撤销）；已是最后一页时不可用"
				onClick={onMerge}
			>
				与下页合并
			</button>
		</div>
	);
}
