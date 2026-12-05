/* 本地状态层：键名与 iOS NSUserDefaults 完全一致，便于行为一一对应 */
(function (w) {
    'use strict';

    var KEYS = {
        collect: 'wlm.collect.key',
        play: 'wlm.play.key',
        share: 'wlm.share.key',
        love: 'wlm.love.key',
        forbid: 'wlm.forbid.key',
        cacheSize: 'wlm.cacheSize.key'
    };

    function read(key, fallback) {
        try {
            var raw = localStorage.getItem(key);
            return raw === null ? fallback : JSON.parse(raw);
        } catch (e) { return fallback; }
    }
    function write(key, value) {
        try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
    }
    function idOf(item) { return item && item['cgtv@id']; }

    var WLM = {
        KEYS: KEYS,

        getList: function (kind) {
            var v = read(KEYS[kind] || kind, []);
            return Array.isArray(v) ? v : [];
        },
        has: function (kind, item) {
            var id = idOf(item);
            return this.getList(kind).some(function (x) { return idOf(x) === id; });
        },
        /** 收藏 / 喜欢：已在列表中则移除，否则插到最前（与 WLMDetailInfoCell 一致） */
        toggle: function (kind, item) {
            var id = idOf(item);
            var list = this.getList(kind).filter(function (x) { return idOf(x) !== id; });
            var existed = list.length !== this.getList(kind).length;
            if (!existed) list.unshift(item);
            write(KEYS[kind], list);
            return !existed;
        },
        /** 分享 / 播放记录：先移除同 id 再插到最前（与 iOS 一致） */
        record: function (kind, item) {
            var id = idOf(item);
            var list = this.getList(kind).filter(function (x) { return idOf(x) !== id; });
            list.unshift(item);
            write(KEYS[kind], list);
        },
        byId: function (id) {
            return (w.WLM_DATA || []).find(function (x) { return idOf(x) === id; }) || null;
        },
        /** 与 wlm_listData(count) 一致：随机洗牌后取前 count 条 */
        randomItems: function (count) {
            var arr = (w.WLM_DATA || []).slice();
            for (var i = arr.length - 1; i > 0; i--) {
                var j = Math.floor(Math.random() * (i + 1));
                var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
            }
            return count >= arr.length ? arr : arr.slice(0, count);
        },
        /** 关键字搜索：命中片名 / 演员 / 标签 / 类型 / 简介（修复原生版"搜索仅展示随机数据"的问题） */
        searchItems: function (q) {
            q = String(q == null ? '' : q).trim().toLowerCase();
            if (!q) return [];
            return (w.WLM_DATA || []).filter(function (x) {
                var fields = [x['cgtv@name'], x['cgtv@actor'], x['cgtv@tag'], x['cgtv@tag1'],
                    x['cgtv@tag2'], x['cgtv@typeName'], x['cgtv@year'], x['cgtv@content']];
                return fields.some(function (f) { return String(f == null ? '' : f).toLowerCase().indexOf(q) >= 0; });
            });
        },

        /** 同一标签下的数据做页面内缓存（对应 OC 里各控制器的 xxxDict） */
        cacheStore: {},
        cached: function (scope, tag, count) {
            var k = scope + '|' + tag;
            if (!this.cacheStore[k]) this.cacheStore[k] = this.randomItems(count);
            return this.cacheStore[k];
        },
        refreshCache: function (scope, tag, count) {
            var k = scope + '|' + tag;
            this.cacheStore[k] = this.randomItems(count);
            return this.cacheStore[k];
        },

        getForbid: function () { return !!read(KEYS.forbid, false); },
        setForbid: function (v) { write(KEYS.forbid, !!v); },
        getCacheSize: function () {
            var v = read(KEYS.cacheSize, null);
            if (v !== null) return v;
            v = (Math.floor(Math.random() * 10) + 1) + '.' + String(Math.floor(Math.random() * 100)).padStart(2, '0') + 'MB';
            write(KEYS.cacheSize, v);
            return v;
        },
        clearCache: function () { write(KEYS.cacheSize, '0.00MB'); },

        esc: function (s) {
            return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
                return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
            });
        },
        param: function (name) {
            return new URLSearchParams(w.location.search).get(name);
        },

        /**
         * App 内导航：MpNavigateTo 相对宿主 index.html（APP_BASE）解析，
         * 因此必须始终传 './pages/xxx.html'，否则会加载成站点根目录的页面而 404。
         */
        appPath: function (name) { return './pages/' + name; },

        /** 浏览器直开时的回退路径：相对当前文档解析 */
        pagePath: function (name) {
            var here = w.location.pathname || '';
            return (/(\/pages\/|^pages\/)/.test(here) ? './' : './pages/') + name;
        },

        toast: function (text) {
            if (w.MpToast && typeof w.MpToast.showToast === 'function') return w.MpToast.showToast(text);
            var el = document.createElement('div');
            el.textContent = text;
            el.style.cssText = 'position:fixed;left:50%;top:50%;transform:translate(-50%,-50%);z-index:9999;' +
                'background:rgba(0,0,0,.7);color:#fff;padding:8px 16px;border-radius:8px;font-size:14px';
            document.body.appendChild(el);
            setTimeout(function () { el.remove(); }, 2000);
        },

        /** 原生能力：在 App 内交给 MpKit 打开外部页，浏览器下降级为 window.open */
        openUrl: function (url) {
            if (w.MpKit && typeof w.MpKit.openPage === 'function') {
                var ok = w.MpKit.openPage({ url: url });
                if (ok) return;
            }
            w.open(url, '_blank');
        },

        /** 播放源：优先用数据里的逐集 m3u8，旧接口仅作兜底 */
        videoUrl: function (id, index) {
            var item = this.byId(id);
            var i = Math.max(1, parseInt(index, 10) || 1) - 1;
            if (item && Array.isArray(item['cgtv@video']) && item['cgtv@video'][i]) {
                return item['cgtv@video'][i];
            }
            return 'http://193.112.7.110/tv/adlivev2/XiaoShiZi/1.1/index.m3u8' +
                '?vid=' + encodeURIComponent(id) + '&index=' + index +
                '&app=net.xsz.xiaoshizi.XiaoShiZi&version=1.1';
        },
        /** 备用播放源：主源 502 时切到 GitHub Pages 镜像 */
        videoUrlAlt: function (id, index) {
            var item = this.byId(id);
            var i = Math.max(1, parseInt(index, 10) || 1) - 1;
            return (item && Array.isArray(item['cgtv@videoAlt']) && item['cgtv@videoAlt'][i]) || '';
        },

        /** 生命周期注册：有远程路由库就交给它，纯浏览器直开也能独立工作 */
        navInit: function (handlers) {
            handlers = handlers || {};
            var standalone = (w.parent === w); // 未嵌入导航栈时，浏览器直接打开也能预览
            if (w.MpPageLifeCycle && typeof w.MpPageLifeCycle.init === 'function') {
                w.MpPageLifeCycle.init(handlers);
            } else {
                w.__MpPageLifeCycleInited = true;
            }
            if (standalone) setTimeout(function () { handlers.onLoad && handlers.onLoad({}); }, 0);
        },

        /** push 详情页（MpPageRouter 提供 iOS 风格转场动画） */
        goDetail: function (item) {
            if (!item) return;
            var id = idOf(item);
            var query = '?id=' + encodeURIComponent(id);
            if (typeof w.MpNavigateTo === 'function') {
                w.MpNavigateTo(this.appPath('detail.html') + query, item['cgtv@name'] || '详情', { id: id });
            } else {
                w.location.href = this.pagePath('detail.html') + query;
            }
        },

        /** push 通用列表页 */
        goList: function (title, kind, extra) {
            var q = '?title=' + encodeURIComponent(title || '列表') + '&kind=' + encodeURIComponent(kind || '');
            if (extra && extra.group != null) q += '&group=' + encodeURIComponent(extra.group);
            if (extra && extra.q != null) q += '&q=' + encodeURIComponent(extra.q);
            if (typeof w.MpNavigateTo === 'function') {
                w.MpNavigateTo(this.appPath('list.html') + q, title || '列表', { kind: kind });
            } else {
                w.location.href = this.pagePath('list.html') + q;
            }
        },

        /** 切换底部 Tab（对应 self.tabBarController.selectedIndex = N） */
        switchTab: function (index) {
            if (typeof w.MpSetTabbarSelectIndex === 'function') return w.MpSetTabbarSelectIndex(index);
            try { return w.parent.parent.setTabbarSelectIndex(index); } catch (e) {}
        },

        weekdayPlaceholder: function () {
            return '星期' + '日一二三四五六'[new Date().getDay()];
        }
    };

    w.WLM = WLM;
})(window);
