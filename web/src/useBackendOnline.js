import { useSelector } from 'react-redux';

/* 接入模式（U6）：字体库 / 字帖 / 预设 / PDF / 导出 Kindle / 检查更新等能力门统一读
 * ui.backend，与顶栏「本地模式」徽标、SW 注册策略同源；不再按「谁托管」硬切。 */
export default function useBackendOnline() {
	return useSelector(function (s) { return !!(s.ui && s.ui.backend === 'http'); });
}
