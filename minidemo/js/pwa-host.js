/* ============================================================
 * pwa-host.js —— 宿主（index.html）侧的 PWA 能力封装
 * 业务页（iframe 内）统一通过 window.top.__pwaApp 访问这里的能力：
 *   getState()      读取当前状态快照
 *   subscribe(fn)   订阅状态变化，返回取消订阅函数
 *   install()       触发安装（拿到 beforeinstallprompt 才可用）
 *   fetchInfo()     向 Service Worker 查询版本 / 缓存明细
 *   checkUpdate()   主动检查更新
 *   applyUpdate()   应用待激活的新版本（会 reload）
 *   clearCaches()   清空所有缓存并 reload
 *   requestPersist()申请持久化存储权限
 * ============================================================ */
(function (window) {
    'use strict';

    var SW_VERSION = 'v1.0.4';
    var listeners = [];
    var deferredPrompt = null;
    var registration = null;
    var updateReady = false;
    var swError = '';
    var cacheInfo = { version: SW_VERSION, caches: [], entries: 0, fromSW: false };
    var bannerEl = null;

    var swSupported = 'serviceWorker' in navigator;

    function isStandalone() {
        try {
            return window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
        } catch (e) {
            return false;
        }
    }

    function getState() {
        return {
            online: navigator.onLine,
            standalone: isStandalone(),
            installed: isStandalone(),
            canInstall: !!deferredPrompt,
            swSupported: swSupported,
            swControlled: !!(navigator.serviceWorker && navigator.serviceWorker.controller),
            updateReady: updateReady,
            swError: swError,
            version: cacheInfo.version,
            caches: cacheInfo.caches,
            entries: cacheInfo.entries,
            secure: window.isSecureContext
        };
    }

    function emit() {
        var snapshot = getState();
        listeners.slice().forEach(function (fn) {
            try { fn(snapshot); } catch (e) { /* 忽略订阅者异常 */ }
        });
    }

    function subscribe(fn) {
        if (typeof fn !== 'function') return function () { };
        listeners.push(fn);
        return function () {
            var i = listeners.indexOf(fn);
            if (i >= 0) listeners.splice(i, 1);
        };
    }

    /* ---------------- Service Worker ---------------- */
    function registerSW() {
        if (!swSupported) {
            swError = '当前浏览器不支持 Service Worker';
            emit();
            return;
        }
        navigator.serviceWorker.register('./sw.js', { scope: './' }).then(function (reg) {
            registration = reg;
            if (reg.waiting && navigator.serviceWorker.controller) {
                updateReady = true;
                emit();
            }
            reg.addEventListener('updatefound', function () {
                var incoming = reg.installing;
                if (!incoming) return;
                incoming.addEventListener('statechange', function () {
                    if (incoming.state !== 'installed') return;
                    if (navigator.serviceWorker.controller) {
                        updateReady = true;
                    }
                    emit();
                });
            });
            navigator.serviceWorker.ready.then(function () {
                fetchInfo();
                emit();
            });
        }).catch(function (err) {
            swError = (err && err.message) ? err.message : '注册失败';
            console.warn('[PWA] Service Worker 注册失败：', err);
            emit();
        });

        navigator.serviceWorker.addEventListener('controllerchange', function () {
            fetchInfo();
            emit();
        });
    }

    function fetchInfo() {
        return new Promise(function (resolve) {
            var sw = navigator.serviceWorker && navigator.serviceWorker.controller;
            if (!sw) {
                resolve({ version: SW_VERSION, caches: [], entries: 0, fromSW: false });
                return;
            }
            var finished = false;
            try {
                var channel = new MessageChannel();
                channel.port1.onmessage = function (event) {
                    finished = true;
                    resolve(event.data || {});
                };
                sw.postMessage({ type: 'INFO' }, [channel.port2]);
                setTimeout(function () {
                    if (!finished) resolve({ version: SW_VERSION, caches: [], entries: 0, fromSW: false });
                }, 1200);
            } catch (e) {
                resolve({ version: SW_VERSION, caches: [], entries: 0, fromSW: false });
            }
        }).then(function (info) {
            cacheInfo = {
                version: info.version || SW_VERSION,
                caches: info.caches || [],
                entries: info.entries || 0,
                fromSW: !!info.fromSW
            };
            emit();
            return cacheInfo;
        });
    }

    function checkUpdate() {
        if (!registration) return Promise.resolve('unsupported');
        return registration.update().then(function () {
            if (registration.waiting && navigator.serviceWorker.controller) {
                updateReady = true;
                emit();
                return 'ready';
            }
            return 'latest';
        }).catch(function () { return 'failed'; });
    }

    function applyUpdate() {
        if (!registration || !registration.waiting) return false;
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
        navigator.serviceWorker.addEventListener('controllerchange', function () {
            location.reload();
        });
        setTimeout(function () { location.reload(); }, 800);
        return true;
    }

    function clearCaches() {
        var sw = navigator.serviceWorker && navigator.serviceWorker.controller;
        if (!sw) {
            if (window.caches) {
                caches.keys().then(function (keys) {
                    return Promise.all(keys.map(function (k) { return caches.delete(k); }));
                }).then(function () { location.reload(); });
            }
            return Promise.resolve(false);
        }
        sw.postMessage({ type: 'CLEAR' });
        setTimeout(function () { location.reload(); }, 400);
        return Promise.resolve(true);
    }

    /* ---------------- 安装 ---------------- */
    function install() {
        if (!deferredPrompt) {
            return Promise.resolve({
                ok: false,
                reason: isStandalone() ? 'installed' : 'unavailable'
            });
        }
        var promptEvent = deferredPrompt;
        deferredPrompt = null;
        hideBanner();
        emit();
        promptEvent.prompt();
        return promptEvent.userChoice.then(function (choice) {
            emit();
            return { ok: choice.outcome === 'accepted', reason: choice.outcome };
        }).catch(function () {
            return { ok: false, reason: 'error' };
        });
    }

    function requestPersist() {
        if (!navigator.storage || !navigator.storage.persist) return Promise.resolve(false);
        return navigator.storage.persist();
    }

    /* ---------------- 安装提示条（宿主顶层的按钮才有真实点击激活态） ---------------- */
    function injectBannerStyle() {
        if (document.getElementById('pwaBannerStyle')) return;
        var style = document.createElement('style');
        style.id = 'pwaBannerStyle';
        style.textContent = [
            '#pwaInstallBanner{position:fixed;left:12px;right:12px;' +
            'bottom:calc(49px + env(safe-area-inset-bottom) + 12px);z-index:1200;display:none;' +
            'align-items:center;gap:10px;padding:12px 12px 12px 14px;border-radius:16px;' +
            'background:rgba(30,30,38,.92);backdrop-filter:blur(20px) saturate(180%);' +
            '-webkit-backdrop-filter:blur(20px) saturate(180%);' +
            'border:.5px solid rgba(255,255,255,.12);box-shadow:0 10px 30px rgba(0,0,0,.45);' +
            'color:#f2f2f5;font:13px/1.4 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;' +
            'transform:translateY(12px);opacity:0;transition:opacity .24s ease,transform .24s ease;}' +
            '#pwaInstallBanner.show{display:flex;opacity:1;transform:translateY(0)}' +
            '#pwaInstallBanner img{width:38px;height:38px;border-radius:9px;flex:0 0 auto}' +
            '#pwaInstallBanner .txt{flex:1;min-width:0}' +
            '#pwaInstallBanner .t1{font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
            '#pwaInstallBanner .t2{font-size:11px;color:#8a8a96;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
            '#pwaInstallBanner button{border:none;background:none;color:#ff6a3d;font-size:14px;font-weight:600;padding:6px 8px;border-radius:8px}' +
            '#pwaInstallBanner button.ghost{color:#8a8a96;font-weight:400;font-size:16px;padding:6px 4px 6px 8px}'
        ].join('');
        document.head.appendChild(style);
    }

    function buildBanner() {
        if (bannerEl || !document.body) return;
        injectBannerStyle();
        bannerEl = document.createElement('div');
        bannerEl.id = 'pwaInstallBanner';
        bannerEl.innerHTML =
            '<img src="./icons/icon-192.png" alt="">' +
            '<div class="txt"><div class="t1">安装“PWA 演示”到桌面</div>' +
            '<div class="t2">独立窗口启动 · 支持离线打开</div></div>' +
            '<button type="button" id="pwaBannerInstall">安装</button>' +
            '<button type="button" class="ghost" id="pwaBannerClose" aria-label="关闭">✕</button>';
        document.body.appendChild(bannerEl);
        bannerEl.querySelector('#pwaBannerInstall').addEventListener('click', function () { install(); });
        bannerEl.querySelector('#pwaBannerClose').addEventListener('click', hideBanner);
    }

    function showBanner() {
        buildBanner();
        if (!bannerEl) return;
        bannerEl.classList.add('show');
        requestAnimationFrame(function () { bannerEl.classList.add('show'); });
    }

    function hideBanner() {
        if (bannerEl) bannerEl.classList.remove('show');
    }

    /* ---------------- 事件绑定 ---------------- */
    window.addEventListener('beforeinstallprompt', function (event) {
        event.preventDefault();
        deferredPrompt = event;
        emit();
        showBanner();
    });

    window.addEventListener('appinstalled', function () {
        deferredPrompt = null;
        updateReady = false;
        hideBanner();
        emit();
    });

    window.addEventListener('online', emit);
    window.addEventListener('offline', emit);

    try {
        var mq = window.matchMedia('(display-mode: standalone)');
        if (mq.addEventListener) mq.addEventListener('change', emit);
    } catch (e) { }

    window.__pwaApp = {
        getState: getState,
        subscribe: subscribe,
        install: install,
        fetchInfo: fetchInfo,
        checkUpdate: checkUpdate,
        applyUpdate: applyUpdate,
        clearCaches: clearCaches,
        requestPersist: requestPersist,
        version: SW_VERSION
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', function () { buildBanner(); registerSW(); });
    } else {
        buildBanner();
        registerSW();
    }
})(window);
