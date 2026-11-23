/* ============================================================
 * pages/page.js —— 业务页公共小工具
 *   PAGE.host()       拿到宿主（index.html）上的 __pwaApp
 *   PAGE.state()      读取 PWA 状态快照
 *   PAGE.watch(cb)    订阅状态变化，返回取消订阅函数
 *   PAGE.toast(msg)   轻提示
 *   PAGE.right(label) 在导航栏右侧放一个按钮，点击回调当前页的 mpRightTap()
 *   PAGE.log(el, txt) 往日志面板追加一行
 * ============================================================ */
(function (window) {
    'use strict';

    var toastEl = null;
    var toastTimer = null;

    // 业务页嵌在「Tab 页 iframe → 导航控制器 iframe」两层里，逐层向上找宿主的 __pwaApp
    function hostApi() {
        var win = window;
        for (var i = 0; i < 6; i++) {
            try {
                if (win.__pwaApp) return win.__pwaApp;
                if (!win.parent || win.parent === win) break;
                win = win.parent;
            } catch (e) {
                break;
            }
        }
        return null;
    }

    function fallbackState() {
        var standalone = false;
        try {
            standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
        } catch (e) { }
        return {
            online: navigator.onLine,
            standalone: standalone,
            installed: standalone,
            canInstall: false,
            swSupported: 'serviceWorker' in navigator,
            swControlled: false,
            updateReady: false,
            swError: '',
            version: '-',
            caches: [],
            entries: 0,
            secure: window.isSecureContext
        };
    }

    function getState() {
        var api = hostApi();
        return api ? api.getState() : fallbackState();
    }

    function watch(cb) {
        var api = hostApi();
        if (!api) {
            cb(getState());
            return function () { };
        }
        cb(api.getState());
        return api.subscribe(cb);
    }

    function toast(message) {
        if (!toastEl) {
            toastEl = document.createElement('div');
            toastEl.className = 'mp-toast';
            document.body.appendChild(toastEl);
        }
        toastEl.textContent = message;
        requestAnimationFrame(function () { toastEl.classList.add('show'); });
        clearTimeout(toastTimer);
        toastTimer = setTimeout(function () { toastEl.classList.remove('show'); }, 2200);
    }

    /**
     * 在导航栏右侧放按钮：onclick 会调用当前页面的 mpRightTap()
     * （点的是父级导航控制器里的 DOM，所以必须先回到页面 window 上执行）
     */
    function right(label, handlerName) {
        var fn = handlerName || 'mpRightTap';
        var html = '<span class="barItem" onclick="window.currentWindow().' + fn +
            ' && window.currentWindow().' + fn + '()">' + label + '</span>';
        try {
            if (typeof window.MpSetNavRightBar === 'function') window.MpSetNavRightBar(html);
        } catch (e) { }
    }

    function pad(number) {
        return number < 10 ? '0' + number : String(number);
    }

    function stamp(date) {
        var d = date || new Date();
        return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
    }

    function log(el, text) {
        if (!el) return;
        var line = document.createElement('div');
        line.innerHTML = '<span class="hl">' + stamp() + '</span>  ' + text;
        el.appendChild(line);
        el.scrollTop = el.scrollHeight;
        while (el.children.length > 60) el.removeChild(el.firstChild);
    }

    function on(selector, handler) {
        var el = typeof selector === 'string' ? document.querySelector(selector) : selector;
        if (el) el.addEventListener('click', handler);
        return el;
    }

    window.PAGE = {
        host: hostApi,
        state: getState,
        watch: watch,
        toast: toast,
        right: right,
        log: log,
        stamp: stamp,
        on: on
    };
})(window);
