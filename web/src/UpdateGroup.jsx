import React, { useEffect, useRef, useState } from 'react';
import { Group } from './ui/Group.jsx';
import { UpdateNotes } from './ui/UpdateNotes.jsx';
import useBackendOnline from './useBackendOnline.js';
import { sharedClient } from './ipc/client.ts';
import { Button } from './ui/Button.jsx';
import { clearPendingRestart, isSameVersion, readPendingRestart, writePendingRestart } from './update/pendingRestart.js';

/* 检查更新（仅桌面端）：查 GitHub Releases latest → 应用内下载并安装 → 重启生效。
 * 发布包按当前平台匹配（Go matchUpdateAssets）；无 binaryUrl（非标准分发位置）
 * 时回退「前往下载」，交互与旧版一致。 */
export function UpdateGroup() {
	const online = useBackendOnline();
	const [busy, setBusy] = useState(false);
	const [info, setInfo] = useState(null);
	const [err, setErr] = useState('');
	const [installing, setInstalling] = useState(false);
	/* pendingRestart 初始值取自 localStorage：安装后关闭设置 / 退出重开仍能恢复
	 * 「已安装待重启」卡片（细节见 update/pendingRestart.js）。 */
	const [pendingRestart, setPendingRestart] = useState(function () {
		var saved = readPendingRestart(__ZITIE_VERSION__);
		return saved ? { version: saved.version, pending: saved.pending } : null;
	});
	const [countdown, setCountdown] = useState(0);
	/* autoRestart：安装成功后进入倒计时自动重启，用户可取消（保留手动重启入口）。 */
	const [autoRestart, setAutoRestart] = useState(false);
	/* 版本历史：折叠区，首次展开才拉取（对齐 hpic history tab 的功能面）。 */
	const [historyOpen, setHistoryOpen] = useState(false);
	const [history, setHistory] = useState([]);
	const [historyBusy, setHistoryBusy] = useState(false);
	const [historyErr, setHistoryErr] = useState('');
	/* 重开是一次性动作：防止倒计时到期与手动点击重复触发 */
	var restartStartedRef = useRef(false);

	function onCheck() {
		setBusy(true);
		setErr('');
		setInfo(null);
		setAutoRestart(false);
		restartStartedRef.current = false;
		sharedClient().checkUpdate()
			.then(function (data) {
				setInfo(data);
				/* 对账：已记录的待重启版本与最新发布不一致（发了更新的版本）时，
				 * 旧记录作废；一致则继续展示待重启卡片。 */
				setPendingRestart(function (cur) {
					if (!cur) return cur;
					if (data && data.latest && isSameVersion(data.latest, cur.version)) return cur;
					clearPendingRestart();
					return null;
				});
			})
			.catch(function (e) { setErr(e && e.message ? e.message : '无法获取更新信息，请稍后重试。'); })
			.finally(function () { setBusy(false); });
	}

	function onInstall() {
		if (!info || !info.latest) return;
		setInstalling(true);
		setErr('');
		sharedClient().installUpdate(info.latest)
			.then(function (res) {
				var entry = { version: res.installed_version, pending: !!res.pending };
				setPendingRestart(entry);
				writePendingRestart(entry);
				setCountdown(5);
				setAutoRestart(true);
			})
			.catch(function (e) { setErr(e && e.message ? e.message : '安装失败，请稍后重试或前往发布页手动下载。'); })
			.finally(function () { setInstalling(false); });
	}

	/* 展开时按需拉取一次；已展开 / 失败重试都走同一路径。 */
	function onToggleHistory() {
		if (historyOpen) { setHistoryOpen(false); return; }
		setHistoryOpen(true);
		if (history.length > 0 || historyBusy) return;
		setHistoryBusy(true);
		setHistoryErr('');
		sharedClient().updateHistory()
			.then(function (list) { setHistory(list || []); })
			.catch(function (e) { setHistoryErr(e && e.message ? e.message : '无法获取版本历史，请稍后重试。'); })
		.finally(function () { setHistoryBusy(false); });
	}

	function onRestart() {
		if (restartStartedRef.current) return;
		restartStartedRef.current = true;
		setErr('');
		clearPendingRestart(); /* 重启即视为已消费，重开后版本生效 */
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
			<Group title="更新" variant="flat">
				<p className="rp-hint-note">检查更新需在桌面端运行（连接 Go 内核后可用）。</p>
			</Group>
		);
	}

	const canInstall = !!(info && info.newer && info.assets && info.assets.binaryUrl);

	return (
		<Group title="更新" variant="flat">
			<div className="rp-field">
				<label>版本</label>
				<div className="rp-actions">
					<Button disabled={busy || installing} onClick={onCheck}>
						{busy ? <><span className="rp-spinner" aria-hidden="true" />正在检查…</> : '检查更新'}
					</Button>
					{canInstall ? (
						<Button disabled={installing || !!pendingRestart} onClick={onInstall} variant="primary">
							{installing ? <><span className="rp-spinner" aria-hidden="true" />正在下载…</> : '下载并安装'}
						</Button>
					) : null}
					{pendingRestart ? (
						<Button onClick={onRestart} variant="primary">
							立即重启{autoRestart && countdown > 0 ? '（' + countdown + 's）' : ''}
						</Button>
					) : null}
					{pendingRestart && autoRestart ? (
						<Button onClick={function () { setAutoRestart(false); setCountdown(0); }}>
							取消重启
						</Button>
					) : null}
				</div>
			</div>
			{err ? <p className="rp-hint-note">{err}</p> : null}
			{pendingRestart ? (
				<p className="rp-hint-note">
					已安装 v{pendingRestart.version}，重启后生效{pendingRestart.pending ? '（Windows 将在重启时完成覆盖）' : ''}。
				</p>
			) : null}
			{info && !err && (info.newer ? (
				<div className="rp-update-info">
					<p className="rp-hint-note">
						发现新版本 v{info.latest}{info.published_at ? '（发布于 ' + info.published_at.slice(0, 10) + '）' : ''}，当前 v{info.current}。
						{!canInstall && (info.url || (info.assets && info.assets.manualUrl)) ? (
							<a className="rp-hint-link" href={(info.assets && info.assets.manualUrl) || info.url}>前往下载</a>
						) : null}
					</p>
					{info.notes ? <UpdateNotes notes={info.notes} /> : null}
				</div>
			) : info.latest ? (
				<p className="rp-hint-note">已是最新版本（v{info.current}）。</p>
			) : (
				<p className="rp-hint-note">尚未发布正式版本（当前 v{info.current}）。</p>
			))}
			<div className="rp-field">
				<label>版本历史</label>
				<div className="rp-actions">
					<Button disabled={historyBusy} onClick={onToggleHistory}>
						{historyBusy ? <><span className="rp-spinner" aria-hidden="true" />正在读取…</> : historyOpen ? '收起版本历史' : '查看版本历史'}
					</Button>
				</div>
				{historyErr ? <p className="rp-hint-note">{historyErr}</p> : null}
				{historyOpen && !historyErr ? (
					<div className="rp-update-hist">
						{history.length === 0 ? <p className="rp-hint-note">暂无发布记录。</p> : history.map(function (item) {
							return (
								<section className="rp-update-hist-item" key={item.version}>
									<h3>v{item.version}{item.published_at ? <span className="rp-update-hist-date">{item.published_at.slice(0, 10)}</span> : null}</h3>
									{item.notes ? <UpdateNotes notes={item.notes} /> : null}
								</section>
							);
						})}
					</div>
				) : null}
			</div>
			<p className="rp-hint-note">安装包来自 GitHub Release，经 SHA-256 校验后覆盖当前版本。</p>
		</Group>
	);
}
