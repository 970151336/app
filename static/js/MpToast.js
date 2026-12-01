/**
 * 提示弹框
 * 使用方法: MpToast.showToast('文本')
 */
class MpToast {
    /**
     * 显示提示弹框（带毛玻璃效果）
     */
    static showToast(text) {
        // 避免重复创建
        if (document.getElementById('copy-toast')) return;

        const toast = document.createElement('div');
        toast.id = 'copy-toast';
        toast.innerText = text;
        toast.style.cssText = `
            position: fixed;
            top: 50%;
            left: 50%;
            transform: translate(-50%, -50%);
            padding: 0.5rem 1rem; /* 内边距统一使用rem单位 */
            /* 毛玻璃核心样式：半透明背景 + 模糊效果 */
            background: rgba(0, 0, 0, 0.7);
            backdrop-filter: blur(10px); /* 模糊背后的背景内容，值越大越模糊 */
            -webkit-backdrop-filter: blur(10px); /* 兼容Safari浏览器 */
            color: rgba(255, 255, 255, 0.85); /* 深色文字，适配半透明背景 */
            border-radius: 0.5rem; /* 圆角保持原有风格 */
            font-size: 0.875rem;
            line-height: 1.25rem;
            opacity: 0;
            pointer-events: none;
            transition: opacity 0.3s ease;
            z-index: 9999; /* 确保在最上层 */
            /* 增强毛玻璃质感的阴影 */
            box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1); /* 轻微阴影，提升层次感 */
            /* 文字居中（保持原有逻辑） */
            text-align: center;
            display: flex;
            align-items: center;
            justify-content: center;
        `;
        document.body.appendChild(toast);

        // 显示动画
        toast.style.opacity = '1';

        // 2秒后自动消失
        setTimeout(() => {
            toast.style.opacity = '0';
            // 等待动画结束后移除元素
            setTimeout(() => toast.remove(), 300);
        }, 2000);
    }
}

// 导出工具类（支持模块化和非模块化环境）
if (typeof module !== 'undefined' && module.exports) {
    module.exports = MpToast;
} else {
    window.MpToast = MpToast;
}