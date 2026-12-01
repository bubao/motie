import React from 'react';
import FilePickButton from './FilePickButton';
import { DocsSaveBox } from './DocsSaveBox.jsx';

/* 「我的字帖」顶部工具区（DocsPage）：打开本机文件 / 另存为 / 搜索 / 刷新 + 说明文字，
 * 以及「另存为」输入浮层。列表数据与 IPC 动作留在 DocsPage。 */
export function DocsToolbar({
	loading,
	query,
	title,
	saveBox,
	onPickFile,
	onSaveRequest,
	onQueryChange,
	onRefresh,
	onSaveChange,
	onCancelSave,
	onConfirmSave
}) {
	return (
		<div className="rp-field">
			<div className="rp-actions">
				<FilePickButton className="rp-btn" accept=".txt,.md,.markdown,text/plain,text/markdown"
					title="选择本机 txt / md 文件，打开为字帖"
					onChange={onPickFile}>
					打开…
				</FilePickButton>
				<button type="button" className="rp-btn" onClick={function () { onSaveRequest(title); }}
					title="把当前内容保存到工作区（.txt / .md），立即出现在下方列表">
					另存为…
				</button>
			</div>
			<label htmlFor="docsSearch" className="rp-sr-only">搜索字帖</label>
			{/* 刷新与搜索同排：避免「刷新」独占整行造成的空白 */}
			<div className="rp-actions">
				<input
					id="docsSearch"
					className="rp-input"
					style={{ flex: '1 1 140px', width: 'auto', minWidth: 0 }}
					value={query}
					placeholder="搜索标题 / 路径…"
					onChange={function (e) { onQueryChange(e.target.value); }}
				/>
				<button type="button" className="rp-btn" disabled={loading} onClick={function () { onRefresh(query); }} title="把最近文件重新并入索引并刷新列表">
					{loading ? <><span className="rp-spinner" aria-hidden="true" />刷新…</> : '刷新'}
				</button>
			</div>
			<p className="rp-hint-note">
				内容源为本机 .txt / .md（桌面端存于受控工作区）。点击条目即打开；「重命名」仅改列表标题，「删除」会同时移除文件。
			</p>
			{saveBox ? (
				<DocsSaveBox
					value={saveBox.name}
					confirm={saveBox.confirm}
					onChange={onSaveChange}
					onCancel={onCancelSave}
					onConfirm={onConfirmSave}
				/>
			) : null}
		</div>
	);
}
