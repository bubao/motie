/* 文件名清洗：与 Go pdf.SafeFilename 同口径（/ \ : * ? " < > | → _），避免被当成路径分隔 */
export function sanitizeFileName(name) {
	return String(name || '').replace(/[\/\\:*?"<>|]+/g, '_').trim() || '未命名';
}

/* txt / md 内容源后缀 */
export const TEXT_EXT_RE = /\.(md|markdown|txt)$/i;

/* 保存路径：已带 .txt/.md 后缀则尊重，否则补 .txt（字帖库另存为 / 空态打开 txt 共用） */
export function savePathOf(rawName) {
	var name = sanitizeFileName(rawName);
	if (!TEXT_EXT_RE.test(name)) name += '.txt';
	return 'workspace/' + name;
}

/* 列表 meta 紧凑时间：同年省年份（跨年保留），避免窄面板内日期被从中间截断 */
export function compactTime(iso) {
	if (!iso) return '';
	var d = new Date(iso);
	if (isNaN(d.getTime())) return '';
	var y = d.getFullYear();
	var yPart = y === new Date().getFullYear() ? '' : y + '/';
	function p(n) { return String(n).padStart(2, '0'); }
	return yPart + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
}

/* 触发浏览器下载：统一 Blob + a[download] 流程，避免各处复制（txt / 预设 / 设置 / 备份） */
export function downloadBlob(text, filename, mime) {
	var blob = new Blob([text], { type: mime || 'application/octet-stream' });
	var url = URL.createObjectURL(blob);
	var a = document.createElement('a');
	a.href = url;
	a.download = filename;
	document.body.appendChild(a);
	a.click();
	document.body.removeChild(a);
	URL.revokeObjectURL(url);
}
