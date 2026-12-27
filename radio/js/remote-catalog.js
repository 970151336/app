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

  /* ---------- 固定置顶：TVB 无线新闻（香港 · 新闻，第一条） ----------
     上游每日 m3u 不含该台；TVB 官方直播页 https://news.tvb.com/tc/live/C 只有一个频道 C
     （无线新闻台），名称/图标/简介固定，直接按官方接口数据写死。
     真实 m3u8 带时效签名，不能写死在目录里：url 存官方直播页地址作为收藏/历史的稳定标识，
     起播时由 resolveTvbStream() 实时换取播放地址（签名约 30 天有效，建议配代理定时刷新）。 */
  var TVB_PAGE = 'https://news.tvb.com/tc/live/C';
  var TVB_STREAM_API = 'https://news.tvb.com/app/public/live/stream/C';
  /* 官方封面 OSS 带 Content-Disposition: attachment，<img> 无法渲染；改用新闻台官网 App 图标 */
  var TVB_COVER = 'https://news.tvb.com/apple-touch-icon.png';
  /* 官方接口实时签发的 m3u8 兜底地址（hdnea exp=1800935283，约至 2027-01-26）；
     配了 PROXY_BASE 或环境允许跨域时会优先实时向官方接口换取最新地址。 */
  var TVB_FALLBACK_STREAM = 'https://prd-vcache.edge-global.akamai.tvb.com/__cl/slocalr2526/__c/ott_C_h264/__op/bks/__f/index.m3u8?hdnea=ip=0.0.0.0~st=1798343283~exp=1800935283~acl=/__cl/slocalr2526/__c/ott_C_h264/__op/bks/__f/*~hmac=ba2f4a691d345d4bcac384cdb2e9d696b47c95f03b3cf26d8b788c2da9d8d744&p=1792';

  /* 上游若也曾收录同名「无线新闻/無綫新聞台」，以本固定台为准，避免列表里出现两个重复台 */
  function isPinnedTvbName(name) {
    return /^(无线新闻|無綫新聞|无线新闻台|無綫新聞台|tvb新闻|tvb新聞)$/i.test(String(name || '').replace(/\s+/g, ' ').trim());
  }

  function makeTvbStation() {
    return {
      id: 1, key: '无线新闻\u0000' + TVB_PAGE,
      name: '无线新闻', freq: '在线直播', cat: '新闻', area: '香港', lang: '粤语',
      votes: 9999, host: '新闻广播', letter: '无',
      color: '#E53935', desc: '中国香港 · 无线新闻台直播',
      logo: TVB_COVER,
      url: TVB_PAGE, fmt: 'm3u8',
      liveSource: 'tvb', streamUrl: TVB_FALLBACK_STREAM,
      prog: []
    };
  }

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
  /* 电台库地区固定顺序：热门省份/地区靠前，未列入的地区按原相对顺序排到末尾 */
  var AREA_ORDER = [
    '全部', '全国', '广东', '香港', '台湾', '澳门', '网络',
    '北京', '上海', '重庆', '天津', '江苏', '浙江', '山东', '四川',
    '河南', '湖北', '福建', '湖南', '河北', '辽宁', '陕西', '安徽',
    '广西', '云南', '江西', '山西', '贵州', '吉林', '新疆', '黑龙江',
    '内蒙古', '甘肃', '海南', '宁夏', '青海', '西藏'
  ];
  function applyAreaOrder(arr) {
    if (!arr || !arr.length) return arr;
    var rank = {};
    AREA_ORDER.forEach(function (a, i) { rank[a] = i; });
    var known = [], other = [];
    arr.forEach(function (a) {
      if (Object.prototype.hasOwnProperty.call(rank, a)) known.push(a);
      else other.push(a);
    });
    known.sort(function (a, b) { return rank[a] - rank[b]; });
    var sorted = known.concat(other);
    arr.splice.apply(arr, [0, arr.length].concat(sorted));   // 原地更新，保持 D.AREAS 引用不变
    return arr;
  }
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
    /* 固定台置顶：香港分类下第一条，标签为「新闻」；其余台按原顺序排在后面 */
    var tvb = makeTvbStation();
    var stations = [tvb], seen = {}, areaOrder = ['香港'];
    seen[tvb.key] = 1;
    entries.forEach(function (e) {
      var name = e.name.replace(/\s+/g, ' ').trim();
      var url = String(e.url || '').trim();
      if (!name || !url || isPinnedTvbName(name)) return;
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
    var areas = applyAreaOrder(['全部'].concat(areaOrder));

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

  /* 旧缓存补固定台：之前缓存的目录没有无线新闻，补到香港分类第一条并重排 id */
  function ensurePinned(c) {
    if (!c || !c.STATIONS) return c;
    var pinned = c.STATIONS.filter(function (s) { return s && s.liveSource === 'tvb'; })[0];
    var has = !!pinned;
    if (pinned && pinned.logo !== TVB_COVER) pinned.logo = TVB_COVER;  // 旧缓存修复失效台标
    /* 去掉旧缓存里上游残留的同名无线新闻，只保留固定台 */
    var dedup = c.STATIONS.filter(function (s) {
      return !(s && s.liveSource !== 'tvb' && isPinnedTvbName(s.name));
    });
    var changed = false;
    if (dedup.length !== c.STATIONS.length) {
      c.STATIONS.splice.apply(c.STATIONS, [0, c.STATIONS.length].concat(dedup));
      changed = true;
    }
    if (!has) {
      c.STATIONS.unshift(makeTvbStation());
      changed = true;
    }
    if (changed) {
      for (var i = 0; i < c.STATIONS.length; i++) c.STATIONS[i].id = i + 1;
    }
    if (c.AREAS) applyAreaOrder(c.AREAS);
    if (c.CATS && c.CATS.indexOf('新闻') < 0) c.CATS.splice(1, 0, '新闻');
    return c;
  }

  /* 读本地缓存：同步、毫秒级；结构不完整或解析失败视为无缓存 */
  function readCache() {
    try {
      var raw = localStorage.getItem(CACHE_KEY);
      if (!raw) return null;
      var obj = JSON.parse(raw);
      var c = obj && obj.catalog;
      if (!c || !c.STATIONS || !c.STATIONS.length || !c.CATS || !c.AREAS) return null;
      return ensurePinned(c);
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

  /* ---------- TVB 直播地址实时解析 ----------
     官方 POST /app/public/live/stream/C 返回带时效签名的 m3u8，但该接口未开放 CORS：
     - 配了 Cloudflare Worker（RADIO_CONFIG.PROXY_BASE）时走服务端 /tvb/stream 实时换取；
     - 否则前端直尝试官方接口（原生 WebView / 未来开放 CORS 时生效）；
     - 不可达时回退内置的近期有效签名地址，保证 iOS 原生 HLS 立即可播。 */
  var tvbCache = { url: '', expireAt: 0, lastTry: 0, pending: null };
  function syncTvbStream(url) {
    var C = w.RADIO_CATALOG, list = C && C.STATIONS;
    if (!list || !url) return;
    for (var i = 0; i < list.length; i++) {
      if (list[i] && list[i].liveSource === 'tvb') { list[i].streamUrl = url; return; }
    }
  }
  function fetchTvbOnce(url, timeout) {
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.timeout = timeout || 8000;
      try { xhr.setRequestHeader('Accept', 'application/json'); } catch (e) {}
      xhr.onload = function () {
        if (xhr.status < 200 || xhr.status >= 300) { reject(new Error('HTTP ' + xhr.status)); return; }
        try {
          var j = JSON.parse(xhr.responseText), d = j && j.data;
          var u = d && (d.stream_url || d.url);
          if (!u) { reject(new Error('no stream_url')); return; }
          var exp = Number(d.expire_time) || 0;
          resolve({ url: u, expireAt: exp ? exp * 1000 : Date.now() + 30 * 60 * 1000 });
        } catch (e) { reject(e); }
      };
      xhr.onerror = xhr.ontimeout = function () { reject(new Error('network')); };
      try { xhr.send(null); } catch (e) { reject(e); }
    });
  }
  function resolveTvbStream(force) {
    var now = Date.now();
    if (!force && tvbCache.url && now < tvbCache.expireAt - 60000) return Promise.resolve(tvbCache.url);
    if (w.RADIO_CONFIG && w.RADIO_CONFIG.TVB_STREAM_URL) {
      tvbCache.url = w.RADIO_CONFIG.TVB_STREAM_URL;
      tvbCache.expireAt = now + 30 * 60 * 1000;
      return Promise.resolve(tvbCache.url);
    }
    /* 实时接口不可达后 5 分钟内冷却，避免每次切台都白等一次跨域失败 */
    if (!force && tvbCache.lastTry && now - tvbCache.lastTry < 5 * 60 * 1000) {
      return Promise.resolve(tvbCache.url || TVB_FALLBACK_STREAM);
    }
    if (tvbCache.pending) return tvbCache.pending;
    tvbCache.lastTry = now;
    var base = ((w.RADIO_CONFIG && w.RADIO_CONFIG.PROXY_BASE) || '').replace(/\/$/, '');
    var urls = base ? [base + '/tvb/stream', TVB_STREAM_API] : [TVB_STREAM_API];
    var i = 0;
    function next() {
      if (i >= urls.length) {
        return TVB_FALLBACK_STREAM
          ? Promise.resolve(TVB_FALLBACK_STREAM)
          : Promise.reject(new Error('TVB stream unavailable'));
      }
      var u = urls[i++];
      /* 浏览器直连官方接口未开放 CORS，必败；用 1.5 秒短超时快速回退签名地址，
         避免耗光 Safari 的短暂用户激活窗口导致起播被自动播放策略拦截。 */
      var tmo = (base && u.indexOf(base) === 0) ? 8000 : 1500;
      return fetchTvbOnce(u, tmo).then(function (r) {
        tvbCache.url = r.url; tvbCache.expireAt = r.expireAt;
        syncTvbStream(r.url);
        return r.url;
      }, next);
    }
    tvbCache.pending = next().then(function (url) { tvbCache.pending = null; return url; },
                                    function (e) { tvbCache.pending = null; throw e; });
    return tvbCache.pending;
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

  w.RadioCatalog = {
    URL: M3U_URL, build: buildCatalog, parse: parseM3u, refresh: fetchRemoteAsync,
    resolveTvbStream: resolveTvbStream, syncTvbStream: syncTvbStream, TVB_PAGE: TVB_PAGE,
    stationKey: function (s) { return s ? (s.key || (String(s.name == null ? '' : s.name).replace(/\s+/g, ' ').trim() + '\u0000' + String(s.url == null ? '' : s.url).trim())) : ''; }
  };
})(window);
