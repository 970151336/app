/* ============================================================
 * MpTabTemplate.js —— TabBar 外壳模板库（MpTabRouter）
 * 与 MPNavTemplate.js（导航模板）、MpPageRouter.js（页面路由）同族：
 * 宿主页面只需在 <body> 里调用 MpTabRouter.init({...})，
 * 本库负责：注入样式、构建 DOM、挂载每个 Tab 的导航栈、TabBar 显隐、
 *          生命周期派发、Tab 间滚动位置记忆、首屏 splash。
 *
 * 可配置项（全部可选，TABS 必填）：
 *   APP_TITLE        应用名（导航栏 docTitle / splash 文案）
 *   TABS             [{ key, title, path, icon? }]；icon 为 SVG inner 字符串，
 *                    缺省时用内置图标（支持 home/category/hot/search/mine 等常用 key）
 *   THEME            { primary, navBg, tabBg, border, text, text2, bg, navTitleColor, font }
 *   NAV_TEMPLATE_URL MPNavTemplate.js 地址（NavFactory 未定义时自动加载）
 *   BASE             业务页相对路径的基准（默认当前目录）
 *   TABBAR_HIDES_FORSINGLEPAGE  单个页面是否隐藏tabbar（默认 false）
 *   SCROLL_MEMORY    Tab 切换是否记忆/恢复滚动位置（默认 true）
 *   SPLASH           是否显示首屏加载提示（默认 true）
 *   CLOSE_BTN_FORBIDDEN 禁止开启退出按钮 （默认 false）
 *   CLOSE_BTN_HTML   自定义close
 * 导航栏关闭按钮（内建行为，无配置项）：
 *   仅当页面地址带 nav=1（如 index.html?nav=1）时启用；
 *   只出现在「第一个 Tab 的根页面」导航栏最右侧，push 到子页面自动隐藏、
 *   返回根页面自动恢复；第二个及以后的 Tab 不显示。
 *   按钮点击调用 window.currentWindow().exitClick(event)，由业务页面自行实现。
 *    function exitClick(e){MpKit.backPage()}//MpKit.backPage() 来自http://129.204.117.172/static/js/MpKit-1.1.js
 * 宿主可调用的全局方法（与 MpPageRouter 宿主接口一致）：
 *   setTabBarHidden(hidden)
 *   setTabbarSelectIndex(index)
 * ============================================================ */
