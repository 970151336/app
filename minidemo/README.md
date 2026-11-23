# PWA 演示（MpTabTemplate + MPNavTemplate + MpPageRouter）

用三个存量库拼的 App Shell，外面再套一层 PWA：manifest、Service Worker、安装提示、缓存面板。

## 跑起来

```bash
./start.sh          # 默认 8787
open http://localhost:8787/
```

必须用 `localhost` 或 **https** 访问 —— 局域网 IP / http 域名下 `Service Worker` 不会注册，安装事件也不会派发。

也可以直接走系统自带的 Apache：

```
http://localhost/ghapp/minidemo/
```

站点目录里的文件必须对其他用户可读，否则 Apache（`_www` 用户）会返回 403 Forbidden：

```bash
chmod -R a+rwX /Library/WebServer/Documents/ghapp/minidemo
```

## 结构

```
index.html              宿主：MpTabRouter.init({ TABS, THEME, BASE })
manifest.json    start_url / scope / display / 192+512+maskable 图标
sw.js                   预缓存 App Shell；远端库 opaque 缓存；INFO / CLEAR / SKIP_WAITING 消息
js/pwa-host.js          宿主侧 PWA 能力，业务页通过 window.top.__pwaApp 调用
pages/page.css          页面通用样式（深色，含导航栏/TabBar 留白）
pages/page.js           页面公共工具（PAGE.host / state / watch / toast / right / log）
pages/home.html         Tab1 首页
pages/discover.html     Tab2 发现（卡片 → detail）
pages/mine.html         Tab3 我的（PWA 面板入口）
pages/detail.html       通用详情子页（演示 push / 生命周期 / 栈深）
pages/pwa.html          能力面板（SW 版本、缓存分组、更新、持久化）
pages/about.html        关于
offline.html            导航离线兜底
icons/                  图标
```

## 三个库怎么用

宿主（`index.html`）：

```js
MpTabRouter.init({
  APP_TITLE: 'PWA 演示',
  BASE: new URL('./', location.href).href,
  TABS: [
    { key: 'home', title: '首页', path: './pages/home.html' },
    { key: 'hot',  title: '发现', path: './pages/discover.html' },
    { key: 'mine', title: '我的', path: './pages/mine.html' }
  ],
  THEME: { primary: '#ff6a3d', bg: '#0e0e11' },
  SCROLL_MEMORY: true
});
```

业务页（`pages/*.html`）必须做两件事：

```html
<script src="http://129.204.117.172/static/js/MpPageRouter.js"></script>
<script>
  MpPageLifeCycle.init({
    onLoad: function (data) { /* 只派发一次，data 来自 navigateTo */ },
    onShow: function (data, stackLength) { },
    onHide: function (data) { },
    onDestroy: function () { }
  });
</script>
```

页面里可用的路由/导航方法（由路由层挂到页面 window）：

| 方法 | 作用 |
| --- | --- |
| `MpNavigateTo(path, title, data)` | 压入子页面 |
| `MpBack()` / `MpGoHome()` | 返回上一层 / 回本 Tab 根页 |
| `MpSetNavTitle(text)` | 改导航栏标题 |
| `MpSetNavRightBar(html)` / `MpSetNavLeftBar(html)` | 导航栏左右按钮（按页保存） |
| `MpSetTabbarSelectIndex(i)` | 切 Tab |
| `MpSetSwipeBackEnabled(false)` | 本页禁用边缘右滑返回 |
| `MpSetSwipeEdgeWidth(px)` / `MpSetSwipeEdgeTop(px)` | 调手势捕获区 |

注意：导航控制器是 `iframe.srcdoc` + `<base>`，**业务页里所有相对路径都以应用根目录为基准**（所以写 `./pages/page.css`、`./icons/icon-192.png`）。

## PWA 层要点

- `sw.js` 安装时预缓存 Shell；三个远端库没有 CORS 头，用 `fetch(url, { mode: 'no-cors' })` 存 opaque response。
- 导航请求网络优先（2.5s 超时回落缓存），静态资源缓存优先。
- 新版本不自动 `skipWaiting`，由能力面板触发 `SKIP_WAITING` 再接管，避免页面资源版本错乱。
- `beforeinstallprompt` 在宿主 `index.html` 上接收，安装按钮放在宿主顶层（底部提示条 + 各页面按钮共用 `__pwaApp.install()`）。
- iOS 没有安装事件，只能 Safari 分享菜单「添加到主屏幕」；`apple-touch-icon` 用的是 180 图标。

## 已知取舍

- 图标与插画全部本地静态资源，不依赖第三方 CDN，保证离线完整。
- 三个库仍从 `129.204.117.172` 直连；若要完全离线可用，把三个 js 下载到本地并在 `sw.js` 预缓存里换成相对路径即可（`MpTabTemplate` 支持 `STATIC_URL`）。
- 页面滚动用 window 滚动，才能命中壳层的 Tab 滚动位置记忆。
