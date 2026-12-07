import React from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { importConfig, pushToast, setField } from './store.js';
import { snapshotConfig } from './core/index.js';
import FilePickButton from './FilePickButton';
import { downloadBlob } from './fileUtils.js';
import { Button } from './ui/Button.jsx';

/**
 * 「数据」组之一：配置 JSON（内容与标题等设置的快照）。由 DataGroup 统一收口为一张卡
 * （S3 数据迁移合并，见 doc/decision-log.md）；导入行为与旧版一致：未提供字段保留当前值。
 */
export function ConfigJsonField() {

	const dispatch = useDispatch();
	const config = useSelector(function (s) { return s.config; });
	function onExport() {
		downloadBlob(JSON.stringify(snapshotConfig(config), null, 2), '墨帖设置.json', 'application/json;charset=utf-8');
		dispatch(pushToast({ type: 'success', text: '已导出配置。' }));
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
				dispatch(pushToast({ type: 'success', text: '已导入配置。' }));
			} catch (err) {
				dispatch(pushToast({
					type: 'error',
					text: '导入失败：文件不是有效的 JSON。可重新点击「导入配置」选择文件。'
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
		<div className="rp-field">
			<label>配置 JSON</label>
			<div className="rp-actions">
				<Button onClick={onExport}>导出配置</Button>
				<FilePickButton className="rp-btn" accept=".json,application/json" onChange={onImportFile}>导入配置</FilePickButton>
			</div>
			<p className="rp-hint-note">内容与标题的完整设置快照；导入时未提供的字段保留当前值。</p>
		</div>
	);
}
