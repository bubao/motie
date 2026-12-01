import React, { useEffect } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setField } from './store.js';
import { renderAssetStatus } from './core/index.js';
import { Group } from './Group.jsx';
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
		<Group title="资源来源">
			<div className="rp-field">
				<label id="resourceModeLabel">第三方资源来源</label>
				<div className="rp-seg" role="group" aria-labelledby="resourceModeLabel">
					<button type="button" className={config.ResourceMode === 'cdn' ? 'is-active' : ''} aria-pressed={config.ResourceMode === 'cdn'} onClick={function () { pick('cdn'); }}>CDN</button>
					<button type="button" className={config.ResourceMode === 'local' ? 'is-active' : ''} aria-pressed={config.ResourceMode === 'local'} onClick={function () { pick('local'); }}>本地 vendor</button>
				</div>
				<div id="assetStatus" className="field-hint" />
				<p className="rp-hint-note">本地 vendor 需先 npm run vendor 并由 http 托管；缺失时自动回退 CDN。</p>
			</div>
		</Group>
	);
}

