/**
 * mock ↔ 后端错误路径对照表（T2 · doc/ui-api-followup-todo.md）。
 *
 * 目的：MockTransport 的错误分支长期比真实 internal/api 更宽松（缺参数不校验、
 * 删除恒成功、文案随意），导致「安装失败提示 / 打开失败 / 删除失败」等用例只证明
 * mock 自身成立。本表把每条错误路径的「状态码 / 对外文案 / 触发条件」写成唯一事实源，
 * 由两侧共同消费：
 *   - vitest（test/error-paths.test.jsx）用 MockTransport（含故障注入）逐条验证；
 *   - node e2e（test/real-backend.e2e.test.mjs）用真实 Go 内核验证可稳定触发的子集。
 *
 * 字段：
 *   key        —— 用例标识
 *   method     —— HTTP 方法
 *   route      —— 路由（不含 query，用于 mock 故障注入 key）
 *   path       —— GET / DELETE 的完整请求路径（含 query）
 *   body       —— POST 请求体（JSON）
 *   trigger    —— 真实后端的触发条件（源码位置见 internal/api/handlers_*.go）
 *   status     —— 期望 HTTP 状态码 / ApiError.status
 *   error      —— 期望响应 error 字段包含的子串
 *   mockSetup  —— mock 侧触发方式：default（默认行为）| fault:状态:文案 | updateInfo:...
 *   realE2E    —— 是否可在真实内核稳定触发（不依赖 GitHub 状态 / 服务层故障注入）
 *   form       —— （multipart 用例）FormData 普通字段；本用例走 postMultipart
 *   pageCount  —— （multipart 用例）追加的 page 个数，默认 1
 *   pageKind   —— （multipart 用例）jpeg（默认，含 JFIF 魔数）| text（非 JPEG，触发格式校验）
 */
