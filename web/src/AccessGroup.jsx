import React, { useState } from 'react';
import { readBackendPort, writeBackendPort, clearBackendPort, probeBackendPort, DEFAULT_BACKEND_PORT } from './ipc/client.ts';
import { Group } from './Group.jsx';
import useBackendOnline from './useBackendOnline.js';

export function AccessGroup() {

	const online = useBackendOnline();
	const [port, setPort] = useState(function () { return String(readBackendPort() || ''); });
	const [msg, setMsg] = useState(null);

	function parse(text) {
		var p = Math.floor(Number(String(text || '').trim()));
		return Number.isFinite(p) && p > 0 && p < 65536 ? p : null;
	}
	function save() {
		var p = parse(port);
		if (p === null) { setMsg({ type: 'error', text: '请输入 1–65535 之间的端口号。' }); return; }
		if (!writeBackendPort(p)) { setMsg({ type: 'error', text: '保存失败：浏览器存储不可用。' }); return; }
		setMsg({ type: 'ok', text: '已固定端口 ' + p + '，刷新页面后生效。' });
	}
	function clear() {
		clearBackendPort();
		setPort('');
		setMsg({ type: 'ok', text: '已清除固定端口，恢复默认探测顺序。' });
	}
	function test() {
		var p = parse(port);
		if (p === null) { setMsg({ type: 'error', text: '请先输入 1–65535 之间的端口号。' }); return; }
		setMsg({ type: 'info', text: '正在检测端口 ' + p + '…' });
		probeBackendPort(p).then(function (ok) {
			setMsg(ok
				? { type: 'ok', text: '端口 ' + p + ' 可达墨帖内核。' }
				: { type: 'error', text: '端口 ' + p + ' 未检测到墨帖内核。' });
		});
	}

	return (
		<Group title="接入">
			<div className="rp-field">
				<label htmlFor="backendPort">本机内核端口</label>
				<input
					id="backendPort"
					type="number" min="1" max="65535" className="rp-input rp-input-num"
					placeholder={'默认 ' + DEFAULT_BACKEND_PORT}
					value={port}
					onChange={function (e) { setPort(e.target.value); }}
				/>
				{/* 动作钮独立一行三列等分：与输入框同行会因 flex:1 换行后宽度三档跳变 */}
				<div className="rp-actions rp-actions-compact">
					<button type="button" className="rp-btn" onClick={test}>测试连接</button>
					<button type="button" className="rp-btn" onClick={save}>保存</button>
					<button type="button" className="rp-btn" onClick={clear}>清除</button>
				</div>
				<p className="rp-hint-note">当前接入：{online ? '已连接桌面内核。' : '本地模式（未检测到内核，数据仅存本机浏览器）。'}</p>
				<p className="rp-hint-note">手动固定的端口在启动探测中优先于默认端口（URL 的 ?port= 仍最优先）；改动了端口请刷新页面生效。</p>
				{msg ? <p className="rp-hint-note">{msg.text}</p> : null}
			</div>
		</Group>
	);
}

