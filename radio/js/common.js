/* ============================================================
 * 声波电台 · 通用逻辑（页面复用）
 * 依赖：RADIO_DATA（data.js）、RadioStore（store.js）
 * ============================================================ */
(function (w) {
  'use strict';

  var D = w.RADIO_DATA, S = w.RadioStore, state = S.state;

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
    return w.parent && w.parent.RadioUI ? w.parent : null;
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
    var faved = S.hasFav(s.id);
    var favBtn = delMode
      ? '<div class="fav-del press" onclick="event.stopPropagation();RadioPage.removeFav(' + s.id + ')"><span class="material-icons">delete</span></div>'
      : '<span class="material-icons row-heart' + (faved ? ' faved' : '') + '" onclick="event.stopPropagation();RadioPage.toggleFav(' + s.id + ')">' + (faved ? 'favorite' : 'favorite_border') + '</span>';
    var logoInner = s.logo
      ? '<img src="' + S.esc(S.logoUrl(s.logo)) + '" alt="" onerror="this.parentNode.textContent=this.parentNode.dataset.fallback">'
      : s.letter;
    /* 第二行：类型 · 地区 · 语言 + 热度（热度紧跟文案后面，不再贴右侧动画点）
       不再前置真实频段，把宽度让给类型/地区/语言，避免文案总是被省略号截断 */
    var sub = [s.host, s.area, s.lang];
    return '<div class="station' + (isCur ? ' playing' : '') + '" onclick="' + (delMode ? '' : 'RadioUI.playStation(' + s.id + ')') + '">' +
      '<div class="logo" data-fallback="' + S.esc(s.letter) + '" style="background:' + S.grad(s.color) + '">' + logoInner + '</div>' +
      '<div class="info"><b>' + s.name + (isCur ? '<span class="badge-live">播放中</span>' : '') + '</b>' +
        '<p class="sub-row"><span class="sub-txt">' + sub.join(' · ') + '</span>' +
        '<span class="votes"><span class="material-icons">local_fire_department</span>' + S.fmtVotes(s.votes) + '</span></p></div>' +
      '<div class="eq live' + (isCur ? ' playing' : '') + '"><i></i><i></i><i></i></div>' +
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

  /* ---------- 问候语 ---------- */
  function greeting() {
    var h = new Date().getHours();
    return (h < 6 ? '夜深了' : h < 12 ? '早上好' : h < 18 ? '下午好' : '晚上好') + '，今天想听点什么？';
  }

  /* ---------- 生命周期注册（路由存在则接入，纯浏览器直开也能跑） ---------- */
  function bindLifeCycle(handlers) {
    handlers = handlers || {};
    if (w.MpPageLifeCycle && typeof w.MpPageLifeCycle.init === 'function') {
      w.MpPageLifeCycle.init(handlers);
    }
    var standalone = (w.parent === w);
    if (standalone) setTimeout(function () { handlers.onLoad && handlers.onLoad({}); }, 0);
  }

  /* 本地能力集；外壳 RadioUI 上的方法由 Proxy 透明转发到宿主窗口，
     避免本文件定义的本地 RadioUI 遮蔽外壳全局。 */
  var kit = {
    host: host, callHost: callHost, toast: toast, applyTheme: applyTheme,
    goDetail: goDetail, goSearch: goSearch, goHistory: goHistory, switchTab: switchTab,
    playerState: playerState, stationRow: stationRow, renderList: renderList, greeting: greeting, bindLifeCycle: bindLifeCycle
  };

  w.RadioUI = new Proxy(kit, {
    get: function (target, prop) {
      if (prop in target) return target[prop];
      var h = host();
      if (h && h.RadioUI && typeof h.RadioUI[prop] === 'function') {
        return function () {
          return h.RadioUI[prop].apply(h.RadioUI, Array.prototype.slice.call(arguments));
        };
      }
      return undefined;
    }
  });
})(window);
