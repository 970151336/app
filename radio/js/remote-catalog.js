/* ============================================================
 * 声波电台 · 实时目录（运行时拉取远程 m3u，替代本地静态数据）
 * ------------------------------------------------------------
 * 数据源：liveradio.m3u（上游每日测活生成）。
 * 取数顺序：内存（iframe 复用父窗口）→ 本地缓存 → 空；远程异步拉取成功后
 *   写回本地缓存、替换内存数据并刷新各页。不使用静态数据文件兜底。
 * 解析后输出 window.RADIO_CATALOG 结构，data.js / app.js / 各业务页按此字段契约取数。
 *
 * iframe 场景：业务页在独立 iframe 中，父窗口会先于 iframe 完成目录加载，
 * 这里直接复用父窗口链的 RADIO_CATALOG，避免重复请求。
 * 关键点：绝不对远程 URL 用同步 XHR —— 网络卡住时主线程不会冻结。
 * ============================================================ */
(function (w) {
  'use strict';

  var M3U_URL = 'https://970151336.github.io/task/data/liveradio.m3u';

  var CAT_RULES = [
    ['交通', ['交通', '路况', '汽车', '出行', '高速', 'traffic', 'auto', 'car', 'transport']],
    ['财经', ['财经', '经济', '經濟', '財經', '金融', '一财', '商业', '股票', '财富', 'economy', 'economics', 'finance', 'business']],
    ['戏曲', ['戏曲', '京剧', '评剧', '越剧', '粤剧', '沪剧', '曲艺', '梨园']],
    ['体育', ['体育', '赛事', '足球', '篮球', 'sports', 'football']],
    ['故事', ['故事', '小说', '评书', '广播剧', '童话', 'kids', 'children']],
    ['音乐', ['音乐', '金曲', '歌曲', '古典', '爵士', '流行', '轻音乐', '摇滚', '民谣', '民歌', '经典音乐', '经典', '娱乐', '文艺', 'classics', 'classical', 'jazz', 'music', 'hits', 'pop']],
    ['新闻', ['新闻', '资讯', '环球资讯', '新闻综合', '新闻台', 'news', 'info']],
    ['生活', ['生活', '老年', '健康', '养生', '旅游', '时尚', '女性', '亲子', '教育', '农村', '乡村', '城乡', '青少年', '少儿', '儿童', '青年', '家庭', '民生', 'life', 'family', 'health', 'youth']]
  ];
  var CATS = ['全部', '新闻', '音乐', '交通', '财经', '戏曲', '体育', '故事', '生活', '综合'];
  var SPECIAL_AREA = { '全国广播': '全国', '大陆其他广播': '其他地区', '台湾广播': '台湾', '香港广播': '香港', '澳门广播': '澳门' };
  var PALETTE = ['#E53935', '#FB8C00', '#8E24AA', '#3949AB', '#00ACC1', '#43A047',
    '#F9A825', '#E91E63', '#B71C1C', '#1565C0', '#00897B', '#6D4C41',
    '#2E7D32', '#5E35B1', '#B06AFF', '#FF8A5C'];
  var CAT_ICON = { '新闻': 'public', '音乐': 'queue_music', '交通': 'directions_car',
    '财经': 'trending_up', '戏曲': 'music_note', '体育': 'sports_esports',
    '故事': 'menu_book', '生活': 'favorite', '综合': 'radio' };

  var LISTENER_TPL = [
    ['阿哲', '#FF8A65', '广州', '中国', '国内', 291.3, 67.9, '刚刚', true],
    ['小满', '#4FC3F7', '北京', '中国', '国内', 296.4, 48.1, '2分钟前', true],
    ['Linda', '#BA68C8', '伦敦', '英国', '海外', 179.9, 38.5, '5分钟前', true],
    ['老周', '#81C784', '成都', '中国', '国内', 284.0, 59.4, '12分钟前', true],
    ['Yuki', '#F06292', '东京', '日本', '海外', 322.5, 54.3, '18分钟前', true],
    ['大熊', '#FFB74D', '上海', '中国', '国内', 303.5, 58.8, '26分钟前', false],
    ['Mike', '#64B5F6', '纽约', '美国', '海外', 106.0, 49.3, '32分钟前', true],
    ['陈女士', '#AED581', '广州', '中国', '国内', 295.3, 65.9, '41分钟前', false],
    ['Sophie', '#9575CD', '巴黎', '法国', '海外', 182.4, 41.2, '1小时前', true],
    ['阿豪', '#4DB6AC', '深圳', '中国', '国内', 292.1, 69.5, '1小时前', true],
    ['Carlos', '#FFD54F', '圣保罗', '巴西', '海外', 133.4, 113.5, '2小时前', false],
    ['林奶奶', '#E57373', '杭州', '中国', '国内', 300.2, 61.8, '3小时前', false],
    ['Omar', '#4DD0E1', '迪拜', '阿联酋', '海外', 235.3, 64.8, '4小时前', false],
    ['小北', '#7986CB', '北京', '中国', '国内', 298.4, 52.1, '昨天 22:47', false],
    ['Emma', '#F48FB1', '悉尼', '澳大利亚', '海外', 331.2, 123.9, '昨天 21:10', false],
    ['Ivan', '#90A4AE', '莫斯科', '俄罗斯', '海外', 217.6, 34.3, '昨天 23:05', false]
  ];

  /* 稳定字符串哈希（FNV-1a）。hash_int 在 Python 用 MD5，这里只用于 color/votes 展示，
     数值不同不影响功能，分布均匀即可。 */
  function hashInt(s) {
    var h = 2166136261;
    for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }

  function classify(name, area) {
    var text = (name + ' ' + area).toLowerCase();
    for (var i = 0; i < CAT_RULES.length; i++) {
      var kws = CAT_RULES[i][1];
      for (var j = 0; j < kws.length; j++) {
        if (text.indexOf(kws[j].toLowerCase()) >= 0) return CAT_RULES[i][0];
      }
    }
    return '综合';
  }

  function detectLang(name, area) {
    if (area === '香港' || area === '澳门' || /粤语|广东话|广州话/.test(name)) return '粤语';
    if (/[一-鿿]/.test(name)) return '中文';
    return 'English';
  }

  function detectFreq(name) {
    var m = name.match(/FM\s*([0-9]+(?:\.[0-9]+)?)/i);
    if (m) return 'FM ' + m[1];
    m = name.match(/AM\s*([0-9]+(?:\.[0-9]+)?)/i);
    if (m) return 'AM ' + m[1];
    return '在线直播';
  }

  function detectFmt(url) {
    var u = url.toLowerCase();
    if (u.indexOf('.m3u8') >= 0) return 'm3u8';
    if (u.indexOf('.mp3') >= 0) return 'mp3';
    if (u.indexOf('.aac') >= 0) return 'aac';
    if (u.indexOf('.flv') >= 0) return 'flv';
    return 'other';
  }

  function firstLetter(name) {
    var m = name.match(/[一-鿿]/);
    if (m) return m[0];
    var lat = name.match(/[A-Za-z]/g);
    if (lat) return lat.slice(0, 2).join('').toUpperCase();
    return '台';
  }

  function parseM3u(text) {
    var entries = [], cur = null;
    text.split(/\r?\n/).forEach(function (raw) {
      var line = raw.trim();
      if (line.indexOf('#EXTINF:') === 0) {
        var g = line.match(/group-title="([^"]*)"/);
        var group = g ? g[1] : '未分组';
        var lg = line.match(/tvg-logo="([^"]*)"/);
        var logo = lg ? lg[1] : '';
        var name = line.indexOf(',') >= 0 ? line.slice(line.lastIndexOf(',') + 1).trim() : '';
        cur = { group: group, logo: logo, name: name };
      } else if (line.indexOf('http') === 0 && cur) {
        cur.url = line;
        entries.push(cur);
        cur = null;
      }
    });
    return entries;
  }

  function buildCatalog(text) {
    var entries = parseM3u(text);
    var stations = [], seen = {}, areaOrder = [];
    entries.forEach(function (e) {
      var name = e.name.replace(/\s+/g, ' ').trim();
      var url = String(e.url || '').trim();
      if (!name || !url) return;
      /* 稳定标识：规范化名称 + NUL + 流地址，与 store.stationKey 同公式 */
      var key = name + '\u0000' + url;
      if (seen[key]) return;
      seen[key] = 1;

      var group = e.group;
      var area = SPECIAL_AREA[group] !== undefined ? SPECIAL_AREA[group]
        : (group.slice(-2) === '广播' ? group.slice(0, -2) : group);
      if (areaOrder.indexOf(area) < 0) areaOrder.push(area);

      var cat = classify(name, area);
      var lang = detectLang(name, area);
      var fmt = detectFmt(url);
      var h = hashInt(name + url);
      var color = PALETTE[h % PALETTE.length];
      var votes = 180 + (h % 8400);

      stations.push({
        id: stations.length + 1, key: key, name: name, freq: detectFreq(name), cat: cat,
        area: area, lang: lang, votes: votes, host: cat + '广播',
        letter: firstLetter(name), color: color, desc: area + ' · 网络直播',
        logo: e.logo, url: url, fmt: fmt, prog: []
      });
    });

    var catsPresent = CATS.slice(1).filter(function (c) {
      return stations.some(function (s) { return s.cat === c; });
    });
    var cats = ['全部'].concat(catsPresent);
    var areas = ['全部'].concat(areaOrder);

    var byHot = stations.slice().sort(function (a, b) { return b.votes - a.votes; });
    var bannerPicks = [];
    function pick(pred) {
      for (var i = 0; i < byHot.length; i++) {
        var s = byHot[i];
        if (bannerPicks.some(function (b) { return b.sid === s.id; })) continue;
        if (pred(s)) return s;
      }
      return null;
    }
    [function () { return true; },
      function (s) { return s.cat === '新闻'; },
      function (s) { return s.lang === '粤语' || s.cat === '音乐'; }
    ].forEach(function (pred) {
      var s = pick(pred);
      if (s) bannerPicks.push({
        tag: s.cat + ' · 直播', title: s.name, sub: s.area + ' · ' + s.lang,
        c: [s.color, s.color + '99'], icon: CAT_ICON[s.cat] || 'radio', sid: s.id
      });
    });

    var listeners = [], n = stations.length;
    LISTENER_TPL.forEach(function (t, i) {
      var s = n ? stations[Math.round(i * (n - 1) / (LISTENER_TPL.length - 1))] : null;
      listeners.push({
        id: i + 1, name: t[0], color: t[1], city: t[2], country: t[3], scope: t[4],
        x: t[5], y: t[6], sid: s ? s.id : null, prog: s ? s.cat + '时段' : '正在直播',
        time: t[7], online: t[8]
      });
    });

    return { CATS: cats, AREAS: areas, STATIONS: stations, BANNERS: bannerPicks, LISTENERS: listeners };
  }

  /* ---------- 取数策略（非阻塞）：内存 → 本地缓存 → 空；远程回来热更新 ----------
   * 1) 内存：本窗口/父窗口已有 RADIO_CATALOG 直接复用，零请求零等待。
   * 2) 本地缓存：远程每次成功后把目录写入 localStorage（sw_catalog_cache）；
   *    启动时同步读出，展示的是上次成功拉取的真实数据。
   * 3) 空：本地也没有就以空目录启动，等远程回来填充（不用静态文件兜底）。
   * 4) 远程热更新：异步 XHR（带超时）拉实时 m3u，成功后原地更新内存 + 写回本地缓存
   *    + 通知各页刷新；失败/超时静默保留现有数据。
   * 清缓存：只删本地 localStorage，不动内存 RADIO_CATALOG。
   * 关键：绝不对远程 URL 使用同步 XHR —— 网络卡住时主线程不会冻结。 */
  var CACHE_KEY = 'sw_catalog_cache';

  function emptyCatalog() {
    return { CATS: ['全部'], AREAS: ['全部'], STATIONS: [], BANNERS: [], LISTENERS: [], SOURCE: 'empty' };
  }

  /* 读本地缓存：同步、毫秒级；结构不完整或解析失败视为无缓存 */
  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      var c = obj && obj.catalog;
      if (!c || !c.STATIONS || !c.STATIONS.length || !c.CATS || !c.AREAS) return null;
      return c;
    } catch (e) { return null; }
  }

  /* 写本地缓存：远程每次成功后覆盖。localStorage 容量有限，超限则静默跳过，不影响使用。 */
  function writeCache(catalog) {
    try {
      var slim = {
        catalog: {
          CATS: catalog.CATS, AREAS: catalog.AREAS, STATIONS: catalog.STATIONS,
          BANNERS: catalog.BANNERS, LISTENERS: catalog.LISTENERS,
          FETCHED_AT: catalog.FETCHED_AT || Date.now(), SOURCE_URL: catalog.SOURCE_URL || M3U_URL
        },
        savedAt: Date.now()
      };
      localStorage.setItem(CACHE_KEY, JSON.stringify(slim));
    } catch (e) { console.warn('[remote-catalog] 目录缓存写入失败（容量超限），不影响使用', e); }
  }

  /* 原地更新目录，保持数组引用不变（data.js / 各 iframe 持有的引用自动生效） */
  function applyCatalog(catalog) {
    var C = w.RADIO_CATALOG;
    if (!C) { w.RADIO_CATALOG = catalog; return; }
    ['CATS', 'AREAS', 'STATIONS', 'BANNERS', 'LISTENERS'].forEach(function (k) {
      var target = C[k] || [];
      var incoming = catalog[k] || [];
      try { target.splice.apply(target, [0, target.length].concat(incoming)); }
      catch (e) { C[k] = incoming; }
    });
    C.SOURCE = 'live';
    C.FETCHED_AT = catalog.FETCHED_AT;
    C.SOURCE_URL = catalog.SOURCE_URL;
    // 远程成功后写回本地缓存：下次启动直接从本地读上次成功的真实数据
    writeCache(C);
  }

  /* 远程目录更新后：重算派生字段并通知各页面重绘（异常被隔离，不影响其它页） */
  function refreshAfterUpdate() {
    var D = w.RADIO_DATA, C = w.RADIO_CATALOG;
    if (D && C) {
      var hot = C.STATIONS.slice().sort(function (a, b) { return b.votes - a.votes; })
        .slice(0, 8).map(function (s) { return s.name; });
      D.HOT_WORDS = hot.length >= 5 ? hot : C.CATS.slice(1, 6);
    }
    try { if (w.RadioUI && typeof w.RadioUI.refreshPages === 'function') w.RadioUI.refreshPages(); } catch (e) {}
  }

  function fetchRemoteAsync() {
    var day = new Date().toISOString().slice(0, 10);
    var url = M3U_URL + (M3U_URL.indexOf('?') < 0 ? '?' : '&') + '_d=' + day;
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);            // 异步：绝不阻塞主线程
    xhr.timeout = 6000;
    try { xhr.setRequestHeader('Accept', 'text/plain'); } catch (e) {}
    xhr.onload = function () {
      if (xhr.status < 200 || xhr.status >= 300) return;
      try {
        var catalog = buildCatalog(xhr.responseText);
        if (!catalog.STATIONS.length) return;
        catalog.FETCHED_AT = Date.now();
        catalog.SOURCE_URL = M3U_URL;
        applyCatalog(catalog);
        w.RADIO_CATALOG_SOURCE = 'live';
        refreshAfterUpdate();
      } catch (e) { console.warn('[remote-catalog] 解析远程目录失败，保留本地基线', e); }
    };
    xhr.onerror = xhr.ontimeout = function () {
      console.info('[remote-catalog] 实时目录不可用，保留当前数据（内存/本地缓存），不影响使用');
    };
    try { xhr.send(null); } catch (e) {}
  }

  /* iframe：沿父窗口链向上找已加载的目录，直接复用同一对象，零额外请求。
     框架可能是多层 iframe（宿主 > tab 容器 > 业务页），故逐级向上。
     关键：即使父目录暂时为空（冷启动、远程未回）也要复用——这样顶层远程数据
     回来后原地 splice 更新数组，所有 iframe 通过共享引用自动同步，蒙版得以揭开。 */
  try {
    var p = w.parent, depth = 0;
    while (p && p !== w && depth++ < 5) {
      var pc = p.RADIO_CATALOG;
      if (pc && pc.STATIONS) {
        w.RADIO_CATALOG = pc;
        w.RADIO_CATALOG_SOURCE = pc.SOURCE || 'parent';
        return;
      }
      p = p.parent;
    }
  } catch (e) {}

  /* 主流程（非阻塞）：
     1) 内存：iframe 复用父目录成功（上面已 return），或本窗口已有目录 → 直接用。
     2) 本地缓存：读上次远程成功后写入的 sw_catalog_cache（真实数据）。
     3) 空：本地也没有 → 用空目录启动，等远程回来填充（不读静态文件）。
     4) 顶层窗口异步拉远程；成功则写本地缓存 + 替换内存 + 刷新各页，失败静默保留。
     任何一环异常都被 try 隔离，绝不会让整个应用卡住或白屏。 */
  if (w.__remoteCatalogBooted) return;
  w.__remoteCatalogBooted = true;

  function hasData(c) { return c && c.STATIONS && c.STATIONS.length; }

  /* ① 内存已有（如 iframe 复用父窗口）→ 直接用 */
  if (!hasData(w.RADIO_CATALOG)) {
    /* ② 本地缓存（上次远程成功的真实数据） */
    var cached = readCache();
    if (hasData(cached)) {
      w.RADIO_CATALOG = cached;
      w.RADIO_CATALOG_SOURCE = 'cache';
    } else {
      /* ③ 本地也没有 → 空目录，等远程回来填充（不用静态数据兜底） */
      w.RADIO_CATALOG = emptyCatalog();
      w.RADIO_CATALOG_SOURCE = 'empty';
    }
  }
  if (!w.RADIO_CATALOG_SOURCE) w.RADIO_CATALOG_SOURCE = 'memory';

  /* ④ 只有顶层窗口发起远程异步拉取：iframe 复用父目录对象，避免重复请求风暴 */
  var isTop = true;
  try { isTop = (w.top === w); } catch (e) {}
  if (isTop && !w.__remoteFetching) {
    w.__remoteFetching = true;
    fetchRemoteAsync();
  }

  w.RadioCatalog = { URL: M3U_URL, build: buildCatalog, parse: parseM3u, refresh: fetchRemoteAsync, stationKey: function (s) { return s ? (s.key || (String(s.name == null ? '' : s.name).replace(/\s+/g, ' ').trim() + '\u0000' + String(s.url == null ? '' : s.url).trim())) : ''; } };
})(window);
