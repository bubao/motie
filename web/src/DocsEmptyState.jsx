import React from 'react';
import FilePickButton from './FilePickButton';

/* 列表加载态 / 空态（empty-next-step）：软圆底图标 + 标题 + 说明 + 主行动。
 * loadError 时给出重试指引（不展示「还没有字帖」，避免把错误显示成空态）。 */
export function DocsEmptyState({ loading, loadError, query, title, onSave, onPickFile }) {
	if (loading) {
		return (
			<div className="rp-empty-note">
				<span className="rp-spinner" aria-hidden="true" />
				<p className="rp-empty-title">正在加载字帖…</p>
			</div>
		);
	}
	return (
		<div className="rp-empty-note">
			<span className="rp-empty-mark" aria-hidden="true">
				<svg viewBox="0 0 24 24" width="24" height="24"
					fill="none" stroke="currentColor" strokeWidth="1.6"
					strokeLinecap="round" strokeLinejoin="round">
					<path d="M6 3h9l4 4v14H6z" />
					<path d="M15 3v4h4" />
				</svg>
			</span>
			<p className="rp-empty-title">{loadError ? '列表加载失败' : (query ? '没有匹配的字帖' : '还没有字帖')}</p>
			<p>{loadError
				? '请确认桌面内核已连接，然后点「刷新」重试。'
				: (query ? '换个关键词或清除筛选试试。' : '把正在写的内容存成字帖，或从本机文件开始。')}</p>
			{!loadError ? (
				<div className="rp-actions">
					<button type="button" className="rp-btn rp-btn-primary rp-btn-sm"
						onClick={onSave}
						title="把当前内容保存到工作区（.txt / .md），立即出现在上方列表">
						另存当前内容…
					</button>
					<FilePickButton className="rp-btn rp-btn-sm" accept=".txt,.md,.markdown,text/plain,text/markdown"
						title="选择本机 txt / md 文件，打开为字帖"
						onChange={onPickFile}>
						选择本机文件…
					</FilePickButton>
				</div>
			) : null}
		</div>
	);
}
