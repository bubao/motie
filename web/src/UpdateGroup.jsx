import React, { useEffect, useRef, useState } from 'react';
import { Group } from './Group.jsx';
import useBackendOnline from './useBackendOnline.js';
import { sharedClient } from './ipc/client.ts';

/* 检查更新（仅桌面端）：查 GitHub Releases latest → 应用内下载并安装 → 重启生效。
 * 发布包按当前平台匹配（Go matchUpdateAssets）；无 binaryUrl（非标准分发位置）
 * 时回退「前往下载」，交互与旧版一致。 */
export function UpdateGroup() {
	const online = useBackendOnline();
	const [busy, setBusy] = useState(false);
	const [info, setInfo] = useState(null);
	const [err, setErr] = useState('');
	const [installing, setInstalling] = useState(false);
	const [pendingRestart, setPendingRestart] = useState(null);
	const [countdown, setCountdown] = useState(0);
	/* autoRestart：安装成功后进入倒计时自动重启，用户可取消（保留手动重启入口）。 */
	const [autoRestart, setAutoRestart] = useState(false);
	/* 重开是一次性动作：防止倒计时到期与手动点击重复触发 */
	var restartStartedRef = useRef(false);

	function onCheck() {
		setBusy(true);
		setErr('');
		setInfo(null);
		setPendingRestart(null);
		setAutoRestart(false);
		restartStartedRef.current = false;
		sharedClient().checkUpdate()
			.then(function (data) { setInfo(data); })
			.catch(function (e) { setErr(e && e.message ? e.message : '无法获取更新信息，请稍后重试。'); })
			.finally(function () { setBusy(false); });
	}

	function onInstall() {
		if (!info || !info.latest) return;
		setInstalling(true);
		setErr('');
		sharedClient().installUpdate(info.latest)
			.then(function (res) {
				setPendingRestart(res);
				setCountdown(5);
				setAutoRestart(true);
			})
			.catch(function (e) { setErr(e && e.message ? e.message : '安装失败，请稍后重试或前往发布页手动下载。'); })
			.finally(function () { setInstalling(false); });
	}

	function onRestart() {
		if (restartStartedRef.current) return;
		restartStartedRef.current = true;
		setErr('');
		sharedClient().restartUpdate()
			.then(function () { window.close(); })
			.catch(function (e) { setErr(e && e.message ? e.message : '重启失败，请手动退出后重新打开应用。'); });
	}

	/* 待重启：5 秒倒计时（可取消）。到期重启放在独立 effect——不在 setState updater 里
	 * 执行副作用，避免 StrictMode 双调用导致重启两次。 */
	useEffect(function () {
		if (!pendingRestart || !autoRestart) return undefined;
		var timer = setInterval(function () {
			setCountdown(function (n) { return n > 0 ? n - 1 : 0; });
		}, 1000);
		return function () { clearInterval(timer); };
	}, [pendingRestart, autoRestart]);

	useEffect(function () {
		if (pendingRestart && autoRestart && countdown <= 0) onRestart();
	}, [pendingRestart, autoRestart, countdown]);

	/* 检查更新依赖 Go 内核（update 服务）：本地模式展示占位说明，避免「更多」页信息断链 */
	if (!online) {
		return (
			<Group title="更新">
				<p className="rp-hint-note">检查更新需在桌面端运行（连接 Go 内核后可用）。</p>
			</Group>
		);
	}

	const canInstall = !!(info && info.newer && info.assets && info.assets.binaryUrl);

	return (
		<Group title="更新">
			<div className="rp-field">
				<label>版本</label>
				<div className="rp-actions">
					<button type="button" className="rp-btn" disabled={busy || installing} onClick={onCheck}>
						{busy ? <><span className="rp-spinner" aria-hidden="true" />正在检查…</> : '检查更新'}
					</button>
					{canInstall ? (
						<button type="button" className="rp-btn rp-btn-primary" disabled={installing || !!pendingRestart} onClick={onInstall}>
							{installing ? <><span className="rp-spinner" aria-hidden="true" />正在下载…</> : '下载并安装'}
						</button>
					) : null}
					{pendingRestart ? (
						<button type="button" className="rp-btn rp-btn-primary" onClick={onRestart}>
							立即重启{autoRestart && countdown > 0 ? '（' + countdown + 's）' : ''}
						</button>
					) : null}
					{pendingRestart && autoRestart ? (
						<button type="button" className="rp-btn" onClick={function () { setAutoRestart(false); setCountdown(0); }}>
							取消重启
						</button>
					) : null}
				</div>
			</div>
			{err ? <p className="rp-hint-note">{err}</p> : null}
			{info && !err && (info.newer ? (
				<div className="rp-update-info">
					<p className="rp-hint-note">
						发现新版本 v{info.latest}{info.published_at ? '（发布于 ' + info.published_at.slice(0, 10) + '）' : ''}，当前 v{info.current}。
						{!canInstall && (info.url || (info.assets && info.assets.manualUrl)) ? (
							<a className="rp-hint-link" href={(info.assets && info.assets.manualUrl) || info.url}>前往下载</a>
						) : null}
					</p>
					{info.notes ? <pre className="rp-update-notes">{info.notes}</pre> : null}
					{pendingRestart ? (
						<p className="rp-hint-note">
							已安装 v{pendingRestart.installed_version}，重启后生效{pendingRestart.pending ? '（Windows 将在重启时完成覆盖）' : ''}。
						</p>
					) : null}
				</div>
			) : info.latest ? (
				<p className="rp-hint-note">已是最新版本（v{info.current}）。</p>
			) : (
				<p className="rp-hint-note">尚未发布正式版本（当前 v{info.current}）。</p>
			))}
			<p className="rp-hint-note">安装包来自 GitHub Release，经 SHA-256 校验后覆盖当前版本。</p>
		</Group>
	);
}
