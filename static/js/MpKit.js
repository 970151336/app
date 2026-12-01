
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

class MpKit{

    // nativeAd 以后通过设置adDiv的css，app端不用处理
    static loadNativeAd(adDiv,radius,color){
        var rect = adDiv.getBoundingClientRect();
        var frame = {x: rect.left, y: rect.top, width: rect.width, height: rect.height};
        //var obj = {"type":"loadNative", "frame":frame,"id":adDiv.id,"color":"0.11|0.11|0.12|1.0","radius":8};
        var obj = {"type":"loadNative", "frame":frame,"id":adDiv.id};
        if (color) obj['color'] = color;
        if (radius) obj['radius'] = radius;
        MpSendNativeMessage(obj);
    }
    //刷新视图（网页和原生）
    static updateWebNative(body){
        var adDiv = document.getElementById(body['id']);
        adDiv.style.height = body['frame']['height']+"px";
        this.updateNativeView(adDiv,0);
    }
    //仅仅刷新原生视图
    static updateNativeView(adDiv,delay=250){
        var rect = adDiv.getBoundingClientRect();
        var intercept = adDiv.dataset.intercept ? (adDiv.dataset.intercept === 'true') : false;
        var frame = {x: rect.left, y: rect.top, width: rect.width, height: rect.height};
        var obj = {"type":"native", "frame":frame,"id":adDiv.id,'intercept':intercept};
        setTimeout(function(){
            MpSendNativeMessage(obj);
        }, delay);
    }

    //fullAd
    static fullAd(){
        const obj = {"type":"full"};
        MpSendNativeMessage(obj);
    }

    //removeNative 以后通过设置adDiv的remove()，app端不用处理
    static removeNativeAd(adDiv){
        //const obj = {"type":"removeNative", "id":adDiv.id};
        var obj = {"type":"removeNative"};
        if (adDiv) obj['id'] = adDiv.id;
        MpSendNativeMessage(obj);
    }
    //hiddenNative
    static hiddenNativeAd(hidden=true,adDiv){
        //const obj = {"type":"hiddenNative", "hidden":true,"id":adDiv.id};
        var obj = {"type":"hiddenNative","hidden":hidden};
        if (adDiv) obj['id'] = adDiv.id;
        MpSendNativeMessage(obj);
    }
    //open page
    static openPage(obj){
        // const obj = {"type":"web","nav":1,"url":"https://www.baidu.com/","title":"backgroundColor"}; //title is null will auto
        const body = {"type":"web"};
        Object.assign(obj, body);
        return MpSendNativeMessage(obj);
    }
    // close page 返回多少个界面 0/1=> back 最多只能到根目录
    static closePage(level=0){
        const obj = {"type":"back","level":level};
        return MpSendNativeMessage(obj);
    }
    // open app
    static openApp(url){
        // const obj = {"type":"app", "url":"https://apps.apple.com/cn/app/id6740514825"};
        var obj = {"type":"app","url":url};
        MpSendNativeMessage(obj);
    }
    static appEvalJS(js,delay=0){
        // const obj = {"type":"app", "url":"https://apps.apple.com/cn/app/id6740514825"};
        var obj = {"type":"evalJS","js":js,'delay':delay};
        MpSendNativeMessage(obj);
    }
    // set backgroundColor
    static setBackgroundColor(color="0.94|0.69|0.00|1.0"){
        const obj = {"type":"backgroundColor","color":color};
        MpSendNativeMessage(obj);
    }

    static nativeLog(body) {
        var obj = {"type":"log", "obj":body};
        MpSendNativeMessage(obj);
    }

    // 监听自定义事件
    // window.addEventListener(name, (event) => {
    //     //console.log('收到事件:', event.detail.message);
    //     //console.log('事件数据:', event.detail.data);
    // });
    // 脚本 A（触发事件的脚本）
    static triggerEvent(name,obj) {
        // 创建自定义事件
        const customEvent = new CustomEvent(name, {
            detail: {
                message: name+'事件触发了！',
                data: obj
            }
        });

        // 派发事件到全局 window 对象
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

        // 处理可见性变化的事件处理函数
        function handleVisibilityChange() {
            if (document.hidden) {
                // 页面进入后台
                lastHiddenTime = new Date();
                if (typeof backgroundCallback === 'function') {
                    backgroundCallback(lastHiddenTime);
                }
            } else {
                // 页面返回前台
                if (lastHiddenTime && typeof foregroundCallback === 'function') {
                    document.removeEventListener('visibilitychange', handleVisibilityChange);

                    const currentTime = new Date();
                    const duration = currentTime - lastHiddenTime; // 处于后台的毫秒数
                    foregroundCallback(currentTime, duration*0.001, lastHiddenTime);
                }
                lastHiddenTime = null;
            }
        }
        // 添加事件监听
        document.addEventListener('visibilitychange', handleVisibilityChange);
        // 返回一个用于移除监听的函数
        // return function removeListener() {
        //     document.removeEventListener('visibilitychange', handleVisibilityChange);
        // };
    }
    /*
        MpKit.loadNativeAd(adItem,0,"1.0|1.0|1.0|1.0");
        MpKit.jumpTarger('../login/index',{'a':'11'});
        MpKit.jumpTarger('./player.html',{'a':'11'});
        MpKit.jumpTarger('player.html',{'a':'11'});
        MpKit.jumpTarger('v2/player.html',{'a':'11'});
        MpKit.jumpTarger(null,{'a':'11'});
        MpKit.jumpTarger('',{'a':'11'});
        MpKit.jumpTarger('https://www.doubao.com/chat/31667726756443138?',{'a':'11'});
        MpKit.jumpTarger('https://www.doubao.com/chat/31667726756443138?a=1',{'a':'11'});
    */
    static jumpTarger(targetHtml='',params={}){
        function getTargetUrl(target,params){
            if (targetHtml === null || targetHtml === ''){
                const url = new URL(window.location.href);
                Object.entries(params).forEach(([key, value]) => {
                    url.searchParams.set(key, value);
                });
                console.log('跳转到:', url.href);
                return url.href;
            }

            // 将目标地址转为小写，以便进行不区分大小写的判断
            const lowerTarget = targetHtml.toLowerCase();
            // 简单判断：是否包含 'http' 或 '.html'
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
            //根据当前文件的定位来targerHtml，来定位，比如 './player' '../player'
            //url.pathname = url.pathname.replace('h5/funtest', `/h5/${type}`);
            // 要修改路径，我们需要创建一个新的 URL 对象，将相对路径作为第二个参数。
            // 这样可以正确处理 ./ ../ 等相对路径。
            const newUrlObject = new URL(targetHtml, window.location.href);
            url.pathname = newUrlObject.pathname;
            Object.entries(params).forEach(([key, value]) => {
                url.searchParams.set(key, value);
            });
            console.log('跳转到:', url.href);
            return url.href;
        }
        const newUrl = getTargetUrl(targetHtml,params);
        const body = {"url":newUrl};
        Object.assign(body, params);

        const isSuccess = MpKit.openPage(body);
        if (isSuccess) return;

        window.location.href = newUrl;
    }
    static backPage(level=0){
        const isSuccess = MpKit.closePage(level);
        if (isSuccess) return;
        //history.go(n)	跳转到历史记录中相对当前位置的第 n 页（n 为数字）：
        //  n > 0：前进 n 页
        //  n < 0：后退 n 页
        //  n = 0：刷新当前页
        if (level > 0) history.go(-level);
        else  history.go(-1);
    }



}

