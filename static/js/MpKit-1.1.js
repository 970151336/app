
// 立即执行，确保在DOM渲染前设置viewport
(function() {
    // 查找现有viewport标签并移除
    const mpViewportTag = document.querySelector('meta[name="viewport"]');
    if (mpViewportTag) {
        mpViewportTag.remove();
    }

    const mpMeta = document.createElement('meta');
    mpMeta.name = 'viewport';
    mpMeta.content = 'width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover';
    document.head.appendChild(mpMeta);

    const mpStyle = document.createElement('style');
    mpStyle.textContent = `body {
                            -webkit-user-select: none;
                            -moz-user-select: none;
                            -ms-user-select: none;
                            user-select: none;
                          }
                          img {
                            user-drag: none;
                            -webkit-user-drag: none; 
                            user-select: none;
                            -webkit-user-select: none;
                          }`;
    document.head.appendChild(mpStyle);
})();

class MpKit {
    //{ requestId: { callbacks, isSending } }
    static requests = {};
    static COMMAND_TYPES = {
        App_Log: "log",
        App_EvalJS: "evalJS",
        Open_App: "app",
        Close_Page: "back",
        Open_Page: "web",
        FullScreen_Ad: "full",
        Load_Native_Ad: "loadNative",
        Refresh_Native_View: "native"
    };
    static generateRequestId() {
        return Date.now() + '_' + Math.floor(Math.random() * 100000);
    }
    static cleanRequest(requestId) {
        if (MpKit.requests[requestId]) {
            delete MpKit.requests[requestId];
        }
    }
    static cleanExpiredRequests() {
        const now = Date.now();
        const requestIds = Object.keys(MpKit.requests);
        for (const requestId of requestIds) {
            try {
                const reqTime = parseInt(requestId.split('_')[0]);
                if (now - reqTime > 30*1000) {
                    MpKit.cleanRequest(requestId);
                }
            } catch (e) {
                MpKit.cleanRequest(requestId);
            }
        }
    }

    /**
     * 私有：校验广告位是否符合「延伸广告」滚动容器规则（零高度 + 横向可滚 + iOS 可建滚动容器）
     * 仅由 loadNativeAd 内部调用，外部页面无需自行判断；逐条过程直接输出到 console。
     * @param {HTMLElement} adDiv 广告容器DOM
     * @returns {{ok:true,width:number,clientWidth:number,height:number,childWidth:number,scrollable:number}|{ok:false,reason:string}}
     */
    static #checkAdSlot(adDiv) {
        //const say = (msg) => console.log('%c [MpKit.checkAdSlot] ' + msg, 'color: #888;');
        const say = function (msg) {};
        const no = (reason) => {
            say('✗ 拦截：' + reason);
            return { ok: false, reason };
        };
        say('—— 开始校验 ——');

        // ① 有节点、有 ID
        if (!adDiv || adDiv.nodeType !== 1) return no('节点不存在');
        if (!adDiv.id) return no('没有 ID，原生端找不到');
        say('① ID = ' + adDiv.id + '   ✓');

        const cs = getComputedStyle(adDiv);

        // ② overflow-x 允许滚动
        const ox = cs.overflowX;
        const oxOk = (ox === 'scroll' || ox === 'auto' || ox === 'overlay');
        say('② overflow-x = ' + ox + (oxOk ? '   ✓' : '   ✗'));
        if (cs.display === 'none') return no('display:none，量不到尺寸');
        if (!oxOk) return no('overflow-x=' + ox + '，不可滚动');

        // ③ 子元素有高度或有内容，且宽于父元素的内容区（clientWidth 不含滚动条）
        const child = adDiv.firstElementChild;
        if (!child) return no('没有子元素');
        // 父容器 height:0 时，子元素 height:100% 也为 0，量高度无效；
        // 因此「有高度 或 有非空白文本」满足其一即可，全无则 iOS 建不了滚动容器。
        const childRect = child.getBoundingClientRect();
        const hasContent = !!child.textContent && !!child.textContent.trim();
        if (!(childRect.height > 0 || hasContent)) {
            return no('子元素既没有高度也没有内容，iOS 无法创建滚动容器');
        }