export const ERROR_PATHS = [
	{
		key: 'files-missing-path',
		method: 'GET',
		route: '/api/files',
		path: '/api/files?path=',
		trigger: '缺少 path 查询参数（handleFilesGet 参数校验，先于 Files.Read）',
		status: 400,
		error: 'missing path',
		mockSetup: 'default',
		realE2E: true,
	},
	{
		key: 'files-not-found',
		method: 'GET',
		route: '/api/files',
		path: '/api/files?path=' + encodeURIComponent('workspace/缺失.txt'),
		trigger: '读取不存在的工作区文件（ResolveScoped 解析相对路径后 os.IsNotExist → 固定文案，不泄绝对路径）',
		status: 404,
		error: '文件不存在或已被移除',
		mockSetup: 'default',
		realE2E: true,
	},
	{
		key: 'library-delete-bad-id',
		method: 'POST',
		route: '/api/library/delete',
		body: { id: 0 },
		trigger: 'id <= 0 的参数校验',
		status: 400,
		error: 'id is required',
		mockSetup: 'default',
		realE2E: true,
	},
	{
		key: 'library-delete-not-found',
		method: 'POST',
		route: '/api/library/delete',
		body: { id: 999999 },
		trigger: '索引查无此条（library.ErrNotFound → 404）',
		status: 404,
		error: 'document not found',
		mockSetup: 'default',
		realE2E: true,
	},
	{
		key: 'update-install-missing-version',
		method: 'POST',
		route: '/api/update/install',
		body: {},
		trigger: 'version 为空（handleUpdateInstall 解码后的第一道校验，无需网络）',
		status: 400,
		error: '缺少 version 参数',
		mockSetup: 'default',
		realE2E: true,
	},
	{
		key: 'library-delete-index-failure',
		method: 'POST',
		route: '/api/library/delete',
		body: { id: 1 },
		trigger: '内容文件已删但索引删除失败（handleLibraryDelete 固定文案，真实需服务层故障才能触发）',
		status: 500,
		error: '移除字帖失败，请重试',
		mockSetup: 'fault:500:移除字帖失败，请重试',
		realE2E: false,
	},
	{
		key: 'update-install-no-binary',
		method: 'POST',
		route: '/api/update/install',
		body: { version: '0.0.6' },
		trigger: '当前平台无可热替换归档（Assets.BinaryURL 为空 → 422；真实依赖 Release 资产匹配结果）',
		status: 422,
		error: '该平台没有可自动安装的发布包，请前往发布页手动下载',
		mockSetup: 'updateInfo:latest=0.0.6,newer=true,assets.binaryUrl=',
		realE2E: false,
	},
	{
		key: 'update-install-stale-version',
		method: 'POST',
		route: '/api/update/install',
		body: { version: '0.0.5' },
		trigger: 'version 与 latest 不一致（Assets 校验通过后 → 400）',
		status: 400,
		error: '版本与最新发布不一致，请重新检查更新',
		mockSetup: 'updateInfo:latest=0.0.6,assets.binaryUrl=https://example.com/motie.zip',
		realE2E: false,
	},
	/* ---- 参数校验分支：此前 mock 比 Go 宽松（非法 id 落到「查无此条」404、PDF 完全不校验），
	 * 与 internal/api/handlers_*.go 的状态码 / 文案逐条对齐后由本表锁定。 ---- */
	{
		key: 'library-favorite-bad-id',
		method: 'POST',
		route: '/api/library/favorite',
		body: { id: 0 },
		trigger: 'id <= 0 先于查库（handleLibraryFavorite → 400）',
		status: 400,
		error: 'id is required',
		mockSetup: 'default',
		realE2E: true,
	},
	{
		key: 'fonts-rename-empty-id',
		method: 'POST',
		route: '/api/fonts/rename',
		body: { id: '', name: '新名字' },
		trigger: 'id 为空（handleFontsRename 解码后 TrimSpace(id) == "" → invalid json）',
		status: 400,
		error: 'invalid json',
		mockSetup: 'default',
		realE2E: true,
	},
	{
		key: 'fonts-tags-empty-id',
		method: 'POST',
		route: '/api/fonts/tags',
		body: { id: '', tags: [] },
		trigger: 'id 为空（handleFontsTags → invalid json）',
		status: 400,
		error: 'invalid json',
		mockSetup: 'default',
		realE2E: true,
	},
	{
		key: 'presets-rename-bad-name',
		method: 'POST',
		route: '/api/presets/rename',
		body: { old: '原预设', new: '' },
		trigger: '新名为空：workspace.Rename 先 validName(next) → ErrBadName → 400（先于查存在性）',
		status: 400,
		error: '预设名称无效',
		mockSetup: 'default',
		realE2E: true,
	},
	{
		key: 'pdf-build-missing-filename',
		method: 'POST',
		route: '/api/pdf/build',
		form: { width_mm: '210', height_mm: '297' },
		trigger: '缺少 filename（handlePDFBuild 第一道校验；multipart 无法在 node e2e 稳定构造）',
		status: 400,
		error: '缺少文件名（filename）',
		mockSetup: 'default',
		realE2E: false,
	},
	{
		key: 'pdf-build-bad-width',
		method: 'POST',
		route: '/api/pdf/build',
		form: { filename: '字帖.pdf', width_mm: 'abc', height_mm: '297' },
		trigger: 'width_mm 非正数（handlePDFBuild → 400）',
		status: 400,
		error: '纸张宽度非法（width_mm）',
		mockSetup: 'default',
		realE2E: false,
	},
	{
		key: 'pdf-build-no-pages',
		method: 'POST',
		route: '/api/pdf/build',
		form: { filename: '字帖.pdf', width_mm: '210', height_mm: '297' },
		pageCount: 0,
		trigger: '无 page 文件（handlePDFBuild → 400）',
		status: 400,
		error: '没有页面图像（page）',
		mockSetup: 'default',
		realE2E: false,
	},
	{
		key: 'pdf-build-not-jpeg',
		method: 'POST',
		route: '/api/pdf/build',
		form: { filename: '字帖.pdf', width_mm: '210', height_mm: '297' },
		pageKind: 'text',
		trigger: 'page 不是 JPEG（handlePDFBuild IsJPEG → 400）',
		status: 400,
		error: '第 1 页不是 JPEG 图像',
		mockSetup: 'default',
		realE2E: false,
	},
];

/** 按 key 取用例（测试拼写错误时给出明确提示）。 */
export function errorPath(key) {
	const hit = ERROR_PATHS.find(function (c) { return c.key === key; });
	if (!hit) throw new Error('未知错误路径用例：' + key);
	return hit;
}
