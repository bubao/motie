import React from 'react';
import { OpIcon } from './OpIcon.jsx';

/* 列表 meta 行紧凑时间：同年省年份（跨年保留），避免 272px 面板列宽内日期被从中间截断 */
function compactTime(iso) {
	if (!iso) return '';
	var d = new Date(iso);
	if (isNaN(d.getTime())) return '';
	var y = d.getFullYear();
	var yPart = y === new Date().getFullYear() ? '' : y + '/';
	function p(n) { return String(n).padStart(2, '0'); }
	return yPart + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

/* 字帖列表单行（U3）：主操作=整卡打开，次级=收藏 / 重命名 / 删除图标钮；
 * 重命名输入态与删除确认态为行内切换。状态（renamingId / deletingId 等）
 * 由 DocsPage 持有，本组件只负责呈现与事件上抛。 */
export function DocRow({
	doc,
	busy,
	renaming,
	renameValue,
	deleting,
	deletingBusy,
	onOpen,
	onToggleFav,
	onStartRename,
	onRenameChange,
	onDoRename,
	onCancelRename,
	onStartDelete,
	onDoDelete,
	onCancelDelete
}) {
	if (renaming) {
		return (
			<li>
				<div className="rp-docs-row">
					<input
						className="rp-input"
						value={renameValue}
						autoFocus
						placeholder="新的字帖名"
						onChange={function (e) { onRenameChange(e.target.value); }}
						onKeyDown={function (e) {
							if (e.key === 'Enter') { e.preventDefault(); onDoRename(); }
							else if (e.key === 'Escape') { e.preventDefault(); onCancelRename(); }
						}}
					/>
					<div className="rp-docs-actions">
						<button type="button" className="rp-btn rp-btn-primary rp-btn-sm" onClick={onDoRename}>保存</button>
						<button type="button" className="rp-btn rp-btn-sm" onClick={onCancelRename}>取消</button>
					</div>
				</div>
			</li>
		);
	}
	if (deleting) {
		return (
			<li>
				<div className="rp-confirm-bar" role="group" aria-label={'确认删除 ' + doc.title}>
					<span className="rp-confirm-text rp-docs-warn">删除「{doc.title}」后不可恢复（文件一并移除）。</span>
					<div className="rp-confirm-actions">
						<button type="button" className="rp-btn rp-btn-primary rp-btn-sm" autoFocus disabled={deletingBusy} onClick={onDoDelete}>{deletingBusy ? '删除中…' : '确认删除'}</button>
						<button type="button" className="rp-btn rp-btn-sm" onClick={onCancelDelete}>取消</button>
					</div>
				</div>
			</li>
		);
	}
	return (
		<li>
			<div className="rp-docs-row">
				<button
					type="button"
					className={'rp-docs-main' + (busy ? ' is-busy' : '')}
					disabled={busy}
					onClick={function () { onOpen(doc); }}
					title={'打开 ' + doc.path}
				>
					<span className="rp-docs-title">
						<span className="rp-docs-name">{doc.title}</span>
						{doc.chars > 0 ? <span className="rp-docs-count">{doc.chars} 字</span> : null}
					</span>
					{busy ? (
						<span className="rp-docs-busy"><span className="rp-spinner" aria-hidden="true" />打开中…</span>
					) : null}
					<span className="rp-docs-meta">
						{compactTime(doc.updated_at)}
					</span>
					<span className="rp-docs-path">{doc.path}</span>
				</button>
				{/* 次级操作图标化：整卡即主操作（打开），改名/删除收进图标钮腾出标题宽度 */}
				<div className="rp-docs-actions">
					<button
						type="button"
						className={'rp-icon-btn rp-star' + (doc.favorite ? ' is-on' : '')}
						title={doc.favorite ? '取消收藏（收藏置顶）' : '收藏（置顶显示）'}
						aria-label={doc.favorite ? '取消收藏' : '收藏'}
						aria-pressed={!!doc.favorite}
						onClick={function () { onToggleFav(doc); }}
					>
						<OpIcon d={<path d="M12 3.6l2.5 5.2 5.7.7-4.2 4 1.1 5.6L12 16.4l-5.1 2.7 1.1-5.6-4.2-4 5.7-.7z" />} />
					</button>
					<button type="button" className="rp-icon-btn" aria-label={'重命名「' + doc.title + '」'} title={'重命名「' + doc.title + '」（仅改列表标题，不动文件名）'}
						onClick={function () { onStartRename(doc); }}>
						<OpIcon d={<><path d="M4 20l1-4L16 5l3 3L8 19l-4 1z" /><path d="M14 7l3 3" /></>} />
					</button>
					<button type="button" className="rp-icon-btn" aria-label={'删除「' + doc.title + '」'} title={'删除「' + doc.title + '」（移除文件与索引，需确认）'}
						onClick={function () { onStartDelete(doc); }}>
						<OpIcon d={<><path d="M3 6h18" /><path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /></>} />
					</button>
				</div>
			</div>
		</li>
	);
}