        const parentW = adDiv.clientWidth;
        const childW = childRect.width;
        const wider = childW > parentW + 0.5;
        say('③ 父内容区 ' + parentW + ' / 子宽 ' + childW.toFixed(2) + (wider ? '   ✓' : '   ✗'));
        if (parentW < 1) return no('父元素宽度为 0');
        if (!wider) return no('子元素没有超出父级');

        // ④ 实测可滚距离
        const byScroll = adDiv.scrollWidth - adDiv.clientWidth;
        const byGeom = childW - parentW;
        const scrollable = Math.max(byScroll, byGeom);
        say('④ scrollWidth-clientWidth = ' + byScroll + ' / 几何差 = ' + byGeom.toFixed(2));
        say('   取较大值 = ' + scrollable.toFixed(2) + (scrollable > 0 ? '   ✓' : '   ✗'));
        if (scrollable <= 0) return no('实测无横向滚动距离');

        say('—— 全部通过 ——');
        return {
            ok: true,
            width: adDiv.offsetWidth,
            clientWidth: adDiv.clientWidth,
            height: adDiv.offsetHeight,
            childWidth: Math.round(childW),
            scrollable: Math.round(scrollable)
        };
    }

    /**
     * 加载原生广告（传递广告位置/ID给iOS）
     * 发原生消息前先执行 checkAdSlot 校验，不合规直接 fail 返回，不发消息。
     * @param {HTMLElement} adDiv 广告容器DOM
     * @param {object} callbacks 成功/失败回调
     * @returns {boolean} 是否成功发起请求
     */
    /*
        MpKit.loadNativeAd(adItem,{
        success: (res) => {
            console.log('原生广告拉取成功', res);
        },
        fail: (err) => {
            console.warn('广告加载失败', err);
        }
    })
    */
    static loadNativeAd(adDiv, callbacks = {}) {
        const check = MpKit.#checkAdSlot(adDiv);
        if (!check.ok) {
            const err = {
                code: -4,
                message: '广告位不符合原生广告规则(' + check.reason + ')'
            };
            console.log('%c [MpKit] loadNativeAd 失败：' + err.message, 'color: red; font-weight: bold;');
            callbacks?.fail?.(err);
            return false;
        }
        const rect = adDiv.getBoundingClientRect();
        const frame = {
            x: rect.left,
            y: rect.top,
            width: rect.width,
            height: rect.height
        };
        const body = {
            type: MpKit.COMMAND_TYPES.Load_Native_Ad,
            frame: frame,
            id: adDiv.id
        };
        //加载成功后自动调用刷新网页+原生视图
        const wrappedCallbacks = {
            success: (data) => {
                MpKit.updateWebNative(data);
                callbacks.success?.(data);
            },
            fail: (err) => {
                callbacks.fail?.(err);
                //console.log('广告加载失败:', err);
            }
        };
        return MpSendNativeMessage(body, wrappedCallbacks);
    }

    /**
     * 刷新网页+原生视图（先更新网页广告容器尺寸，再刷新原生视图）
     * @param {object} body 视图更新参数 { id: 广告容器ID, frame: { height/width/x/y } }
     */
    static updateWebNative(body) {
        const adId = body.id;
        const frame = body.frame || {};
        const adDiv = document.getElementById(adId);
        try {
            const height = frame.height || 0;
            adDiv.style.height = `${height}px`;
            MpKit.updateNativeView(adDiv, 0);
        } catch (e) {
            console.log(`[MpKit] updateWebNative失败:`, e);
        }
    }

    /**
     * 仅仅刷新原生视图
     * @param {HTMLElement} adDiv 广告容器DOM
     * @param {number} delay 延迟执行时间（ms），默认250ms
     * @param {object} callbacks 成功/失败回调
     */
    static updateNativeView(adDiv, delay = 250, callbacks = {}) {
        const rect = adDiv.getBoundingClientRect();
        const intercept = adDiv.dataset.intercept ? (adDiv.dataset.intercept === 'true') : false;
        const frame = {
            x: rect.left,
            y: rect.top,
            width: rect.width,
            height: rect.height
        };
        const body = {
            type: MpKit.COMMAND_TYPES.Refresh_Native_View,
            frame: frame,
            id: adDiv.id,
            intercept: intercept
        };
        setTimeout(function(){
            MpSendNativeMessage(body);
        }, delay);
    }

    static fullAd(callbacks = {}) {
        const body = {
            type: MpKit.COMMAND_TYPES.FullScreen_Ad
        }
        return MpSendNativeMessage(body, callbacks);
    }

    static openPage(params, callbacks = {}) {
        const body = {
            type: MpKit.COMMAND_TYPES.Open_Page,
            ...params
        }
        return MpSendNativeMessage(body, callbacks);
    }

    // close page 返回多少个界面 0/1=> back 最多只能到根目录
    static closePage(level = 0, callbacks = {}) {
        const body = {
            type: MpKit.COMMAND_TYPES.Close_Page,
            level: level
        }
        return MpSendNativeMessage(body, callbacks);
    }

    // open app
    static openApp(url, callbacks = {}) {
        const body = {
            type: MpKit.COMMAND_TYPES.Open_App,
            url: url
        }
        return MpSendNativeMessage(body, callbacks);
    }

    static appEvalJS(js, delay = 0, callbacks = {}) {
        const body = {
            type: MpKit.COMMAND_TYPES.App_EvalJS,
            js: js,
            delay: delay
        }
        return MpSendNativeMessage(body, callbacks);
    }

    static nativeLog(params, callbacks = {}) {
        const body = {
            type: MpKit.COMMAND_TYPES.App_Log,
            obj: params,
        }
        return MpSendNativeMessage(body, callbacks);
    }

    // 脚本 B（监听通知）
    // window.addEventListener(name, (event) => {
    //     //console.log('收到事件:', event.detail.message);
    //     //console.log('事件数据:', event.detail.data);
    // });
    // 脚本 A（发通知）
    static triggerEvent(name, obj) {
        const customEvent = new CustomEvent(name, {
            detail: {
                message: name + '事件触发了！',
                data: obj
            }
        });
        window.dispatchEvent(customEvent);
    }
    /*
     MpKit.appEnterBackgroundDuration( // 进入前台的回调函数
                     (currentTime, duration, hiddenTime) => {
                         console.log(`页面于 ${currentTime.toLocaleTimeString()} 返回前台`);
                         console.log(`在后台停留了 ${Math.round(duration)} 秒`);
                     },
                     // 进入后台的回调函数
                     (hiddenTime) => {
                         console.log(`页面于 ${hiddenTime.toLocaleTimeString()} 进入后台`);
                     });
      */
    static appEnterBackgroundDuration(foregroundCallback, backgroundCallback) {
        let lastHiddenTime = null;

        function handleVisibilityChange() {
            if (document.hidden) {
                lastHiddenTime = new Date();
                if (typeof backgroundCallback === 'function') {
                    backgroundCallback(lastHiddenTime);
                }
            } else {
                if (lastHiddenTime && typeof foregroundCallback === 'function') {
                    document.removeEventListener('visibilitychange', handleVisibilityChange);
                    const currentTime = new Date();
                    const duration = currentTime - lastHiddenTime;
                    foregroundCallback(currentTime, duration * 0.001, lastHiddenTime);
                }
                lastHiddenTime = null;
            }
        }
        document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    /*
          MpKit.loadNativeAd(adItem);
          MpKit.jumpTarger('../login/index',{'a':'11'});
          MpKit.jumpTarger('./player.html',{'a':'11'});
          MpKit.jumpTarger('player.html',{'a':'11'});
          MpKit.jumpTarger('v2/player.html',{'a':'11'});
          MpKit.jumpTarger(null,{'a':'11'});
          MpKit.jumpTarger('',{'a':'11'});
          MpKit.jumpTarger('https://www.doubao.com/chat/31667726756443138?',{'a':'11'});
          MpKit.jumpTarger('https://www.doubao.com/chat/31667726756443138?a=1',{'a':'11'});
      */
    static jumpTarger(targetHtml = '', params = {}) {
        function getTargetUrl(target, params) {
            if (targetHtml === null || targetHtml === '') {
                const url = new URL(window.location.href);
                Object.entries(params).forEach(([key, value]) => {
                    url.searchParams.set(key, value);
                });
                console.log('跳转到:', url.href);
                return url.href;
            }

            const lowerTarget = targetHtml.toLowerCase();
            const isUrl = lowerTarget.includes('http://') || lowerTarget.includes('https://');
            if (isUrl) {
                const url = new URL(targetHtml);
                Object.entries(params).forEach(([key, value]) => {
                    url.searchParams.set(key, value);
                });
                console.log('跳转到:', url.href);
                return url.href;
            }

            const url = new URL(window.location.href);
            const newUrlObject = new URL(targetHtml, window.location.href);
            url.pathname = newUrlObject.pathname;
            Object.entries(params).forEach(([key, value]) => {
                url.searchParams.set(key, value);
            });
            console.log('跳转到:', url.href);
            return url.href;
        }
        const newUrl = getTargetUrl(targetHtml, params);
        const body = { "url": newUrl };
        Object.assign(body, params);

        const isSuccess = MpSendNativeMessage(body, {});
        if (isSuccess) return;
        window.location.href = newUrl;
    }

    static backPage(level = 0) {
        const isSuccess = MpSendNativeMessage({ type: MpKit.COMMAND_TYPES.Close_Page, level: level }, {});
        if (isSuccess) return;
        if (level > 0) history.go(-level);
        else history.go(-1);
    }
}

