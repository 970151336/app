/* ============================================================
 * 声波电台 · 外壳控制器（shell）
 * 职责：持久迷你播放条、全屏播放器、全局弹层（定时/音质/分享/评论/听友/确认）、
 *       全局 Toast、播放核心与状态持久化。
 * 说明：路由注册（TABS / THEME / MpTabRouter.init）与闪屏淡出放在入口 index.html；
 *       本文件只负责外壳 UI 与其交互，业务页通过 window.RadioUI 桥接调用。
 * ============================================================ */
(function (w) {
  'use strict';

  /* 外壳自身依赖：数据层 / 状态层，按序动态注入（入口只引框架库与本控制器） */
  var DEPS = ['js/remote-catalog.js', 'js/data.js', 'js/store.js'];
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = src; s.async = false;
      s.onload = resolve;
      s.onerror = function () { reject(new Error('脚本加载失败：' + src)); };
      document.head.appendChild(s);
    });
  }

  function defineApp() {
    var D = w.RADIO_DATA, S = w.RadioStore, state = S.state;
    var $ = function (id) { return document.getElementById(id); };

    /* ---------------- 真实音频播放（mp3/aac 直连，m3u8 走 hls.js） ---------------- */
    var audio = new Audio();
    audio.preload = 'none';
    audio.volume = (state.volume || 70) / 100;
    var hls = null;

    function detachHls() {
      if (hls) { try { hls.destroy(); } catch (e) {} hls = null; }
    }
    function onPlayFail() { /* 浏览器拦截自动播放，交由 error/waiting 事件兜底 */ }
    function onStreamError() {
      state.loading = false; state.error = true; state.playing = false;
      stopProg(); stopMinuteCount(); updatePlayUI(); refreshPages();
    }
    function bindAudioEvents() {
      audio.addEventListener('playing', function () {
        state.playing = true; state.loading = false; state.error = false;
        updatePlayUI(); startProg(); startMinuteCount(); refreshPages();
      });
      audio.addEventListener('canplay', function () { state.loading = false; updatePlayUI(); });
      audio.addEventListener('waiting', function () { state.loading = true; updatePlayUI(); });
      audio.addEventListener('stalled', function () { state.loading = true; updatePlayUI(); });
      audio.addEventListener('error', function () { onStreamError(); });
    }
    function startStream(s) {
      detachHls();
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      state.loading = true; state.error = false; state.playing = false;
      updatePlayUI();

      if (!s.url) { state.loading = false; state.playing = true; updatePlayUI(); return; }

      if (s.fmt === 'm3u8') {
        var nativeHls = audio.canPlayType('application/vnd.apple.mpegurl') || audio.canPlayType('application/x-mpegurl');
        if (w.Hls && w.Hls.isSupported()) {
          hls = new w.Hls();
          hls.attachMedia(audio);
          hls.loadSource(s.url);
          hls.on(w.Hls.Events.MANIFEST_PARSED, function () { audio.play().catch(onPlayFail); });
          hls.on(w.Hls.Events.ERROR, function (ev, data) { if (data && data.fatal) onStreamError(); });
        } else if (nativeHls) {
          audio.src = s.url; audio.play().catch(onPlayFail);
        } else {
          state.loading = false; state.error = true; updatePlayUI();
          toast('当前浏览器不支持该直播格式');
          return;
        }
      } else {
        audio.src = s.url;
        audio.play().catch(onPlayFail);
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
          '<div class="glass-btn press" onclick="RadioUI.doShare(\'微信好友\')"><span class="material-icons">ios_share</span></div>' +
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
          '<div onclick="RadioUI.doShare(\'微信好友\')"><span class="material-icons">ios_share</span>分享</div>' +
        '</div>' +
        '<div class="p-vol"><span class="material-icons">volume_down</span>' +
          '<input type="range" min="0" max="100" value="70" id="volRange" oninput="RadioUI.setVolume(this.value)">' +
          '<span class="material-icons">volume_up</span></div>' +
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
      S.pushHistory(id);
      updatePlayerStatic(s);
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
      if (state.loading) return;
      if (state.error) { retryPlay(); return; }
      state.playing = !state.playing;
      if (state.playing) { audio.play().catch(onPlayFail); startProg(); startMinuteCount(); }
      else { audio.pause(); stopProg(); stopMinuteCount(); }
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

    function updatePlayerStatic(s) {
      $('playerBg').style.background = 'linear-gradient(180deg,' + s.color + 'B8 0%,#0B0B0F 62%)';
      $('pLogo').style.background = S.grad(s.color);
      $('pLogo').textContent = s.letter;
      $('pName').textContent = s.name;
      $('pSub').textContent = s.freq + ' · ' + s.area + ' · ' + s.host;
      $('pListeners').textContent = S.fmtVotes(s.votes) + ' 热度';
      $('miniLogo').style.background = S.grad(s.color);
      $('miniLogo').textContent = s.letter;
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
      $('playIcon').textContent = loading ? 'progress_activity' : (playing ? 'pause' : 'play_arrow');
      $('miniPlayIcon').textContent = loading ? 'progress_activity' : (playing ? 'pause' : 'play_arrow');
      $('miniEq').classList.toggle('playing', playing);
      $('pError').classList.toggle('show', state.error);
      var cur = D.byId(state.current);
      $('miniSub').textContent = state.error ? '加载失败' : (loading ? '缓冲中…' : (cur ? cur.freq + ' · 直播中' : '直播中'));
      $('progTime').textContent = '已收听 ' + S.fmt(state.sec);
    }

    var progTimer = null, minInt = null;
    function startProg() {
      stopProg();
      progTimer = setInterval(function () {
        state.sec++;
        $('progTime').textContent = '已收听 ' + S.fmt(state.sec);
        $('progBar').style.width = (state.sec % 600) / 6 + '%';
      }, 1000);
    }
    function stopProg() { clearInterval(progTimer); progTimer = null; }

    function startMinuteCount() {
      stopMinuteCount();
      minInt = setInterval(function () {
        state.minutes++; S.save();
        var statMin = document.getElementById('statMin');
        if (statMin) statMin.textContent = state.minutes;
      }, 60000);
    }
    function stopMinuteCount() { clearInterval(minInt); minInt = null; }

    function setVolume(v) { state.volume = +v; S.save(); audio.volume = state.volume / 100; }

    function openPlayer() {
      if (!state.current) { toast('先选一个电台开始收听'); return; }
      $('player').classList.add('open');
    }
    function closePlayer() { $('player').classList.remove('open'); }

    /* ---------------- 收藏 ---------------- */
    function toggleFav(id) {
      id = id || state.current;
      if (!id) return;
      var added = S.toggleFav(id);
      toast(added ? '已收藏「' + D.byId(id).name + '」' : '已取消收藏');
      S.save(); syncFavUI(); refreshPages();
    }
    function syncFavUI() {
      var faved = state.current && S.hasFav(state.current);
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
            if (state.playing) { state.playing = false; audio.pause(); updatePlayUI(); stopProg(); stopMinuteCount(); refreshPages(); }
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

    function doShare(ch) {
      closeSheets();
      toast(ch === '复制链接' ? '链接已复制（演示）' : '已分享到' + ch + '（演示）');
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

    /* 确认弹层 */
    var confirmOk = null;
    function openConfirm(title, desc, onOk) {
      $('confirmTitle').textContent = title;
      $('confirmDesc').textContent = desc;
      confirmOk = onOk;
      openSheet('sheetConfirm');
    }
    function runConfirmOk() { closeSheets(); if (typeof confirmOk === 'function') confirmOk(); }

    /* ---------------- 通知各业务页刷新 ---------------- */
    function forEachPageWin(cb) {
      function walk(win) {
        if (!win) return;
        try {
          if (win.RadioPage && typeof win.RadioPage.refresh === 'function') cb(win);
          var ifs = win.document ? win.document.querySelectorAll('iframe') : [];
          ifs.forEach(function (f) { walk(f.contentWindow); });
        } catch (e) {}
      }
      var app = $('ttk-app');
      if (!app) return;
      app.querySelectorAll('iframe').forEach(function (f) { walk(f.contentWindow); });
    }
    function refreshPages() { forEachPageWin(function (win) { win.RadioPage.refresh(); }); }

    /* ---------------- Tab 切换桥接 ---------------- */
    function switchTab(index) {
      if (typeof w.MpSetTabbarSelectIndex === 'function') return w.MpSetTabbarSelectIndex(index);
      try { return w.parent.parent.setTabbarSelectIndex(index); } catch (e) {}
    }

    /* ---------------- 对外桥接 ---------------- */
    w.RadioUI = {
      toast: toast,
      playStation: playStation, retryPlay: retryPlay, togglePlay: togglePlay,
      nextStation: nextStation, prevStation: prevStation,
      openPlayer: openPlayer, closePlayer: closePlayer, setVolume: setVolume,
      toggleFav: toggleFav, switchTab: switchTab,
      openSheet: openSheet, closeSheets: closeSheets,
      renderTimerOpts: renderTimerOpts, setTimer: setTimer,
      renderQualityOpts: renderQualityOpts, setQuality: setQuality,
      doShare: doShare,
      openCommentSheet: openCommentSheet, submitComment: submitComment,
      openListenerSheet: openListenerSheet,
      openConfirm: openConfirm, runConfirmOk: runConfirmOk,
      getPlayerState: getPlayerState, applyThemeAll: applyThemeAll,
      refreshPages: refreshPages
    };

    function initShell() {
      document.body.classList.toggle('light', !state.dark);
      syncFavUI(); updateTimerUI();
      renderTimerOpts(); renderQualityOpts();
    }

    /* 外壳依赖就绪后：注入骨架并初始化（路由注册在入口完成） */
    renderShell();
    initShell();
  }

  /* 按序注入外壳依赖，随后定义控制器；入口不再罗列这些脚本。
     暴露就绪 Promise：入口待外壳挂载完成后再做路由初始化。 */
  var chain = Promise.resolve();
  DEPS.forEach(function (src) { chain = chain.then(function () { return loadScript(src); }); });
  w.RadioShellReady = chain.then(defineApp).catch(function (err) { console.error('[app]', err); });
})(window);
