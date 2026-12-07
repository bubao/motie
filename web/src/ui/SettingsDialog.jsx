/**
 * 设置对话框（应用级）：按生命周期分四区——数据 / 接入 / 更新 / 关于
 * （S2 设置重组，见 doc/decision-log.md；S3 起数据两卡合一，分区语义由 Group 标题承担）。
 * 左侧栏底部「设置」与顶栏「本地模式」chip 均打开此框；`focusGroup` 用于直接定位分区
 * （如从 chip 进入时聚焦「接入」，便于排查内核连接）。
 * - 模态焦点圈定 + Esc 关闭 + scrim 点击关闭（useFocusTrap），行为与旧版一致。
 */
import React, { useEffect, useRef } from 'react';
import { useFocusTrap } from '../hooks/useFocusTrap.js';
import { DataGroup } from '../DataGroup.jsx';
import { AccessGroup } from '../AccessGroup.jsx';
import { UpdateGroup } from '../UpdateGroup.jsx';
import { ResourceModeGroup } from '../ResourceModeGroup.jsx';
import './settings-dialog.scss';

export function SettingsDialog({ open, onClose, focusGroup }) {
	var boxRef = useRef(null);
	useFocusTrap({
		ref: boxRef,
		active: !!open,
		onClose: function () { if (onClose) onClose(); },
		initialSelector: '.rp-ui-settings-close'
	});
	/* 指定分区时滚动到位并聚焦其组标题（键盘用户可直接 Tab 进去） */
	useEffect(function () {
		if (!open || !focusGroup) return;
		var host = boxRef.current;
		if (!host) return;
		var sec = host.querySelector('[data-settings-group="' + focusGroup + '"]');
		if (!sec) return;
		var target = sec.querySelector('.rp-ui-group-title') || sec;
		if (target.scrollIntoView) target.scrollIntoView({ block: 'center' });
		if (target.focus) target.focus();
	}, [open, focusGroup]);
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
					<section className="rp-ui-settings-section" data-settings-group="data">
						<DataGroup />
					</section>
					<section className="rp-ui-settings-section" data-settings-group="access">
						<AccessGroup />
					</section>
					<section className="rp-ui-settings-section" data-settings-group="update">
						<UpdateGroup />
					</section>
					<section className="rp-ui-settings-section" data-settings-group="about">
						<ResourceModeGroup />
						<p className="rp-ui-settings-about">墨帖 v{__ZITIE_VERSION__} —— 一套纯前端字帖工具：内容、版式、字格与字体均在本地处理，可导出 PDF 或直接打印。</p>
					</section>
				</div>
			</div>
		</div>
	);
}
