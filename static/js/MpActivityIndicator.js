/**
 * MpActivityIndicator.js - 复刻 iOS UIActivityIndicatorView 的 H5 组件库
 * 支持尺寸：small/medium/large | 支持颜色：gray/blue/自定义色值
 * API：startAnimating() / stopAnimating() / setSize() / setColor() / isAnimating
 */
class MpActivityIndicator {
    /**
     * 构造函数
     * @param {string|HTMLElement} el 容器选择器或DOM元素
     * @param {Object} options 配置项
     * @param {string} options.size 尺寸：small/medium/large（默认small）
     * @param {string} options.color 颜色：gray/blue/hex/rgb（默认gray）
     */
    constructor(el, options = {}) {
        // 处理容器元素
        this.container = typeof el === 'string' ? document.getElementById(el) : el;
        if (!this.container) throw new Error('MpActivityIndicator: 容器元素不存在');

        // 初始化样式（避免样式污染，动态注入CSS）
        this._injectStyle();

        // 初始化配置
        this.config = {
            size: options.size || 'small',
            color: options.color || 'gray'
        };

        // 生成12个指示器元素
        this._createIndicatorItems();

        // 应用初始样式
        this.setSize(this.config.size);
        this.setColor(this.config.color);

        // 默认显示
        this.startAnimating();
    }

    /**
     * 动态注入核心样式（避免手动引入CSS）
     */
    _injectStyle() {
        // 防止重复注入
        if (document.getElementById('ios-indicator-style')) return;

        const style = document.createElement('style');
        style.id = 'ios-indicator-style';
        style.textContent = `
            .ios-activity-indicator {
                display: inline-block;
                position: relative;
                transform: rotate(90deg);
                width: 20px;
                height: 20px;
            }
            .ios-indicator-item {
                position: absolute;
                top: 0;
                left: 50%;
                margin-left: -1px;
                border-radius: 1px;
                opacity: 0.1;
                width: 2px;
                height: 6px;
                transform-origin: center 10px;
                animation: ios-pulse 1.2s infinite linear;
            }
            .ios-indicator-small { width: 20px; height: 20px; }
            .ios-indicator-small .ios-indicator-item {
                width: 2px; height: 6px; margin-left: -1px; transform-origin: center 10px;
            }
            .ios-indicator-medium { width: 28px; height: 28px; }
            .ios-indicator-medium .ios-indicator-item {
                width: 2.5px; height: 8px; margin-left: -1.25px; transform-origin: center 14px;
            }
            .ios-indicator-large { width: 37px; height: 37px; }
            .ios-indicator-large .ios-indicator-item {
                width: 3px; height: 11px; margin-left: -1.5px; transform-origin: center 18.5px;
            }
            .ios-indicator-gray .ios-indicator-item { background-color: #8e8e93; }
            .ios-indicator-blue .ios-indicator-item { background-color: #007aff; }
            .ios-indicator-item:nth-child(1) { transform: rotate(0deg); animation-delay: 0s; }
            .ios-indicator-item:nth-child(2) { transform: rotate(30deg); animation-delay: 0.1s; }
            .ios-indicator-item:nth-child(3) { transform: rotate(60deg); animation-delay: 0.2s; }
            .ios-indicator-item:nth-child(4) { transform: rotate(90deg); animation-delay: 0.3s; }
            .ios-indicator-item:nth-child(5) { transform: rotate(120deg); animation-delay: 0.4s; }
            .ios-indicator-item:nth-child(6) { transform: rotate(150deg); animation-delay: 0.5s; }
            .ios-indicator-item:nth-child(7) { transform: rotate(180deg); animation-delay: 0.6s; }
            .ios-indicator-item:nth-child(8) { transform: rotate(210deg); animation-delay: 0.7s; }
            .ios-indicator-item:nth-child(9) { transform: rotate(240deg); animation-delay: 0.8s; }
            .ios-indicator-item:nth-child(10) { transform: rotate(270deg); animation-delay: 0.9s; }
            .ios-indicator-item:nth-child(11) { transform: rotate(300deg); animation-delay: 1.0s; }
            .ios-indicator-item:nth-child(12) { transform: rotate(330deg); animation-delay: 1.1s; }
            @keyframes ios-pulse {
                0% { opacity: 0.1; }
                50% { opacity: 1; }
                100% { opacity: 0.1; }
            }
            .ios-indicator-hidden { display: none; }
        `;
        document.head.appendChild(style);

        // 给容器添加基础类
        this.container.classList.add('ios-activity-indicator');
    }

    /**
     * 创建12个指示器矩形元素
     */
    _createIndicatorItems() {
        for (let i = 0; i < 12; i++) {
            const item = document.createElement('div');
            item.className = 'ios-indicator-item';
            this.container.appendChild(item);
        }
        this.items = this.container.querySelectorAll('.ios-indicator-item');
    }

    /**
     * 设置尺寸（对应 iOS Style）
     * @param {string} size small/medium/large
     */
    setSize(size) {
        this.container.classList.remove('ios-indicator-small', 'ios-indicator-medium', 'ios-indicator-large');
        this.container.classList.add(`ios-indicator-${size}`);
        this.config.size = size;
    }

    /**
     * 设置颜色（系统灰/系统蓝/自定义色值）
     * @param {string} color gray/blue/hex/rgb
     */
    setColor(color) {
        this.container.classList.remove('ios-indicator-gray', 'ios-indicator-blue');

        if (color === 'gray' || color === 'blue') {
            this.container.classList.add(`ios-indicator-${color}`);
        } else {
            this.items.forEach(item => item.style.backgroundColor = color);
        }
        this.config.color = color;
    }

    /**
     * 开始动画（对应 iOS startAnimating()）
     */
    startAnimating() {
        this.container.classList.remove('ios-indicator-hidden');
    }

    /**
     * 停止动画（对应 iOS stopAnimating()）
     */
    stopAnimating() {
        this.container.classList.add('ios-indicator-hidden');
    }

    /**
     * 获取当前是否在动画中（对应 iOS isAnimating）
     */
    get isAnimating() {
        return !this.container.classList.contains('ios-indicator-hidden');
    }
}

// 暴露到全局，方便非模块化环境使用
window.MpActivityIndicator = MpActivityIndicator;