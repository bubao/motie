import React from 'react';

/* 「另存为」浮层（DocsPage）：字帖名输入 + 同名覆盖确认。
 * 保存动作（IPC）由 DocsPage 提供，本组件只负责呈现与输入。 */
export function DocsSaveBox({ value, confirm, onChange, onCancel, onConfirm }) {
	return (
		<div className="rp-docs-savebox">
			<label htmlFor="docSaveName">字帖名（可含 .txt / .md）</label>
			<input
				id="docSaveName"
				className="rp-input"
				value={value}
				placeholder="如：春晓 或 春晓.md"
				onChange={function (e) { onChange(e.target.value); }}
			/>
			{confirm ? (
				<p className="rp-hint-note rp-docs-warn">同名「{value}」已存在，保存将覆盖其内容。</p>
			) : null}
			<div className="rp-actions">
				<button type="button" className={'rp-btn' + (confirm ? ' rp-btn-primary' : '')} onClick={onConfirm}>
					{confirm ? '确认覆盖' : '保存'}
				</button>
				<button type="button" className="rp-btn" onClick={onCancel}>取消</button>
			</div>
		</div>
	);
}
