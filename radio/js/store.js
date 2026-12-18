/* ============================================================
 * 声波电台 · 本地状态层（localStorage 持久化）
 * 对应原型图 state；后期接真实账号体系时，收藏/历史可平滑替换为接口读写。
 * ============================================================ */
(function (w) {
  'use strict';

  var KEYS = {
    favs: 'sw_favs', hist: 'sw_hist', searchHist: 'sw_sh', comments: 'sw_comments',
    minutes: 'sw_min', dark: 'sw_dark', quality: 'sw_quality', volume: 'sw_volume'
  };

  function read(key, fallback) {
    try {
      var v = localStorage.getItem(key);
      return v === null ? fallback : JSON.parse(v);
    } catch (e) { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) {}
  }

  /* ---------- 运行态状态（不持久化的部分） ---------- */
  var state = {
    // 播放核心
    current: null, playing: false, loading: false, error: false, sec: 0,
    // 持久化
    favs: new Set(read(KEYS.favs, [])),
    hist: read(KEYS.hist, []),
    searchHist: read(KEYS.searchHist, []),
    comments: read(KEYS.comments, {}),
    minutes: read(KEYS.minutes, 128),
    dark: read(KEYS.dark, true),
    quality: read(KEYS.quality, '标准 128k'),
    volume: read(KEYS.volume, 70),
    // 页面筛选
    cat: '全部', area: '全部', sortHot: true, lsScope: '全部', selListener: 1, recSeed: 0,
    // 定时
    timerMin: 0, timerLeft: 0
  };

  function save() {
    write(KEYS.favs, Array.from(state.favs));
    write(KEYS.hist, state.hist);
    write(KEYS.searchHist, state.searchHist);
    write(KEYS.comments, state.comments);
    write(KEYS.minutes, state.minutes);
    write(KEYS.dark, state.dark);
    write(KEYS.quality, state.quality);
    write(KEYS.volume, state.volume);
  }

  /* 各业务 iframe 各自持有一份 store 副本；收藏/历史由外壳改动并落库后，
     页面在渲染前调用 sync() 从 localStorage 重新拉取，避免读到过期缓存。 */
  function sync() {
    state.favs = new Set(read(KEYS.favs, []));
    state.hist = read(KEYS.hist, []);
    state.searchHist = read(KEYS.searchHist, []);
    state.comments = read(KEYS.comments, {});
    state.minutes = read(KEYS.minutes, state.minutes);
    state.dark = read(KEYS.dark, state.dark);
    state.quality = read(KEYS.quality, state.quality);
    state.volume = read(KEYS.volume, state.volume);
    return state;
  }

  /* ---------- 通用工具 ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function param(name) { return new URLSearchParams(w.location.search).get(name); }
  function fmtVotes(n) { return n >= 10000 ? (n / 10000).toFixed(1) + '万' : String(n); }
  function fmt(s) { return String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0'); }
  function onlineOf(s) { return Math.round(s.votes * 0.13 / 50) * 50 + 88; }
  function grad(c) { return 'linear-gradient(135deg,' + c + ',' + c + '99)'; }
  /* logo 地址规范化：http 升级为 https，避免 https 页面下的 Mixed Content 拦截（图片被拦会回退字母） */
  function logoUrl(u) {
    if (!u) return '';
    return String(u).replace(/^http:\/\//i, 'https://');
  }
  function nowLabel() {
    var d = new Date();
    return '今天 ' + d.getHours() + ':' + String(d.getMinutes()).padStart(2, '0');
  }

  /* ---------- 收藏 / 历史 ---------- */
  function toggleFav(id) {
    if (state.favs.has(id)) { state.favs.delete(id); return false; }
    state.favs.add(id); return true;
  }
  function hasFav(id) { return state.favs.has(id); }
  function pushHistory(sid) {
    state.hist = [{ sid: sid, t: nowLabel() }].concat(state.hist.filter(function (h) { return h.sid !== sid; })).slice(0, 30);
    save();
  }

  w.RadioStore = {
    state: state, KEYS: KEYS, save: save, sync: sync,
    esc: esc, param: param, fmtVotes: fmtVotes, fmt: fmt, onlineOf: onlineOf, grad: grad, logoUrl: logoUrl, nowLabel: nowLabel,
    toggleFav: toggleFav, hasFav: hasFav, pushHistory: pushHistory
  };
})(window);
