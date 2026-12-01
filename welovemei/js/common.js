/* 通用卡片渲染：字段与 iOS 各 Cell 一一对应 */
(function (w) {
    'use strict';

    var esc = function (s) { return w.WLM.esc(s); };
    var imgErr = 'this.onerror=null;this.style.opacity=0;';
    var pic = function (item, cls) {
        return '<img class="' + (cls || '') + '" src="' + esc(item['cgtv@pic']) + '" loading="lazy" onerror="' + imgErr + '">';
    };
    var id = function (item) { return esc(item['cgtv@id']); };

    var UI = {
        /** 两列卡片：封面 16:9 + 右上角标签 + 名称 + 评分/类型 + tag1/tag2（WLMVodCell） */
        vodCard: function (item) {
            return '<div class="vod-card" data-id="' + id(item) + '">' +
                '<div class="poster">' + pic(item) +
                '<span class="corner-tag">' + esc(item['cgtv@tag']) + '</span></div>' +
                '<div class="card-title">' + esc(item['cgtv@name']) + '</div>' +
                '<div class="badges">' +
                '<span class="badge score">' + esc(item['cgtv@score']) + ' ' + esc(item['cgtv@typeName']) + '</span>' +
                '<span class="badge">' + esc(item['cgtv@tag1']) + '</span>' +
                '<span class="badge">' + esc(item['cgtv@tag2']) + '</span>' +
                '</div></div>';
        },

        /** 三列海报卡片：竖版 102:133 + 标签 + 简介（WLMNewJuCell） */
        posterCard: function (item) {
            return '<div class="poster-card" data-id="' + id(item) + '">' +
                '<div class="poster">' + pic(item) +
                '<span class="corner-tag">' + esc(item['cgtv@tag']) + '</span></div>' +
                '<div class="card-title">' + esc(item['cgtv@name']) + '</div>' +
                '<div class="card-desc">' + esc(String(item['cgtv@content'] || '').trim()) + '</div>' +
                '</div>';
        },

        /** 榜单行：名次徽章 + 热度 + 评分 + 双标签 + 简介（WLMRankController） */
        rankRow: function (item, index) {
            var n = index + 1;
            var cls = n <= 3 ? ' r' + n : '';
            return '<div class="rank-row" data-id="' + id(item) + '">' +
                '<div class="rank-badge' + cls + '">' + n + '</div>' +
                pic(item, 'thumb') +
                '<div class="rank-info">' +
                '<div class="t">' + esc(item['cgtv@name']) + '</div>' +
                '<div class="m"><span class="hot">🔥 ' + esc(item['cgtv@hit']) + '</span>' +
                '<span>' + esc(item['cgtv@score']) + ' ' + esc(item['cgtv@typeName']) + '</span></div>' +
                '<div class="m"><span>' + esc(item['cgtv@tag1']) + '</span><span>' + esc(item['cgtv@tag2']) + '</span></div>' +
                '<div class="d">' + esc(item['cgtv@content']) + '</div>' +
                '</div></div>';
        },

        /** 首页榜单横滑卡片：102x133 海报 + 名次角标 + 名称 + 双标签（WLMRankCell） */
        rankCard: function (item, index) {
            var n = index + 1;
            var cls = n <= 3 ? ' r' + n : '';
            return '<div class="rank-card" data-id="' + id(item) + '">' +
                '<div class="poster">' + pic(item) +
                '<span class="rank-badge-small' + cls + '">' + n + '</span></div>' +
                '<div class="card-title">' + esc(item['cgtv@name']) + '</div>' +
                '<div class="badges"><span class="badge">' + esc(item['cgtv@tag1']) + '</span>' +
                '<span class="badge">' + esc(item['cgtv@tag2']) + '</span></div></div>';
        },

        /** 排期行：年份/类型/标签、演员、更新文案（WLMPianTimeController） */
        scheduleRow: function (item) {
            var meta = '电视剧/' + esc(item['cgtv@year']) + '/' + esc(item['cgtv@typeName']) + '/' +
                esc(item['cgtv@tag1']) + '/' + esc(item['cgtv@tag2']);
            return '<div class="list-row" data-id="' + id(item) + '">' +
                pic(item, 'thumb') +
                '<div class="body">' +
                '<div class="t">' + esc(item['cgtv@name']) + '</div>' +
                '<div class="meta">' + meta + '</div>' +
                '<div class="actor">' + esc(item['cgtv@actor']) + '</div>' +
                '<div class="update">' + esc(item['cgtv@update']) + '</div>' +
                '</div><span class="chevron">›</span></div>';
        },

        /** 事件委托：任意 data-id 元素 → 详情页 */
        bindDetailClicks: function (container) {
            (container || document).addEventListener('click', function (e) {
                var el = e.target.closest ? e.target.closest('[data-id]') : null;
                if (!el) return;
                var item = w.WLM.byId(el.getAttribute('data-id'));
                if (item) w.WLM.goDetail(item);
            });
        },

        /** 分类筛选标签行 */
        filterTags: function (titles, selected, group) {
            return titles.map(function (t, i) {
                return '<button class="filter-tag' + (i === selected ? ' on' : '') +
                    '" data-group="' + group + '" data-index="' + i + '">' + esc(t) + '</button>';
            }).join('');
        }
    };

    w.WLMUI = UI;
})(window);
