/* ============================================================
 * 声波电台 · Cloudflare Worker 流媒体 HTTPS 反代
 * ------------------------------------------------------------
 * 背景：线上页面是 HTTPS，目录里的明文 http 直播流会被 WebKit 当作混合内容拦截
 *       （自动升级 https 失败即丢弃，无法在 PWA 内播放）。本 Worker 由服务端去拉
 *       http 源，再用 https 回传给页面，绕开混合内容限制。
 *
 * 调用方式：
 *   https://<worker 地址>/?u=<encodeURIComponent(目标 http 流地址)>
 *
 * 能力：
 *   - mp3 / aac / Shoutcast(ICY)：直接流式回传，不缓冲、不转码。
 *   - HLS(m3u8)：读取清单，把切片 / 子清单 / EXT-X-KEY / EXT-X-MAP 等地址
 *     全部改写为再次走本代理；子清单递归处理，直到切片走代理流式下载。
 *   - 透传 Range（点播切片续播）；统一放开 CORS。
 * 说明：只代理 http/https；https 源在前端已直连，不会进到这里。
 * ============================================================ */

function cors(request) {
  /* 回显 Origin 并放开凭据：TVB 直播清单/分片靠 Cookie 鉴权，hls.js 需 withCredentials */
  const origin = request.headers.get('Origin') || '*';
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Credentials': 'true',
    'Access-Control-Allow-Methods': 'GET,HEAD,POST,OPTIONS',
    'Access-Control-Allow-Headers': '*'
  };
}

/* 把相对地址按源站基准解析成绝对地址；失败返回 null */
function absUri(ref, base) {
  try { return new URL(ref, base).href; } catch (e) { return null; }
}

/* 生成「再次走本 Worker」的代理地址（selfUrl 只取 origin+pathname，参数由调用方拼） */
function proxied(target, selfOriginPath) {
  const sep = selfOriginPath.indexOf('?') >= 0 ? '&' : '?';
  return selfOriginPath.split('?')[0] + sep + 'u=' + encodeURIComponent(target);
}

/* 判断是否为 HLS 清单：按扩展名 / Content-Type / 文件头 #EXTM3U */
function isManifest(ct, url, bodyHead) {
  if (/\.m3u8(\?|$)/i.test(url)) return true;
  if (/mpegurl|x-mpegurl|vnd\.apple/i.test(ct || '')) return true;
  if (bodyHead && bodyHead.indexOf('#EXTM3U') === 0) return true;
  return false;
}

/* 改写 m3u8 清单：标签行改 URI="..."，普通行改切片/子清单地址 */
function rewriteManifest(text, target, selfOriginPath) {
  return text.split(/\r?\n/).map(function (line) {
    const t = line.trim();
    if (!t) return line;
    if (t.charAt(0) === '#') {
      // #EXT-X-KEY / #EXT-X-MEDIA / #EXT-X-MAP / #EXT-X-I-FRAME-STREAM-INF 等
      return line.replace(/URI="([^"]+)"/g, function (m, ref) {
        const abs = absUri(ref, target);
        return abs ? 'URI="' + proxied(abs, selfOriginPath) + '"' : m;
      });
    }
    const abs = absUri(t, target);
    return abs ? proxied(abs, selfOriginPath) : line;
  }).join('\n');
}

async function handle(request) {
  const url = new URL(request.url);
  const CORS = cors(request);

  if (request.method === 'OPTIONS') {
    return new Response(null, { headers: CORS });
  }

  /* TVB 无线新闻实时流地址：官方 POST 接口未开放浏览器跨域，由 Worker 代为换取。
     前端访问 <PROXY_BASE>/tvb/stream，返回官方 JSON（含带签名的 stream_url）。 */
  if (url.pathname === '/tvb/stream' || url.pathname === '/tvb/stream/') {
    if (request.method !== 'POST' && request.method !== 'GET') {
      return new Response('method not allowed', { status: 405, headers: CORS });
    }
    let upstream;
    try {
      upstream = await fetch('https://news.tvb.com/app/public/live/stream/C', {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'User-Agent': request.headers.get('User-Agent')
            || 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15'
        },
        cf: { cacheTtl: 0 }
      });
    } catch (e) {
      return new Response('upstream error: ' + (e && e.message), { status: 502, headers: CORS });
    }
    return new Response(await upstream.text(), {
      status: upstream.status,
      headers: { ...CORS, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
    });
  }

  const targetRaw = url.searchParams.get('u') || url.searchParams.get('url');
  if (!targetRaw) return new Response('missing u', { status: 400, headers: CORS });

  let target;
  try { target = new URL(targetRaw); }
  catch (e) { return new Response('bad u', { status: 400, headers: CORS }); }
  if (!/^https?:$/.test(target.protocol)) {
    return new Response('only http/https allowed', { status: 400, headers: CORS });
  }

  /* 透传必要请求头：Range 用于点播切片续播；Cookie 用于 TVB Akamai 鉴权；
     UA 用常见手机标识避免被源站拦截 */
  const headers = {
    'User-Agent': request.headers.get('User-Agent')
      || 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15'
  };
  const range = request.headers.get('Range');
  if (range) headers['Range'] = range;
  const accept = request.headers.get('Accept');
  if (accept) headers['Accept'] = accept;
  const cookie = request.headers.get('Cookie');
  if (cookie) headers['Cookie'] = cookie;

  let upstream;
  try {
    upstream = await fetch(target.href, {
      headers: headers,
      redirect: 'follow',
      cf: { cacheTtl: 0 }            // 直播流不做边缘缓存
    });
  } catch (e) {
    return new Response('upstream error: ' + (e && e.message), { status: 502, headers: CORS });
  }

  const ct = upstream.headers.get('content-type') || '';
  const selfOriginPath = url.origin + url.pathname;

  /* 先取一小段判断是否 HLS 清单；清单必须改写地址，其余（音频/切片/密钥）直接流式回传 */
  const head = await upstream.clone().text()
    .then(function (t) { return t.slice(0, 512); })
    .catch(function () { return ''; });

  if (isManifest(ct, target.href, head)) {
    const text = await upstream.text();
    const out = rewriteManifest(text, target.href, selfOriginPath);
    return new Response(out, {
      status: upstream.status,
      headers: {
        ...CORS,
        'Content-Type': 'application/vnd.apple.mpegurl',
        'Cache-Control': 'no-store'
      }
    });
  }

  /* 非清单：原样流式转发，不缓冲；剔除会冲突/已自行设定的响应头，其余保留 */
  const dropHeaders = ['access-control-allow-origin', 'access-control-allow-credentials', 'content-type', 'content-length', 'transfer-encoding', 'content-encoding'];
  const respHeaders = { ...CORS, 'Cache-Control': 'no-store' };
  respHeaders['Content-Type'] = ct || 'audio/mpeg';
  upstream.headers.forEach(function (v, k) {
    if (dropHeaders.indexOf(k.toLowerCase()) >= 0) return;
    respHeaders[k] = v;
  });

  return new Response(upstream.body, { status: upstream.status, headers: respHeaders });
}

export default {
  fetch(request) { return handle(request); }
};
