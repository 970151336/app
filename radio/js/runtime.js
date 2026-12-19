/* ============================================================
 * 声波电台 · 业务页运行时桥（数据/状态层全局单例）
 * ------------------------------------------------------------
 * 数据层（RADIO_CATALOG / RADIO_DATA / RadioStore）在外壳 index.html
 * 由 app.js 初始化一次。业务 iframe 通过本文件沿父链直接复用同一份
 * 对象引用 —— 不再各自下载、解析、执行 remote-catalog/data/store，
 * 真正做到「脚本只加载一次、全局共用」。
 *
 * 为什么能复用：所有页面同源（同域 iframe 可直接访问 parent 的全局对象）；
 * 且外壳的 app.js 是在依赖加载完成后才调用 MpTabRouter.init 挂载 iframe 的，
 * 因此 iframe 运行时宿主单例必然已就绪。
 *
 * 只有页面被单独打开（如分享的详情直链，没有外壳父窗口）时，才回退
 * 同步加载原始脚本，保证独立可用。
 *
 * 视图层脚本（框架 / common / ad）仍按页引用，但由 sw.js 按 URL 缓存，
 * 切换 Tab 不再走网络往返。
 * ============================================================ */
(function (w) {
  'use strict';

  /* 沿父链找已初始化单例的外壳窗口（业务页 parent 是导航 srcdoc iframe，
     parent.parent 才是 top；逐级向上最多 8 层）。 */
  function findHost() {
    var p = w.parent, d = 0;   // 从父窗口开始（当前窗口自身不算宿主）
    try {
      while (p && p !== w && d++ < 8) {
        if (p.RADIO_CATALOG && p.RADIO_DATA && p.RadioStore) return p;
        p = p.parent;
      }
    } catch (e) {}
    return null;
  }

  var host = findHost();
  if (host) {
    w.RADIO_CATALOG = host.RADIO_CATALOG;
    w.RADIO_CATALOG_SOURCE = host.RADIO_CATALOG_SOURCE;
    w.RADIO_DATA = host.RADIO_DATA;
    w.RadioStore = host.RadioStore;
    w.__radioSingleton = true;   // 标记：数据层来自单例，无需本页再加载
  } else {
    /* 独立打开（分享直链等）：无宿主单例，同步回退加载原始数据层。
       document.write 在解析期同步插入并按顺序执行，保证后面的 common.js /
       内联脚本能拿到对象。打标记让 common.js 跳过路由生命周期、立即自启渲染。 */
    w.__radioStandalone = true;
    document.write(
      '<script src="../js/remote-catalog.js?v=20261219d"><\/script>' +
      '<script src="../js/data.js?v=20261219c"><\/script>' +
      '<script src="../js/store.js?v=20261218e"><\/script>'
    );
  }
})(window);
