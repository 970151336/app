# 声波电台 · H5 原型

按参考站（welovemei）的 **Tab 外壳模板 / 导航模板 / 页面路由 / MpKit 广告桥** 结构搭建，UI 与交互对齐 `收音机App原型.html`。电台目录运行时从远程 m3u 实时解析，收藏 / 历史等本地状态走 localStorage。

## 目录结构

```
radio/
├── index.html              # 入口（对齐参考站写法）：meta / 内联闪屏样式 / 静态闪屏 + 框架库 MpTabTemplate.js + 外壳控制器 app.js
├── css/
│   ├── app.css             # 设计变量 + 业务页通用组件（卡片 / chips / 列表 / 地图 / 弹层等）
│   ├── shell.css           # 外壳样式：迷你条 / 播放器 / Sheet / Toast
│   └── material-icons.css  # Material Icons 本地字体（@font-face + 基础图标类），离线可用，替代 Google Fonts CDN
├── static/fonts/
│   └── material-icons.woff2 # 本地图标字体（filled 常规字重，连字形式使用）
├── js/
│   ├── remote-catalog.js   # 【实时目录】fetch 远程 m3u → JS 解析 → window.RADIO_CATALOG；内存 → localStorage 缓存 → 空目录 → 远程热更新（iframe 复用父窗口）
│   ├── data.js             # 数据装配层：合并 catalog 与 UI 静态 mock（评论池 / 地图轮廓 / 音质 / 定时选项），对外暴露 RADIO_DATA
│   ├── store.js            # 本地状态层（收藏 / 历史 / 音质 / 主题 / 定时，localStorage 持久化）
│   ├── common.js          # 页面通用逻辑；RadioUI 为 Proxy，本地方法直连、外壳方法透明转发到宿主；不含弹层/Toast 实现
│   ├── ad.js               # 广告二次封装（基于 MpKit，无桥 / 失败降级 mock 广告）
│   └── app.js              # 外壳控制器：迷你条 / 播放器 / 全局弹层 / Toast / 真实播放核心（mp3/aac 直连，m3u8 走 hls.js）；自身依赖由其动态注入，挂载后经 RadioShellReady 通知入口
├── static/js/
│   └── hls.min.js          # hls.js 本地副本（m3u8 降级解码用），框架模板库已改走远程 CDN
└── pages/
    ├── home.html           # 首页：轮播 / 分类 / 热门 / 推荐 / 最近收听
    ├── library.html        # 电台库：类型 + 地区筛选 / 热度·频率排序
    ├── listeners.html      # 听友：全球地图 / 在线状态 / 动态流 / 听友卡片
    ├── favorites.html      # 收藏：编辑 / 删除 / 空状态
    ├── profile.html        # 我的：统计 / 定时 / 音质 / 主题 / 缓存 / 关于
    ├── search.html         # 搜索：热门词 / 历史 / 结果
    ├── detail.html         # 详情：电台信息 / 节目单 / 评论
    └── history.html       # 收听历史：列表 / 清空确认
```

## 路由与页面约定

- 职责划分（对齐参考站）：`index.html` 负责闪屏与**路由初始化**（`TABS / THEME / MpTabRouter.init` + 闪屏淡出）；`js/app.js` 只负责外壳 UI 与交互（迷你条 / 播放器 / 全局弹层 / Toast / 播放核心）；导航模板 / 页面路由 / MpKit 由框架库按 `STATIC_URL` 自动加载。外壳自身依赖 `data.js / store.js` 由 `app.js` 动态注入，挂载完成后经 `window.RadioShellReady` 通知入口再做路由初始化。
- 弹层与 Toast 唯一实现位于外壳 `app.js`；`common.js` 仅做桥接转发，不维护本地弹层。
- 业务页在独立 iframe 内运行，每个页面自带 `MpPageRouter.js` 作为路由桥；页面通过 `RadioUI.*` 调用外壳能力。
- 根 Tab 页在 `onShow` 调 `MpSetNavBarHidden(true)` 隐藏路由导航栏；子页（搜索 / 详情 / 历史）保留导航栏，标题由路由提供，右侧按钮用 `MpSetNavRightBar(html)`。
- 生命周期：`RadioUI.bindLifeCycle({ onLoad, onShow, onHide })`，对应 `MpPageLifeCycle`。

## 数据与播放

### 电台目录（运行时实时拉取）

`js/remote-catalog.js` fetch 远程 m3u 并在浏览器内解析，生成 `window.RADIO_CATALOG`：

- 数据源：`https://970151336.github.io/task/data/liveradio.m3u`（上游每日测活生成）
- 取数顺序：内存已有目录 → localStorage 缓存（`sw_catalog_cache`，上次成功的真实数据）→ 空目录启动；随后异步拉远程，成功后原地更新内存 + 写回缓存 + 通知各页刷新，失败/超时静默保留现有数据
- 业务页在 iframe 内，直接复用父窗口已加载的目录，不会重复请求
- 注意：需经 HTTP 服务访问，`file://` 下浏览器不允许跨域 XHR

每条电台字段：`id / name / freq / cat / area / lang / votes / host / letter / color / desc / logo / url / fmt / prog`。

- `fmt`：`mp3 / m3u8 / aac / flv / other`，决定播放走直连还是 HLS。
- `cat`：由名称关键词（中英双语）规则归类；未命中归入「综合」。
- `area`：取 m3u 的 `group-title`，去掉「广播」后缀并做港台全国特例映射。
- `prog` 为空数组时，详情页显示「本台暂未提供节目单」占位。

`RADIO_DATA.STATIONS / BANNERS / LISTENERS / CATS / AREAS` 来自 catalog；`COMMENT_POOL / LAND_PATHS / QUALITIES / TIMER_OPTS / REASON_BY_CAT` 为 UI 静态 mock；`byId(id)` 按 id 取电台。

### 真实播放

- `mp3 / aac`：`<audio>` 直连流地址。
- `m3u8 (HLS)`：优先 hls.js 解码；不支持 hls.js 时回退系统原生 HLS（iOS Safari）；都不支持则提示「当前浏览器不支持该直播格式」。
- 注意：hls.js 通过 XHR 拉取 m3u8 清单，**受跨域(CORS)限制**；若电台 CDN 未返回 `Access-Control-Allow-Origin`，浏览器内会加载失败。原生 WebView 内可放宽安全策略，或在服务端加一层 CORS 代理转发流地址。

收藏 / 历史 / 评论当前走 `localStorage`（`store.js`），接入账号体系后可平滑替换为接口读写。

## 广告封装（`js/ad.js`）

- `RadioAd.loadAd(adItem)`：优先走原生桥 `MpKit.loadNativeAd(adDiv, { success, fail })`；
  无原生桥、拉取失败或环境不支持时，降级渲染同款 mock 横幅占位（不触发原生请求）。
- `RadioAd.fullAd()`：原生插屏 `MpKit.fullAd(...)`，失败降级 mock 插屏。
- 广告位容器需带 `data-intercept` 属性，脚本自动加载；每个页面广告位 id 保持唯一。
- 上线前删除 `ad.js` 内调试摘要（`loadNativeAd:...` 一行）。

## 本地运行

任意静态服务器指向本目录即可，例如：

```bash
cd radio
python3 -m http.server 8765
# 浏览器打开 http://127.0.0.1:8765/
```
