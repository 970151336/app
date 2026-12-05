/* 广告二次封装：基于 MpKit-1.1 的 loadNativeAd / fullAd。
   —— 原生请求链路（loadNativeAd / fullAd 的调用方式、成功回调、失败兜底条件）
      与宿主提供的实现保持一致，未做改动；
      这里只调整演示占位的配色与图片，使其与「天堂电影」品牌视觉统一。 */
(function (w) {
    'use strict';

    var loaded = new WeakSet();

    /* MpKit-1.1.js 用的是顶层 class 声明：
       class 绑定落在全局词法环境里，不会挂到 window 上，
       所以必须用裸标识符 typeof MpKit 取，window.MpKit 永远是 undefined。 */
    function getMpKit() {
        try {
            if (typeof MpKit !== 'undefined' && MpKit) return MpKit;
        } catch (e) {}
        return (w.MpKit) ? w.MpKit : null;
    }

    function hasMpKit() {
        return !!getMpKit();
    }

    /* 每个页面的广告位 ID 必须唯一，重复时给出告警 */
    function isUniqueId(id) {
        if (!id) {
            console.warn('[YY.ad] 广告容器缺少 id');
            return false;
        }
        var all = document.querySelectorAll('[id]');
        var count = 0;
        for (var i = 0; i < all.length; i++) {
            if (all[i].id === id) count++;
        }
        if (count > 1) console.warn('[YY.ad] 广告 ID 重复：' + id + '，每个页面必须唯一');
        return count === 1;
    }

    /* ------------------------------------------------------------------
       演示占位（原生拉取失败 / 浏览器预览时展示视觉效果）
       结构与宿主版本一致，只改颜色与图片
       ------------------------------------------------------------------ */
    function buildBannerAd(adItem, err) {

        adItem.style.height = adItem.style.height;
        adItem.style.position = 'relative';
        adItem.style.overflow = 'hidden';

        var W = adItem.clientWidth;
        var H = adItem.clientHeight;
        var box = document.createElement('div');
        Object.assign(box.style, {
            position: 'absolute', inset: '0', zIndex: '9',
            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
            borderRadius: 'inherit', overflow: 'hidden'
        });

        /* 斜纹底：更细更淡 */
        var hatch = document.createElement('div');
        Object.assign(hatch.style, {
            position: 'absolute', inset: '0', pointerEvents: 'none',
            backgroundImage:
                'linear-gradient(135deg,rgba(255,255,255,.028) 25%,transparent 25%,transparent 50%,' +
                'rgba(255,255,255,.028) 50%,rgba(255,255,255,.028) 75%,transparent 75%)',
            backgroundSize: '18px 18px'
        });

        /* 左侧文案区 */
        var left = document.createElement('div');
        Object.assign(left.style, {
            padding: '10px 12px', minWidth: '0', flex: '1 1 auto',
            display: 'flex', alignItems: 'center', gap: '9px'
        });

        /* 左侧应用图标（图片） */
        var logo = document.createElement('div');
        Object.assign(logo.style, {
            width: '30px', height: '30px', borderRadius: '9px',
            flex: '0 0 auto', overflow: 'hidden',
            background: 'linear-gradient(135deg,#ff8a3d,#ff4d6d)',
            boxShadow: '0 2px 6px rgba(0,0,0,.28)'
        });
        var logoImg = document.createElement('img');
        logoImg.src = '../assets/icons/icon-192.png';
        logoImg.alt = '';
        Object.assign(logoImg.style, { width: '100%', height: '100%', display: 'block' });
        logo.appendChild(logoImg);

        var textWrap = document.createElement('div');
        Object.assign(textWrap.style, { minWidth: '0', flex: '1 1 auto' });

        // 字号按高度自适应：以 72px 为基准缩放，并设上下限
        var scale = Math.min(Math.max(H / 72, 0.72), 1.25);
        var fsTitle = Math.round(13 * scale);   // 标题 9~16px
        var fsDesc = Math.round(10 * scale);   // 描述 7~13px

        /* 标题：品牌联名位 · 招商中 */
        var title = document.createElement('div');
        Object.assign(title.style, {
            fontSize: fsTitle + 'px', fontWeight: '800', color: '#e8ebf2',
            letterSpacing: '.4px', whiteSpace: 'nowrap',
            overflow: 'hidden', textOverflow: 'ellipsis', lineHeight: '1.25'
        });
        title.appendChild(document.createTextNode('品牌联名位 · '));
        var em = document.createElement('span');
        em.textContent = '招商中';
        em.style.cssText =
            'font-style:normal;background:linear-gradient(135deg,#ffb08a,#ff6f8b);' +
            '-webkit-background-clip:text;background-clip:text;color:transparent';
        title.appendChild(em);

        /* 描述：高度够才显示 */
        var desc = document.createElement('div');
        Object.assign(desc.style, {
            fontSize: fsDesc + 'px', color: 'rgba(232,235,242,.5)', marginTop: '4px',
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
        });
        desc.textContent = W > 360
            ? '430×72px · 支持 GIF / 静图 · 可跳转站内或落地页'
            : '430×72px · 支持 GIF / 静图';

        textWrap.appendChild(title);
        if (H >= 54) textWrap.appendChild(desc);   // 太矮就不放描述，防挤压

        left.appendChild(logo);
        left.appendChild(textWrap);

        /* 右侧 CTA 按钮 */
        var btn = document.createElement('div');
        var btnFs = Math.round(11 * scale);
        Object.assign(btn.style, {
            flex: '0 0 auto', marginRight: '12px',
            padding: Math.max(4, Math.round(6 * scale)) + 'px ' + Math.max(9, Math.round(14 * scale)) + 'px',
            borderRadius: '999px', color: '#fff', fontWeight: '800',
            fontSize: btnFs + 'px', whiteSpace: 'nowrap',
            background: 'linear-gradient(135deg,#ff8a3d,#ff4d6d)',
            boxShadow: '0 4px 10px rgba(255,77,109,.24)'
        });
        btn.textContent = '我要投放 ›';

        /* 广告角标 */
        var badge = document.createElement('span');
        Object.assign(badge.style, {
            position: 'absolute', top: '4px', left: '4px',
            fontSize: '9.5px', fontWeight: '800', color: 'rgba(232,235,242,.72)',
            background: 'rgba(255,255,255,.08)',
            padding: '2.5px 6px', borderRadius: '5px',
            lineHeight: '1.2', zIndex: '2'
        });
        badge.textContent = '广告';

        box.append(hatch, badge, left, btn);
        adItem.appendChild(box);

        /* 很矮时角标与标题会撞，直接隐藏角标 */
        if (H < 46) badge.style.display = 'none';

        /* 左下角 err 摘要（测试用，上线删） */
        var dbg = document.createElement('div');
        Object.assign(dbg.style, {
            position: 'absolute', left: '0', bottom: '0', maxWidth: '100%',
            padding: '3px 12px', fontSize: '9px', lineHeight: '1.4',
            //color: 'rgba(239,68,68,.9)', background: 'rgba(255,255,255,.8)',
            whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'
        });
        var bannerErr = '';
        try { bannerErr = JSON.stringify(err) || ''; } catch (e) { bannerErr = String(err); }
        dbg.textContent = 'loadNativeAd:' + bannerErr.slice(0, 48);
        if (adItem.children[0]) adItem.children[0].textContent = '';
        box.appendChild(dbg);
    }

    function injectFullAdStyle() {
        if (document.getElementById('yy-fullad-style')) return;

        var st = document.createElement('style');
        st.id = 'yy-fullad-style';
        st.textContent = [
            '#yy-fullad{position:fixed;inset:0;z-index:9999;display:flex;align-items:center;',
            'justify-content:center;padding:24px;box-sizing:border-box;',
            'background:rgba(3,7,18,.72);-webkit-tap-highlight-color:transparent}',

            /* 卡片 */
            '#yy-fullad .fa-card{position:relative;width:100%;max-width:300px;border-radius:16px;',
            'overflow:hidden;background:#fff;box-shadow:0 18px 44px rgba(0,0,0,.34)}',

            /* 视觉区：品牌渐变 + 斜纹 */
            '#yy-fullad .fa-hero{position:relative;height:150px;display:flex;flex-direction:column;',
            'align-items:center;justify-content:center;',
            'background:linear-gradient(160deg,#ff8a3d 0%,#ff4d6d 55%,#7b61ff 100%)}',
            '#yy-fullad .fa-hatch{position:absolute;inset:0;pointer-events:none;background-image:',
            'linear-gradient(135deg,rgba(255,255,255,.07) 25%,transparent 25%,transparent 50%,',
            'rgba(255,255,255,.07) 50%,rgba(255,255,255,.07) 75%,transparent 75%);background-size:18px 18px}',
            '#yy-fullad .fa-icon{position:relative;width:52px;height:52px;border-radius:13px;overflow:hidden;',
            'box-shadow:0 8px 20px rgba(31,36,48,.22)}',
            '#yy-fullad .fa-icon img{width:100%;height:100%;display:block}',

            /* 文案 */
            '#yy-fullad .fa-title{position:relative;margin-top:10px;font-size:16px;font-weight:800;',
            'color:#fff;letter-spacing:.5px}',
            '#yy-fullad .fa-em{background:linear-gradient(135deg,#ffd7a1,#ffc2cf);',
            '-webkit-background-clip:text;background-clip:text;color:transparent}',
            '#yy-fullad .fa-sub{position:relative;margin-top:6px;font-size:11px;color:rgba(255,255,255,.82)}',

            /* 广告角标 */
            '#yy-fullad .fa-badge{position:absolute;top:6px;left:6px;font-size:9.5px;font-weight:800;',
            'color:#fff;background:rgba(0,0,0,.22);padding:2.5px 6px;border-radius:5px;line-height:1.4}',

            /* CTA + 调试字 */
            '#yy-fullad .fa-body{padding:12px 14px 14px;border-top:.5px solid rgba(0,0,0,.07)}',
            '#yy-fullad .fa-cta{height:36px;display:flex;align-items:center;justify-content:center;',
            'border-radius:999px;color:#fff;font-weight:800;font-size:13px;',
            'background:linear-gradient(135deg,#ff8a3d,#ff4d6d);box-shadow:0 4px 14px rgba(255,77,109,.26)}',
            '#yy-fullad .fa-err{margin-top:8px;font-size:9px;line-height:1.4;color:#939eb4;',
            'white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',

            /* 关闭 */
            '#yy-fullad .fa-close{position:absolute;top:8px;right:8px;width:24px;height:24px;',
            'line-height:23px;text-align:center;border-radius:50%;font-size:14px;cursor:pointer;',
            'color:#fff;background:rgba(0,0,0,.2);border:.5px solid rgba(255,255,255,.3)}'
        ].join('');

        (document.head || document.documentElement).appendChild(st);
    }

    function buildFullAd(err) {
        if (document.getElementById('yy-fullad')) return;   // 防重复弹层

        injectFullAdStyle();   // 样式只注入一次

        var mask = document.createElement('div');
        mask.id = 'yy-fullad';
        mask.innerHTML =
            '<div class="fa-card">' +
            '<div class="fa-hero">' +
            '<div class="fa-hatch"></div>' +
            '<div class="fa-icon"><img src="../assets/icons/icon-192.png" alt=""></div>' +
            '<div class="fa-title">品牌联名位 · <span class="fa-em">招商中</span></div>' +
            '<div class="fa-sub">插屏 1080×1620px · 支持 GIF / 静图</div>' +
            '<span class="fa-badge">广告</span>' +
            '</div>' +
            '<div class="fa-body">' +
            '<div class="fa-cta">我要投放 ›</div>' +
            '<div class="fa-err"></div>' +
            '</div>' +
            '<div class="fa-close">×</div>' +
            '</div>';

        // err 用 textContent 写入，避免 JSON 内容被当 HTML 解析
        var errText = '';
        try { errText = JSON.stringify(err) || ''; } catch (e) { errText = String(err); }
        mask.querySelector('.fa-err').textContent = ('fullAd:' + errText).slice(0, 56);

        mask.querySelector('.fa-close').onclick = function () { mask.remove(); };
        //mask.onclick = function (e) { if (e.target === mask) mask.remove(); };  // 点遮罩关闭

        document.body.appendChild(mask);
    }

    /* ------------------------------------------------------------------
       原生请求入口：调用方式与宿主实现一致
       ------------------------------------------------------------------ */
    function loadAd(adItem) {
        if (!adItem || loaded.has(adItem)) return;
        loaded.add(adItem);
        if (!isUniqueId(adItem.id)) return;

        if (!hasMpKit()) {
            /* 浏览器预览：无原生桥接时展示同款占位，不触发任何原生请求 */
            var previewHeight = parseFloat(adItem.style.height);
            if (isNaN(previewHeight) || previewHeight <= 0) {
                adItem.style.height = Math.round(Math.random() * (100 - 88) + 88) + 'px';
            }
            buildBannerAd(adItem, { preview: true });
            return;
        }

        try {
            getMpKit().loadNativeAd(adItem, {
                success: function (res) {
                    console.log('拉取成功', res);
                },
                fail: function (err) {
                    //测试的，上线不会有
                    var currentHeight = parseFloat(adItem.style.height);
                    if (isNaN(currentHeight) || currentHeight <= 0) {
                        var height = Math.round(Math.random() * (100 - 88) + 88);
                        adItem.style.height = height + 'px';
                        buildBannerAd(adItem, err);
                    }
                }
            });
        } catch (e) {
            console.warn('[YY.ad] loadNativeAd 调用异常', e);
        }
    }

    function fullAd() {
        if (!hasMpKit()) {
            /* 浏览器预览：展示同款插屏占位，不触发任何原生请求 */
            buildFullAd({ preview: true });
            return;
        }

        try {
            getMpKit().fullAd({
                success: function (res) {
                    console.log('拉取成功', res);
                },
                fail: function (err) {
                    buildFullAd(err);   // 测试用，上线删除
                }
            });
        } catch (e) {
            console.warn('[YY.ad] fullAd 调用异常', e);
        }
    }

    function init() {
        var slots = document.querySelectorAll('.ad-slot[data-intercept]');
        for (var i = 0; i < slots.length; i++) loadAd(slots[i]);
    }

    w.YY = { loadAd: loadAd, fullAd: fullAd, init: init };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})(window);
