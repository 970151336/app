/* ============================================================
 * 声波电台 · 外壳控制器（shell）
 * 职责：持久迷你播放条、全屏播放器、全局弹层（定时/音质/分享/评论/听友/确认）、
 *       全局 Toast、播放核心与状态持久化。
 * 说明：路由注册（TABS / THEME / MpTabRouter.init）与闪屏淡出放在入口 index.html；
 *       本文件只负责外壳 UI 与其交互，业务页通过 window.RadioUI 桥接调用。
 * ============================================================ */
(function (w) {
  'use strict';

  /* 外壳自身依赖：数据层 / 状态层，按序动态注入（入口只引框架库与本控制器）
   * 加固：单个依赖加载失败/超时都不再让整条链 reject 进而使 RadioUI 缺失。
   * 每个依赖失败时调用对应兜底，保证后续依赖与 defineApp() 一定执行。 */
  var DEPS = [
    { src: 'js/remote-catalog.js?v=20261227i', fallback: fallbackCatalog },
    { src: 'js/data.js?v=20261227a', fallback: fallbackData },
    { src: 'js/store.js?v=20261227a', fallback: fallbackStore }
  ];

  /* 依赖失败时的最小兜底：造出结构完整、可运行的最小数据/状态层，
     保证外壳与业务页的函数调用不会因 undefined 抛错而中断。 */
  function fallbackCatalog() {
    if (w.RADIO_CATALOG && w.RADIO_CATALOG.STATIONS && w.RADIO_CATALOG.STATIONS.length) return;
    // remote-catalog.js 整体加载失败时，读上次远程成功写入的本地缓存；
    // 本地也没有就用空目录，不用静态数据文件兜底。
    try {
      var raw = localStorage.getItem('sw_catalog_cache');
      if (raw) {
        var obj = JSON.parse(raw), c = obj && obj.catalog;
        if (c && c.STATIONS && c.STATIONS.length) {
          w.RADIO_CATALOG = c;
          w.RADIO_CATALOG_SOURCE = 'cache';
          return;
        }
      }
    } catch (e) {}
    w.RADIO_CATALOG = {
      CATS: ['全部'], AREAS: ['全部'], STATIONS: [], BANNERS: [], LISTENERS: [], SOURCE: 'empty'
    };
  }
  function fallbackData() {
    fallbackCatalog();
    if (w.RADIO_DATA) return;
    var C = w.RADIO_CATALOG;
    w.RADIO_DATA = {
      CATS: C.CATS, AREAS: C.AREAS, STATIONS: C.STATIONS, BANNERS: C.BANNERS, LISTENERS: C.LISTENERS,
      HOT_WORDS: [], QUALITIES: [{ k: '标准 128k', d: '推荐' }], TIMER_OPTS: [15, 30, 45, 60, 90, 0],
      COMMENT_POOL: [], REASON_BY_CAT: {}, LAND_PATHS: [],
      byId: function (id) { return C.STATIONS.find(function (s) { return s.id === id; }) || null; },
      stationKey: function (s) { return s ? (s.key || (String(s.name || '').replace(/\s+/g, ' ').trim() + '\u0000' + String(s.url || '').trim())) : ''; },
      byKey: function (key) { return key ? (C.STATIONS.find(function (s) { return (s.key || w.RADIO_DATA.stationKey(s)) === key; }) || null) : null; }
    };
  }
  function fallbackStore() {
    fallbackData();
    if (w.RadioStore) return;
    var st = {
      current: null, playing: false, loading: false, error: false, sec: 0,
      favs: new Set(), hist: [], searchHist: [], comments: {}, minutes: 0, dark: true,
      quality: '标准 128k', volume: 70, timerMin: 0, timerLeft: 0
    };
    function noop() {}
    w.RadioStore = {
      state: st, KEYS: {}, save: noop, sync: function () { return st; },
      stationKey: function (s) { return s ? (s.key || (String(s.name || '').replace(/\s+/g, ' ').trim() + '\u0000' + String(s.url || '').trim())) : ''; },
      addMinute: function () { return ++st.minutes; }, todayStr: function () { return ''; },
      pushSearch: noop, clearSearchHist: noop,
      esc: function (s) { return String(s == null ? '' : s); }, param: function () { return null; },
      fmtVotes: function (n) { return String(n); }, fmt: function (s) { return '00:00'; },
      onlineOf: function () { return 0; }, grad: function (c) { return 'linear-gradient(135deg,' + c + ',' + c + '99)'; },
      logoUrl: function (u) { return u || ''; }, nowLabel: function () { return '刚刚'; },
      toggleFav: function () { return false; }, hasFav: function () { return false; }, pushHistory: noop
    };
  }

  /* 带超时的脚本加载：失败/超时不 reject，resolve 时携带 ok 标记，由调用方决定是否兜底 */
  function loadScript(src, timeout) {
    return new Promise(function (resolve) {
      var s = document.createElement('script');
      var done = false, timer = null;
      function finish(ok) {
        if (done) return;
        done = true;
        if (timer) clearTimeout(timer);
        s.onload = s.onerror = null;
        resolve(ok);
      }
      s.src = src; s.async = false;
      s.onload = function () { finish(true); };
      s.onerror = function () { finish(false); };
      timer = setTimeout(function () {
        try { s.parentNode && s.parentNode.removeChild(s); } catch (e) {}
        finish(false);
      }, timeout || 8000);
      document.head.appendChild(s);
    });
  }

  function defineApp() {
    var D = w.RADIO_DATA, S = w.RadioStore, state = S.state;
    var $ = function (id) { return document.getElementById(id); };

    /* 流媒体地址改写：HTTPS 页面不能内嵌明文 http 流（混合内容拦截）。
       配了 PROXY_BASE 时，仅把 http 流改写到 HTTPS 反代；https 流保持直连；
       PROXY_BASE 留空则原样直连。代理地址只取全局配置 RADIO_CONFIG.PROXY_BASE 一处。 */
    function proxyUrl(u) {
      if (!u) return u;
      if (u.indexOf('/__tvb__/') >= 0) return u;     // TVB 同源 SW 代理，不再二次转发
      var base = (w.RADIO_CONFIG && w.RADIO_CONFIG.PROXY_BASE) || '';
      if (!base) return u;
      if (/^https:\/\//i.test(u)) return u;          // https 直连，不走代理
      if (!/^http:\/\//i.test(u)) return u;          // 非 http(s)（相对地址等）原样返回
      try {
        var sep = base.indexOf('?') >= 0 ? '&' : '?';
        return base + sep + 'u=' + encodeURIComponent(u);
      } catch (e) { return u; }
    }

    /* TVB 同源 HLS 代理：Safari 会拦第三方 Cookie，Akamai 子清单/分片直接拉会 403。
       SW 已接管同源的 __tvb__/ 路径，把清单、分片、密钥都从服务端带上签名取回，
       浏览器侧只看到同源请求，因此不需要部署额外反代服务器。 */
    function tvbProxyUrl(liveUrl) {
      try {
        var root = w.location.href.replace(/[^/]*$/, '') + '__tvb__/master.m3u8';
        return liveUrl ? root + '?m=' + encodeURIComponent(liveUrl) : root;
      } catch (e) { return liveUrl; }
    }
    /* 确认当前接管的 SW 已具备 __tvb__ 同源代理能力（旧版 SW 会直接把请求丢给源站得 404）。
       用 MessageChannel 做一次握手，超时或旧版 SW 返回无应答则继续等待更新，最后才回退直连。 */
    function swCapable(ctrl) {
      return new Promise(function (resolve) {
        if (!ctrl || !ctrl.postMessage || !w.MessageChannel) return resolve(false);
        var mc, timer;
        try {
          mc = new w.MessageChannel();
          timer = setTimeout(function () { resolve(false); try { mc.port1.close(); } catch (e) {} }, 500);
          mc.port1.onmessage = function (ev) {
            clearTimeout(timer);
            resolve(!!(ev.data && ev.data.tvbProxy));
            try { mc.port1.close(); } catch (e) {}
          };
          ctrl.postMessage({ type: 'TVB_PING' }, [mc.port2]);
        } catch (e) { resolve(false); }
      });
    }
    /* 首次打开页面时 SW 可能还在激活或仍是旧版本，等它更新并接管后再决定是否走同源代理 */
    function swController() {
      var ns = w.navigator && w.navigator.serviceWorker;
      if (!ns) return Promise.resolve(null);
      return (ns.ready || Promise.resolve(null)).then(function (reg) {
        try { if (reg && reg.update) reg.update(); } catch (e) {}
        var tries = 0;
        function check() {
          var c = ns.controller;
          if (c) {
            return swCapable(c).then(function (ok) {
              return ok ? c : retry();
            });
          }
          return retry();
        }
        function retry() {
          if (++tries >= 5) return Promise.resolve(null);  // 最多约 2 秒
          return new Promise(function (r) { setTimeout(r, 400); }).then(check);
        }
        return check();
      }).catch(function () { return null; });
    }

    /* ---------------- 真实音频播放 ----------------
     * mp3/aac：<audio> 直连。
     * m3u8(HLS)：优先用「原生 HLS」——系统解码器直接读流，不经 XHR，
     *            因此不受 CORS 限制（Safari/iOS/微信内置可播 qtfm 这类无 CORS 源）。
     *            原生失败/不支持时降级 hls.js（Chrome/安卓靠它，但受源站 CORS 限制）。
     *            注意 canPlayType('...mpegurl') 在 Chrome 会误报 "maybe"，不可作唯一依据，
     *            必须以实际负载的 error 事件为准确认失败后再降级。
     * 自动播放策略：一律先静音起播，成功后用户可在播放器点音量键取消静音。 */
    var audio = new Audio();
    audio.preload = 'none';
    audio.volume = (state.volume || 70) / 100;
    var hls = null;
    var streamKind = null;      // 'native' | 'hls' | 'direct'，标记当前负载方式
    var loadSeq = 0;            // 递增序号：切台时让旧负载的异步回调失效
    var nativeTimer = null;     // 原生 HLS 负载检测超时
    var currentLiveUrl = '';    // TVB 当前实时签名地址（原生降级 hls.js 时复用）
    var pausedByUser = false;   // 用户主动暂停：暂停期间的 stalled/waiting 不算缓冲

    /* ---------------- 系统媒体控制（锁屏 / 控制中心 / 耳机按键） ----------------
     * Safari / iOS 锁屏「正在播放」卡片读的是 MediaSession：
     *   title   = 当前播放的电台名称（第一行大字）
     *   artist  = 应用名称「声波电台」（第二行）
     *   album   = 类型 · 地区（第三行）
     *   artwork = 电台台标，缺失时用应用图标兜底
     * 不设置时锁屏第一行只会显示网页/应用名，看不到正在播哪个台。 */
    var APP_NAME = '声波电台';
    function mediaAbs(u) { try { return new URL(u, w.location.href).href; } catch (e) { return u; } }
    function mediaSession() {
      try { return (w.navigator && 'mediaSession' in w.navigator) ? w.navigator.mediaSession : null; } catch (e) { return null; }
    }
    function setMediaState(st) {
      var ms = mediaSession();
      if (!ms) return;
      try { ms.playbackState = st; } catch (e) {}
    }
    function updateMediaSession(s) {
      var ms = mediaSession();
      if (!ms || !s || typeof w.MediaMetadata !== 'function') return;
      try {
        var art = [];
        if (s.logo) art.push({ src: mediaAbs(S.logoUrl(s.logo)) });
        art.push({ src: mediaAbs('static/icons/icon-512.png'), sizes: '512x512', type: 'image/png' });
        ms.metadata = new w.MediaMetadata({
          title: APP_NAME,
          artist: s.name,
          album: s.host + ' · ' + s.area,
          artwork: art
        });
      } catch (e) {}
    }
    function bindMediaSession() {
      var ms = mediaSession();
      if (!ms || typeof ms.setActionHandler !== 'function') return;
      var set = function (action, fn) { try { ms.setActionHandler(action, fn); } catch (e) {} };
      set('play', function () { if (!state.playing) togglePlay(); });
      set('pause', function () { if (state.playing) togglePlay(); });
      set('stop', function () { if (state.playing) togglePlay(); });
      /* 锁屏/控制中心的上一台、下一台：随机换台（与页面内按钮的顺序切台不同）。
         连点或重复命中同一个台时最多重抽一次，尽量保证真的换了台。 */
      set('previoustrack', randomStation);
      set('nexttrack', randomStation);
      /* iOS Safari 关键：锁屏面板只要存在 seek 动作，就会显示「快退/快进 10 秒」
         并把上一台/下一台按钮挤掉；而且即使我们没主动注册，系统也会给它默认控件。
         显式传 null 注销这些动作，才能把位置让给上下台按钮。
         直播本来也不能拖动进度，注销 seek 对使用没有损失。 */
      set('seekbackward', null);
      set('seekforward', null);
      set('seekto', null);
    }
    bindMediaSession();

    function detachHls() {
      if (hls) { try { hls.stopLoad(); } catch (e) {} try { hls.destroy(); } catch (e) {} hls = null; }
    }
    function clearNativeTimer() { if (nativeTimer) { clearTimeout(nativeTimer); nativeTimer = null; } }
    function onPlayFail() { /* 交由 error/waiting 兜底 */ }
    /* 优先带声音起播。Safari/iOS 若拦截有声音的自动播放，再回退静音起播，
       用户可在播放器点音量键开启声音。若一开始就静音，用户会误以为"没在播"。 */
    function playAudio(seq) {
      var p = null;
      try { p = audio.play(); } catch (e) {}
      if (p && typeof p.catch === 'function') {
        p.catch(function (e) {
          /* 过期切台的 play() 被中止会产生 AbortError；这类拒绝必须忽略，
             否则会把已经切到的新台误设为静音/错误（快速连点时的竞态）。 */
          if (seq != null && seq !== loadSeq) return;
          if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError') && !audio.muted) {
            audio.muted = true; syncMuteUI();
            var p2 = null;
            try { p2 = audio.play(); } catch (e2) {}
            if (p2 && typeof p2.then === 'function') {
              p2.then(function () {
                if (seq != null && seq !== loadSeq) return;
                /* Mac Safari 18+ 的自动播放策略：无用户激活时静音播放可以正常推进，
                   但随后用 JS 把 muted 改回 false 会立即触发系统暂停（进度冻结、无声）。
                   因此静音兜底起播后保持静音，显示「已静音播放 · 点击开启声音」，
                   让用户点一下音量键（真实手势）解除静音；iPhone PWA / 有用户激活时
                   前面的有声 play() 会直接成功，不会走到这里。 */
                syncMuteUI();
                toast('已静音播放 · 点击音量键开启声音');
              }).catch(onPlayFail);
            }
          }
        });
      }
    }
    function onStreamError(seq) {
      if (seq != null && seq !== loadSeq) return;   // 旧负载的错误不污染当前台
      clearNativeTimer();
      state.loading = false; state.error = true; state.playing = false;
      setMediaState('none');
      stopProg(); updatePlayUI(); refreshPages();
    }

    /* 起播失败兜底：hls.js 的 ERROR 里调用；原生失败则转 hls.js */
    function playNative(s, seq, liveUrl) {
      streamKind = 'native';
      clearNativeTimer();
      audio.src = proxyUrl(liveUrl || s.url);
      audio.muted = false; syncMuteUI();  // 优先有声起播，被自动播放策略拦截时由 playAudio 回退静音
      playAudio(seq);
      // canPlayType 为 "maybe" 但实际不支持时，会静默失败（readyState 0 / MEDIA_ERR_SRC_NOT_SUPPORTED）。
      // 给一个探测窗口：超时仍未 playing 则降级 hls.js。
      nativeTimer = setTimeout(function () {
        if (seq !== loadSeq || streamKind !== 'native') return;
        if (!state.playing) {
          var target = liveUrl || currentLiveUrl;
          var proxied = !!(target && target.indexOf('/__tvb__/') >= 0);
          playHls(s, seq, target
            ? { url: target, withCredentials: s.liveSource === 'tvb' && !proxied }
            : undefined);
        }
      }, 4000);
    }
    function playHls(s, seq, opts) {
      if (!(w.Hls && w.Hls.isSupported())) {
        if (seq === loadSeq) {
          state.loading = false; state.error = true; updatePlayUI();
          toast('当前浏览器不支持该直播格式');
        }
        return;
      }
      clearNativeTimer();
      detachHls();
      audio.pause();
      audio.removeAttribute('src'); audio.load();
      streamKind = 'hls';
      /* TVB 的 Akamai 清单/分片靠 Set-Cookie(hdntl) 鉴权，hls.js 需带凭据请求 */
      hls = new w.Hls(opts && opts.withCredentials
        ? { xhrSetup: function (xhr) { try { xhr.withCredentials = true; } catch (e) {} } }
        : undefined);
      hls.attachMedia(audio);
      hls.loadSource(proxyUrl((opts && opts.url) || s.url));
      hls.on(w.Hls.Events.MANIFEST_PARSED, function () {
        if (seq !== loadSeq) return;
        audio.muted = false; syncMuteUI();
        playAudio(seq);
      });
      hls.on(w.Hls.Events.ERROR, function (ev, data) {
        if (seq !== loadSeq || !data || !data.fatal) return;
        onStreamError(seq);
      });
    }

    function bindAudioEvents() {
      audio.addEventListener('playing', function () {
        clearNativeTimer();
        state.playing = true; state.loading = false; state.error = false;
        var cur = D.byId(state.current);
        if (cur) {
          updateMediaSession(cur);   // 兜底：恢复播放/热更新后补齐锁屏元数据
          /* iOS Safari 的坑：页面刚加载（audio 尚未成为 Now Playing）时注册的
             previoustrack/nexttrack 处理器常被系统忽略，锁屏只显示播放/暂停。
             音频真正 playing 后再注册一次，上一台/下一台按钮才会出现。
             重复注册是幂等的，不会叠加处理器。 */
          bindMediaSession();
        }
        setMediaState('playing');
        updatePlayUI(); startProg(); refreshPages();
      });
      // 直播流会周期性触发 waiting/stalled（拉下一个分片的间隙），属正常现象。
      // 只有「起播前且非用户暂停」才进入缓冲态；播放中或用户主动暂停时忽略，
      // 避免 UI 永远卡在"缓冲中"，也避免暂停后 loading 卡住导致无法恢复播放。
      audio.addEventListener('canplay', function () { if (!state.playing && !pausedByUser) { state.loading = false; updatePlayUI(); } });
      audio.addEventListener('waiting', function () { if (!state.playing && !pausedByUser) { state.loading = true; updatePlayUI(); } });
      audio.addEventListener('stalled', function () { if (!state.playing && !pausedByUser) { state.loading = true; updatePlayUI(); } });
      audio.addEventListener('pause', function () {
        /* Mac Safari 无用户激活时会先允许有声 play() 启动一瞬、随后自动暂停，
           或在解除静音时暂停。此时切静音重试，保证直播持续推进并提示点击开声；
           若重试仍失败再修正 UI，避免界面显示"播放中"却无声。 */
        setTimeout(function () {
          if (pausedByUser || !state.playing || !audio.paused) return;
          if (!audio.muted) {
            audio.muted = true; syncMuteUI();
            playAudio(loadSeq);
            setTimeout(function () {
              if (pausedByUser || !state.playing || !audio.paused) return;
              state.playing = false; state.loading = false;
              stopProg(); updatePlayUI(); refreshPages();
            }, 600);
            return;
          }
          state.playing = false; state.loading = false;
          stopProg(); updatePlayUI(); refreshPages();
        }, 0);
      });
      audio.addEventListener('error', function () {
        // 同一个 audio 元素被多次切流，error 可能是上一条流迟到的事件。
        // 用 seq 比对丢弃过期错误，避免把刚切到的新台误判为失败。
        var errSeq = loadSeq;
        if (streamKind === 'native') {
          // 原生负载失败（含 error code 4 = 不支持）：立即降级 hls.js
          var s = D.byId(state.current);
          if (s && s.fmt === 'm3u8') {
            var target = (s.liveSource === 'tvb' && currentLiveUrl) ? currentLiveUrl : undefined;
            playHls(s, errSeq, target ? { url: target, withCredentials: false } : undefined);
            return;
          }
        }
        onStreamError(errSeq);
      });
    }
    function startStream(s) {
      detachHls();
      clearNativeTimer();
      /* 切台不调用 audio.load()：load() 会强制丢弃缓冲、中止上一次 play()，
         在 iOS 上极易触发 AbortError 并让 playAudio 走静音回退，
         表现为"进度条在走却没声音"；快速连点时还会造成多次中止叠加、疑似闪退。
         直接给 audio.src 赋新值即可隐式中止旧加载并开始新加载。 */
      audio.pause();
      var seq = ++loadSeq;
      currentLiveUrl = '';
      pausedByUser = false;
      state.loading = true; state.error = false; state.playing = false;
      updatePlayUI();

      if (!s.url) { state.loading = false; state.playing = true; updatePlayUI(); return; }

      /* TVB 无线新闻：起播前实时换取带签名的 m3u8（官方接口需服务端代理中转 CORS），
         用序号隔离防止快速切台时旧请求覆盖新台。 */
      if (s.liveSource === 'tvb' && w.RadioCatalog && w.RadioCatalog.resolveTvbStream) {
        w.RadioCatalog.resolveTvbStream(false).then(function (liveUrl) {
          return swController().then(function (ctrl) { return { url: liveUrl, ctrl: ctrl }; });
        }).then(function (r) {
          if (seq !== loadSeq) return;
          var liveUrl = r.url, ctrl = r.ctrl;
          if (w.RadioCatalog.syncTvbStream) w.RadioCatalog.syncTvbStream(liveUrl);
          var playUrl = liveUrl;
          if (ctrl) {
            try { ctrl.postMessage({ type: 'TVB_TOKEN', url: liveUrl }); } catch (e) {}
            playUrl = tvbProxyUrl(liveUrl);
          }
          currentLiveUrl = playUrl;
          var nativeHls = audio.canPlayType('application/vnd.apple.mpegurl') || audio.canPlayType('application/x-mpegurl');
          if (nativeHls) playNative(s, seq, playUrl);
          else playHls(s, seq, { url: playUrl, withCredentials: !ctrl });
        }).catch(function () {
          if (seq !== loadSeq) return;
          state.loading = false; state.error = true; state.playing = false;
          updatePlayUI(); refreshPages();
          toast('无线新闻直播地址获取失败，请稍后重试');
        });
        return;
      }

      if (s.fmt === 'm3u8') {
        var nativeHls = audio.canPlayType('application/vnd.apple.mpegurl') || audio.canPlayType('application/x-mpegurl');
        // 原生优先：WebKit 系可绕过 CORS；Chrome 会误报 "maybe"，靠 error/超时降级
        if (nativeHls) playNative(s, seq);
        else playHls(s, seq);
      } else {
        streamKind = 'direct';
        audio.src = proxyUrl(s.url);
        audio.muted = false; syncMuteUI();
        playAudio(seq);
      }
    }
    bindAudioEvents();

    /* ---------------- 外壳骨架（由 JS 注入） ---------------- */
    var SHELL_HTML = '' +
      '<div class="mini" id="mini" onclick="RadioUI.openPlayer()">' +
        '<div class="mlogo" id="miniLogo">声</div>' +
        '<div class="minfo"><b id="miniName">—</b><p><span class="live-dot"></span><span id="miniSub">直播中</span></p></div>' +
        '<div class="eq" id="miniEq"><i></i><i></i><i></i></div>' +
        '<div class="mbtn press" onclick="event.stopPropagation();RadioUI.togglePlay()"><span class="material-icons" id="miniPlayIcon">play_arrow</span></div>' +
        '<div class="mbtn plain press" onclick="event.stopPropagation();RadioUI.nextStation()"><span class="material-icons">skip_next</span></div>' +
      '</div>' +
      '<div class="player" id="player">' +
        '<div class="player-bg" id="playerBg"></div>' +
        '<div class="player-top">' +
          '<div class="glass-btn press" onclick="RadioUI.closePlayer()"><span class="material-icons">keyboard_arrow_down</span></div>' +
          '<span class="now">正在直播 · LIVE</span>' +
          '<div class="glass-btn press" onclick="RadioUI.doShare(\'微信好友\')" aria-label="分享"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V3m0 0L8 7m4-4 4 4"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg></div>' +
        '</div>' +
        '<div class="p-disc" id="pDisc"><div class="inner" id="pLogo">声</div></div>' +
        '<div class="p-title"><h2 id="pName">—</h2><p id="pSub">—</p>' +
          '<div class="p-live"><span class="live-dot" style="background:var(--green,#30D158)"></span>LIVE · <span id="pListeners">—</span></div></div>' +
        '<div class="prog"><div class="bar"><i id="progBar"></i></div>' +
          '<div class="pt"><span id="progTime">已收听 00:00</span><span id="sleepLeft"></span></div></div>' +
        '<div class="p-ctrl">' +
          '<div class="cbtn press" onclick="RadioUI.prevStation()"><span class="material-icons">skip_previous</span></div>' +
          '<div class="play press" id="playBtn" onclick="RadioUI.togglePlay()"><span class="material-icons" id="playIcon">play_arrow</span></div>' +
          '<div class="cbtn press" onclick="RadioUI.nextStation()"><span class="material-icons">skip_next</span></div>' +
        '</div>' +
        '<div class="p-sub">' +
          '<div id="subFav" onclick="RadioUI.toggleFav()"><span class="material-icons" id="subFavIcon">favorite_border</span>收藏</div>' +
          '<div id="subTimer" onclick="RadioUI.renderTimerOpts();RadioUI.openSheet(\'sheetTimer\')"><span class="material-icons">bedtime</span>定时</div>' +
          '<div onclick="RadioUI.renderQualityOpts();RadioUI.openSheet(\'sheetQuality\')"><span class="material-icons">high_quality</span>音质</div>' +
          '<div onclick="RadioUI.doShare(\'微信好友\')"><svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 16V3m0 0L8 7m4-4 4 4"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>分享</div>' +
        '</div>' +
        '<div class="p-vol"><span class="material-icons press" id="muteBtn" onclick="RadioUI.toggleMute()" title="点此取消静音">volume_off</span>' +
          '<input type="range" min="0" max="100" value="70" id="volRange" oninput="RadioUI.setVolume(this.value)">' +
          '<span class="material-icons">volume_up</span></div>' +
        '<div class="p-mute" id="pMute" onclick="RadioUI.toggleMute()"><span class="material-icons">volume_off</span>已静音播放 · 点击开启声音</div>' +
        '<div class="p-error" id="pError"><span class="material-icons">wifi_off</span>信号弱，加载失败<button onclick="RadioUI.retryPlay()">重试</button></div>' +
        '<div class="p-sch"><h4><span class="material-icons">schedule</span>今日节目单</h4><div id="schList"></div></div>' +
      '</div>' +
      '<div class="mask" id="mask" onclick="RadioUI.closeSheets()"></div>' +
      '<div class="sheet" id="sheetTimer"><div class="grab"></div>' +
        '<span class="material-icons sheet-close" onclick="RadioUI.closeSheets()">close</span>' +
        '<h3>睡眠定时</h3><div class="sub">到点自动停止播放，伴你入睡</div><div class="opt-grid" id="timerOpts"></div></div>' +
      '<div class="sheet" id="sheetQuality"><div class="grab"></div>' +
        '<span class="material-icons sheet-close" onclick="RadioUI.closeSheets()">close</span>' +
        '<h3>播放音质</h3><div class="sub">更高音质消耗更多流量</div><div class="opt-grid" id="qualityOpts"></div></div>' +
      '<div class="sheet" id="sheetShare"><div class="grab"></div>' +
        '<span class="material-icons sheet-close" onclick="RadioUI.closeSheets()">close</span>' +
        '<h3>分享给朋友</h3><div class="sub" id="shareSub">把好听的声音分享出去</div>' +
        '<div class="opt-list">' +
          '<div class="opt" onclick="RadioUI.doShare(\'微信好友\')"><div class="oic" style="background:#2AAE67"><span class="material-icons">chat</span></div>微信好友</div>' +
          '<div class="opt" onclick="RadioUI.doShare(\'朋友圈\')"><div class="oic" style="background:#576B95"><span class="material-icons">groups</span></div>朋友圈</div>' +
          '<div class="opt" onclick="RadioUI.doShare(\'复制链接\')"><div class="oic" style="background:#8E8E93"><span class="material-icons">link</span></div>复制链接</div>' +
        '</div></div>' +
      '<div class="sheet" id="sheetComment"><div class="grab"></div>' +
        '<span class="material-icons sheet-close" onclick="RadioUI.closeSheets()">close</span>' +
        '<h3>写评论</h3><div class="sub" id="commentSub">说说你正在听的感受</div>' +
        '<textarea class="comment-input" id="commentInput" placeholder="这个节目陪伴了我的通勤路…" maxlength="140"></textarea>' +
        '<button class="btn-theme press" onclick="RadioUI.submitComment()">发布评论</button></div>' +
      '<div class="sheet" id="sheetListener"><div class="grab"></div>' +
        '<span class="material-icons sheet-close" onclick="RadioUI.closeSheets()">close</span><div id="lsSheetBody"></div></div>' +
      '<div class="sheet" id="sheetConfirm"><div class="grab"></div>' +
        '<h3 id="confirmTitle">确认操作</h3><div class="sub" id="confirmDesc"></div>' +
        /* 可选附加项（默认不显示、默认不勾选）：仅当调用方传 opt.check 时出现。
           勾上才连同「应用运行时产生的缓存文件」一起清，默认只清用户操作数据。 */
        '<div class="cf-opt" id="confirmOpt" onclick="RadioUI.toggleConfirmOpt()">' +
          '<div class="cf-opt-t"><b id="confirmOptTitle"></b><span id="confirmOptDesc"></span></div>' +
          '<span class="cf-chk" id="confirmChk" role="checkbox" aria-checked="false"><span class="material-icons">check</span></span>' +
        '</div>' +
        '<div class="confirm-btns"><button class="btn-ghost press" onclick="RadioUI.closeSheets()">取消</button>' +
        '<button class="btn-danger press" id="confirmOk" onclick="RadioUI.runConfirmOk()">确认</button></div></div>' +
      '<div class="toast" id="toast"></div>';

    function renderShell() {
      document.body.insertAdjacentHTML('beforeend', SHELL_HTML);
    }

    /* ---------------- 全局 Toast（外壳唯一实现） ---------------- */
    var toastTimer = null;
    function toast(msg) {
      var t = $('toast');
      if (!t) return;
      t.textContent = msg;
      t.classList.add('show');
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { t.classList.remove('show'); }, 1800);
    }

    /* ---------------- 播放核心 ---------------- */
    function playStation(id) {
      var s = D.byId(id);
      if (!s) return;
      state.current = id; state.error = false; state.loading = true; state.playing = false; state.sec = 0;
      S.pushHistory(S.stationKey(s));
      updatePlayerStatic(s);
      updateMediaSession(s); bindMediaSession(); setMediaState('paused');   // 起播前先写好锁屏卡片：电台名 / 应用名 / 台标
      updatePlayUI();
      $('mini').classList.add('show');
      refreshPages();
      toast('正在连接 ' + s.name + ' …');
      startStream(s);
    }

    function retryPlay() {
      var s = D.byId(state.current);
      if (!s) return;
      state.error = false; state.loading = true; updatePlayUI();
      startStream(s);
    }

    function togglePlay() {
      if (!state.current) { playStation(D.STATIONS[0].id); openPlayer(); return; }
      if (state.error) { retryPlay(); return; }
      if (state.playing) {
        // 主动暂停：清除缓冲态并打标记，避免残留 stalled 事件把 loading 卡住
        pausedByUser = true;
        state.playing = false; state.loading = false;
        audio.pause(); stopProg();
        setMediaState('paused');
      } else {
        // 恢复播放：清标记，直接续播已缓冲的流
        pausedByUser = false;
        state.loading = false; state.playing = true;
        playAudio(); startProg();
      }
      updatePlayUI();
      refreshPages();
    }

    function stepStation(dir) {
      if (!state.current) { playStation(D.STATIONS[0].id); return; }
      var i = D.STATIONS.findIndex(function (s) { return s.id === state.current; });
      var n = D.STATIONS[(i + dir + D.STATIONS.length) % D.STATIONS.length];
      playStation(n.id);
    }
    function nextStation() { stepStation(1); }
    function prevStation() { stepStation(-1); }

    /* 随机换一台（锁屏上一台/下一台用）：
     * 从全量目录里随机抽，排除当前台；数据还没回来时静默跳过，避免空指针。 */
    function randomStation() {
      var list = D && D.STATIONS;
      if (!list || !list.length) return;
      if (list.length === 1) { playStation(list[0].id); return; }
      var pick = list[Math.floor(Math.random() * list.length)];
      if (pick.id === state.current) pick = list[(list.indexOf(pick) + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length];
      playStation(pick.id);
    }

    function updatePlayerStatic(s) {
      $('playerBg').style.background = 'linear-gradient(180deg,' + s.color + 'B8 0%,#0B0B0F 62%)';
      // logo 优先用真实图片（与列表/详情页一致），加载失败才回退字母占位
      var pLogo = $('pLogo');
      pLogo.style.background = S.grad(s.color);
      pLogo.dataset.fallback = s.letter;
      pLogo.innerHTML = s.logo
        ? '<img src="' + S.esc(S.logoUrl(s.logo)) + '" alt="" onerror="var p=this.parentNode;if(p&&p.dataset.fallback)p.textContent=p.dataset.fallback">'
        : S.esc(s.letter);
      $('pName').textContent = s.name;
      $('pSub').textContent = s.freq + ' · ' + s.area + ' · ' + s.host;
      $('pListeners').textContent = S.fmtVotes(s.votes) + ' 热度';
      var miniLogo = $('miniLogo');
      miniLogo.style.background = S.grad(s.color);
      miniLogo.dataset.fallback = s.letter;
      miniLogo.innerHTML = s.logo
        ? '<img src="' + S.esc(S.logoUrl(s.logo)) + '" alt="" onerror="var p=this.parentNode;if(p&&p.dataset.fallback)p.textContent=p.dataset.fallback">'
        : S.esc(s.letter);
      $('miniName').textContent = s.name;
      $('shareSub').textContent = '分享「' + s.name + ' ' + s.freq + '」给朋友';
      var nowH = new Date().getHours();
      $('schList').innerHTML = s.prog.map(function (p) {
        var a = parseInt(p[0].slice(0, 2)), b = parseInt(p[0].slice(6, 8));
        var isNow = b > a ? (nowH >= a && nowH < b) : (nowH >= a || nowH < b);
        return '<div class="sch-item' + (isNow ? ' now' : '') + '"><span class="sch-time">' + p[0] + '</span><span>' + p[1] + '</span>' +
          (isNow ? '<span class="sch-now-tag">正在播出</span>' : '') + '</div>';
      }).join('');
      syncFavUI();
    }

    function updatePlayUI() {
      var playing = state.playing, loading = state.loading;
      $('pDisc').classList.toggle('spin', playing);
      $('playBtn').classList.toggle('loading', loading);
      $('playIcon').textContent = loading ? 'autorenew' : (playing ? 'pause' : 'play_arrow');
      $('miniPlayIcon').textContent = loading ? 'autorenew' : (playing ? 'pause' : 'play_arrow');
      $('miniEq').classList.toggle('playing', playing);
      $('pError').classList.toggle('show', state.error);
      var pMute = $('pMute'); if (pMute) pMute.classList.toggle('show', !!audio.muted && (playing || loading) && !state.error);
      var cur = D.byId(state.current);
      $('miniSub').textContent = state.error ? '加载失败' : (loading ? '缓冲中…' : (cur ? cur.freq + ' · 直播中' : '直播中'));
      $('progTime').textContent = '已收听 ' + S.fmt(state.sec);
    }

    /* 收听时长：只统计「今天」。播放中每秒累计，满 60 秒记 1 分钟（暂停保留余数，
       跨天由 store.addMinute 自动归零）；不再用单独的 60s 定时器，避免切台/暂停丢秒。 */
    var progTimer = null, listenSec = 0;
    function startProg() {
      stopProg();
      progTimer = setInterval(function () {
        state.sec++;
        $('progTime').textContent = '已收听 ' + S.fmt(state.sec);
        $('progBar').style.width = (state.sec % 600) / 6 + '%';
        listenSec++;
        if (listenSec >= 60) {
          listenSec = 0;
          var m = S.addMinute();
          flushMinuteStat(m);
        }
      }, 1000);
    }
    function stopProg() { clearInterval(progTimer); progTimer = null; }
    /* 把今日分钟数实时同步到「我的」页（页面在 iframe 里，逐个窗口更新）：
       整页 refresh 会重新从 localStorage 读分钟数，并同步刷新缓存大小显示；
       同时更新该页内存里的 state.minutes，避免它之后保存其它设置时用旧值。 */
    function flushMinuteStat(m) {
      forEachPageWin(function (win) {
        try {
          var el = win.document && win.document.getElementById('statMin');
          if (!el) return;
          if (win.RadioStore && win.RadioStore.state) win.RadioStore.state.minutes = m;
          if (win.RadioPage && typeof win.RadioPage.refresh === 'function') win.RadioPage.refresh();
          else el.textContent = m;
        } catch (e) {}
      });
    }

    function setVolume(v) {
      state.volume = +v; S.save(); audio.volume = state.volume / 100;
      // 用户主动拉音量视为要开声音：自动解除静音
      if (+v > 0 && audio.muted) { audio.muted = false; syncMuteUI(); }
    }
    function toggleMute() {
      audio.muted = !audio.muted;
      syncMuteUI();
      toast(audio.muted ? '已静音' : '声音已开启');
    }
    function syncMuteUI() {
      var b = $('muteBtn'); if (b) b.textContent = audio.muted ? 'volume_off' : 'volume_down';
      var t = $('pMute'); if (t) t.classList.toggle('show', !!audio.muted && (state.playing || state.loading));
    }

    function openPlayer() {
      if (!state.current) { toast('先选一个电台开始收听'); return; }
      $('player').classList.add('open');
    }
    function closePlayer() { $('player').classList.remove('open'); }

    /* ---------------- 收藏 ---------------- */
    function toggleFav(id) {
      id = id || state.current;
      if (!id) return;
      var s = D.byId(id);
      if (!s) return;
      var added = S.toggleFav(S.stationKey(s));
      toast(added ? '已收藏「' + s.name + '」' : '已取消收藏');
      S.save(); syncFavUI(); refreshPages();
    }
    function syncFavUI() {
      var cur = state.current ? D.byId(state.current) : null;
      var faved = cur && S.hasFav(S.stationKey(cur));
      $('subFav').classList.toggle('faved', !!faved);
      $('subFavIcon').textContent = faved ? 'favorite' : 'favorite_border';
      var statFav = $('statFav'); if (statFav) statFav.textContent = state.favs.size;
    }

    /* 业务页通过桥接读取外壳真实播放态（各 iframe 各持一份 state 副本，避免本地缓存过期） */
    function getPlayerState() { return { current: state.current, playing: state.playing, loading: state.loading, error: state.error }; }

    /* 主题切换后广播到所有业务 iframe，避免其它页 body 仍停留在旧深浅色 */
    function applyThemeAll() {
      var light = !state.dark;
      document.body.classList.toggle('light', light);
      var app = $('ttk-app');
      if (app) app.querySelectorAll('iframe').forEach(function (f) {
        try { if (f.contentDocument) f.contentDocument.body.classList.toggle('light', light); } catch (e) {}
      });
    }

    /* ---------------- 全局弹层（外壳唯一实现） ---------------- */
    function openSheet(id) { $('mask').classList.add('show'); $(id).classList.add('show'); }
    function closeSheets() {
      $('mask').classList.remove('show');
      document.querySelectorAll('.sheet').forEach(function (s) { s.classList.remove('show'); });
    }

    function renderTimerOpts() {
      $('timerOpts').innerHTML = D.TIMER_OPTS.map(function (m) {
        return '<div class="opt-cell' + (state.timerMin === m && m > 0 ? ' on' : '') + '" onclick="RadioUI.setTimer(' + m + ')">' + (m === 0 ? '不开启' : m + ' 分钟') + '</div>';
      }).join('');
    }
    function setTimer(m) {
      clearInterval(state.timerInt); state.timerInt = null;
      state.timerMin = m; state.timerLeft = m * 60;
      if (m > 0) {
        state.timerInt = setInterval(function () {
          state.timerLeft--;
          if (state.timerLeft <= 0) {
            clearInterval(state.timerInt); state.timerInt = null;
            state.timerMin = 0; state.timerLeft = 0;
            if (state.playing) { state.playing = false; audio.pause(); setMediaState('paused'); updatePlayUI(); stopProg(); refreshPages(); }
            updateTimerUI(); toast('定时时间到，已停止播放，晚安');
          } else updateTimerUI();
        }, 1000);
        toast(m + ' 分钟后自动停止播放');
      } else toast('已关闭定时');
      updateTimerUI(); renderTimerOpts(); closeSheets(); refreshPages();
    }
    function updateTimerUI() {
      var on = state.timerMin > 0;
      $('subTimer').classList.toggle('on', on);
      if (on) {
        var mm = Math.floor(state.timerLeft / 60), ss = state.timerLeft % 60;
        $('sleepLeft').textContent = mm + ':' + String(ss).padStart(2, '0') + ' 后停止';
      } else $('sleepLeft').textContent = '';
      var menuTimerVal = $('menuTimerVal'); if (menuTimerVal) menuTimerVal.textContent = on ? state.timerMin + ' 分钟后关闭' : '未开启';
    }

    function renderQualityOpts() {
      $('qualityOpts').innerHTML = D.QUALITIES.map(function (q) {
        return '<div class="opt-cell' + (state.quality === q.k ? ' on' : '') + '" onclick="RadioUI.setQuality(\'' + q.k + '\')">' + q.k + '<div class="d">' + q.d + '</div></div>';
      }).join('');
    }
    function setQuality(k) {
      state.quality = k; S.save();
      var menuQualityVal = $('menuQualityVal'); if (menuQualityVal) menuQualityVal.textContent = k;
      renderQualityOpts(); closeSheets(); refreshPages(); toast('已切换至 ' + k);
    }

    /* 构造分享链接：指向当前电台详情页的绝对地址 */
    function buildShareUrl(sid) {
      // sid 可指定分享哪个台（详情页分享自己页面的电台）；不传则分享当前在播台
      var id = (sid === undefined || sid === null || sid === '') ? state.current : sid;
      var href = w.location.href.split(/[?#]/)[0];       // 去掉查询与 hash
      var dir = href.replace(/\/[^/]*$/, '/');           // 当前所在目录
      var page = /\/pages\/$/.test(dir) ? 'detail.html' : 'pages/detail.html';
      var url = dir + page;
      if (id) url += '?id=' + encodeURIComponent(id);
      return url;
    }
    /* 复制到剪贴板：优先 Clipboard API，失败回退 execCommand（兼容 http/旧 WebView） */
    function copyText(text) {
      var nav = w.navigator;
      if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') {
        return nav.clipboard.writeText(text).catch(function () { return legacyCopy(text); });
      }
      return legacyCopy(text);
    }
    function legacyCopy(text) {
      return new Promise(function (resolve, reject) {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
        document.body.appendChild(ta);
        if (ta.selectNodeContents) { ta.contentEditable = true; ta.selectNodeContents(ta); }
        else { ta.select(); }
        try { ta.setSelectionRange(0, text.length); } catch (e) {}
        var ok = false;
        try { ok = document.execCommand('copy'); } catch (e) {}
        document.body.removeChild(ta);
        ok ? resolve() : reject(new Error('copy failed'));
      });
    }
    function fallbackCopy(url) {
      copyText(url).then(function () { toast('链接已复制到剪贴板'); })
        .catch(function () { toast('复制失败，请长按链接手动复制'); });
    }
    function doShare(ch, sid) {
      closeSheets();
      var id = (sid === undefined || sid === null || sid === '') ? state.current : sid;
      var s = D.byId(id);
      var url = buildShareUrl(id);
      var title = (s ? s.name : '声波电台') + ' · 声波电台';
      var text = s ? '我在声波电台收听「' + s.name + '」，推荐给你～' : '发现一个好用的电台 App：声波电台';
      var nav = w.navigator;
      // 优先调用浏览器原生分享面板（Web Share API）
      if (nav && typeof nav.share === 'function') {
        try {
          var p = nav.share({ title: title, text: text, url: url });
          if (p && typeof p.catch === 'function') {
            p.catch(function (err) {
              if (err && err.name === 'AbortError') return;  // 用户主动取消，不打扰
              fallbackCopy(url);                              // 分享不可用 → 回退复制
            });
          }
          return;
        } catch (e) {
          fallbackCopy(url);
          return;
        }
      }
      // 浏览器不支持原生分享 → 直接复制并提示
      fallbackCopy(url);
    }

    /* 评论弹层 */
    function openCommentSheet(id) {
      state.commentSid = id;
      $('commentSub').textContent = '评论「' + D.byId(id).name + '」';
      $('commentInput').value = '';
      openSheet('sheetComment');
    }
    function submitComment() {
      var v = $('commentInput').value.trim();
      if (!v) { toast('先写点什么吧'); return; }
      var id = state.commentSid;
      state.comments[id] = [['我', '#FF6A3D', v, '刚刚']].concat(state.comments[id] || []);
      S.save(); closeSheets(); refreshPages(); toast('评论已发布');
    }

    /* 听友弹层 */
    function openListenerSheet(id) {
      var l = D.LISTENERS.find(function (x) { return x.id === id; });
      if (!l) return;
      var s = D.byId(l.sid);
      $('lsSheetBody').innerHTML =
        '<div class="ls-sheet-head"><div class="av" style="background:' + l.color + '">' + l.name[0] + '</div>' +
        '<div><b>' + l.name + '</b><p>' + (l.online ? '当前在线' : '当前离线') + ' · ' + l.scope + '听友</p></div></div>' +
        '<div class="ls-info">' +
        '<div class="row"><span class="k">收听地点</span><span class="v">' + l.city + ' · ' + l.country + '</span></div>' +
        '<div class="row"><span class="k">最近收听电台</span><span class="v">' + s.name + '（' + s.freq + '）</span></div>' +
        '<div class="row"><span class="k">最近收听节目</span><span class="v">《' + l.prog + '》</span></div>' +
        '<div class="row"><span class="k">收听时间</span><span class="v">' + l.time + '</span></div></div>' +
        '<button class="btn-theme press" onclick="RadioUI.closeSheets();RadioUI.playStation(' + l.sid + ');RadioUI.openPlayer()">去听同款电台</button>';
      openSheet('sheetListener');
    }

    /* 确认弹层
     * opt.check = { title, desc }：在说明文字下方追加一行带勾选框的可选项（默认不勾选）。
     * 未传 check 的普通确认（如清空收听历史）不显示该行，行为与之前一致。
     * onOk(checked) 会收到勾选状态：false = 仅默认范围，true = 用户额外勾选了附加项。 */
    var confirmOk = null;
    function openConfirm(title, desc, onOk, opt) {
      $('confirmTitle').textContent = title;
      $('confirmDesc').textContent = desc;
      confirmOk = onOk;
      var box = $('confirmOpt'), chk = $('confirmChk'), d = $('confirmDesc');
      if (opt && opt.check) {
        $('confirmOptTitle').textContent = opt.check.title || '';
        $('confirmOptDesc').textContent = opt.check.desc || '';
        chk.classList.remove('on'); chk.setAttribute('aria-checked', 'false');
        box.classList.add('show');
        if (d) d.classList.add('has-opt');
      } else {
        box.classList.remove('show');
        chk.classList.remove('on'); chk.setAttribute('aria-checked', 'false');
        if (d) d.classList.remove('has-opt');
      }
      openSheet('sheetConfirm');
    }
    function toggleConfirmOpt() {
      var chk = $('confirmChk');
      if (!chk) return;
      var on = chk.classList.toggle('on');
      chk.setAttribute('aria-checked', on ? 'true' : 'false');
    }
    function runConfirmOk() {
      var chk = $('confirmChk');
      var checked = !!(chk && chk.classList.contains('on'));
      closeSheets();
      if (typeof confirmOk === 'function') confirmOk(checked);
    }

    /* ---------------- 清空本地数据 ----------------
     * 「我的 → 清除缓存」：分两档清理，由确认弹框里的勾选框决定范围。
     *  1) 默认（includeFiles=false）：只清「用户操作产生的数据」——
     *     收藏 / 收听历史 / 最近收听 / 搜索记录 / 评论 / 今日收听时长 / 主题 / 音质 / 音量 / 开播提醒。
     *     保留应用运行时缓存（localStorage 的 sw_catalog_cache 电台目录缓存），下次启动仍可秒开。
     *  2) 勾选「同时清除应用必要文件」（includeFiles=true）：在上述基础上再清掉
     *     全部 localStorage 运行时文件 + Service Worker 缓存的脚本/样式/图片/页面模板，
     *     相当于彻底回到首次安装状态（下次打开需重新联网拉取）。
     * 外壳与各页面各持一份 state 副本，所以这里先清存储，再把外壳内存态重置为默认，
     * 最后 refreshPages() 让所有 iframe 重新 sync 并重绘。返回值 true 供 iframe 判断是否已处理。 */
    var USER_KEYS = [
      'sw_favs', 'sw_hist', 'sw_sh', 'sw_comments', 'sw_min',
      'sw_dark', 'sw_quality', 'sw_volume', 'sw_notify'
    ];
    function clearAllData(includeFiles) {
      try {
        if (includeFiles) {
          localStorage.clear();                 // 用户数据 + 应用运行时文件（sw_catalog_cache 等）全清
        } else {
          var i;
          for (i = 0; i < USER_KEYS.length; i++) localStorage.removeItem(USER_KEYS[i]);
          /* 兜底：RadioStore.KEYS 里登记的用户数据键也一并删除（不含运行时缓存键） */
          try {
            if (w.RadioStore && w.RadioStore.KEYS) {
              for (var k in w.RadioStore.KEYS) {
                if (Object.prototype.hasOwnProperty.call(w.RadioStore.KEYS, k)) localStorage.removeItem(w.RadioStore.KEYS[k]);
              }
            }
          } catch (e) {}
        }
      } catch (e) {}
      /* 仅当勾选清除应用必要文件时，才清 Service Worker 缓存的脚本/图片/模板资源 */
      if (includeFiles) {
        try {
          if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
            navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_CACHE' });
          }
        } catch (e) {}
      }
      state.favs = new Set();
      state.hist = [];
      state.searchHist = [];
      state.comments = {};
      state.minutes = 0;
      state.minutesDate = S.todayStr ? S.todayStr() : '';
      state.dark = true;
      state.quality = '标准 128k';
      state.volume = 70;
      audio.volume = 0.7;
      var vr = $('volRange'); if (vr) vr.value = 70;
      document.body.classList.toggle('light', !state.dark);
      applyThemeAll();
      syncFavUI(); syncMuteUI(); updateTimerUI(); updatePlayUI();
      refreshPages();
      return true;
    }

    /* ---------------- 通知各业务页刷新 ----------------
     * 错误隔离：每个页面的回调与每层 iframe 递归各自 try/catch，
     * 单个页面脚本异常不会阻断其它页面刷新，也不会中断遍历。 */
    function forEachPageWin(cb) {
      function walk(win) {
        if (!win) return;
        try {
          if (win.RadioPage && typeof win.RadioPage.refresh === 'function') {
            try { cb(win); } catch (e) { console.warn('[app] 页面刷新异常（已隔离）', e); }
          }
          var ifs = win.document ? win.document.querySelectorAll('iframe') : [];
          for (var i = 0; i < ifs.length; i++) {
            try { walk(ifs[i].contentWindow); } catch (e) {}
          }
        } catch (e) {}
      }
      var app = $('ttk-app');
      if (!app) return;
      var roots = app.querySelectorAll('iframe');
      for (var i = 0; i < roots.length; i++) {
        try { walk(roots[i].contentWindow); } catch (e) {}
      }
    }
    function refreshPages() {
      forEachPageWin(function (win) {
        try { win.RadioPage.refresh(); } catch (e) {}
        /* 数据回来后各页尝试揭开加载蒙版 */
        try { if (win.RadioUI && typeof win.RadioUI.revealMask === 'function') win.RadioUI.revealMask(); } catch (e) {}
      });
    }

    /* ---------------- Tab 切换桥接 ---------------- */
    function switchTab(index) {
      if (typeof w.MpSetTabbarSelectIndex === 'function') return w.MpSetTabbarSelectIndex(index);
      try { return w.parent.parent.setTabbarSelectIndex(index); } catch (e) {}
    }

    /* ---------------- 对外桥接 ---------------- */
    w.RadioUI = {
      toast: toast,
      playStation: playStation, retryPlay: retryPlay, togglePlay: togglePlay,
      nextStation: nextStation, prevStation: prevStation, randomStation: randomStation,
      openPlayer: openPlayer, closePlayer: closePlayer, setVolume: setVolume,
      toggleMute: toggleMute,
      toggleFav: toggleFav, switchTab: switchTab,
      openSheet: openSheet, closeSheets: closeSheets,
      renderTimerOpts: renderTimerOpts, setTimer: setTimer,
      renderQualityOpts: renderQualityOpts, setQuality: setQuality,
      doShare: doShare,
      openCommentSheet: openCommentSheet, submitComment: submitComment,
      openListenerSheet: openListenerSheet,
      openConfirm: openConfirm, runConfirmOk: runConfirmOk, toggleConfirmOpt: toggleConfirmOpt,
      getPlayerState: getPlayerState, applyThemeAll: applyThemeAll,
      clearAllData: clearAllData,
      refreshPages: refreshPages
    };

    function initShell() {
      document.body.classList.toggle('light', !state.dark);
      syncFavUI(); updateTimerUI(); syncMuteUI();
      renderTimerOpts(); renderQualityOpts();
    }

    /* 外壳依赖就绪后：注入骨架并初始化（路由注册在入口完成） */
    renderShell();
    initShell();
  }

  /* 按序注入外壳依赖，随后定义控制器；入口不再罗列这些脚本。
     每个依赖失败都就地兜底并继续；defineApp 即使抛错也保证 RadioUI 存在。
     RadioShellReady 永远会 resolve，避免入口的路由初始化与闪屏淡出被卡住。 */
  function installEmergencyUI() {
    if (w.RadioUI && typeof w.RadioUI.playStation === 'function') return;
    var noop = function () {};
    w.RadioUI = {
      toast: function (m) { console.log('[toast]', m); }, playStation: noop, retryPlay: noop,
      togglePlay: noop, nextStation: noop, prevStation: noop, randomStation: noop, openPlayer: noop, closePlayer: noop,
      setVolume: noop, toggleMute: noop, toggleFav: noop, switchTab: noop, openSheet: noop,
      closeSheets: noop, renderTimerOpts: noop, setTimer: noop, renderQualityOpts: noop,
      setQuality: noop, doShare: noop, openCommentSheet: noop, submitComment: noop,
      openListenerSheet: noop, openConfirm: noop, runConfirmOk: noop, toggleConfirmOpt: noop,
      getPlayerState: function () { return { current: null, playing: false, loading: false, error: false }; },
      applyThemeAll: noop, clearAllData: noop, refreshPages: noop
    };
    console.warn('[app] 已启用应急 RadioUI：核心功能受限，但页面不会卡死');
  }

  var chain = Promise.resolve();
  DEPS.forEach(function (dep) {
    chain = chain.then(function () {
      return loadScript(dep.src, 8000).then(function (ok) {
        if (!ok) { console.warn('[app] 依赖加载失败，启用兜底：' + dep.src); dep.fallback(); }
      });
    });
  });
  w.RadioShellReady = chain
    .catch(function (err) { console.error('[app] 依赖链异常（已继续）', err); })
    .then(function () {
      try { defineApp(); }
      catch (err) {
        console.error('[app] 外壳初始化异常，启用应急 UI：', err);
        fallbackStore();
        installEmergencyUI();
      }
      installEmergencyUI();   // 兜底：若 defineApp 未定义 RadioUI 则补上
      return true;
    });
})(window);
