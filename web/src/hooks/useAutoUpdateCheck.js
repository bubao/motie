import { useEffect, useRef } from 'react';
import { useDispatch } from 'react-redux';
import { sharedClient } from '../ipc/client.ts';
import { pushToast } from '../store.js';
import useBackendOnline from '../useBackendOnline.js';

/* 后台静默检查更新（对齐 hpic）：挂载即查一次 + 每 10 分钟轮询；发现新版本只提醒一次
 * （会话内 ref，叠加 localStorage 跨会话去重），失败静默忽略。仅桌面端（http 模式）生效，
 * 本地 mock 模式 checkUpdate 返回同版本、不触发提醒。 */
var REMINDED_KEY = 'zitie.update-reminded';

export default function useAutoUpdateCheck() {
	var online = useBackendOnline();
	var dispatch = useDispatch();
	var remindedRef = useRef(null);

	useEffect(function () {
		if (!online) return undefined;
		try { remindedRef.current = window.localStorage.getItem(REMINDED_KEY); } catch (e) { remindedRef.current = null; }
		var stopped = false;

		function remember(latest) {
			remindedRef.current = latest;
			try { window.localStorage.setItem(REMINDED_KEY, latest); } catch (e) {}
		}

		function check() {
			sharedClient().checkUpdate().then(function (data) {
				if (stopped || !data || !data.newer || !data.latest) return;
				if (remindedRef.current === String(data.latest)) return;
				remember(String(data.latest));
				dispatch(pushToast({
					type: 'info',
					text: '发现新版本 v' + data.latest + '，可在「设置 · 更新」中一键下载安装。'
				}));
			}).catch(function () {});
		}

		check();
		var timer = setInterval(check, 10 * 60 * 1000);
		return function () { stopped = true; clearInterval(timer); };
	}, [online, dispatch]);
	return undefined;
}
