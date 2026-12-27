/* ============================================================
 * 声波电台 · 通用逻辑（页面复用）
 * 依赖：RADIO_DATA（data.js）、RadioStore（store.js）
 * ============================================================ */
(function (w) {
  'use strict';

  var D = w.RADIO_DATA, S = w.RadioStore, state = S.state;

  /* ---------- 数据加载蒙版（先遮、后转） ----------
   * 页面 HTML 里写死了标题/区块等固定结构，数据未就绪时必须先盖住，
   * 否则用户会看到占位图标 / 空 DIV 骨架。
   * 但缓存秒开的页面每次进页都闪一下转圈圈体验很差，所以分两段：
   *   1) 脚本执行时立即盖蒙版（遮住占位结构），但转圈圈隐藏（.pending）；
   *   2) 1 秒后数据仍未就绪，才让转圈圈淡入；1 秒内就绪则全程不出现转圈圈，
   *      蒙版直接淡出移除，用户看到的是「页面直接出现内容」，没有闪圈。
   * 判定"数据就绪"= 目录非空（RADIO_CATALOG.STATIONS.length > 0）。 */
  var maskEl = null, revealed = false, spinTimer = null;
  var SPIN_DELAY = 250;
  function catalogReady() {
    var c = w.RADIO_CATALOG;
    return !!(c && c.STATIONS && c.STATIONS.length);
  }
  function buildMask() {
    if (maskEl || revealed) return;
    try {
      var el = document.createElement('div');
      el.className = 'data-mask pending';   // pending：盖住占位结构，但转圈圈不可见
      el.id = 'dataMask';
      el.innerHTML = '<div class="dm-box"><div class="dm-spin"></div></div>';
      (document.body || document.documentElement).appendChild(el);
      maskEl = el;
      /* 1 秒后仍未就绪才显示转圈圈（pending 摘掉即触发 CSS 淡入） */
      spinTimer = setTimeout(function () {
        spinTimer = null;
        if (revealed || catalogReady()) return;   // 已揭蒙版 / 数据刚好回来：不显示
        try { if (maskEl) maskEl.classList.remove('pending'); } catch (e) {}
      }, SPIN_DELAY);
    } catch (e) {}
  }
  function revealMask() {
    if (revealed) return;
    if (!catalogReady()) return;   // 数据没回来：蒙版继续盖，等 1 秒后转圈圈出现
    revealed = true;
    if (spinTimer) { clearTimeout(spinTimer); spinTimer = null; }  // 防止揭开后转圈圈才补显示
    var el = maskEl || document.getElementById('dataMask');
    if (el) {
      try { el.classList.add('gone'); } catch (e) {}
      setTimeout(function () { try { if (el.parentNode) el.parentNode.removeChild(el); } catch (e) {} }, 450);
    }
    maskEl = null;
  }
  buildMask();   // 立即盖住固定结构（转圈圈由 1 秒定时器决定）

  /* ---------- 图片懒加载：进入视口才请求网络 ----------
   * 列表可能有成百上千个台标（电台库 1157 个），若全部写 src 会一次性发起海量
   * 图片请求拖垮网络。统一渲染为 data-src，由 IntersectionObserver 在进入视口
   * （含 300px 预取）时才赋给 src。MutationObserver 自动接管所有动态插入的
   * img[data-src]，页面无需关心渲染时机。无 IO 的老 webview 降级为立即加载。 */
  var lazyIO = null, lazyMO = null, lazyIORoot = false;
  function loadOne(img) {
    if (!img || img.tagName !== 'IMG') return;
    var u = img.getAttribute('data-src');
    if (!u) return;
    img.removeAttribute('data-src');       // 先摘标记，避免重复处理
    img.src = u;                           // 此刻才真正请求网络
  }
  /* 框架把页面内容放进自定义滚动容器 .page-scroll（而非 document），IO 必须以它为
     root 才能正确判定可见性。该容器由导航控制器异步创建，故在首次观察图片时才惰性
     建 IO；若此刻仍未找到容器，则每 100ms 复查，最多 ~3s，找到后重建 IO 并纳入已有图片。 */
  function findLazyRoot() {
    try {
      var el = document.querySelector('.page-scroll');
      if (el) return el;                   // 有容器即可作 root（不强制要求可滚动）
    } catch (e) {}
    return null;
  }
  function createIO() {
    if (typeof IntersectionObserver !== 'function') return false;
    var root = findLazyRoot();
    try {
      lazyIO = new IntersectionObserver(function (entries, obs) {
        entries.forEach(function (en) {
          if (en.isIntersecting) { loadOne(en.target); obs.unobserve(en.target); }
        });
      }, { root: root, rootMargin: '300px 0px', threshold: 0.01 });
      lazyIORoot = !!root;
      return true;
    } catch (e) { lazyIO = null; return false; }
  }
  function ensureIO() {
    if (lazyIO) return true;
    if (typeof IntersectionObserver !== 'function') return false;  // 无 IO：走立即加载
    if (createIO()) return true;
    // 容器还没出现：延迟重试，期间先不 observe（MutationObserver 会在容器插入后再触发扫描）
    if (!lazyIO._retry) {
      lazyIO = { _retry: true };
      var tries = 0;
      var t = setInterval(function () {
        if (createIO()) {
          clearInterval(t);
          scanLazy(document);              // 重建后补扫已插入的图片
        } else if (++tries > 30) { clearInterval(t); lazyIO = null; }
      }, 100);
    }
    return false;
  }
  function observeOne(img) {
    if (!img || img.tagName !== 'IMG' || !img.hasAttribute('data-src')) return;
    if (ensureIO() && lazyIO && lazyIO.observe) lazyIO.observe(img);
    else loadOne(img);                     // 无 IO / 多次重试失败：立即加载兜底
  }
  function scanLazy(root) {
    if (!root || !root.querySelectorAll) return;
    var list = root.querySelectorAll('img[data-src]');
    for (var i = 0; i < list.length; i++) observeOne(list[i]);
  }
  function initLazy() {
    scanLazy(document);                    // 已存在的图片（触发惰性建 IO）
    if (typeof MutationObserver === 'function') {
      try {
        lazyMO = new MutationObserver(function (muts) {
          muts.forEach(function (m) {
            if (m.type !== 'childList' || !m.addedNodes) return;
            for (var i = 0; i < m.addedNodes.length; i++) {
              var n = m.addedNodes[i];
              if (n.nodeType !== 1) continue;
              /* 若 .page-scroll 容器刚插入，先确保 IO 以它为 root 建好 */
              if (n.nodeType === 1 && n.classList && n.classList.contains('page-scroll')) ensureIO();
              if (n.tagName === 'IMG' && n.hasAttribute('data-src')) observeOne(n);
              else scanLazy(n);
            }
          });
        });
        lazyMO.observe(document.documentElement, { childList: true, subtree: true });
      } catch (e) {}
    }
  }
  initLazy();

  /* ---------- 宿主桥接：页面 → 外壳（shell） ----------
   * 路由结构：shell → 导航 iframe(MpPageRouter) → 业务 iframe(page)
   * 业务页向上找持有 RadioUI 的外壳窗口。 */
  function host() {
    var win = w;
    for (var i = 0; i < 4; i++) {
      if (!win.parent || win.parent === win) break;
      win = win.parent;
      if (win.RadioUI) return win;
    }
    /* 独立打开时 parent===self，绝不能返回自己：否则 Proxy.get 里 h.RadioUI[prop]
       又回到同一个 Proxy，造成无限递归栈溢出。独立页没有外壳，明确返回 null。 */
    return null;
  }
  function callHost(method) {
    var h = host();
    var args = Array.prototype.slice.call(arguments, 1);
    if (h && typeof h.RadioUI[method] === 'function') return h.RadioUI[method].apply(h.RadioUI, args);
    return null;
  }

  /* ---------- Toast：统一转发外壳实现，本文件不再维护本地弹层 ---------- */
  function toast(msg) {
    var h = host();
    if (h && h.RadioUI && typeof h.RadioUI.toast === 'function') h.RadioUI.toast(msg);
  }

  /* ---------- 主题：按持久化偏好切深浅色 ---------- */
  function applyTheme() {
    document.body.classList.toggle('light', !state.dark);
  }

  /* ---------- 导航 ---------- */
  function goDetail(id) {
    var s = D.byId(id);
    if (!s) return;
    var url = './pages/detail.html?id=' + encodeURIComponent(id);
    if (typeof w.MpNavigateTo === 'function') w.MpNavigateTo(url, '电台详情', { id: id });
    else w.location.href = url;
  }
  function goSearch() {
    var url = './pages/search.html';
    if (typeof w.MpNavigateTo === 'function') w.MpNavigateTo(url, '搜索', {});
    else w.location.href = url;
  }
  function goHistory() {
    var url = './pages/history.html';
    if (typeof w.MpNavigateTo === 'function') w.MpNavigateTo(url, '收听历史', {});
    else w.location.href = url;
  }
  function switchTab(index) {
    callHost('switchTab', index);
  }

  /* ---------- 宿主播放态：优先取外壳真实态，本地副本兜底 ---------- */
  function playerState() {
    var h = host();
    if (h && h.RadioUI && typeof h.RadioUI.getPlayerState === 'function') return h.RadioUI.getPlayerState();
    return { current: state.current, playing: state.playing, loading: state.loading, error: state.error };
  }

  /* ---------- 电台行渲染 ---------- */
  function stationRow(s, delMode) {
    var ps = playerState();
    var isCur = ps.current === s.id && ps.playing;
    var faved = S.hasFav(S.stationKey(s));
    var favBtn = delMode
      ? '<div class="fav-del press" onclick="event.stopPropagation();RadioPage.removeFav(' + s.id + ')"><span class="material-icons">delete</span></div>'
      : '<span class="material-icons row-heart' + (faved ? ' faved' : '') + '" onclick="event.stopPropagation();RadioPage.toggleFav(' + s.id + ')">' + (faved ? 'favorite' : 'favorite_border') + '</span>';
    var logoInner = s.logo
      ? '<img data-src="' + S.esc(S.logoUrl(s.logo)) + '" alt="" onerror="var p=this.parentNode;if(p&&p.dataset.fallback)p.textContent=p.dataset.fallback">'
      : s.letter;
    /* 第二行：类型 · 地区 · 语言 + 热度（热度紧跟文案后面，不再贴右侧动画点）
       不再前置真实频段，把宽度让给类型/地区/语言，避免文案总是被省略号截断 */
    var sub = [s.host, s.area, s.lang];
    return '<div class="station' + (isCur ? ' playing' : '') + '" onclick="' + (delMode ? '' : 'RadioUI.playStation(' + s.id + ')') + '">' +
      '<div class="logo" data-fallback="' + S.esc(s.letter) + '" style="background:' + S.grad(s.color) + '">' + logoInner + '</div>' +
      '<div class="info"><b>' + s.name + (isCur ? '<span class="badge-live">播放中</span>' : '') + '</b>' +
        '<p class="sub-row"><span class="sub-txt">' + sub.join(' · ') + '</span>' +
        '<span class="votes"><span class="material-icons">local_fire_department</span>' + S.fmtVotes(s.votes) + '</span></p></div>' +
      '<div class="eq' + (isCur ? ' playing' : '') + '"><i></i><i></i><i></i></div>' +
      favBtn +
      '<span class="material-icons row-go" onclick="event.stopPropagation();RadioPage.openDetail(' + s.id + ')" aria-label="查看详情">chevron_right</span>' +
      '</div>';
  }
  function renderList(el, arr, delMode) {
    var node = typeof el === 'string' ? document.getElementById(el) : el;
    node.innerHTML = arr.length
      ? arr.map(function (s) { return stationRow(s, delMode); }).join('')
      : '<div class="empty"><span class="material-icons">radio</span><div class="t">暂无电台</div><div class="d">换个筛选条件看看吧</div></div>';
  }

  /* ---------- 分批列表：避免一次性挂载上千行 DOM ----------
   * 电台库有 1000+ 台，若一次 innerHTML 全量注入，隐藏 Tab 阶段也会构建整套 DOM 与
   * 动画节点，主线程/布局/滚动都卡。这里每批只挂 chunkSize 行，临近列表底部再追加下一批；
   * 新增行的台标由 MutationObserver 懒加载接管。
   *   var ctrl = RadioUI.chunkedList('libList', arr);
   *   ctrl.reset(newArr);   // 筛选/排序/收藏变更时换数据集
   */
  function chunkedList(el, arr, delMode, chunkSize) {
    var node = typeof el === 'string' ? document.getElementById(el) : el;
    chunkSize = chunkSize || 30;
    var data = [], next = 0, attached = false;

    function scrollRoot() {
      return document.querySelector('.page-scroll') || document.scrollingElement || document.body;
    }
    function onScroll() {
      var r = scrollRoot(); if (!r) return;
      if (r.scrollTop + r.clientHeight >= r.scrollHeight - 260) append();
    }
    function attach() {
      if (attached) return;
      var r = scrollRoot(); if (!r) return;
      attached = true;
      r.addEventListener('scroll', onScroll, { passive: true });
    }
    function detach() {
      if (!attached) return;
      var r = scrollRoot(); if (r) r.removeEventListener('scroll', onScroll);
      attached = false;
    }
    function append() {
      if (next >= data.length) { detach(); return; }
      var slice = data.slice(next, next + chunkSize);
      next += slice.length;
      var frag = document.createDocumentFragment();
      slice.forEach(function (s) {
        var tpl = document.createElement('div');
        tpl.innerHTML = stationRow(s, delMode);
        while (tpl.firstChild) frag.appendChild(tpl.firstChild);
      });
      node.appendChild(frag);
      if (next < data.length) attach(); else detach();
    }
    function reset(newArr) {
      data = newArr || [];
      next = 0;
      if (!data.length) {
        detach();
        node.innerHTML = '<div class="empty"><span class="material-icons">radio</span><div class="t">暂无电台</div><div class="d">换个筛选条件看看吧</div></div>';
        return;
      }
      node.innerHTML = '';
      append();
    }
    reset(arr);
    return { reset: reset, destroy: detach };
  }

  /* ---------- 问候语 ---------- */
  function greeting() {
    var h = new Date().getHours();
    return (h < 6 ? '夜深了' : h < 12 ? '早上好' : h < 18 ? '下午好' : '晚上好') + '，今天想听点什么？';
  }

  /* ---------- 广告触发闸门：只在页面真正 onShow 时拉取一次 ----------
   * 模板资源由 SW 预缓存（只缓存文件，不执行 JS）；广告等副作用逻辑统一收口到这里，
   * 仅当页面被用户真正看到（onShow）才调用 RadioAd.init()。
   * 双重保证「每页只拉一次」：
   *   1) 本闸门 __radioAdsShown 标记——页面首次显示拉过后，A→B→C→回 B 一律跳过；
   *   2) RadioAd 内部 loaded(WeakSet)——同一广告位节点永不重复拉取。
   * 只有 RadioAd 就绪才置位，避免脚本尚未加载时漏拉。 */
  function showAds() {
    if (w.__radioAdsShown === true) return;
    if (!w.RadioAd || typeof w.RadioAd.init !== 'function') return;  // 未就绪，等下次 onShow
    w.__radioAdsShown = true;   // 先置位，防止重入
    try { w.RadioAd.init(); }
    catch (e) { console.warn('[common] 广告触发异常（已隔离）', e); }
  }

  /* ---------- 生命周期注册（路由存在则接入；路由脚本加载失败时本页自启兜底） ----------
   * 若 MpPageLifeCycle 缺失（路由脚本失败/被拦），页面会一直空白。这里在微任务后
   * 检查：路由未接管时自动触发 onLoad，保证业务页至少渲染出内容、可交互。 */
  function bindLifeCycle(handlers) {
    handlers = handlers || {};
    _standaloneHandlers = handlers;   // 供独立打开时 localRefreshPages 重放
    /* onLoad：渲染后揭蒙版（数据就绪才揭），不触发广告。
       onShow：页面真正显示时才尝试拉广告（每页仅一次，见 showAds 闸门）。 */
    ['onLoad', 'onShow'].forEach(function (k) {
      if (typeof handlers[k] === 'function') {
        var fn = handlers[k];
        var isShow = (k === 'onShow');
        handlers[k] = function (p) {
          try { return fn(p); }
          finally { revealMask(); if (isShow) showAds(); }
        };
      }
    });
    var hasRouter = w.MpPageLifeCycle && typeof w.MpPageLifeCycle.init === 'function';
    if (hasRouter) {
      try { w.MpPageLifeCycle.init(handlers); }
      catch (e) { console.warn('[common] 生命周期注册异常，改用自启兜底', e); hasRouter = false; }
    }
    /* 独立打开（runtime.js 回退分支打了标记）：路由生命周期无人驱动，强制自启，
       避免详情页等直链打开时永远空白。 */
    var standalone = (w.parent === w) || (w.__radioStandalone === true);
    if (standalone || !hasRouter) {
      /* 自启：数据可能还没就绪（远程异步/缓存尚未回填）。先跑一次，若数据仍空
         则短轮询等待，就绪后立即重渲染并揭蒙版，避免详情页直链打开时空白。 */
      function boot() {
        try { if (handlers.onLoad) handlers.onLoad({}); } catch (e) { console.warn('[common] onLoad 异常', e); }
        showAds();   // 独立打开无路由 onShow：页面即出现，触发一次广告
      }
      setTimeout(function () {
        boot();
        if (!catalogReady()) {
          var tries = 0;
          var timer = setInterval(function () {
            if (catalogReady()) { clearInterval(timer); boot(); revealMask(); }
            else if (++tries > 60) clearInterval(timer);   // 最多再等 ~6s
          }, 100);
        }
      }, 0);
    }
  }

  /* 本地能力集；外壳 RadioUI 上的方法由 Proxy 透明转发到宿主窗口，
     避免本文件定义的本地 RadioUI 遮蔽外壳全局。 */
  /* 独立打开时（无外壳）没有外壳的 refreshPages 来驱动重绘/揭蒙版，
     这里给一个本页兜底：重放注册过的 onLoad 并尝试揭蒙版。正常 iframe 场景下
     外壳 RadioUI.refreshPages 优先，本方法不会被用到。 */
  var _standaloneHandlers = null;
  function localRefreshPages() {
    if (!_standaloneHandlers) return;
    try { if (_standaloneHandlers.onLoad) _standaloneHandlers.onLoad({}); } catch (e) {}
    revealMask();
  }

  var kit = {
    host: host, callHost: callHost, toast: toast, applyTheme: applyTheme,
    goDetail: goDetail, goSearch: goSearch, goHistory: goHistory, switchTab: switchTab,
    playerState: playerState, stationRow: stationRow, renderList: renderList, chunkedList: chunkedList, greeting: greeting,
    bindLifeCycle: bindLifeCycle, revealMask: revealMask, refreshPages: localRefreshPages
  };

  /* 未知方法返回安全 noop：即使外壳某个能力缺失或脚本加载失败，
     onclick 调用也不会抛 "is not a function" 中断整个页面的事件处理。 */
  function safeNoop() { return undefined; }
  w.RadioUI = new Proxy(kit, {
    get: function (target, prop) {
      if (prop in target) return target[prop];
      var h = host();
      if (h && h.RadioUI && typeof h.RadioUI[prop] === 'function') {
        return function () {
          try { return h.RadioUI[prop].apply(h.RadioUI, Array.prototype.slice.call(arguments)); }
          catch (e) { console.warn('[RadioUI] 调用异常（已隔离）：' + String(prop), e); return undefined; }
        };
      }
      return safeNoop;
    }
  });
})(window);
