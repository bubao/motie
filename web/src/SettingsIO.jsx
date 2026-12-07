import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { importConfig, pushToast, setField } from './store.js';
import { snapshotConfig } from './core/index.js';
import FilePickButton from './FilePickButton';
import { Group } from './ui/Group.jsx';
import { downloadBlob } from './fileUtils.js';
import { Button } from './ui/Button.jsx';

export function SettingsIO() {

	const dispatch = useDispatch();
	const config = useSelector(function (s) { return s.config; });
	function onExport() {
		downloadBlob(JSON.stringify(snapshotConfig(config), null, 2), '墨帖设置.json', 'application/json;charset=utf-8');
		dispatch(pushToast({ type: 'success', text: '已导出设置 JSON。' }));
	}

	function onImportFile(e) {
		var file = e.target.files && e.target.files[0];
		if (!file) return;
		var reader = new FileReader();
		reader.onload = function () {
			try {
				var data = JSON.parse(String(reader.result || '{}'));
				/* 旧版备份无 ModeStates：先清空本机类型记忆，避免切回旧类型时复活已丢弃的状态 */
				if (data.ModeStates == null) dispatch(setField({ key: 'ModeStates', value: {} }));
				/* 未提供的字段（如只导出偏好）保留当前值，避免内容被重置 */
				dispatch(importConfig(Object.assign({ Content: config.Content, Title: config.Title }, data)));
				dispatch(pushToast({ type: 'success', text: '已导入设置。' }));
			} catch (err) {
				dispatch(pushToast({
					type: 'error',
					text: '导入失败：文件不是有效的 JSON。可重新点击「导入 JSON」选择文件。'
				}));
			}
			e.target.value = '';
		};
		reader.onerror = function () {
			dispatch(pushToast({ type: 'error', text: '导入失败：无法读取文件。' }));
			e.target.value = '';
		};
		reader.readAsText(file, 'utf-8');
	}

	return (
		<Group title="设置" variant="flat">
			<div className="rp-field">
				<label>导出 / 导入</label>
				<div className="rp-actions">
					<Button onClick={onExport}>导出 JSON</Button>
					<FilePickButton className="rp-btn" accept=".json,application/json" onChange={onImportFile}>导入 JSON</FilePickButton>
				</div>
				<p className="rp-hint-note">导出包含内容与标题的全部设置；导入时未提供的字段保留当前值。</p>
			</div>
		</Group>
	);
}

