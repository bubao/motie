/* 文件名清洗：与 Go pdf.SafeFilename 同口径（/ \ : * ? " < > | → _），避免被当成路径分隔 */
export function sanitizeFileName(name) {
	return String(name || '').replace(/[\/\\:*?"<>|]+/g, '_').trim() || '未命名';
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