(function (root) {
    'use strict';

    var DEFAULT_THEME = {
        primary: '#ff6a3d',//tab 选中文字、加载转圈、高亮按钮、重点元素 导航栏（返回按钮 / 右侧按钮颜色）
        navBg: 'rgba(14, 14, 17, 0.92)',
        tabBg: 'rgba(17, 17, 21, .96)',
        border: 'rgba(255, 255, 255, 0.08)',//TabBar 上方顶部分隔细线、导航内部分隔边框
        text: '#f2f2f5',//页面正文、tab 选中之外的重要文字（高对比度）
        text2: '#7c7c88',//tab 未选中文字、辅助提示文字、说明文案
        bg: '#0e0e11',//html/body、iframe 页面底色、splash 闪屏底色 加载/滑动入场前的默认底色
        navTitleColor: '#ffffff',//导航栏标题文字颜色
        font: '-apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", sans-serif'
    };

    /* 内置常用 Tab 图标（SVG inner，stroke 风格） */
    //star收藏、星星  live直播（播放框） guide导航 / 引导 / 菜单
    var DEFAULT_ICONS = {
        home: '<path d="M3 10.5 12 3l9 7.5" /><path d="M5.5 9.5V20h13V9.5" />',
        category: '<rect x="3" y="3" width="7.5" height="7.5" rx="1.6" /><rect x="13.5" y="3" width="7.5" height="7.5" rx="1.6" /><rect x="3" y="13.5" width="7.5" height="7.5" rx="1.6" /><rect x="13.5" y="13.5" width="7.5" height="7.5" rx="1.6" />',
        rank: '<path d="M12 3s5 4.2 5 8.6A5 5 0 0 1 12 21a5 5 0 0 1-5-9.4C7 7.2 12 3 12 3z" /><path d="M12 21c1.6-2 1.6-4.5 0-6.5-1.6 2-1.6 4.5 0 6.5z" />',
        hot: '<path d="M12 3s5 4.2 5 8.6A5 5 0 0 1 12 21a5 5 0 0 1-5-9.4C7 7.2 12 3 12 3z" /><path d="M12 21c1.6-2 1.6-4.5 0-6.5-1.6 2-1.6 4.5 0 6.5z" />',
        search: '<circle cx="11" cy="11" r="7" /><path d="M16.5 16.5 21 21" />',
        mine: '<circle cx="12" cy="8" r="4" /><path d="M4.5 21c0-4.1 3.4-7 7.5-7s7.5 2.9 7.5 7" />',
        star: '<path d="M12 3l2.7 5.8 6.3.8-4.6 4.3 1.2 6.1L12 17l-5.6 3 1.2-6.1L3 9.6l6.3-.8L12 3z" />',
        live: '<rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M10 9.5v5l4.5-2.5L10 9.5z" />',
        video: '<path d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z" />',
        guide: '<rect x="3" y="4" width="18" height="16" rx="2" /><path d="M3 9.5h18M8 2.5v4M16 2.5v4M8 14h8" />'
    };

    /* TabBar 高度（不含 Home 指示条） */
    var TABBAR_H = 49;

    /* 导航栏关闭按钮：默认 DOM（直接写进导航控制器的 .right-bar 里）
     * 结构与点击逻辑沿用业务既有约定：
     *   <div class="barItem" onclick="window.currentWindow().exitClick(event)" ...>
     *   window.currentWindow() 由 MpPageRouter 挂到导航控制器的 window 上，
     *   返回当前栈顶页面的 window；exitClick 由业务页面自行实现。
     * 图标用 24×24 的 tabler square-rounded-x（右上角一个小 x 的圆角方块）。
     * 尺寸 36×36 保证可点击区域不小于 44px 的触控体验（含右侧 8px 边距）。 */
    var CLOSE_BTN_HTML = '<div class="barItem" onclick="window.parent.exitClick(event)" ' +
        'style="width:36px;height:36px;color:red;display:flex;align-items:center;' +
        'justify-content:center;cursor:pointer;-webkit-tap-highlight-color:transparent;">' +
        '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" ' +
        'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
        'stroke-linejoin="round" class="icon icon-tabler icons-tabler-outline icon-tabler-square-rounded-x">' +
        '<path stroke="none" d="M0 0h24v24H0z" fill="none" />' +
        '<path d="M10 10l4 4m0 -4l-4 4" />' +
        '<path d="M12 3c7.2 0 9 1.8 9 9c0 7.2 -1.8 9 -9 9c-7.2 0 -9 -1.8 -9 -9c0 -7.2 1.8 -9 9 -9" />' +
        '</svg></div>';

    function css(theme) {
        return '' +
            ':root{--primary:' + theme.primary + ';--nav-bg:' + theme.navBg + ';--tab-bg:' + theme.tabBg + ';' +
            '--border:' + theme.border + ';--text:' + theme.text + ';--text-2:' + theme.text2 + ';--bg:' + theme.bg + ';}' +
            '*{margin:0;padding:0;box-sizing:border-box;-webkit-font-smoothing:antialiased;max-width:100%;}' +
            'html{height:100%;background:var(--bg);}' +
            'body{width:100vw;height:100vh;overflow:hidden;touch-action:pan-y;-webkit-overflow-scrolling:touch;' +
            '-webkit-user-select: none;-moz-user-select: none;-ms-user-select: none;user-select: none;' +
            'background:var(--bg);color:var(--text);font-family:' + theme.font + ';}' +
            'img{user-drag: none;-webkit-user-drag: none;user-select: none;-webkit-user-select: none;}' +
            /* 视口铺满全屏：100vh 而非 100%，否则 iOS 会按「小视口」计算，底部留出一条缝 */
            '#ttk-app{position:relative;width:100%;height:100vh;overflow:hidden;}' +
            '.tab-pages{position:absolute;top:0;left:0;right:0;bottom:0;}' +
            '.tab-page{position:absolute;top:0;left:0;width:100%;height:100%;display:none;}' +
            '.tab-page.active{display:block;}' +
            '.tab-page iframe{position:absolute;top:0;left:0;width:100%;height:100%;border:none;overflow:hidden;' +
            '-webkit-overflow-scrolling:touch;background:var(--bg);}' +
            '.tabbar{position:fixed;left:0;right:0;bottom:0;z-index:1000;' +
            'height:calc(' + TABBAR_H + 'px + constant(safe-area-inset-bottom));' +
            'height:calc(' + TABBAR_H + 'px + env(safe-area-inset-bottom));' +
            'padding-bottom:constant(safe-area-inset-bottom);padding-bottom:env(safe-area-inset-bottom);' +
            'display:flex;align-items:stretch;background:var(--tab-bg);' +
            'backdrop-filter:blur(20px) saturate(180%);-webkit-backdrop-filter:blur(20px) saturate(180%);' +
            'border-top:.5px solid var(--border);transition:transform .28s cubic-bezier(.32,.72,0,1);}' +
            '.tabbar.hidden{transform:translateY(110%);}' +
            '.tab-item{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;' +
            'color:var(--text-2);background:none;border:none;padding:0;cursor:pointer;' +
            '-webkit-tap-highlight-color:transparent;transition:color .18s ease;}' +
            '.tab-item.on{color:var(--primary);}' +
            '.tab-item svg{width:23px;height:23px;}' +
            '.tab-item span{font-size:10px;letter-spacing:.2px;}' +
            '.tab-item:active{opacity:.7;}' +
            '.ttk-splash{position:absolute;inset:0;z-index:2000;background:var(--bg);' +
            'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;' +
            'transition:opacity .35s ease;}' +
            '.ttk-splash .logo{font-size:22px;font-weight:700;letter-spacing:2px;color:var(--primary);}' +
            '.ttk-splash .tip{font-size:12px;color:#6a6a76;}' +
            '.ttk-splash.gone{opacity:0;pointer-events:none;}' +
            '.ttk-splash .spinner{width:26px;height:26px;border:2.5px solid rgba(255,255,255,.15);' +
            'border-top-color:var(--primary);border-radius:50%;animation:ttk-spin .8s linear infinite;}' +
            '@keyframes ttk-spin{to{transform:rotate(360deg);}}';
    }

    function ensureNavFactory(url, cb) {
        if (root.NavFactory) { cb(); return; }
        var s = document.createElement('script');
        s.src = url;
        s.onload = cb;
        s.onerror = function () {
            var tip = document.querySelector('#ttkSplash .tip') ||
                document.querySelector('.ttk-splash .tip');
            if (tip) tip.textContent = '组件加载失败，请检查网络';
        };
        document.head.appendChild(s);
    }

    /** 淡出并移除首屏 splash（宿主模板提供的 #ttkSplash 或库自建的） */
    function dismissSplash(splash) {
        if (!splash) return;
        setTimeout(function () {
            splash.classList.add('gone');
            setTimeout(function () { try { splash.remove(); } catch (e) { } }, 400);
        }, 500);
    }

    var MpTabRouter = {
        /** 启动 Tab 外壳。cfg 见文件头注释 */
        init: function (cfg) {
            cfg = cfg || {};
            if (!cfg.TABS || !cfg.TABS.length) {
                throw new Error('[MpTabRouter] 缺少必填配置 TABS');
            }
            console.log('load MpTabTemplate.js:');
            console.log(cfg);

            CLOSE_BTN_HTML = cfg.CLOSE_BTN_HTML || CLOSE_BTN_HTML;
            var APP_TITLE = cfg.APP_TITLE || 'App';
            var THEME = {};
            for (var k in DEFAULT_THEME) THEME[k] = DEFAULT_THEME[k];
            for (var k2 in (cfg.THEME || {})) THEME[k2] = cfg.THEME[k2];
            var NAV_THEME = {
                primary: THEME.primary,
                navBg: THEME.navBg,
                bg: THEME.bg,
                border: THEME.border,
                titleColor: THEME.navTitleColor,
                pageBg: THEME.bg,
                font: THEME.font
            };
            const navTemplateUrl = window.STATIC_URL
                ? window.STATIC_URL + '/js/MPNavTemplate.js?v='+window.MPNavTemplateVersion
                : 'https://970151336.github.io/app/static/js/MPNavTemplate.js';
            console.log(navTemplateUrl);
            var APP_BASE = cfg.BASE || new URL('./', location.href).href;
            var NAV_URL = cfg.NAV_TEMPLATE_URL || navTemplateUrl;
            var SCROLL_MEMORY = cfg.SCROLL_MEMORY !== false;
            var TABS = cfg.TABS.map(function (t) {
                return {
                    key: t.key, title: t.title, path: t.path,
                    icon: t.icon || DEFAULT_ICONS[t.key] || DEFAULT_ICONS.guide
                };
            });

            /* ---------- 导航栏关闭按钮（内建，无配置项） ----------
             * 规则固定：地址带 nav=1 → 第一个 Tab 的根页面显示关闭按钮。
             * 第一个 Tab 的 key 在这里就取到，后面判定直接用它。 */
            var CLOSE_ID = 'mpNavCloseBtn';
            var CLOSE_TAB_KEY = TABS[0].key;                              // 固定第一个 Tab

            /** 当前页面地址是否带 nav=1（兼容 hash 路由：#/pages/home?nav=1） */
            function hasCloseParam() {
                if (cfg.CLOSE_BTN_FORBIDDEN === true) return false;
                try {
                    var v = new URLSearchParams(root.location.search).get('nav');
                    if (v == null && root.location.hash.indexOf('?') > -1) {
                        v = new URLSearchParams(root.location.hash.split('?')[1]).get('nav');
                    }
                    return v === '1';
                } catch (e) { return false; }
            }
            var CLOSE_FROM_URL = hasCloseParam();

            if (CLOSE_FROM_URL == true){
                const mpKitUrl = window.STATIC_URL
                    ? window.STATIC_URL + '/js/MpKit-1.1.js?v='+window.MpKitVersion
                    : 'https://970151336.github.io/app/static/js/MpKit-1.1.js';
                console.log(mpKitUrl);
                const s = document.createElement('script');
                s.src = mpKitUrl;
                s.onload = function () {
                    window.receiveNativeMessage = function (body) {
                        var wrap = pages[current];
                        if (!wrap) return;
                        var navIframe = wrap.querySelector('iframe');
                        if (navIframe.contentWindow.receiveNativeMessage) {
                            navIframe.contentWindow.receiveNativeMessage(body);
                        }
                    }
                    window.exitClick= function (e){
                        console.log('关闭小程序！');
                        MpKit.backPage()
                    }
                    console.log('关闭小程序需要载入MpKit-1.1.js组件 加载成功');
                };
                s.onerror = function () {
                    console.log('关闭小程序需要载入MpKit-1.1.js组件 加载失败');
                };
                document.head.appendChild(s);
            }
            /* ---------- 样式与 DOM ---------- */
            var style = document.createElement('style');
            style.textContent = css(THEME);
            document.head.appendChild(style);

            var app = document.createElement('div');
            app.id = 'ttk-app';
            app.innerHTML = '<div class="tab-pages" id="tabPages"></div><div class="tabbar" id="tabbar"></div>';
            document.body.appendChild(app);

            var tabPages = app.querySelector('#tabPages');
            var tabbar = app.querySelector('#tabbar');
            var current = -1;
            var pages = [];

            /* ---------- Tab 切换的滚动位置记忆 ---------- */
            var scrollPositions = {};

            /** 找到某个 Tab 当前正在展示的业务页 window */
            function activePageWin(index) {
                var wrap = pages[index];
                if (!wrap) return null;
                try {
                    var navWin = wrap.querySelector('iframe').contentWindow;
                    if (!navWin) return null;
                    var navDoc = navWin.document;
                    // 优先走路由实例的页面栈（最准确）
                    if (navWin.navRouter && navWin.navRouter.currentPage && navWin.navRouter.currentPage.iframe) {
                        return navWin.navRouter.currentPage.iframe.contentWindow;
                    }
                    // 兜底：page-iframe 按 DOM 顺序即页面栈顺序，pop 时会被移除，最后一个即栈顶
                    var pis = navDoc.querySelectorAll('.page-iframe');
                    var pi = pis.length ? pis[pis.length - 1] : null;
                    return pi ? pi.contentWindow : null;
                } catch (e) { return null; }
            }

            /** 某个 Tab 的导航控制器 window（承载 .ios-nav / navRouter 的那层 srcdoc） */
            function navWinOf(index) {
                var wrap = pages[index];
                if (!wrap) return null;
                try {
                    var f = wrap.querySelector('iframe');
                    return f ? f.contentWindow : null;
                } catch (e) { return null; }
            }

            // 保存某个页面（Tab）的滚动位置
            function saveScrollPosition(pageName) {
                if (!SCROLL_MEMORY) return;
                var i = -1;
                for (var k = 0; k < TABS.length; k++) { if (TABS[k].key === pageName) i = k; }
                if (i < 0) return;
                var win = activePageWin(i);
                if (!win) return;
                try {
                    scrollPositions[pageName] = win.scrollY || win.document.documentElement.scrollTop || 0;
                    console.log(`保存某个页面${pageName}的滚动位置:` + scrollPositions[pageName]);
                } catch (e) { }
            }

            // 恢复某个页面（Tab）的滚动位置（iframe 可能仍在加载，做多帧重试直到生效）
            function restoreScrollPosition(pageName) {
                if (!SCROLL_MEMORY) return;
                var i = -1;
                for (var k = 0; k < TABS.length; k++) { if (TABS[k].key === pageName) i = k; }
                if (i < 0 || scrollPositions[pageName] === undefined) return;
                var y = scrollPositions[pageName];
                if (!y) return;
                var tries = 0;
                (function apply() {
                    var win = activePageWin(i);
                    if (!win) { if (++tries < 20) setTimeout(apply, 120); return; }
                    try {
                        win.scrollTo(0, y);
                        console.log(`恢复某个页面${pageName}的滚动位置:` + y);
                        // 内容懒加载撑高文档前，一次 scrollTo 可能滚不到位，确认后再补一次
                        var cur = win.scrollY || win.document.documentElement.scrollTop || 0;
                        if (Math.abs(cur - y) > 2 && ++tries < 20) setTimeout(apply, 120);
                    } catch (e) { }
                })();
            }

            // ---------- 底部 TabBar ----------
            function buildTabBar() {
                tabbar.innerHTML = TABS.map(function (t, i) {
                    return '<button class="tab-item" data-i="' + i + '">' +
                        '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" ' +
                        'stroke-linecap="round" stroke-linejoin="round">' + t.icon + '</svg>' +
                        '<span>' + t.title + '</span></button>';
                }).join('');
                tabbar.addEventListener('click', function (e) {
                    var btn = e.target.closest ? e.target.closest('.tab-item') : null;
                    if (!btn) return;
                    var i = parseInt(btn.getAttribute('data-i'), 10);
                    // 再次点击当前 Tab：回到该 Tab 的根页面（清空导航栈），并滚回顶部
                    if (i === current) {
                        var f = pages[i] && pages[i].querySelector('iframe');
                        try {
                            if (f && f.contentWindow && f.contentWindow.pageGoHome) {
                                f.contentWindow.pageGoHome();
                                delete scrollPositions[TABS[i].key]; // 回到根页，清除滚动记忆
                                var rootWin = activePageWin(i);
                                if (rootWin) {
                                    setTimeout(function () {
                                        try { rootWin.scrollTo(0, 0); } catch (e) { }
                                    }, 350); // 等回根动画结束后归零
                                }
                            }
                        } catch (err) { }
                        return;
                    }
                    selectTab(i);
                });
            }

            function selectTab(index) {
                if (index < 0 || index >= TABS.length) return;
                if (current === index) return;
                var prev = current;
                current = index;
                if (prev >= 0) saveScrollPosition(TABS[prev].key);   // 离开前记住上一个页面的位置
                pages.forEach(function (p, i) {
                    if (p) p.classList.toggle('active', i === index);
                });
                Array.prototype.forEach.call(tabbar.children, function (el, i) {
                    el.classList.toggle('on', i === index);
                });
                if (!pages[index]) mountTab(index);
                if (CLOSE_FROM_URL == true){
                    // 新挂载的 Tab 首次显示时补一次关闭按钮注入（等 srcdoc 里的导航控制器就绪）
                    scheduleCloseInject(index);
                    // 切回本 Tab 时按它当前的栈深度校正显隐（可能停在子页面 → 不显示）
                    setTimeout(function () { refreshCloseVisible(index); }, 0);
                }
                restoreScrollPosition(TABS[index].key);              // 回到本 Tab 时恢复上一次位置
                // TabBar 显示与否跟随该 Tab 的导航栈深度（深页隐藏）
                setTabBarHidden(tabDepth(index) > 1);
                // 补充生命周期：切换 Tab 时通知隐藏/显示（库本身只在 push/pop 时派发）
                notifyTab(prev, 'onHide');
                notifyTab(index, 'onShow');
            }

            /** 该 Tab 的导航栈深度 */
            function tabDepth(index) {
                var wrap = pages[index];
                if (!wrap) return 1;
                try {
                    var win = wrap.querySelector('iframe').contentWindow;
                    return win.document.querySelectorAll('#page-container .page-wrap').length || 1;
                } catch (e) { return 1; }
            }

            /** 向指定 Tab 当前最上层页面派发 onShow / onHide 生命周期 */
            function notifyTab(index, type) {
                var wrap = pages[index];
                if (!wrap) return;
                var navIframe = wrap.querySelector('iframe');
                try {
                    var navWin = navIframe && navIframe.contentWindow;
                    if (!navWin || !navWin.currentWindow) return;
                    //var depth = navWin.document.querySelectorAll('#page-container .page-wrap').length || 1;
                    //var target = navWin.currentWindow();
                    //if (!target || target === navWin) return;
                    // 调用iframe中的函数
                    if (type === 'onShow') {
                        if (navWin.viewDidAppear) {
                            navWin.viewDidAppear({ 'pageName': TABS[index].key, 'to': TABS[index].path });
                        }
                    } else {
                        if (navWin.viewDidDisappear) {
                            navWin.viewDidDisappear({ 'pageName': TABS[index].key, 'frome': TABS[index].path });
                        }
                    }
                    // target.postMessage({
                    //     type: type,
                    //     data: type === 'onShow' ? { isFirstShow: false, fromTab: true, timestamp: Date.now() } : { fromTab: true },
                    //     stackLength: depth
                    // }, '*');
                } catch (e) { }
            }

            /** 每个 Tab 都是一个独立的导航栈（srcdoc 导航控制器 + MpPageRouter） */
            function mountTab(index) {
                var t = TABS[index];
                var wrap = document.createElement('div');
                wrap.className = 'tab-page active';
                var iframe = document.createElement('iframe');
                iframe.setAttribute('frameborder', '0');
                iframe.setAttribute('scrolling', 'no');
                iframe.srcdoc = root.NavFactory.buildNavController({
                    docTitle: APP_TITLE + ' - ' + t.title,
                    base: APP_BASE,
                    rootTitle: t.title,
                    rootPath: t.path,
                    theme: NAV_THEME
                });
                wrap.appendChild(iframe);
                tabPages.appendChild(wrap);
                pages[index] = wrap;
            }

            // ==================== 导航栏「关闭」按钮 ====================
            // 目标：地址带 nav=1 时，在第一个 Tab 的「根页面」导航栏最右侧放一个关闭按钮；
            //       子页面无论有没有用 MpSetNavRightBar 设置右侧内容，
            //       关闭按钮都要出现在「最右边」——有内容则追加在其后，无内容则独占。
            //
            // 实现要点（不改动 MpPageRouter / MPNavTemplate）：
            //   1. 不改 .right-bar 的 innerHTML，避免破坏路由按页保存的 rightBarHTML 状态；
            //   2. 用 flex order 把关闭按钮排到 .right-bar 内部最右（order 不影响 innerHTML / outerHTML）；
            //   3. 子页面 setPageRightBar 是「整段替换 innerHTML」，会把关闭按钮冲掉，
            //      因此临时包装 rightBar.innerHTML 的 setter，任何一次写入后立即补回关闭按钮；
            //   4. 导航控制器重建（极少见）时由 MutationObserver 兜底补回。

            /** 生成关闭按钮的 HTML（id 补到根节点上，便于识别与幂等同步） */
            function closeBtnHTML() {
                return CLOSE_BTN_HTML.replace(/^<(\w+)/, '<$1 id="' + CLOSE_ID + '"');
            }

            /** 该 Tab 是否是「第一个 Tab」 */
            function needClose(index) {
                if (index < 0) return false;
                return TABS[index] && TABS[index].key === CLOSE_TAB_KEY;
            }

            /** 该 Tab 的导航栈是否停在根页面（深度 1 = 根页面） */
            function isRootPage(index) {
                return tabDepth(index) <= 1;
            }

            /** 当前这一刻该 Tab 是否应该显示关闭按钮：
             *  地址带 nav=1 + 第一个 Tab + 停在根页面，三者同时满足 */
            function shouldShowClose(index) {
                if (!CLOSE_FROM_URL) return false;
                if (!needClose(index)) return false;
                return isRootPage(index);
            }

            /** 由 key 反查 Tab 下标 */
            function tabIndexByKey(key) {
                for (var i = 0; i < TABS.length; i++) { if (TABS[i].key === key) return i; }
                return -1;
            }

            /** 按当前栈深度刷新某个 Tab 导航栏上关闭按钮的显隐（每次页面切换后调用） */
            function refreshCloseVisible(index) {
                var navWin = navWinOf(index);
                if (!navWin || !navWin.document) return;
                var btn = navWin.document.getElementById(CLOSE_ID);
                if (!btn) { injectClose(index); return; }         // 还没建过，先建
                btn.style.display = shouldShowClose(index) ? 'flex' : 'none';
            }

            /* ---- 关闭按钮 HTML 与「子页面内容 HTML」的分离工具 ----
             * right-bar 的 innerHTML 既要承载子页面内容，又要承载本库注入的关闭按钮。
             * 为了让 router 保存/恢复的 page.rightBarHTML 永远只含子页面内容，
             * 统一在读写 innerHTML 时剥掉关闭按钮那一段。 */
            var CLOSE_RE = new RegExp('<([a-z]+)[^>]*id=["\']' + CLOSE_ID + '["\'][^>]*>[\\s\\S]*?<\\/\\1>', 'gi');
            // 兜底：万一 id 被外部移除，按特征 class + exitClick 再清一次
            var CLOSE_RE2 = /<div[^>]*class=["'][^"']*barItem[^"']*["'][^>]*exitClick\(event\)[\s\S]*?<\/div>/gi;

            /** 去掉 HTML 里的关闭按钮片段 */
            function stripClose(html) {
                if (!html) return '';
                return String(html).replace(CLOSE_RE, '').replace(CLOSE_RE2, '');
            }
            /** 把关闭按钮补到 .right-bar 末尾（幂等；首次调用时安装钩子） */
            function injectClose(tabIndex) {
                if (!needClose(tabIndex)) return;
                var navWin = navWinOf(tabIndex);
                if (!navWin || !navWin.document) return;
                var rightBar = navWin.document.getElementById('rightBar');
                if (!rightBar) return;                        // 导航控制器还没就绪

                if (!rightBar.__mpCloseHooked) {
                    installRightBarHooks(rightBar, navWin, tabIndex);
                    rightBar.__mpCloseHooked = true;
                }
                // 兜底补回 / 显隐校正（钩子内 setter / MutationObserver 已覆盖大多数写入路径）
                syncClose(rightBar);
            }

            /* 直接读写原生 innerHTML（绕过已安装的 setter），避免存取时反复触发同步 */
            function rawHTML(el) {
                try {
                    var d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
                    return d && d.get ? d.get.call(el) : el.textContent;
                } catch (e) { return el.textContent; }
            }
            function setRawHTML(el, html) {
                try {
                    var d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
                    if (d && d.set) d.set.call(el, html);
                    else el.textContent = html == null ? '' : String(html);
                } catch (e) { el.textContent = html == null ? '' : String(html); }
            }

            /** 安装 right-bar 的钩子：内容保真（剥关闭按钮）+ 写入后自动补回 + 点击委托 */
            function installRightBarHooks(rightBar, navWin, tabIndex) {
                // ① 布局：横向排列，关闭按钮靠 order 排最右
                rightBar.style.display = rightBar.style.display || 'flex';
                rightBar.style.alignItems = 'center';
                rightBar.style.flexDirection = 'row';
                rightBar.style.paddingRight = rightBar.style.paddingRight || '0';

                // ② 覆盖实例的 innerHTML 属性：
                //    写入 → 先剥掉关闭按钮（防止关闭按钮污染 page.rightBarHTML）→ 再追加关闭按钮
                //    读取 → 返回时也剥掉关闭按钮（router 保存状态时拿到的都是子页面内容）
                try {
                    Object.defineProperty(rightBar, 'innerHTML', {
                        configurable: true,
                        get: function () { return stripClose(rawHTML(rightBar)); },
                        set: function (html) {
                            setRawHTML(rightBar, stripClose(html));
                            // 重新同步：既保证内容写入后按钮仍在，也保证子页面里不出现按钮
                            syncClose(rightBar);
                        }
                    });
                } catch (e) { /* 定义失败时由 MutationObserver 兜底 */ }

                // ③ 点击：不在这里拦截。按钮的内联 onclick（window.currentWindow().exitClick(event)）
                //    直接生效；本库不注册任何捕获阶段的点击拦截 —— 一旦对非按钮点击 stopPropagation，
                //    子页面自己的按钮会被一起吃掉（这是此类模板里最容易踩的坑）。

                // ④ 兜底：页面若用 insertAdjacentHTML / replaceChildren 等绕过 innerHTML，
                //    用 MutationObserver 把关闭按钮补回。加锁避免自身写入触发递归。
                try {
                    if (navWin.MutationObserver) {
                        var busy = false;
                        new navWin.MutationObserver(function () {
                            if (busy) return;
                            busy = true;
                            try {
                                if (!rightBar.querySelector('#' + CLOSE_ID)) syncClose(rightBar);
                            } finally { busy = false; }
                        }).observe(rightBar, { childList: true });
                    }
                } catch (e) { }
            }

            /** 保证 .right-bar 内有且仅有一个关闭按钮，且排在最右；不该显示时直接隐藏 */
            function syncClose(rightBar) {
                if (!rightBar) return;
                var tabIdx = tabIndexByKey(rightBar.__mpTabKey);
                var btn = rightBar.querySelector('#' + CLOSE_ID);
                if (!btn && tabIdx >= 0 && !shouldShowClose(tabIdx)) return;  // 根页限定且不在根页 → 不创建
                if (!btn) {
                    var doc = rightBar.ownerDocument;
                    var tmp = doc.createElement('div');
                    setRawHTML(tmp, closeBtnHTML());
                    btn = tmp.firstChild;
                    btn.__mpTab = rightBar.__mpTabKey;
                    rightBar.appendChild(btn);            // appendChild 不走 innerHTML setter，安全
                }
                btn.style.order = '9999';                  // flex 下排到最右
                btn.style.marginLeft = '10px';
                if (!btn.__mpTab) btn.__mpTab = rightBar.__mpTabKey;
                // 关键：每次都按「当前栈深度」重新判定显隐
                if (tabIdx >= 0) btn.style.display = shouldShowClose(tabIdx) ? 'flex' : 'none';
            }

            /* ---------------- 跟随页面栈刷新关闭按钮显隐 ----------------
             * 关闭按钮只在「根页面」出现，而根页面/子页面是由导航控制器内部的
             * MpPageRouter 决定的（本库拿不到它的实例，它挂在 srcdoc 的闭包里）。
             * 因此改用两条互补的观测手段：
             *   A. MutationObserver 观察 #page-container 的 .page-wrap 增删 → push/pop 立即刷新；
             *   B. 监听 srcdoc 转发出来的生命周期 message（onShow/onHide/onDestroy）
             *      → 返回根页、手势返回、goHome 等时机再校正一次（兜底 A 的时序）。
             * 两者都是「读状 + 改一个 display 值」，幂等且开销极小。 */
            function watchNavStack(index) {
                var navWin = navWinOf(index);
                if (!navWin || !navWin.document || !navWin.MutationObserver) return;
                var navDoc = navWin.document;
                var container = navDoc.getElementById('page-container');
                if (!container) return;

                if (!navWin.__mpStackObserver) {
                    var busy = false;
                    navWin.__mpStackObserver = new navWin.MutationObserver(function () {
                        if (busy) return;
                        busy = true;
                        try { refreshCloseVisible(index); } finally { busy = false; }
                    });
                    navWin.__mpStackObserver.observe(container, { childList: true });
                }

                // B：生命周期兜底（message 由 MpPageRouter 从页面 iframe 转发）
                if (!navWin.__mpCloseMsgHooked) {
                    navWin.__mpCloseMsgHooked = true;
                    navWin.addEventListener('message', function (e) {
                        var t = (e.data || {}).type;
                        if (t !== 'onShow' && t !== 'onHide' && t !== 'onDestroy' && t !== 'onLoad') return;
                        // 生命周期时序略早于 DOM 增删，延后一拍再读深度
                        setTimeout(function () { refreshCloseVisible(index); }, 60);
                    });
                }
            }

            /** 等导航控制器就绪后注入（srcdoc 的 load 时机不确定，做有限次重试） */
            function scheduleCloseInject(index, tries) {
                if (!needClose(index)) return;
                tries = tries || 0;
                var navWin = navWinOf(index);
                var rightBar = null;
                try { rightBar = navWin && navWin.document && navWin.document.getElementById('rightBar'); } catch (e) { }
                if (rightBar) {
                    try { rightBar.__mpTabKey = TABS[index].key; } catch (e) { }
                    injectClose(index);
                    watchNavStack(index);                     // 开始跟随页面栈刷新显隐
                    refreshCloseVisible(index);
                    return;
                }
                if (tries < 40) setTimeout(function () { scheduleCloseInject(index, tries + 1); }, 100);
            }

            // ---------- 全局宿主接口（与 MpPageRouter 宿主约定一致） ----------
            /* 说明：某些页面（如其内联脚本直接引用了 window.MpPageRouter 等）会让该全局属性变成
             * 【LegacyUnforgeable】，此后普通赋值 `window.foo = fn` 会静默失败。
             * 这里统一用 setGlobal 兜底，保证宿主接口始终挂得上。 */
            // function setGlobal(name, fn) {
            //     try { root[name] = fn; } catch (e) { }
            //     try {
            //         if (typeof root[name] !== 'function') {
            //             Object.defineProperty(root, name, {
            //                 value: fn, writable: true, configurable: true, enumerable: true
            //             });
            //         }
            //     } catch (e) { }
            // }


            // setGlobal('setTabBarHidden', function (hidden) {
            //     tabbar.classList.toggle('hidden', !!hidden);
            // });
            // setGlobal('setTabbarSelectIndex', function (index) {
            //     selectTab(Number(index) || 0);
            // });
            // setGlobal('receiveNativeMessage', function (body) {
            //     var wrap = pages[current];
            //     if (!wrap) return;
            //     var navIframe = wrap.querySelector('iframe');
            //     if (navIframe.contentWindow.receiveNativeMessage) {
            //         navIframe.contentWindow.receiveNativeMessage(body);
            //     }
            // });
            root.setTabBarHidden = function (hidden) {
                const isHideTabbar = (cfg.TABS.length === 1) && (cfg.TABBAR_HIDES_FORSINGLEPAGE === true);//单页面是否隐藏tabbar
                hidden = (isHideTabbar || hidden)
                tabbar.classList.toggle('hidden', !!hidden);
            };
            root.setTabbarSelectIndex = function (index) {
                selectTab(Number(index) || 0);
            };
            root.receiveNativeMessage = function (body) {
                var wrap = pages[current];
                if (!wrap) return;
                var navIframe = wrap.querySelector('iframe');
                if (navIframe.contentWindow.receiveNativeMessage) {
                    navIframe.contentWindow.receiveNativeMessage(body);
                }
            }

            // ---------- 首屏 splash ----------
            // cfg.SPLASH !== false 时由库自建
            var splash;
            if (cfg.SPLASH !== false) {
                splash = document.createElement('div');
                splash.id = 'ttkSplash';
                splash.className = 'ttk-splash';
                splash.innerHTML = '<div class="logo">' + APP_TITLE + '</div><div class="spinner"></div>' +
                    '<div class="tip">正在加载组件…</div>';
                app.appendChild(splash);
            }

            function start() {
                buildTabBar();
                selectTab(0);
                // 首屏就绪：撤掉 splash（模板里的或库自建的）
                if (splash) dismissSplash(splash);
            }

            ensureNavFactory(NAV_URL, start);
        }
    };

    root.MpTabRouter = MpTabRouter;
})(window);