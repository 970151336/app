
class MpAlert {
  constructor() {
    // 创建背景遮罩层
    this.background = this.#createBackground();

    // 创建alert主容器（毛玻璃效果的弹窗主体）
    this.container = this.#createContainer();
    this.titleEl = this.#createTitleElement();
    this.messageEl = this.#createMessageElement();
    // 新增分隔线元素
    this.separator = this.#createSeparator();
    this.buttonsContainer = this.#createButtonsContainer();
    this.confirmBtn = this.#createButton('确定', 'confirm');
    this.cancelBtn = this.#createButton('取消', 'cancel');
    
    // 组装元素结构（添加分隔线）
    this.buttonsContainer.appendChild(this.cancelBtn);
    this.buttonsContainer.appendChild(this.confirmBtn);
    this.container.appendChild(this.titleEl);
    this.container.appendChild(this.messageEl);
    this.container.appendChild(this.separator);
    this.container.appendChild(this.buttonsContainer);
    
    // 插入到页面中
    document.body.appendChild(this.background);
    this.background.appendChild(this.container);

    // 绑定事件
    this.#bindEvents();
    
    // 存储回调
    this.confirmCallback = null;
    this.cancelCallback = null;
  }

  // 新增：创建分隔线
  #createSeparator() {
    const separator = document.createElement('div');
    separator.className = 'top-alert-separator';
    // 使用与按钮间相同的分隔线样式
    separator.style.cssText = `
      height: 0.5px;
      background-color: rgba(0, 0, 0, 0.1); /* 适配毛玻璃，用半透明黑色 */
      width: 100%;
      display: none; /* 默认隐藏 */
    `;
    return separator;
  }
  
  // 创建背景层（保持不变）
  #createBackground() {
    const background = document.createElement('div');
    background.className = 'top-alert-background';
    background.style.cssText = `
      position: fixed;
      left: 0;
      top: 0;
      right: 0;
      bottom: 0;
      background-color: rgba(0, 0, 0, 0.5);
      z-index: 999998;
      opacity: 0;
      transition: opacity 0.3s ease;
      pointer-events: none;
      overflow-x: auto;
    `;
    background.innerHTML = `<div style="width: 101%; height: 100%;"></div>`

    return background;
  }
  
  // 创建alert容器（调整为iOS风格）
  #createContainer() {
    const container = document.createElement('div');
    container.className = 'top-alert-container';
    container.style.cssText = `
      position: fixed;
      left: 50%;
      top: 50%;
      transform: translate(-50%, -50%) scale(0.9);
      z-index: 999999;
      width: 85%;
      max-width: 270px;
      /* 毛玻璃核心样式：半透明背景 + 模糊效果 */
      background: rgba(255, 255, 255, 0.7); /* 半透明白色（可调整透明度） */
      backdrop-filter: blur(10px); /* 模糊背景内容，值越大越模糊 */
      -webkit-backdrop-filter: blur(10px); /* 兼容Safari */
      border-radius: 13px;
      /* 增强毛玻璃质感的阴影 */
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.1); /* 更柔和的阴影 */
      overflow: hidden;
      opacity: 0;
      transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
      pointer-events: none;
      box-sizing: border-box;
    `;
    return container;
  }

  // 调整文字颜色，适配毛玻璃背景
  #createTitleElement() {
    const title = document.createElement('div');
    title.className = 'top-alert-title';
    title.style.cssText = `
      padding: 24px 24px 8px;
      font-size: 17px;
      font-weight: 600;
      color: rgba(0, 0, 0, 0.85); /* 稍暗的文字，提升可读性 */
      text-align: center;
      display: none;
    `;
    return title;
  }

  // 调整消息文字颜色
  #createMessageElement() {
    const message = document.createElement('div');
    message.className = 'top-alert-message';
    message.style.cssText = `
      padding: 24px;
      font-size: 16px;
      color: rgba(0, 0, 0, 0.7); /* 适配毛玻璃的文字颜色 */
      line-height: 1.6;
      text-align: center;
    `;
    return message;
  }
  
  // 创建按钮容器（调整为iOS风格）
  #createButtonsContainer() {
    const buttonsContainer = document.createElement('div');
    buttonsContainer.className = 'top-alert-buttons';
    buttonsContainer.style.cssText = `
      display: flex;
      height: 44px; /* iOS 按钮固定高度 */
    `;
    return buttonsContainer;
  }
  
  // 创建按钮（调整为iOS风格）
  #createButton(text, type) {
    const button = document.createElement('button');
    button.className = `top-alert-btn top-alert-${type}-btn`;
    button.textContent = text;
    button.style.cssText = `
      flex: 1;
      height: 100%;
      border: none;
      font-size: 17px;
      font-weight: 500;
      cursor: pointer;
      transition: all 0.2s; /* 扩展过渡效果 */
      box-sizing: border-box;
      -webkit-tap-highlight-color: transparent;
      display: none;
      background-color: rgba(0, 0, 0, 0.03); /* 按钮轻微背景，增强点击感 */
    `;
    return button;
  }

  // 其他方法（#bindEvents、show、hide）保持不变
  #bindEvents() {
    // 原有逻辑不变...
    this.confirmBtn.addEventListener('click', () => {
      this.hide();
      this.confirmCallback?.();
    });

    this.cancelBtn.addEventListener('click', () => {
      this.hide();
      this.cancelCallback?.();
    });

    this.background.addEventListener('click', (e) => {
      e.stopPropagation();
    });

    this.background.addEventListener('touchmove', (e) => {
      e.preventDefault();
    }, { passive: false });
  }

  show(options) {
    // 原有逻辑不变...
    const {
      title,
      message,
      onConfirm,
      onCancel,
      confirmText,
      cancelText,
      confirmColor,
      cancelColor
    } = options || {};

    if (title) {
      this.titleEl.textContent = title;
      this.titleEl.style.display = 'block';
      this.messageEl.style.padding = '8px 24px 24px';
    } else {
      this.titleEl.style.display = 'none';
      this.messageEl.style.padding = '24px';
    }


    if (title && message) {
      this.titleEl.style.padding = '20px 16px 4px 16px'; // 无标题时调整消息内边距
      this.messageEl.style.padding = '0px 16px 20px 16px'; // 有标题时调整消息内边距
    }
    else if (title && !message) {
      this.titleEl.style.padding = '20px 16px 20px 16px'; // 无标题时调整消息内边距
      this.messageEl.style.padding = '0px'; // 有标题时调整消息内边距
    }
    else if (!title && message) {
      this.titleEl.style.padding = '0px'; // 无标题时调整消息内边距
      this.messageEl.style.padding = '20px 16px 20px 16px';// 有标题时调整消息内边距
    }
    this.messageEl.innerHTML = message || '';

    const hasConfirm = !!confirmText || typeof onConfirm === 'function';
    const hasCancel = !!cancelText || typeof onCancel === 'function';

    if (hasConfirm) {
      this.confirmBtn.textContent = confirmText || '确定';
      this.confirmBtn.style.display = 'block';
      this.confirmBtn.style.color = confirmColor || '#007AFF';
    } else {
      this.confirmBtn.style.display = 'none';
    }

    if (hasCancel) {
      this.cancelBtn.textContent = cancelText || '取消';
      this.cancelBtn.style.display = 'block';
      this.cancelBtn.style.color = cancelColor || '#777';
      this.cancelBtn.style.borderRight = hasConfirm ? '0.5px solid rgba(0, 0, 0, 0.1)' : 'none';
    } else {
      this.cancelBtn.style.display = 'none';
      this.cancelBtn.style.borderRight = 'none';
    }

    this.separator.style.display = (hasConfirm || hasCancel) ? 'block' : 'none';
    this.buttonsContainer.style.display = (hasConfirm || hasCancel) ? 'flex' : 'none';

    this.confirmCallback = onConfirm;
    this.cancelCallback = onCancel;

    setTimeout(() => {
      this.background.style.opacity = '1';
      this.background.style.pointerEvents = 'auto';

      this.container.style.transform = 'translate(-50%, -50%) scale(1)';
      this.container.style.opacity = '1';
      this.container.style.pointerEvents = 'auto';
    }, 10);
  }

  // 隐藏alert
  hide() {
    this.background.style.opacity = '0';
    this.background.style.pointerEvents = 'none';

    this.container.style.transform = 'translate(-50%, -50%) scale(0.9)';
    this.container.style.opacity = '0';
    this.container.style.pointerEvents = 'none';

    setTimeout(() => {
      this.confirmCallback = null;
      this.cancelCallback = null;
    }, 300);
  }
}
window.MpAlert = MpAlert;

// 使用示例（带标题）
// new MpAlert().show({
//   title: "提示",
//   message: "操作成功",
//   cancelText: '取消',
//   // cancelColor: '#FF5700',
//   onCancel: () => console.log("取消"),
//   confirmText: "知道",
//   // confirmColor: "#FF5722",
//   // onConfirm: () => console.log("确认")
// });
