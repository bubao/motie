/* 待重启状态持久化（对齐 hpic UpdateModal 的 install_pending_restart 语义）。
 *
 * 安装成功后写入 localStorage：设置对话框关闭再打开、甚至应用退出重开后，
 * 「已安装 vX，重启后生效」卡片仍能恢复，避免用户重复下载同一个版本。
 * TTL 2 小时（与 hpic 同口径）：超期视为用户已另行处理，不再展示。
 * 版本已生效（当前版本 == 记录版本）或记录损坏时自动清除。
 * 纯 localStorage 读写，无网络 / 无后端依赖。 */

export var PENDING_RESTART_KEY = 'zitie.update-pending';

var TTL_MS = 2 * 60 * 60 * 1000;

function normalize(version) {
	return String(version == null ? '' : version).trim().replace(/^v/i, '');
}

/* isSameVersion 忽略 v 前缀与空白比较版本号。 */
export function isSameVersion(a, b) {
	var na = normalize(a);
	return na !== '' && na === normalize(b);
}

/*
readPendingRestart 读取并校验记录。
返回 { version, pending, installedAt }；过期 / 已生效 / 损坏一律清除并返回 null。
currentVersion 为运行中版本（__ZITIE_VERSION__）。
*/
export function readPendingRestart(currentVersion) {
	try {
		var raw = window.localStorage.getItem(PENDING_RESTART_KEY);
		if (!raw) return null;
		var data = JSON.parse(raw);
		var version = data && data.version;
		if (!version) {
			window.localStorage.removeItem(PENDING_RESTART_KEY);
			return null;
		}
		var installedAt = Number(data.installed_at || 0);
		if (!installedAt || Date.now() - installedAt > TTL_MS) {
			window.localStorage.removeItem(PENDING_RESTART_KEY);
			return null;
		}
		if (isSameVersion(version, currentVersion)) {
			window.localStorage.removeItem(PENDING_RESTART_KEY);
			return null;
		}
		return { version: String(version), pending: !!data.pending, installedAt: installedAt };
	} catch (e) {
		try { window.localStorage.removeItem(PENDING_RESTART_KEY); } catch (e2) { /* 忽略 */ }
		return null;
	}
}

/* writePendingRestart 记录一次成功安装（pending 标记 Windows 需重启才能覆盖）。 */
export function writePendingRestart(entry) {
	try {
		window.localStorage.setItem(PENDING_RESTART_KEY, JSON.stringify({
			version: entry && entry.version,
			pending: !!(entry && entry.pending),
			installed_at: Date.now()
		}));
	} catch (e) { /* 存储不可用（隐私模式等）时静默降级为会话内状态 */ }
}

export function clearPendingRestart() {
	try { window.localStorage.removeItem(PENDING_RESTART_KEY); } catch (e) { /* 忽略 */ }
}
