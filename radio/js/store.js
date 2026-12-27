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

  /* ---------- 电台稳定标识（收藏/历史持久化身份） ----------
     上游目录每天测活重生成，顺序序号 s.id 每天都会漂移，不能用它存收藏/历史。
     改用「规范化电台名 + NUL + 音频流地址」组合，唯一且跨天稳定：
     名称相同但流不同、或流相同但名称有细微差别的电台，都会被视为不同条目。
     NUL 不会出现在正常名称/URL 中，避免组合歧义。 */
  function stationKey(s) {
    if (!s) return '';
    var name = String(s.name == null ? '' : s.name).replace(/\s+/g, ' ').trim();
    var url = String(s.url == null ? '' : s.url).trim();
    return name + '\u0000' + url;
  }

  /* ---------- 今日收听分钟：按天存储 { date:'YYYY-MM-DD', min:n }，跨天自动归零 ----------
     旧版 sw_min 存的是累计数字、无日期，无法归属到某天，直接按今日 0 起算。 */
  function todayStr() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function readTodayMinutes() {
    var v = read(KEYS.minutes, null);
    if (v && typeof v === 'object' && v.date === todayStr() && typeof v.min === 'number' && v.min > 0) return Math.floor(v.min);
    return 0;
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
    minutes: readTodayMinutes(),
    minutesDate: todayStr(),
    dark: read(KEYS.dark, true),
    quality: read(KEYS.quality, '标准 128k'),
    volume: read(KEYS.volume, 70),
    // 页面筛选
    cat: '全部', area: '全部', sortHot: true, lsScope: '全部', selListener: 1, recSeed: 0,
    // 定时
    timerMin: 0, timerLeft: 0
  };

  /* 若已跨天（昨天还在播、过了零点）：分钟数归零，从新的一天重新计 */
  function ensureToday() {
    var t = todayStr();
    if (state.minutesDate !== t) { state.minutesDate = t; state.minutes = 0; }
  }
  /* 收听满 1 分钟调用：只累加今天，返回今日最新分钟数。
     分钟数只由外壳这个唯一写入者落库，不放进通用 save()，
     避免其它 iframe（我的页切主题、搜索页记历史等）拿自己过期的 state.minutes 把今日时长覆盖回旧值。 */
  function addMinute() {
    ensureToday();
    state.minutes++;
    write(KEYS.minutes, { date: state.minutesDate, min: state.minutes });
    return state.minutes;
  }

  /* 搜索历史同样独立读写，避免整份 save() 互相覆盖 */
  function pushSearch(q) {
    q = String(q || '').trim(); if (!q) return;
    var cur = read(KEYS.searchHist, []);
    if (!Array.isArray(cur)) cur = [];
    var next = [q].concat(cur.filter(function (w) { return w !== q; })).slice(0, 8);
    state.searchHist = next;
    write(KEYS.searchHist, next);
  }
  function clearSearchHist() {
    state.searchHist = [];
    write(KEYS.searchHist, []);
  }

  function save() {
    write(KEYS.favs, Array.from(state.favs));
    write(KEYS.hist, state.hist);
    write(KEYS.searchHist, state.searchHist);
    write(KEYS.comments, state.comments);
    write(KEYS.dark, state.dark);
    write(KEYS.quality, state.quality);
    write(KEYS.volume, state.volume);
  }

  /* 各业务 iframe 各自持有一份 store 副本；收藏/历史由外壳改动并落库后，
     页面在渲染前调用 sync() 从 localStorage 重新拉取，避免读到过期缓存。
     旧版存的是顺序数字 id，与新稳定标识（字符串）不匹配，读取时仅在内存中
     忽略这些失效项，不做迁移、不改写用户原数据。 */
  function sync() {
    var favs = read(KEYS.favs, []);
    var hist = read(KEYS.hist, []);
    state.favs = new Set(Array.isArray(favs) ? favs.filter(function (k) { return typeof k === 'string' && k; }) : []);
    state.hist = Array.isArray(hist) ? hist.filter(function (h) { return h && typeof h.sid === 'string' && h.sid; }) : [];
    state.searchHist = read(KEYS.searchHist, []);
    state.comments = read(KEYS.comments, {});
    state.minutesDate = todayStr();
    state.minutes = readTodayMinutes();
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

  /* ---------- 收藏 / 历史（入参均为稳定标识 stationKey） ---------- */
  function toggleFav(key) {
    if (!key) return false;
    if (state.favs.has(key)) { state.favs.delete(key); return false; }
    state.favs.add(key); return true;
  }
  function hasFav(key) { return !!key && state.favs.has(key); }
  function pushHistory(key) {
    if (!key) return;
    state.hist = [{ sid: key, t: nowLabel() }].concat(state.hist.filter(function (h) { return h.sid !== key; })).slice(0, 30);
    save();
  }

  w.RadioStore = {
    state: state, KEYS: KEYS, save: save, sync: sync,
    stationKey: stationKey,
    addMinute: addMinute, todayStr: todayStr, pushSearch: pushSearch, clearSearchHist: clearSearchHist,
    esc: esc, param: param, fmtVotes: fmtVotes, fmt: fmt, onlineOf: onlineOf, grad: grad, logoUrl: logoUrl, nowLabel: nowLabel,
    toggleFav: toggleFav, hasFav: hasFav, pushHistory: pushHistory
  };
})(window);
