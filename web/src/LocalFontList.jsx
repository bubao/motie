/**
 * 本地字体列表（从 FontManager.jsx 抽出的纯展示组件）：可见字体的行渲染，
 * 交互全部通过回调上抛（应用 / 标签 / 重命名 / 删除 / 发布 / 启停）。
 * 选中态由父组件的 FontSource 计算后随 current 传入。
 */
import { FontRow } from './FontRow.jsx';

export function LocalFontList(props) {
	return (
		<ul className="rp-font-list">
			{props.fonts.map(function (f) {
				var isActive = props.current.type === 'local' && props.current.id === f.id;
				return (
					<FontRow
						key={f.id}
						f={f}
						isActive={isActive}
						previewText={props.previewText}
						maxName={props.maxName}
						tagLimit={props.tagLimit}
						isHttp={props.isHttp}
						online={props.online}
						busy={props.busy}
						tagEditing={props.tagEditingId === f.id}
						renaming={props.renamingId === f.id}
						deleting={props.deletingId === f.id}
						onApply={function () { props.onApply(f); }}
						onStartTagEdit={function (d) { props.onStartTagEdit(d.id, (d.tags || []).join('，')); }}
						onPublish={function () { props.onPublish(f); }}
						onToggleEnabled={function () { props.onToggleEnabled(f); }}
						onStartRename={function () { props.onStartRename(f); }}
						onCommitRename={function () { props.onCommitRename(f); }}
						onCancelRename={props.onCancelRename}
						renameValue={props.renameValue}
						onRenameChange={props.onRenameChange}
						onCommitTag={function () { props.onCommitTag(f); }}
						onCancelTag={props.onCancelTag}
						tagValue={props.tagValue}
						onTagChange={props.onTagChange}
						onStartDelete={function () { props.onStartDelete(f.id); }}
						onConfirmDelete={function () { props.onConfirmDelete(f); }}
						onCancelDelete={props.onCancelDelete}
					/>
				);
			})}
		</ul>
	);
}
