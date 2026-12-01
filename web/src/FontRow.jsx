import React from 'react';
import { OpIcon } from './OpIcon.jsx';

/* 本地字体列表单行（FontManager）：缩略图 / 名称 / 大小 / 标签 + 应用·重命名·标签·发布·启停·删除。
 * 标签编辑 / 重命名 / 删除确认三态由父级状态驱动（tagEditingId / renamingId / deletingId）。 */
export function FontRow({
	f,
	isActive,
	previewText,
	maxName,
	tagLimit,
	isHttp,
	online,
	busy,
	tagEditing,
	renaming,
	deleting,
	onApply,
	onStartTagEdit,
	onPublish,
	onToggleEnabled,
	onStartRename,
	onCommitRename,
	onCancelRename,
	renameValue,
	onRenameChange,
	onCommitTag,
	onCancelTag,
	tagValue,
	onTagChange,
	onStartDelete,
	onConfirmDelete,
	onCancelDelete
}) {
	return (
		<li className={'rp-font-item' + (f.disabled ? ' is-disabled' : '') + (isActive ? ' is-active' : '')}>
			<span className="rp-font-preview" style={{ fontFamily: "'ziti-prev-" + f.id + "'" }}>
				{previewText || '永'}
			</span>
			<span className="rp-font-info">
				<span className="rp-font-name">{f.name}</span>
				<span className="rp-font-meta">{formatSize(f.size)}{f.disabled ? ' · 已停用' : ''}</span>
				{(f.tags || []).length > 0 ? (
					<span className="rp-font-tags rp-font-tags-line">
						{(f.tags || []).map(function (t) {
							return <span key={t} className="rp-font-tag is-static">{t}</span>;
						})}
					</span>
				) : null}
			</span>
			{tagEditing ? (
				<span className="rp-font-ops">
					<input
						id={'font-tags-' + f.id}
						className="rp-input"
						autoFocus
						placeholder="标签，逗号或空格分隔"
						value={tagValue}
						onChange={function (e) { onTagChange(e.target.value); }}
						onKeyDown={function (e) {
						if (e.key === 'Enter') { e.preventDefault(); onCommitTag(); }
						else if (e.key === 'Escape') { e.preventDefault(); onCancelTag(); }
						}}
					/>
					<button type="button" className="rp-btn" onClick={onCommitTag}>确定</button>
					<button type="button" className="rp-btn" onClick={onCancelTag}>取消</button>
				</span>
			) : renaming ? (
				<span className="rp-font-ops">
					<input
						id={'font-name-' + f.id}
						className="rp-input"
						autoFocus
						maxLength={maxName}
						value={renameValue}
						onChange={function (e) { onRenameChange(e.target.value); }}
						onKeyDown={function (e) {
						if (e.key === 'Enter') { e.preventDefault(); onCommitRename(); }
						else if (e.key === 'Escape') { e.preventDefault(); onCancelRename(); }
						}}
					/>
					<button type="button" className="rp-btn" onClick={onCommitRename}>确定</button>
					<button type="button" className="rp-btn" onClick={onCancelRename}>取消</button>
				</span>
			) : deleting ? (
				<div className="rp-confirm-bar" role="group" aria-label={'确认删除字体 ' + f.name}>
					<span className="rp-confirm-text rp-docs-warn">删除字体「{f.name}」后不可恢复（二进制一并移除）。</span>
					<div className="rp-confirm-actions">
						<button type="button" className="rp-btn rp-btn-primary rp-btn-sm" autoFocus disabled={busy}
							onClick={onConfirmDelete}>确认删除</button>
						<button type="button" className="rp-btn rp-btn-sm" disabled={busy}
							onClick={onCancelDelete}>取消</button>
					</div>
				</div>
			) : (
				<span className="rp-font-ops">
					<button
						type="button"
						className="rp-btn"
						disabled={isActive || busy || f.disabled}
						onClick={onApply}
					>
						{isActive ? '使用中' : '应用'}
					</button>
						<button type="button" className="rp-icon-btn" aria-label={'重命名「' + f.name + '」'}
							title={'重命名「' + f.name + '」'}
							onClick={onStartRename}>
							<OpIcon d={<><path d="M4 20l1-4L16 5l3 3L8 19l-4 1z" /><path d="M14 7l3 3" /></>} />
						</button>
						<button type="button" className="rp-icon-btn" aria-label={'编辑「' + f.name + '」的标签'}
							title={'编辑分类标签（最多 ' + tagLimit + ' 个）'}
							onClick={function () { onStartTagEdit(f); }}>
							<OpIcon d={<><path d="M12.6 2.6A2 2 0 0 0 11.2 2H4a2 2 0 0 0-2 2v7.2a2 2 0 0 0 .6 1.4l8.7 8.7a2.4 2.4 0 0 0 3.4 0l6.6-6.6a2.4 2.4 0 0 0 0-3.4z" /><circle cx="7.5" cy="7.5" r="1" fill="currentColor" stroke="none" /></>} />
						</button>
						{isHttp && !online && (
							<button type="button" className="rp-icon-btn" aria-label={'发布「' + f.name + '」'}
								disabled={busy || f.disabled}
								title="发布到服务字体目录，Kindle 版刷新后可获取"
								onClick={function () { onPublish(f); }}>
								<OpIcon d={<><path d="M12 3v12" /><path d="M7 8l5-5 5 5" /><path d="M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4" /></>} />
							</button>
						)}
						{!online && (
							<button type="button" className="rp-icon-btn" aria-label={f.disabled ? ('启用「' + f.name + '」') : ('停用「' + f.name + '」')}
								title={f.disabled ? ('启用「' + f.name + '」') : ('停用「' + f.name + '」')}
								onClick={function () { onToggleEnabled(f); }}>
								{f.disabled
									? <OpIcon d={<path d="M7 5l12 7-12 7z" />} />
									: <OpIcon d={<><rect x="6.5" y="5" width="3.6" height="14" rx="1.4" /><rect x="13.9" y="5" width="3.6" height="14" rx="1.4" /></>} />}
							</button>
						)}
							<button type="button" className="rp-icon-btn" aria-label={'删除「' + f.name + '」'}
								title={'删除「' + f.name + '」（不可恢复，需确认）'}
								onClick={onStartDelete}>
								<OpIcon d={<><path d="M3 6h18" /><path d="M8 6V4.5A1.5 1.5 0 0 1 9.5 3h5A1.5 1.5 0 0 1 16 4.5V6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" /><path d="M10 11v6M14 11v6" /></>} />
							</button>
				</span>
			)}
		</li>
	);
}

/* formatSize：与原 FontManager 同口径（B / KB 一位 / MB 一位） */
function formatSize(bytes) {
	var n = Number(bytes) || 0;
	if (n < 1024) return n + ' B';
	if (n < 1024 * 1024) return (n / 1024).toFixed(1) + ' KB';
	return (n / 1024 / 1024).toFixed(1) + ' MB';
}
