/* ============================================================
 * 声波电台 · 广告二次封装（基于 MpKit-1.1）
 * —— 原生链路：MpKit.loadNativeAd(adDiv,{success,fail}) / MpKit.fullAd(...)
 * —— 降级策略：无原生桥（浏览器预览）或拉取失败时，展示同款 mock 广告占位，
 *    不触发任何原生请求；后期替换真实广告 SDK 时只改本文件。
 * 对外：RadioAd.loadAd(adItem) / RadioAd.fullAd() / RadioAd.init()
 * ============================================================ */
(function (w) {
  'use strict';

  var loaded = new WeakSet();

  /* MpKit 用顶层 class 声明，绑定落在全局词法环境，window.MpKit 可能取不到，
     所以先用裸标识符 typeof 取，再回退 window.MpKit。 */
  function getMpKit() {
    try { if (typeof MpKit !== 'undefined' && MpKit) return MpKit; } catch (e) {}
    return w.MpKit ? w.MpKit : null;
  }
  function hasMpKit() { return !!getMpKit(); }

  /* 每个页面广告位 ID 必须唯一，重复时告警 */
  function isUniqueId(id) {
    if (!id) { console.warn('[RadioAd] 广告容器缺少 id'); return false; }
    var all = document.querySelectorAll('[id]'), count = 0;
    for (var i = 0; i < all.length; i++) if (all[i].id === id) count++;
    if (count > 1) console.warn('[RadioAd] 广告 ID 重复：' + id + '，每个页面必须唯一');
    return count === 1;
  }

  /* ---------- mock 横幅广告（电台橙红 + 琥珀渐变） ---------- */
  function buildBannerAd(adItem, err) {
    adItem.style.position = 'relative';
    adItem.style.overflow = 'hidden';
    var W = adItem.clientWidth, H = adItem.clientHeight || 88;

    var box = document.createElement('div');
    Object.assign(box.style, {
      position: 'absolute', inset: '0', zIndex: '9',
      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
      borderRadius: '16px', overflow: 'hidden',
      background: 'linear-gradient(135deg,#2A1A12 0%,#1C1C1E 100%)',
      border: '1px solid rgba(255,106,61,.18)'
    });

    var hatch = document.createElement('div');
    Object.assign(hatch.style, {
      position: 'absolute', inset: '0', pointerEvents: 'none',
      backgroundImage: 'linear-gradient(135deg,rgba(255,255,255,.03) 25%,transparent 25%,transparent 50%,' +
        'rgba(255,255,255,.03) 50%,rgba(255,255,255,.03) 75%,transparent 75%)',
      backgroundSize: '18px 18px'
    });

    var left = document.createElement('div');
    Object.assign(left.style, { padding: '10px 12px', minWidth: '0', flex: '1 1 auto', display: 'flex', alignItems: 'center', gap: '9px' });

    var logo = document.createElement('div');
    Object.assign(logo.style, {
      width: '30px', height: '30px', borderRadius: '9px', flex: '0 0 auto',
      background: 'linear-gradient(135deg,#FF6A3D,#FFB03A)',
      boxShadow: '0 2px 6px rgba(0,0,0,.28)', display: 'flex', alignItems: 'center', justifyContent: 'center',
      color: '#fff', fontWeight: '800', fontSize: '14px'
    });
    logo.textContent = '声';

    var textWrap = document.createElement('div');
    Object.assign(textWrap.style, { minWidth: '0', flex: '1 1 auto' });

    var title = document.createElement('div');
    Object.assign(title.style, {
      fontSize: '13px', fontWeight: '800', color: '#F5F5F7', letterSpacing: '.4px',
      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: '1.25'
    });
    title.appendChild(document.createTextNode('品牌合作位 · '));
    var em = document.createElement('span');
    em.textContent = '招商中';
    em.style.cssText = 'font-style:normal;background:linear-gradient(135deg,#FFB08A,#FF6F8B);' +
      '-webkit-background-clip:text;background-clip:text;color:transparent';
    title.appendChild(em);

    var desc = document.createElement('div');
    Object.assign(desc.style, {
      fontSize: '10px', color: 'rgba(245,247,247,.5)', marginTop: '4px',
      whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
    });
    desc.textContent = W > 360 ? '430×88px · 支持 GIF / 静图 · 可跳转站内或落地页' : '430×88px · 支持 GIF / 静图';

    textWrap.appendChild(title);
    if (H >= 54) textWrap.appendChild(desc);
    left.appendChild(logo);
    left.appendChild(textWrap);

    var btn = document.createElement('div');
    Object.assign(btn.style, {
      flex: '0 0 auto', marginRight: '12px', padding: '6px 14px', borderRadius: '999px',
      color: '#fff', fontWeight: '800', fontSize: '11px', whiteSpace: 'nowrap',
      background: 'linear-gradient(135deg,#FF6A3D,#FFB03A)', boxShadow: '0 4px 10px rgba(255,106,61,.24)'
    });
    btn.textContent = '我要投放 ›';

    var badge = document.createElement('span');
    Object.assign(badge.style, {
      position: 'absolute', top: '4px', left: '4px', fontSize: '9.5px', fontWeight: '800',
      color: 'rgba(245,247,247,.72)', background: 'rgba(255,255,255,.08)', padding: '2.5px 6px',
      borderRadius: '5px', lineHeight: '1.2', zIndex: '2'
    });
    badge.textContent = '广告';

    box.append(hatch, badge, left, btn);
    adItem.appendChild(box);
    if (H < 46) badge.style.display = 'none';

    /* 调试摘要（上线删除） */
    var dbg = document.createElement('div');
    Object.assign(dbg.style, {
      position: 'absolute', left: '0', bottom: '0', maxWidth: '100%', padding: '3px 12px',
      fontSize: '9px', lineHeight: '1.4', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
      color: 'rgba(147,158,180,.8)'
    });
    var bannerErr = '';
    try { bannerErr = JSON.stringify(err) || ''; } catch (e) { bannerErr = String(err); }
    dbg.textContent = 'loadNativeAd:' + bannerErr.slice(0, 48);
    box.appendChild(dbg);
  }

  /* ---------- mock 插屏广告 ---------- */
  function injectFullAdStyle() {
    if (document.getElementById('radio-fullad-style')) return;
    var st = document.createElement('style');
    st.id = 'radio-fullad-style';
    st.textContent = [
      '#radio-fullad{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;justify-content:center;padding:24px;',
      'background:rgba(3,7,18,.72);-webkit-tap-highlight-color:transparent}',
      '#radio-fullad .fa-card{position:relative;width:100%;max-width:300px;border-radius:16px;overflow:hidden;',
      'background:#fff;box-shadow:0 18px 44px rgba(0,0,0,.34)}',
      '#radio-fullad .fa-hero{position:relative;height:150px;display:flex;flex-direction:column;align-items:center;justify-content:center;',
      'background:linear-gradient(160deg,#FF8A3D 0%,#FF6A3D 55%,#7B61FF 100%)}',
      '#radio-fullad .fa-hatch{position:absolute;inset:0;pointer-events:none;background-image:',
      'linear-gradient(135deg,rgba(255,255,255,.07) 25%,transparent 25%,transparent 50%,',
      'rgba(255,255,255,.07) 50%,rgba(255,255,255,.07) 75%,transparent 75%);background-size:18px 18px}',
      '#radio-fullad .fa-icon{position:relative;width:52px;height:52px;border-radius:13px;overflow:hidden;',
      'background:linear-gradient(135deg,#FF6A3D,#FFB03A);display:flex;align-items:center;justify-content:center;',
      'color:#fff;font-size:22px;font-weight:800;box-shadow:0 8px 20px rgba(31,36,48,.22)}',
      '#radio-fullad .fa-title{position:relative;margin-top:10px;font-size:16px;font-weight:800;color:#fff;letter-spacing:.5px}',
      '#radio-fullad .fa-em{background:linear-gradient(135deg,#FFD7A1,#FFC2CF);-webkit-background-clip:text;background-clip:text;color:transparent}',
      '#radio-fullad .fa-sub{position:relative;margin-top:6px;font-size:11px;color:rgba(255,255,255,.82)}',
      '#radio-fullad .fa-badge{position:absolute;top:6px;left:6px;font-size:9.5px;font-weight:800;color:#fff;',
      'background:rgba(0,0,0,.22);padding:2.5px 6px;border-radius:5px;line-height:1.4}',
      '#radio-fullad .fa-body{padding:12px 14px 14px;border-top:.5px solid rgba(0,0,0,.07)}',
      '#radio-fullad .fa-cta{height:36px;display:flex;align-items:center;justify-content:center;border-radius:999px;',
      'color:#fff;font-weight:800;font-size:13px;background:linear-gradient(135deg,#FF6A3D,#FFB03A);',
      'box-shadow:0 4px 14px rgba(255,77,109,.26)}',
      '#radio-fullad .fa-err{margin-top:8px;font-size:9px;line-height:1.4;color:#939eb4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '#radio-fullad .fa-close{position:absolute;top:8px;right:8px;width:24px;height:24px;line-height:23px;text-align:center;',
      'border-radius:50%;font-size:14px;cursor:pointer;color:#fff;background:rgba(0,0,0,.2);border:.5px solid rgba(255,255,255,.3)}'
    ].join('');
    (document.head || document.documentElement).appendChild(st);
  }

  function buildFullAd(err) {
    if (document.getElementById('radio-fullad')) return;
    injectFullAdStyle();
    var mask = document.createElement('div');
    mask.id = 'radio-fullad';
    mask.innerHTML =
      '<div class="fa-card">' +
      '<div class="fa-hero"><div class="fa-hatch"></div>' +
      '<div class="fa-icon">声</div>' +
      '<div class="fa-title">品牌合作位 · <span class="fa-em">招商中</span></div>' +
      '<div class="fa-sub">插屏 1080×1620px · 支持 GIF / 静图</div>' +
      '<span class="fa-badge">广告</span></div>' +
      '<div class="fa-body"><div class="fa-cta">我要投放 ›</div><div class="fa-err"></div></div>' +
      '<div class="fa-close">×</div></div>';

    var errText = '';
    try { errText = JSON.stringify(err) || ''; } catch (e) { errText = String(err); }
    mask.querySelector('.fa-err').textContent = ('fullAd:' + errText).slice(0, 56);
    mask.querySelector('.fa-close').onclick = function () { mask.remove(); };
    document.body.appendChild(mask);
  }

  /* ---------- 原生请求入口 ---------- */
  function loadAd(adItem) {
    if (!adItem || loaded.has(adItem)) return;
    loaded.add(adItem);
    if (!isUniqueId(adItem.id)) return;

    if (!hasMpKit()) {
      var previewHeight = parseFloat(adItem.style.height);
      if (isNaN(previewHeight) || previewHeight <= 0) adItem.style.height = '88px';
      buildBannerAd(adItem, { preview: true });
      return;
    }
    try {
      getMpKit().loadNativeAd(adItem, {
        success: function (res) { console.log('[RadioAd] 原生广告拉取成功', res); },
        fail: function (err) {
          var cur = parseFloat(adItem.style.height);
          if (isNaN(cur) || cur <= 0) { adItem.style.height = '88px'; buildBannerAd(adItem, err); }
        }
      });
    } catch (e) { console.warn('[RadioAd] loadNativeAd 调用异常', e); }
  }

  function fullAd() {
    if (!hasMpKit()) { buildFullAd({ preview: true }); return; }
    try {
      getMpKit().fullAd({
        success: function (res) { console.log('[RadioAd] 插屏拉取成功', res); },
        fail: function (err) { buildFullAd(err); }
      });
    } catch (e) { console.warn('[RadioAd] fullAd 调用异常', e); }
  }

  function init() {
    var slots = document.querySelectorAll('.ad-slot[data-intercept]');
    for (var i = 0; i < slots.length; i++) loadAd(slots[i]);
  }

  w.RadioAd = { loadAd: loadAd, fullAd: fullAd, init: init };
  /* 广告不再随脚本加载自动拉取。由 common.js 的生命周期在页面真正 onShow 时
     调用 RadioAd.init()：预取/缓存/后台 Tab 阶段都不拉广告，避免无效曝光。
     init 内部用 loaded(WeakSet) 保证同一广告位只拉一次，切走再切回不重复。 */
})(window);
