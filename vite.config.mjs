import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const FONT_DIR = path.join(ROOT, 'font');
/* 后端地址唯一来源：cmd/typegen 从 internal/config 生成的 web/src/generated/meta.json
 * （与 Go parity 测试同口径）。dev 代理不再写死端口、也不再正则解析 Go 源码，改端口只需改 config.go */
const META_FILE = path.join(ROOT, 'web/src/generated/meta.json');
if (!fs.existsSync(META_FILE)) {
	throw new Error('缺少 web/src/generated/meta.json，请先运行 make generate（typegen）');
}
const BOOT_META = JSON.parse(fs.readFileSync(META_FILE, 'utf8'));
var BACKEND_PORT = Number(BOOT_META.defaultPort);
var BACKEND_ORIGIN = 'http://' + BOOT_META.bindAddr + ':' + BACKEND_PORT;
if (!Number.isInteger(BACKEND_PORT) || BACKEND_PORT <= 0 || BACKEND_PORT >= 65536) {
	throw new Error('meta.json defaultPort 非法：' + BOOT_META.defaultPort);
}
/* 版本号唯一来源：package.json。构建时注入产物（meta + 全局常量），保持幂等（不含时间戳） */
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
const FONT_MIME = { '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2' };

/** 产物注入版本号（package.json）：head 加 meta，供排查用户反馈时确认版本 */
function versionMetaPlugin() {
	return {
		name: 'zitie-version-meta',
		transformIndexHtml(html) {
			return html.replace('</head>', '<meta name="zitie-version" content="' + VERSION + '"></head>');
		}
	};
}

/**
 * dev 下把项目根 font/ 服务到 /font/*：与 dist/font 结构一致，
 * 避免相对地址（font/1.ttf）被 Vite SPA fallback 成 index.html 导致字体加载失败。
 */
function fontStaticPlugin() {
	return {
		name: 'zitie-font-static',
		configureServer(server) {
			server.middlewares.use('/font', function (req, res, next) {
				var rel = decodeURIComponent((req.url || '/').split('?')[0]);
				var file = path.normalize(path.join(FONT_DIR, rel));
				if (file.indexOf(FONT_DIR + path.sep) !== 0) { next(); return; }
				fs.readFile(file, function (err, buf) {
					if (err) { next(); return; }
					res.setHeader('Content-Type', FONT_MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
					res.setHeader('Cache-Control', 'no-cache');
					res.end(buf);
				});
			});
		}
	};
}

/**
 * dev only：把接口同源代理到本机内核（/api → <bindAddr>:<defaultPort>，取自 generated/meta.json）。
 * 不代理则探测会直连内核触发 CORS；同源后浏览器无跨域，后端 sameOrigin 也能通过
 * （转发时改写 Origin 为本机后端自身）。同时接管 OPTIONS 预检：本地预检直接 204，
 * 避免 JSON 写请求的 preflight 打到不支持 OPTIONS 的后端路由上。
 * 另外补齐 index.html 引用、但只在构建产物里存在的静态资源（manifest / icon / sw）。
 */
function devBackendProxyPlugin() {
	var DIST_DIR = path.join(ROOT, 'dist');
	var ASSET_MIME = {
		'manifest.webmanifest': 'application/manifest+json; charset=utf-8',
		'icon.png': 'image/png',
		'sw.js': 'text/javascript; charset=utf-8'
	};
	return {
		name: 'zitie-dev-backend-proxy',
		configureServer(server) {
			server.middlewares.use(function (req, res, next) {
				var pathname = decodeURIComponent((req.url || '/').split('?')[0]);
				if (req.method === 'OPTIONS' && pathname.indexOf('/api/') === 0) {
					res.writeHead(204, {
						'Access-Control-Allow-Origin': req.headers.origin || '*',
						'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
						'Access-Control-Allow-Headers': 'Content-Type,Accept,Origin',
						'Access-Control-Max-Age': '600'
					});
					res.end();
					return;
				}
				var name = pathname.replace(/^\//, '');
				if (!(name in ASSET_MIME)) return next();
				var file = path.normalize(path.join(DIST_DIR, name));
				if (file.indexOf(DIST_DIR + path.sep) !== 0) return next();
				fs.readFile(file, function (err, buf) {
					if (err) { next(); return; }
					res.setHeader('Content-Type', ASSET_MIME[name]);
					res.setHeader('Cache-Control', 'no-cache');
					res.end(buf);
				});
			});
		}
	};
}

/**
 * 完整版（React）构建配置，两种产物由环境变量 ZITIE_SINGLEFILE 切换：
 *   npm run build:react → dist-react/（多文件，http 部署，资源分包）
 *   npm run build      → dist/（单文件，file:// 直开；tools/build.js 设置 ZITIE_SINGLEFILE=1）
 * base 用相对路径，单文件与子目录部署均可用。
 */
const singlefile = process.env.ZITIE_SINGLEFILE === '1';

export default defineConfig({
	root: 'web',
	base: './',
	plugins: [react(), fontStaticPlugin(), devBackendProxyPlugin(), versionMetaPlugin(), ...(singlefile ? [viteSingleFile()] : [])],
	resolve: {
		alias: { '@': path.resolve(ROOT, 'web/src') }
	},
	define: { __ZITIE_VERSION__: JSON.stringify(VERSION) },
	server: {
		port: 5173,
		host: '127.0.0.1',
		fs: { allow: ['..'] },
		/* 同源代理：前端始终走相对地址，探测命中 location.origin 即全功能 */
		proxy: {
			'/api': {
				target: BACKEND_ORIGIN,
				changeOrigin: true,
				/* 后端 sameOrigin 只放行本机 Origin，跨端口直连会被 403，这里改写 */
				headers: { Origin: BACKEND_ORIGIN }
			}
		}
	},
	build: {
		outDir: singlefile ? '../dist' : '../dist-react',
		emptyOutDir: true
	}
});
