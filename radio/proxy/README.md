# 电台流 HTTPS 反代（Cloudflare Worker）

## 为什么需要它

线上页面部署在 GitHub Pages，是 **HTTPS**。目录里有一批电台源是明文 **http://** 直播流
（约 473 / 1157 条，含 mp3 / aac / Shoutcast ICY / m3u8）。WebKit 在 HTTPS 页面里会把
这类 http 媒体当作**混合内容**：先尝试自动升级成 https，源站没有 TLS 时直接丢弃，不会以明文放行，
所以在 iPhone 主屏幕 PWA 里点这些台播放不了（浏览器地址栏直接访问流链接属于顶层导航，不受此限制）。

本 Worker 由服务端去拉 http 源，再用 https 回传给页面，绕开混合内容限制；同时给 hls.js 补齐 CORS。

## 工作方式

- 调用：`https://<worker 地址>/?u=<encodeURIComponent(目标 http 流地址)>`
- **mp3 / aac / Shoutcast(ICY)**：流式直转，不缓冲、不转码。
- **HLS(m3u8)**：读取清单，把切片、子清单、`EXT-X-KEY`、`EXT-X-MAP` 等地址改写成再次走本代理；
  子清单递归处理，直到切片经代理下载。
- 只代理 `http/https`；前端对 `https://` 源保持直连，不会进代理。

## 部署步骤

1. 安装 Wrangler（Cloudflare 官方 CLI）：

   ```bash
   npm i -g wrangler
   # 或免安装：npx wrangler
   ```

2. 登录 Cloudflare 账号（浏览器授权）：

   ```bash
   cd radio/proxy
   wrangler login
   ```

3. 部署：

   ```bash
   wrangler deploy
   ```

   成功后控制台会输出 Worker 地址，形如：

   ```
   https://radio-proxy.<你的子域名>.workers.dev
   ```

4. 把该地址填回前端配置：`radio/index.html` 中

   ```js
   window.RADIO_CONFIG.PROXY_BASE = 'https://radio-proxy.<你的子域名>.workers.dev';
   ```

   留空（`''`）= 全部直连，此时 http 流在 PWA 内仍不可播。

## 验证

- 直连类：浏览器打开
  `https://<worker>/?u=http%3A%2F%2Fneidi.homeip.net%3A8080%2F`，应能持续收到音频字节。
- HLS：把一个 http 的 `.m3u8` 地址编码后访问，返回清单里的切片地址应同样指向 `<worker>/?u=...`。

## 备注

- Worker 为开放反代，仅做协议转换；如担心被滥用，可在 `handle()` 里加来源域名白名单。
- 直播流设置了 `Cache-Control: no-store`，不做边缘缓存。
