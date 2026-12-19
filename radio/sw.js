/* ============================================================
 * 声波电台 · 静态资源缓存 Service Worker
 * ------------------------------------------------------------
 * 目标：解决「切 Tab 要转一两秒」——框架是懒加载的，每点一个 Tab
 *   就新建 iframe 并重新走网络加载整套脚本（含跨站框架脚本）。
 *   缓存后 URL 没变直接读本地，零网络往返，秒开。
 *
 * 策略：
 *  - 静态资源（脚本/样式/图片/字体/图标/页面 HTML）：缓存优先 cache-first。
 *    URL 没变 → 直接返回缓存；URL 变了（如带 ?v= 版本号）→ 缓存未命中
 *    → 重新拉取并写入缓存。想更新框架脚本时，改它的 ?v= 即可。
 *  - 直播流（.m3u8/.mp3/.aac/.flv/.ts 或 media/audio/video 请求）与
 *    实时数据 liveradio.m3u：永不缓存，必须走网络，保证实时。
 *  - 非 GET / 非 http(s) 请求：不接管。
 *
 * 更新缓存：升级静态资源时同步把 VERSION 改一下，activate 会清掉旧版本缓存。
 * 手动清空：页面「清除缓存」会给本 SW 发 CLEAR_CACHE 消息，清空所有缓存。
 * ============================================================ */
'use strict';

var VERSION = 'v20261220p';
var CACHE = 'radio-static-' + VERSION;

/* 首屏必需资源（本地，同源）：外壳 + 框架 + 样式 + 核心 JS + 首页 HTML。
   install 时先只缓存这一批，快速完成、不阻塞首屏、不抢关键带宽。
   单个失败不影响整体。 */
var PRECACHE = [
  './', './index.html', './manifest.json',
  './css/app.css?v=20261220i',
  './css/material-icons.css',
  './css/material-icons.css?v=20261218',
  './css/shell.css?v=20261220d',
  './js/app.js?v=20261220d',
  './js/runtime.js?v=20261219g',
  './js/remote-catalog.js?v=20261219d',
  './js/data.js?v=20261219c',
  './js/store.js?v=20261218e',
  './js/common.js?v=20261220h',
  './js/ad.js?v=20261220c',
  './static/js/hls.min.js?v=20261218',
  './static/fonts/material-icons.woff2',
  './static/icons/apple-touch-icon.png',
  './static/icons/apple-touch-icon-180.png',
  './static/icons/icon-192.png',
  './static/icons/icon-512.png',
  './pages/home.html'          // 首页是首屏 Tab，必需
];

/* 其余模板页：不进 install，改到「进入应用后、浏览器空闲时」后台串行缓存。
   这样首次打开只加载框架 + 首页，其余模板闲时才拉，避免首屏变慢。
   缓存模板 HTML 本身不会加载页面里的图片（只抓文本，不解析渲染）。 */
var LAZY_TEMPLATES = [
  './pages/library.html',
  './pages/listeners.html',
  './pages/favorites.html',
  './pages/profile.html',
  './pages/search.html',
  './pages/history.html',
  './pages/detail.html'
];

/* 跨站框架脚本：github.io 未保证返回 CORS 头，普通 <script src> 是 no-cors，
   因此用 no-cors 拉取并手动 put（opaque 响应可被 Cache API 存储）。 */
var PRECACHE_CROSS = [
  'https://970151336.github.io/app/static/js/MpTabTemplate.js',
  'https://970151336.github.io/app/static/js/MpPageRouter.js',
  'https://970151336.github.io/app/static/js/MPNavTemplate.js',
  'https://970151336.github.io/app/static/js/MpKit-1.1.js'
];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) {
      var jobs = PRECACHE.map(function (u) {
        return c.add(u).catch(function () {});
      });
      PRECACHE_CROSS.forEach(function (u) {
        jobs.push(
          fetch(new Request(u, { mode: 'no-cors', cache: 'reload' }))
            .then(function (res) { return c.put(u, res); })
            .catch(function () {})
        );
      });
      return Promise.all(jobs);
    }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (k) {
        return k !== CACHE ? caches.delete(k) : null;
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

/* ---------- 闲时预缓存其余模板页 ----------
 * 由页面在「进入应用后、浏览器空闲时」发 PREFETCH_TEMPLATES 触发。
 * 串行逐个缓存：一次只拉一个模板，between 让出事件循环，绝不和首屏/交互抢带宽。
 * 已有缓存的跳过（幂等）；单个失败不中断后续。
 */
var prefetchRunning = false;
function prefetchTemplates() {
  if (prefetchRunning) return;
  prefetchRunning = true;
  caches.open(CACHE).then(function (c) {
    var i = 0;
    function next() {
      if (i >= LAZY_TEMPLATES.length) { prefetchRunning = false; return; }
      var url = LAZY_TEMPLATES[i++];
      c.match(url).then(function (hit) {
        if (hit) return;                          // 已缓存（如用户已访问过）→ 跳过
        return c.add(url).catch(function () {});  // 单个失败不影响其它
      }).catch(function () {}).then(function () {
        // 每缓存完一个，让出事件循环一小段时间，避免连续占用网络/主线程。
        setTimeout(next, 120);
      });
    }
    setTimeout(next, 0);
  }).catch(function () { prefetchRunning = false; });
}

/* 直播流 / 实时数据：必须走网络，绝不缓存 */
function isLive(req, url) {
  if (req.destination === 'media' || req.destination === 'audio' || req.destination === 'video') return true;
  return /\.(m3u8|m3u|mp3|aac|flv|ts|ogg|wav)(\?|$)/i.test(url.pathname) ||
         /\/proxy\?/i.test(url.href) || /(apop|cpop)(\?|$|\/)/i.test(url.href);
}

/* 可缓存的静态资源：脚本/样式/图片/字体/页面/数据清单 */
function isStatic(url) {
  return /\.(js|css|png|jpe?g|gif|webp|svg|ico|woff2?|ttf|html|json|webmanifest)(\?|$)/i.test(url.pathname)
    || url.pathname === '/' || /\/$/.test(url.pathname);
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url;
  try { url = new URL(req.url); } catch (err) { return; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return;
  if (isLive(req, url)) return;      // 直播/实时数据：交给浏览器直接走网络
  if (!isStatic(url)) return;        // 其余请求不接管

  e.respondWith(
    caches.match(req).then(function (hit) {
      if (hit) return hit;           // 命中：零网络往返
      return fetch(req).then(function (res) {
        if (res && (res.ok || res.type === 'opaque')) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy).catch(function () {}); });
        }
        return res;
      }).catch(function () {
        if (req.mode === 'navigate') return caches.match('./index.html');
        return Response.error();
      });
    })
  );
});

/* 页面「清除缓存」联动：清空全部 SW 缓存，用于源站更新后强制刷新 */
self.addEventListener('message', function (e) {
  if (e.data && e.data.type === 'CLEAR_CACHE') {
    e.waitUntil(
      caches.keys().then(function (keys) {
        return Promise.all(keys.map(function (k) { return caches.delete(k); }));
      }).then(function () { return self.clients.matchAll(); })
        .then(function (clients) {
          clients.forEach(function (cl) {
            if (cl.postMessage) cl.postMessage({ type: 'CACHE_CLEARED' });
          });
        })
    );
  } else if (e.data && e.data.type === 'PREFETCH_TEMPLATES') {
    prefetchTemplates();   // 闲时补缓存其余模板页（幂等，串行）
  }
});
