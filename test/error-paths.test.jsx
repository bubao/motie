/**
 * 错误路径对照（vitest · T2）：消费 test/fixtures/error-paths.js 对照表，
 * 逐条驱动 MockTransport 并断言状态码 + 对外文案与真实 internal/api 一致。
 *
 * 「两种 transport 行为一致」由共享对照表保证：真实 Go 内核侧的同表验证见
 * test/real-backend.e2e.test.mjs（仅断言 realE2E=true 且可稳定触发的子集）。
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { ApiError, MockTransport } from '../web/src/ipc/client.ts';
import { ERROR_PATHS, errorPath } from './fixtures/error-paths.js';

beforeEach(() => {
	window.localStorage.clear();
	delete window.__MOTIE_DESKTOP__;
});

/** 按对照表发起请求（POST JSON 走 postRaw；带 form 的 multipart 用例走 postMultipart）。 */
async function invoke(t, c) {
	if (c.form !== undefined) return invokeMultipart(t, c);
	if (c.method === 'GET') return t.get(c.path);
	if (c.method === 'DELETE') return t.del(c.path);
	if (c.method === 'POST') {
		return t.postRaw(c.route, JSON.stringify(c.body || {}), { 'Content-Type': 'application/json' });
	}
	throw new Error('不支持的方法：' + c.method);
}

/** multipart 用例：普通字段来自 c.form，page 追加 c.pageCount 个（默认 1）。 */
async function invokeMultipart(t, c) {
	const form = new FormData();
	for (const [k, v] of Object.entries(c.form || {})) form.append(k, String(v));
	const count = c.pageCount === undefined ? 1 : c.pageCount;
	for (let i = 0; i < count; i++) {
		const blob = c.pageKind === 'text'
			? new Blob(['not a jpeg'], { type: 'application/octet-stream' })
			: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' });
		form.append('page', blob, `page${i + 1}.jpg`);
	}
	return t.postMultipart(c.route, form);
}

/** 解析 mockSetup 字段，配置 mock 的触发方式。 */
function setupMock(t, c) {
	if (c.mockSetup === 'default') return;
	if (c.mockSetup.startsWith('fault:')) {
		const rest = c.mockSetup.slice('fault:'.length);
		const i = rest.indexOf(':');
		const status = Number(rest.slice(0, i));
		const error = rest.slice(i + 1);
		t.injectFault(c.method, c.route, status, error);
		return;
	}
	if (c.mockSetup.startsWith('updateInfo:')) {
		const patch = {};
		for (const kv of c.mockSetup.slice('updateInfo:'.length).split(',')) {
			const eq = kv.indexOf('=');
			const k = kv.slice(0, eq);
			const v = kv.slice(eq + 1);
			if (k === 'latest') patch.latest = v;
			else if (k === 'newer') patch.newer = v === 'true';
			else if (k === 'assets.binaryUrl') patch.assets = { binaryUrl: v };
		}
		t.setUpdateInfo(patch);
		return;
	}
	throw new Error('未知 mockSetup：' + c.mockSetup);
}

describe('错误路径：mock 与后端对照表逐条一致（T2）', function () {
	for (const c of ERROR_PATHS) {
		it(c.key + ' → ' + c.status + ' / ' + c.error, async function () {
			const t = new MockTransport();
			setupMock(t, c);
			let err = null;
			try {
				await invoke(t, c);
			} catch (e) {
				err = e;
			}
			expect(err, '应抛出 ApiError：' + c.trigger).toBeInstanceOf(ApiError);
			expect(err.status).toBe(c.status);
			expect(err.detail).toContain(c.error);
		});
	}

	it('对照表自身完备：key 唯一、errorPath 可取', function () {
		const keys = ERROR_PATHS.map(function (c) { return c.key; });
		expect(new Set(keys).size).toBe(keys.length);
		expect(errorPath('files-not-found').status).toBe(404);
	});

	it('install 默认（无可安装资产）即 422，无需故障注入', async function () {
		const t = new MockTransport();
		let err = null;
		try {
			await t.postRaw('/api/update/install', JSON.stringify({ version: '0.0.6' }), {
				'Content-Type': 'application/json',
			});
		} catch (e) {
			err = e;
		}
		expect(err).toBeInstanceOf(ApiError);
		expect(err.status).toBe(422);
	});
});