const MpParams = Object.fromEntries(new URLSearchParams(window.location.search));
const MpDev = MpUrlParameterValue('dev',0);

function MpUrlParameterValue(key,defaultValue=''){
   return MpParams[key]? MpParams[key] : defaultValue;
}

function receiveNativeMessage(body) {
    return MpReceiveNativeMessage(body);
}
function postNativeMessage(body) {
    return MpSendNativeMessage(body);
}
function MpConsoleLog(message, ...optionalParams) {
    // 精准获取 MpConsoleLog 调用者的位置
    const getCallerPosition = () => {
        try {
            throw new Error();
        } catch (e) {
            const stackLines = e.stack.split('\n');
            // 核心修复：过滤掉 MpConsoleLog 和 getCallerPosition 自身的调用栈
            const callerLine = stackLines.find(line =>
                !line.includes('MpConsoleLog') && !line.includes('getCallerPosition')
            );

            if (callerLine) {
                // 兼容不同环境的栈格式（有无括号、不同分隔符）
                const match = callerLine.match(/(?:\()?(.*):(\d+):(\d+)(?:\))?/);
                if (match) {
                    const [, file, line, col] = match;
                    const fileName = file.split('/').pop() || file; // 兼容绝对/相对路径
                    return ` [${fileName}|${line}|${col}]`;
                }
            }
            return '';
        }
    };
    const now = new Date();
    // 自定义时间格式：YYYY-MM-DD HH:mm:ss.SSS
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    const hours = String(now.getHours()).padStart(2, '0');
    const minutes = String(now.getMinutes()).padStart(2, '0');
    const seconds = String(now.getSeconds()).padStart(2, '0');
    const milliseconds = String(now.getMilliseconds()).padStart(3, '0');

    // const timestamp = `${year}-${month}-${day} ${hours}:${minutes}:${seconds}.${milliseconds}`;
    const timestamp = `[${hours}:${minutes}:${seconds}.${milliseconds}]`;
    console.log(`${timestamp}${getCallerPosition()}`, message, ...optionalParams);
}
function MpSendNativeMessage(body) {
    const date = new Date();
    const formattedDate = date.toLocaleString('zh-CN', {
        // year: 'numeric',
        // month: '2-digit',
        // day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        fractionalSecondDigits: 2,

    });
    try {
        if (typeof window.webkit === 'object' && typeof window.webkit.messageHandlers === 'object' && typeof window.webkit.messageHandlers.nativeReceiver === 'object') {
            window.webkit.messageHandlers.nativeReceiver.postMessage(body);
            console.log("%c ["+formattedDate+'🌐MpSendNativeMessage]-> '+JSON.stringify(body), "color: green; font-weight: bold;");
            return true
        } else {
            console.log("%c ["+formattedDate+'🌐MpSendNativeMessage](当前环境不支持)-> '+JSON.stringify(body), "color: red; font-weight: bold;");
            return false
        }
    } catch (e) {
        console.error("%c ["+formattedDate+'🌐MpSendNativeMessage](发送失败:'+e.message+')-> '+JSON.stringify(body), "color: red; font-weight: bold;");
        return false;
    }
}
function MpReceiveNativeMessage(body) {
    const date = new Date();
    const formattedDate = date.toLocaleString('zh-CN', {
        // year: 'numeric',
        // month: '2-digit',
        // day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        fractionalSecondDigits: 2,
    });
    console.log("%c ["+formattedDate+'📱MpReceiveNativeMessage]-> '+JSON.stringify(body), "color: green; font-weight: bold;");
    var type = body['type'];
    if(type === 'loadNative'){
        MpKit.updateWebNative(body);
        return true;
    }
    if (type === 'removeNative'){
        var adDiv = document.getElementById(body['id']);
        adDiv.style.height = "0px";
        return true;
    }
    return true;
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
    script.src = '../static/js/vconsole-3.15.1.min.js';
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