function MpConsoleLog(message, ...optionalParams) {
    // 精准获取调用者的位置
    const getCallerPosition = () => {
        try {
            throw new Error();
        } catch (e) {
            const stackLines = e.stack.split('\n');
            // 过滤掉自身调用栈，找到真实调用者
            const callerLine = stackLines.find(line =>
                !line.includes('MpConsoleLog') && !line.includes('getCallerPosition')
            );

            if (callerLine) {
                const match = callerLine.match(/(?:\()?(.*):(\d+):(\d+)(?:\))?/);
                if (match) {
                    const [, file, line, col] = match;
                    const fileName = file.split('/').pop() || file;
                    return ` [${fileName}|${line}|${col}]`;
                }
            }
            return '';
        }
    };
    const now = new Date();
    // 自定义时间格式：HH:mm:ss.SSS
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    const milliseconds = String(now.getMilliseconds()).padStart(3, '0');
    const timestamp = `[${hours}:${minutes}:${seconds}.${milliseconds}]`;

    // 带样式输出日志
    console.log(`${timestamp}${getCallerPosition()}`, message, ...optionalParams);
}

function MpSendNativeMessage(params, callbacks = {}) {
    const date = (new Date()).toLocaleString('zh-CN', {hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 2,});
    const requestId = MpKit.generateRequestId();
    MpKit.requests[requestId] = {
        callbacks: {
            success: callbacks.success || (() => {}),
            fail: callbacks.fail || ((err) => console.log(body.type+'回调失败:', err))
        },
        isSending: true
    };
    const body = {
        requestId: requestId,
        timeout: 30*1000,
        ...params
    };

    try {
        if (typeof window.webkit === 'object' && typeof window.webkit.messageHandlers === 'object' && typeof window.webkit.messageHandlers.nativeReceiver === 'object') {
            window.webkit.messageHandlers.nativeReceiver.postMessage(body);
            console.log("%c ["+date+'🌐MpSendNativeMessage]-> '+JSON.stringify(body), "color: green; font-weight: bold;");
            // 超时保护逻辑
            setTimeout(() => {
                const request = MpKit.requests[requestId];
                if (request?.isSending) {
                    request.isSending = false;
                    const err = {
                        code: -10,
                        message: `不支持回调,调用超时 -> ${JSON.stringify(body)}`
                    };
                    request.callbacks.fail(err);
                    MpKit.cleanRequest(requestId);
                }
            }, body.timeout);
            return true
        } else {
            console.log("%c ["+date+'🌐MpSendNativeMessage](当前环境不支持)-> '+JSON.stringify(body), "color: red; font-weight: bold;");
            const err = { code: -2, message: '当前环境不支持' };
            MpKit.requests[requestId].callbacks.fail(err);
            MpKit.cleanRequest(requestId);
            return false
        }
    } catch (e) {
        console.error("%c ["+date+'🌐MpSendNativeMessage](发送失败:'+e.message+')-> '+JSON.stringify(body), "color: red; font-weight: bold;");
        const err = { code: -1, message: `发送失败: ${e.message}` };
        MpKit.requests[requestId].callbacks.fail(err);
        MpKit.cleanRequest(requestId);
        return false;
    }
    return false;
}
function postNativeMessage(body) {
    return MpSendNativeMessage(body);
}

