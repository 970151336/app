/* ============================================================
 * 声波电台 · 数据层（组装）
 * 目录电台（名称/分类/地区/流地址/logo 等）由 remote-catalog.js 提供
 * （window.RADIO_CATALOG）；本文件只保留 UI 层静态 mock 与对外装配。
 * 不使用静态数据文件兜底：目录缺失时仅复用父窗口，否则留空等远程回来。
 * ============================================================ */
(function (w) {
  'use strict';

  /* 兜底：若本窗口没有目录（如 remote-catalog.js 加载失败），
     沿父窗口链复用（同域 iframe 可直接取对象）；父窗口也没有就留空，
     等远程目录回来后由 applyCatalog 原地填充。不读静态数据文件。 */
  function ensureCatalog() {
    if (w.RADIO_CATALOG && w.RADIO_CATALOG.STATIONS && w.RADIO_CATALOG.STATIONS.length) return;
    try {
      var p = w.parent, d = 0;
      while (p && p !== w && d++ < 5) {
        if (p.RADIO_CATALOG && p.RADIO_CATALOG.STATIONS && p.RADIO_CATALOG.STATIONS.length) {
          w.RADIO_CATALOG = p.RADIO_CATALOG;
          return;
        }
        p = p.parent;
      }
    } catch (e) {}
  }
  ensureCatalog();

  var CATALOG = w.RADIO_CATALOG || { CATS: ['全部'], AREAS: ['全部'], STATIONS: [], BANNERS: [], LISTENERS: [] };

  var STATIONS = CATALOG.STATIONS;
  var CATS = CATALOG.CATS;
  var AREAS = CATALOG.AREAS;
  var BANNERS = CATALOG.BANNERS;
  var LISTENERS = CATALOG.LISTENERS;

  /* 分类推荐语（按电台分类匹配，替代旧的按 id 写死的推荐理由） */
  var REASON_BY_CAT = {
    '新闻': '权威资讯 · 实时播报', '音乐': '好歌不间断陪伴', '交通': '出行路况随身听',
    '财经': '财富资讯一线解读', '戏曲': '梨园经典回味', '体育': '赛事现场速递',
    '故事': '睡前故事精选', '生活': '家常生活广播', '综合': '本地热门电台'
  };

  var QUALITIES = [{ k: '流畅 64k', d: '省流' }, { k: '标准 128k', d: '推荐' }, { k: '高清 320k', d: 'Wi-Fi' }];
  var TIMER_OPTS = [15, 30, 45, 60, 90, 0];
  var COMMENT_POOL = [
    ['阿哲', '#FF8A65', '正在听，主播声音很治愈！', '2小时前'],
    ['小满', '#4FC3F7', '节目单很实用，希望增加回听功能。', '5小时前'],
    ['Linda', '#BA68C8', 'Classic! Best radio ever.', '昨天'],
    ['老周', '#81C784', '深夜陪伴感拉满，失眠党福音。', '昨天']
  ];

  /* 热门搜索词：取热度靠前的电台名，兜底用分类名 */
  var HOT_WORDS = STATIONS.slice().sort(function (a, b) { return b.votes - a.votes; }).slice(0, 8).map(function (s) { return s.name; });
  if (HOT_WORDS.length < 5) HOT_WORDS = CATS.slice(1, 6);

  /* 风格化世界地图（抽象大陆轮廓，原型示意用） */
  var LAND_PATHS = [
    'M18,30 Q40,14 75,16 Q105,14 118,26 Q128,32 122,40 Q132,44 126,52 Q118,58 112,56 Q108,64 100,68 Q96,76 92,76 Q86,82 82,76 Q70,66 62,60 Q48,56 40,48 Q24,44 18,30 Z',
    'M128,12 Q140,8 148,12 Q150,18 144,22 Q134,22 128,12 Z',
    'M100,84 Q112,78 122,84 Q134,88 132,100 Q130,114 122,124 Q116,134 112,128 Q108,116 106,104 Q100,94 100,84 Z',
    'M168,40 Q176,30 190,28 Q204,26 212,32 Q216,38 210,42 Q202,46 196,44 Q188,50 182,48 Q172,48 168,40 Z',
    'M166,56 Q178,50 192,52 Q206,54 212,62 Q216,72 210,82 Q206,96 200,108 Q197,122 191,122 Q185,110 181,96 Q170,78 166,66 Z',
    'M212,30 Q240,16 270,18 Q300,16 322,24 Q338,30 334,40 Q326,48 316,46 Q312,56 304,60 Q296,68 288,64 Q282,74 276,70 Q268,80 264,84 Q260,78 262,72 Q254,66 246,62 Q236,58 228,52 Q218,46 212,30 Z',
    'M222,56 Q234,54 242,62 Q240,70 232,68 Q224,64 222,56 Z',
    'M280,84 Q292,82 300,88 Q296,94 286,92 Q280,90 280,84 Z',
    'M322,48 Q328,50 326,58 Q322,62 320,56 Q320,50 322,48 Z',
    'M310,112 Q322,106 334,110 Q342,116 338,124 Q330,130 320,128 Q312,122 310,112 Z'
  ];

  function byId(id) { return STATIONS.find(function (s) { return s.id === id; }) || null; }

  /* 稳定标识：与 store.js 的 stationKey 同公式，供目录对象尚未带 key 字段时兜底。
     收藏/历史按此标识持久化，不受每日 m3u 顺序变化影响。 */
  function stationKey(s) {
    if (!s) return '';
    var name = String(s.name == null ? '' : s.name).replace(/\s+/g, ' ').trim();
    var url = String(s.url == null ? '' : s.url).trim();
    return name + '\u0000' + url;
  }
  function byKey(key) {
    if (!key) return null;
    var f = (w.RadioStore && w.RadioStore.stationKey) || stationKey;
    return STATIONS.find(function (s) { return (s.key || f(s)) === key; }) || null;
  }

  w.RADIO_DATA = {
    CATS: CATS, AREAS: AREAS, STATIONS: STATIONS, BANNERS: BANNERS,
    HOT_WORDS: HOT_WORDS, QUALITIES: QUALITIES, TIMER_OPTS: TIMER_OPTS,
    COMMENT_POOL: COMMENT_POOL, REASON_BY_CAT: REASON_BY_CAT, LISTENERS: LISTENERS, LAND_PATHS: LAND_PATHS,
    byId: byId, byKey: byKey, stationKey: stationKey
  };
})(window);
