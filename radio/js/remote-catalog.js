/* ============================================================
 * 声波电台 · 实时目录（运行时拉取远程 m3u，替代本地静态数据）
 * ------------------------------------------------------------
 * 数据源：gh-proxy 转发的 liveradio.m3u（上游每日测活生成）。
 * 每次页面运行都会重新拉取，URL 带时间戳穿透 CDN 缓存；不使用 localStorage 缓存。
 * 解析逻辑与 tools/parse_m3u.py 等价，输出同样的 window.RADIO_CATALOG 结构，
 * 因此 data.js / app.js / 各业务页无需改动字段契约。
 *
 * iframe 场景：业务页在独立 iframe 中，父窗口会先于 iframe 完成目录加载，
 * 这里直接复用 window.parent.RADIO_CATALOG，避免重复请求。
 * 网络失败兜底：同步读取本地 js/stations-data.js 并执行（仅失败时使用）。
 * 注意：同步 XHR 仅用于本脚本，需经 HTTP 服务访问（file:// 不接受跨域 XHR）。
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
      var url = e.url;
      if (!name || !url) return;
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
        id: stations.length + 1, name: name, freq: detectFreq(name), cat: cat,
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

  function fetchText(url) {
    var xhr = new XMLHttpRequest();
    xhr.open('GET', url, false);
    xhr.setRequestHeader('Accept', 'text/plain');
    xhr.send(null);
    if (xhr.status >= 200 && xhr.status < 300) return xhr.responseText;
    throw new Error('HTTP ' + xhr.status);
  }

  function fallbackLocal() {
    var src = (w.document.currentScript && w.document.currentScript.src) || '';
    var base = src.replace(/remote-catalog\.js.*$/, '') || 'js/';
    var text = fetchText(base + 'stations-data.js');
    (0, w.eval)(text);
  }

  /* iframe：沿父窗口链向上找已加载的实时目录，直接复用，零额外请求。
     框架可能是多层 iframe（宿主 > tab 容器 > 业务页），故逐级向上。 */
  try {
    var p = w.parent, depth = 0;
    while (p && p !== w && depth++ < 5) {
      var pc = p.RADIO_CATALOG;
      if (pc && pc.STATIONS && pc.STATIONS.length) {
        w.RADIO_CATALOG = pc;
        w.RADIO_CATALOG_SOURCE = pc.SOURCE || 'parent';
        return;
      }
      p = p.parent;
    }
  } catch (e) {}

  /* 主流程：实时拉取 + 解析。
     同一次页面会话只拉一次：脚本级标记，避免父窗口与多 iframe 重复执行时各自请求。 */
  if (w.__remoteCatalogLoading) return;
  w.__remoteCatalogLoading = true;
  try {
    // 时间戳精确到"日"：保证拿到当日最新目录，同时让同一天的刷新可命中 CDN 缓存，
    // 避免每次刷新生成新 URL 造成请求风暴（不落地任何本地缓存数据）。
    var day = new Date().toISOString().slice(0, 10);
    var url = M3U_URL + (M3U_URL.indexOf('?') < 0 ? '?' : '&') + '_d=' + day;
    var catalog = buildCatalog(fetchText(url));
    if (!catalog.STATIONS.length) throw new Error('空目录');
    catalog.SOURCE = 'live';
    catalog.FETCHED_AT = Date.now();
    catalog.SOURCE_URL = M3U_URL;
    w.RADIO_CATALOG = catalog;
    w.RADIO_CATALOG_SOURCE = 'live';
  } catch (err) {
    console.error('[remote-catalog] 实时拉取失败，回退本地目录：', err);
    try { fallbackLocal(); } catch (e2) { console.error('[remote-catalog] 本地兜底也失败：', e2); }
    w.RADIO_CATALOG_SOURCE = 'fallback';
  }

  w.RadioCatalog = { URL: M3U_URL, build: buildCatalog, parse: parseM3u };
})(window);