function MpReceiveNativeMessage(body) {
    const date = (new Date()).toLocaleString('zh-CN', {hour: '2-digit', minute: '2-digit', second: '2-digit', fractionalSecondDigits: 2,});
    console.log("%c ["+date+'📱MpReceiveNativeMessage]-> '+JSON.stringify(body), "color: green; font-weight: bold;");

    const data = body || {};
    const {
        requestId = "",
        status = "",
        error = { code: -3, message: '未知错误' },
        type = ""
    } = data;
    // type: 'loadNativeCallback',
    // frame: frame,
    // id: adDiv.id
    // requestId:

    // status: ''

    // 适配1.0,1.0没有回掉功能，全部超时处理
    if (type === 'loadNative') {
        MpKit.updateWebNative(data);
        return true;
    }
    if (type === 'removeNative') {
        const adDiv = document.getElementById(data.id);
        if (adDiv) adDiv.style.height = "0px";
        return true;
    }
    // 标记请求完成，避免超时回调重复执行
    const request = MpKit.requests[requestId];
    request.isSending = false;
    switch (status) {
        case 'success':
            typeof request.callbacks.success === 'function' && request.callbacks.success(data);
            break;
        case 'fail':
            typeof request.callbacks.fail === 'function' && request.callbacks.fail(error);
            break;
        default:
            console.log(`[MpKit] 未知的回调状态: ${status} | body:${body}`);
    }
    MpKit.cleanRequest(requestId);
    return true;
}
function receiveNativeMessage(body) {
    return MpReceiveNativeMessage(body);
}

