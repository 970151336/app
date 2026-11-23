/* ============================================================
 * sw.js —— PWA Service Worker
 *  · 安装时预缓存 App Shell（宿主页 + 三个 Tab 根页面 + 子页面 + 图标）
 *  · 首次安装时顺带把三个远端库（MpTabTemplate / MPNavTemplate / MpPageRouter）拉进运行时缓存
 *  · 页面导航：网络优先（2.5s 超时回落缓存），静态资源：缓存优先
 *  · 支持 INFO / CLEAR / SKIP_WAITING 三种消息，供宿主 PWA 面板查询与操作
 * ============================================================ */
'use strict';

const VERSION = 'v1.0.4';
const PRECACHE = 'mpdemo-precache-' + VERSION;
const RUNTIME = 'mpdemo-runtime';

const PRECACHE_URLS = [
    './',
    './index.html',
    './manifest.json',
    './offline.html',
    './js/pwa-host.js',
    './pages/page.css',
    './pages/page.js',
    './pages/home.html',
    './pages/discover.html',
    './pages/mine.html',
    './pages/detail.html',
    './pages/pwa.html',
    './pages/about.html',
    './icons/icon-180.png',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/icon-maskable-512.png'
];

const REMOTE_LIBS = [
    'http://129.204.117.172/static/js/MpTabTemplate.js',
    'http://129.204.117.172/static/js/MPNavTemplate.js',
    'http://129.204.117.172/static/js/MpPageRouter.js'
];

self.addEventListener('install', (event) => {
    event.waitUntil((async () => {
        const cache = await caches.open(PRECACHE);
        await cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' })));

        // 远端库没有 CORS 头，用 no-cors 抓成 opaque response 存起来，离线时照样能命中
        const runtime = await caches.open(RUNTIME);
        await Promise.all(REMOTE_LIBS.map(async (url) => {
            try {
                const response = await fetch(new Request(url, { mode: 'no-cors', cache: 'reload' }));
                await runtime.put(new Request(url, { mode: 'no-cors' }), response);
            } catch (err) {
                console.warn('[SW] 远端库预缓存失败：', url, err);
            }
        }));
        // 不自动 skipWaiting：等业务侧确认更新，避免页面资源版本错乱
    })());
});

self.addEventListener('activate', (event) => {
    event.waitUntil((async () => {
        const keep = [PRECACHE, RUNTIME];
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => keep.includes(key) ? null : caches.delete(key)));
        await self.clients.claim();
    })());
});

function timeoutFetch(request, ms) {
    return new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error('timeout')), ms);
        fetch(request).then((response) => {
            clearTimeout(timer);
            resolve(response);
        }).catch((err) => {
            clearTimeout(timer);
            reject(err);
        });
    });
}

async function handleNavigate(request) {
    try {
        const fresh = await timeoutFetch(request, 2500);
        if (fresh && fresh.ok) {
            const cache = await caches.open(PRECACHE);
            cache.put(request, fresh.clone()).catch(() => { });
        }
        return fresh;
    } catch (err) {
        const cached = await caches.match(request, { ignoreSearch: true });
        if (cached) return cached;
        const shell = await caches.match('./index.html');
        if (shell) return shell;
        return (await caches.match('./offline.html')) || Response.error();
    }
}

async function cacheFirst(request, cacheName) {
    const cache = await caches.open(cacheName);
    const cached = await cache.match(request, { ignoreSearch: false });
    if (cached) return cached;
    try {
        const response = await fetch(request);
        if (response && (response.ok || response.type === 'opaque')) {
            cache.put(request, response.clone()).catch(() => { });
        }
        return response;
    } catch (err) {
        const fallback = await cache.match(request, { ignoreSearch: true });
        if (fallback) return fallback;
        throw err;
    }
}

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;

    const url = new URL(request.url);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return;

    if (request.mode === 'navigate') {
        event.respondWith(handleNavigate(request));
        return;
    }

    if (url.origin === self.location.origin) {
        event.respondWith(cacheFirst(request, PRECACHE));
    } else {
        event.respondWith(cacheFirst(request, RUNTIME));
    }
});

async function cacheSummary() {
    const names = await caches.keys();
    const list = [];
    let entries = 0;
    for (const name of names) {
        const cache = await caches.open(name);
        const keys = await cache.keys();
        list.push({ name: name, entries: keys.length });
        entries += keys.length;
    }
    return { version: VERSION, caches: list, entries: entries, fromSW: true };
}

self.addEventListener('message', (event) => {
    const data = event.data || {};
    const port = event.ports && event.ports[0];

    if (data.type === 'INFO') {
        cacheSummary().then((info) => { if (port) port.postMessage(info); });
        return;
    }

    if (data.type === 'CLEAR') {
        event.waitUntil((async () => {
            const names = await caches.keys();
            await Promise.all(names.map((name) => caches.delete(name)));
            if (port) port.postMessage({ version: VERSION, caches: [], entries: 0, fromSW: true });
        })());
        return;
    }

    if (data.type === 'SKIP_WAITING') {
        self.skipWaiting();
    }
});
