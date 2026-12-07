import React from 'react';
import { Group } from './ui/Group.jsx';
import { ConfigJsonField } from './SettingsIO.jsx';
import { BackupField } from './BackupGroup.jsx';

/**
 * 设置·数据组（S3 数据迁移合并，见 doc/decision-log.md）：配置 JSON + 完整备份，四个动作一张卡。
 * 文案区分：「配置 JSON」= 内容与标题等设置快照；「完整备份」= 含字帖库 / 最近文件；
 * 版式预设的导出在预设卡片上（不在此处），见 PresetGroup。
 */
export function DataGroup() {
	return (
		<Group title="数据" variant="flat">
			<ConfigJsonField />
			<BackupField />
		</Group>
	);
}
