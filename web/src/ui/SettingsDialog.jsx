/**
 * 设置对话框（M5 T5.2）：顶栏「设置…」打开，收编原「更多」页全部低频能力。
 * - 导入导出 JSON（SettingsIO）/ 接入内核（AccessGroup）/ 备份还原（BackupGroup）/
 *   检查更新（UpdateGroup，下载-倒计时-重启交互保留）/ 资源来源（ResourceModeGroup）；
 * - 模态焦点圈定 + Esc 关闭 + scrim 点击关闭（useFocusTrap），与原「更多」页行为一致。
 */
import React, { useRef } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap.js';
import { SettingsIO } from '../SettingsIO.jsx';
import { AccessGroup } from '../AccessGroup.jsx';
import { BackupGroup } from '../BackupGroup.jsx';
import { UpdateGroup } from '../UpdateGroup.jsx';
import { ResourceModeGroup } from '../ResourceModeGroup.jsx';
import './settings-dialog.scss';

export function SettingsDialog({ open, onClose }) {
	var boxRef = useRef(null);
	useFocusTrap({
		ref: boxRef,
		active: !!open,
		onClose: function () { if (onClose) onClose(); },
		initialSelector: '.rp-ui-settings-close'
	});
	if (!open) return null;
	return (
		<div className="rp-ui rp-ui-settings-scrim" onClick={function () { if (onClose) onClose(); }}>
			<div ref={boxRef} className="rp-ui rp-ui-settings" role="dialog" aria-modal="true" aria-label="设置"
				onClick={function (e) { e.stopPropagation(); }}>
				<header className="rp-ui-settings-head">
					<strong className="rp-ui-settings-title">设置</strong>
					<button type="button" className="rp-ui-settings-close" onClick={function () { if (onClose) onClose(); }}
						title="关闭设置">×</button>
				</header>
				<div className="rp-ui-settings-body">
					<SettingsIO />
					<AccessGroup />
					<BackupGroup />
					<UpdateGroup />
					<ResourceModeGroup />
					<p className="rp-ui-settings-about">墨帖 v{__ZITIE_VERSION__} —— 一套纯前端字帖工具：内容、版式、字格与字体均在本地处理，可导出 PDF 或直接打印。</p>
				</div>
			</div>
		</div>
	);
}
