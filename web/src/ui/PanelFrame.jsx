/**
 * 设置面板容器（新 UI 层，M1 T1.7）：统一标题区（标题 + 一句话说明 + 动作槽）与可滚动内容区。
 * 各分区面板（M2–M4）只负责内容，不再各自实现头部。
 * onClose 存在时渲染关闭钮（窄屏抽屉场景）；ref 供外壳程序化聚焦。
 */
import React, { forwardRef } from 'react';
import './panel-frame.scss';

export var PanelFrame = forwardRef(function PanelFrame({ title, sub, actions, onClose, className = '', children }, ref) {
	return (
		<aside ref={ref} className={'rp-ui rp-ui-panel' + (className ? ' ' + className : '')}>
			<header className="rp-ui-panel-head">
				{onClose ? (
					<button type="button" className="rp-ui-panel-close" aria-label="关闭面板" onClick={onClose}>×</button>
				) : null}
				<div className="rp-ui-panel-titles">
					<h1 className="rp-ui-panel-title">{title}</h1>
					{sub ? <p className="rp-ui-panel-sub">{sub}</p> : null}
				</div>
				{actions ? <div className="rp-ui-panel-actions">{actions}</div> : null}
			</header>
			<div className="rp-ui-panel-body">{children}</div>
		</aside>
	);
});
