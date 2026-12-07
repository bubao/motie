import React from 'react';

/**
 * 操作图标：24×24 线性图标，与 rail 图标同一语言（stroke 跟随 currentColor）。
 * 面板列宽有限（约 239px），次级操作统一改用图标钮（.rp-icon-btn）+ title / aria-label 提示；
 * 由字体管理器（FontManager）与字帖库（LibraryPanel）列表共用。
 */
export function OpIcon({ d }) {
	return (
		<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor"
			strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
			{d}
		</svg>
	);
}

export default OpIcon;
