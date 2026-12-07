import React, { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setField } from './store.js';
import { renderAssetStatus } from './core/index.js';
import { Group } from './ui/Group.jsx';
import { Segmented } from './ui/Segmented.jsx';
import useBackendOnline from './useBackendOnline.js';

export function ResourceModeGroup() {

	const dispatch = useDispatch();
	const config = useSelector(function (s) { return s.config; });

	/* 状态行按当前资源模式刷新（模式切换由 App 订阅统一处理） */
	useEffect(function () {
		renderAssetStatus();
	}, [config.ResourceMode]);

	function pick(value) {
		if (value === config.ResourceMode) return;
		/* 资源模式同步由 App 订阅 config.ResourceMode 统一处理（setResourceMode + applyAssets） */
		dispatch(setField({ key: 'ResourceMode', value: value }));
	}

	return (
		<Group title="资源来源" variant="flat">
			<div className="rp-field">
				<label id="resourceModeLabel">第三方资源来源</label>
				<Segmented
					options={[{ value: 'cdn', label: 'CDN' }, { value: 'local', label: '本地 vendor' }]}
					value={config.ResourceMode}
					onChange={pick}
					ariaLabelledBy="resourceModeLabel"
				/>
				<div id="assetStatus" className="field-hint" />
				<p className="rp-hint-note">本地 vendor 需先 npm run vendor 并由 http 托管；缺失时自动回退 CDN。</p>
			</div>
		</Group>
	);
}