// 定时清理任务（每分钟执行一次，防止内存泄漏）
// setInterval(() => MpKit.cleanExpiredRequests(), 60000);

const MpParams = Object.fromEntries(new URLSearchParams(window.location.search));
const MpDev = MpUrlParameterValue('dev',0);

function MpUrlParameterValue(key,defaultValue=''){
    return MpParams[key]? MpParams[key] : defaultValue;
}
function getCookie(name) {
    const value = `; ${document.cookie}`;
    const parts = value.split(`; ${name}=`);
    if (parts.length === 2) return parts.pop().split(';').shift();
}
const isDark = getCookie('vConsole_theme');
function injectScript(){
    // const script = document.createElement('script');
    // script.src = "https://cdn.jsdelivr.net/npm/eruda";
    // script.src = '../static/js/eruda-3.4.1.js';
    // script.onload = () => eruda.init();
    // document.body.appendChild(script);
    localStorage.setItem('vConsole_switch_y', screen.height*0.5);

    const script = document.createElement('script');
    //script.src = 'https://unpkg.com/vconsole@latest/dist/vconsole.min.js';
    script.src = 'https://970151336.github.io/app/static/js/vconsole-3.15.1.min.js';
    script.onload = () => {
        if (MpDev == 1) {
            new VConsole();
        } else {
            new VConsole({ theme:'dark' });
        }
        if (isDark == 1) MpConsoleLog('测试设备');
        // setTimeout(() => {
        const switchElement = document.querySelector('.vc-switch');
        if (switchElement) {
            if (MpDev == 1){
                switchElement.textContent = 'DebugMode';
            }else {
                switchElement.style.backgroundColor = 'rgba(28, 122, 231, 0.9)';
                switchElement.textContent = 'TestDevice';
            }
        }
        // }, 1000);
    };
    document.body.appendChild(script);
    console.log('文档已加载完成，注入vconsole脚本');
}

if (MpDev == 1 || isDark == 1){
    // 检查文档当前的加载状态
    if (document.readyState === 'complete' || document.readyState === 'interactive') {
        // 文档已加载完成（complete：所有资源加载完；interactive：DOM已就绪）
        injectScript();
    } else {
        // 文档未加载完成，监听DOMContentLoaded事件（DOM就绪后触发）
        document.addEventListener('DOMContentLoaded', injectScript);
    }
}