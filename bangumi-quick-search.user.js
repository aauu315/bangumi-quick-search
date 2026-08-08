// ==UserScript==
// @name         Bangumi 超合金快捷搜索
// @namespace    https://bgm.tv/
// @version      1.0
// @description  在 Bangumi 站内选中文本后，鼠标旁弹出快捷搜索浮窗（跟随当前域名）
// @author       Cuiqi
// @match        *://bgm.tv/*
// @match        *://*.bgm.tv/*
// @match        *://bangumi.tv/*
// @match        *://*.bangumi.tv/*
// @match        *://chii.in/*
// @match        *://*.chii.in/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function () {
  'use strict';

  const POPUP_STYLE_STORAGE_KEY = 'bgmQuickSearchPopupStyle';
  const DEFAULT_POPUP_STYLE = 'full';
  const OPEN_MODE_STORAGE_KEY = 'bgmQuickSearchOpenMode';
  const DEFAULT_OPEN_MODE = 'newTab';

  /**
   * 根据当前页面域名动态生成搜索地址
   * 用户在哪个域名下就用哪个域名搜索，避免跳到未登录的域名
   */
  function getSearchUrl() {
    return 'https://' + window.location.hostname + '/subject_search/';
  }

  let popup = null;
  let selectedText = '';
  let mouseX = 0;
  let mouseY = 0;
  let popupStyle = loadPopupStyle();
  let openMode = loadOpenMode();
  let customizePanelRegistered = false;

  // ==================== 个性化设置 ====================
  function loadPopupStyle() {
    try {
      const savedStyle = window.localStorage.getItem(POPUP_STYLE_STORAGE_KEY);
      return savedStyle === 'compact' ? 'compact' : DEFAULT_POPUP_STYLE;
    } catch (error) {
      console.warn('[BGM搜索] 无法读取本地设置，将使用完整浮窗', error);
      return DEFAULT_POPUP_STYLE;
    }
  }

  function savePopupStyle(value) {
    popupStyle = value === 'compact' ? 'compact' : DEFAULT_POPUP_STYLE;

    try {
      window.localStorage.setItem(POPUP_STYLE_STORAGE_KEY, popupStyle);
    } catch (error) {
      console.warn('[BGM搜索] 无法保存本地设置，本次设置仅在当前页面生效', error);
    }

    applyPopupStyle();
  }

  function applyPopupStyle() {
    if (!popup) {
      return;
    }

    const isCompact = popupStyle === 'compact';
    popup.classList.toggle('compact', isCompact);
    popup.title = isCompact ? '在 Bangumi 搜索选中的文字' : '';
  }

  function loadOpenMode() {
    try {
      const savedMode = window.localStorage.getItem(OPEN_MODE_STORAGE_KEY);
      return savedMode === 'currentPage' ? 'currentPage' : DEFAULT_OPEN_MODE;
    } catch (error) {
      console.warn('[BGM搜索] 无法读取跳转方式，将默认打开新标签页', error);
      return DEFAULT_OPEN_MODE;
    }
  }

  function saveOpenMode(value) {
    openMode = value === 'currentPage' ? 'currentPage' : DEFAULT_OPEN_MODE;

    try {
      window.localStorage.setItem(OPEN_MODE_STORAGE_KEY, openMode);
    } catch (error) {
      console.warn('[BGM搜索] 无法保存跳转方式，本次设置仅在当前页面生效', error);
    }
  }

  function registerCustomizePanel(attempt) {
    if (customizePanelRegistered) {
      return;
    }

    const currentAttempt = attempt || 0;
    const ukagaka = window.chiiLib && window.chiiLib.ukagaka;

    if (!ukagaka || typeof ukagaka.addPanelTab !== 'function') {
      if (currentAttempt < 20) {
        setTimeout(function () {
          registerCustomizePanel(currentAttempt + 1);
        }, 100);
      } else {
        console.warn('[BGM搜索] 未找到个性化面板接口');
      }
      return;
    }

    ukagaka.addPanelTab({
      tab: 'bgm_quick_search',
      label: '快捷搜索',
      type: 'options',
      config: [
        {
          title: '浮窗样式',
          name: 'bgmQuickSearchPopupStyle',
          type: 'radio',
          defaultValue: DEFAULT_POPUP_STYLE,
          getCurrentValue: function () {
            return popupStyle;
          },
          onChange: function (value) {
            savePopupStyle(value);
          },
          options: [
            { value: 'full', label: '完整：显示图标、提示和选中的文字' },
            { value: 'compact', label: '精简：只显示图标' }
          ]
        },
        {
          title: '搜索结果打开方式',
          name: 'bgmQuickSearchOpenMode',
          type: 'radio',
          defaultValue: DEFAULT_OPEN_MODE,
          getCurrentValue: function () {
            return openMode;
          },
          onChange: function (value) {
            saveOpenMode(value);
          },
          options: [
            { value: 'newTab', label: '新标签页：保留当前页面（默认）' },
            { value: 'currentPage', label: '当前页面：覆盖后可使用返回键返回' }
          ]
        }
      ]
    });

    customizePanelRegistered = true;
  }

  // ==================== 样式注入 ====================
  function injectStyles() {
    const style = document.createElement('style');
    style.textContent = `
      #bgm-quick-search-popup {
        position: fixed;
        z-index: 2147483647;
        display: none;
        align-items: center;
        gap: 6px;
        padding: 8px 14px;
        background: linear-gradient(135deg, #f09199 0%, #e5737b 100%);
        border-radius: 22px;
        box-shadow: 0 4px 16px rgba(240,145,153,0.45), 0 2px 6px rgba(0,0,0,0.18);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
                     "Microsoft YaHei", sans-serif;
        font-size: 13px;
        color: #fff;
        cursor: pointer;
        user-select: none;
        white-space: nowrap;
        pointer-events: auto;
        opacity: 0;
        transform: translateY(4px);
        transition: opacity 0.15s ease, transform 0.15s ease;
      }
      #bgm-quick-search-popup.show {
        opacity: 1;
        transform: translateY(0);
      }
      #bgm-quick-search-popup:hover {
        box-shadow: 0 6px 22px rgba(240,145,153,0.55), 0 2px 6px rgba(0,0,0,0.2);
        transform: translateY(-2px);
      }
      #bgm-quick-search-popup:active {
        transform: translateY(0) scale(0.96);
      }
      #bgm-quick-search-popup.compact {
        gap: 0;
        padding: 8px;
      }
      #bgm-quick-search-popup.compact #bgm-quick-search-label,
      #bgm-quick-search-popup.compact #bgm-quick-search-text {
        display: none;
      }
      #bgm-quick-search-icon {
        width: 18px; height: 18px; flex-shrink: 0;
      }
      #bgm-quick-search-text {
        max-width: 180px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        opacity: 0.9;
      }
      #bgm-quick-search-label {
        font-weight: 600;
        letter-spacing: 0.3px;
        flex-shrink: 0;
      }
    `;
    document.head.appendChild(style);
  }

  // ==================== 创建浮窗 ====================
  function createPopup() {
    if (popup) {
      return;
    }
    popup = document.createElement('div');
    popup.id = 'bgm-quick-search-popup';
    popup.innerHTML = `
      <svg id="bgm-quick-search-icon" viewBox="0 0 24 24" fill="none"
           stroke="currentColor" stroke-width="2.2"
           stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="2.5"/>
        <path d="M12 5c-5 0-9.3 3.2-10.8 7.5 1.5 4.3 5.8 7.5 10.8 7.5s9.3-3.2 10.8-7.5C21.3 8.2 17 5 12 5z"/>
        <line x1="2" y1="2" x2="7" y2="7"/>
      </svg>
      <span id="bgm-quick-search-label">在 Bangumi 搜索</span>
      <span id="bgm-quick-search-text"></span>
    `;
    popup.setAttribute('aria-label', '在 Bangumi 搜索选中的文字');
    popup.addEventListener('click', doSearch);
    document.body.appendChild(popup);
    applyPopupStyle();
  }

  // ==================== 搜索 ====================
  function openSearchResult(keyword) {
    const searchUrl = getSearchUrl() + encodeURIComponent(keyword);

    if (openMode === 'currentPage') {
      window.location.assign(searchUrl);
      return;
    }

    window.open(searchUrl, '_blank', 'noopener,noreferrer');
  }

  function doSearch(e) {
    e.stopPropagation();
    e.preventDefault();
    if (!selectedText) {
      return;
    }
    const kw = selectedText.trim();
    if (!kw) {
      return;
    }
    openSearchResult(kw);
    hidePopup();
  }

  // ==================== 鼠标追踪 ====================
  function trackMouse(e) {
    mouseX = e.clientX;
    mouseY = e.clientY;
  }

  // ==================== 定位（position:fixed，相对于视口） ====================
  function positionPopup() {
    if (!popup) {
      return;
    }

    // 临时显示以便测量尺寸
    popup.style.visibility = 'hidden';
    popup.style.display = 'flex';
    const pw = popup.offsetWidth;
    const ph = popup.offsetHeight;
    popup.style.visibility = '';

    // 弹窗默认出现在鼠标右下方
    let left = mouseX + 12;
    let top = mouseY + 16;

    // 右边溢出 → 放鼠标左边
    if (left + pw > window.innerWidth - 8) {
      left = mouseX - pw - 12;
    }
    // 下方溢出 → 放鼠标上方
    if (top + ph > window.innerHeight - 8) {
      top = mouseY - ph - 12;
    }
    // 兜底不溢出屏幕
    left = Math.max(8, Math.min(window.innerWidth - pw - 8, left));
    top = Math.max(8, Math.min(window.innerHeight - ph - 8, top));

    popup.style.left = left + 'px';
    popup.style.top = top + 'px';
  }

  // ==================== 显示 / 隐藏 ====================
  function showPopup(text) {
    if (!popup) {
      createPopup();
    }
    if (!text) {
      hidePopup();
      return;
    }
    selectedText = text;

    const textEl = popup.querySelector('#bgm-quick-search-text');
    if (textEl) {
      textEl.textContent = text.length > 30 ? '"' + text.slice(0, 30) + '…"' : '"' + text + '"';
      textEl.title = text;
    }

    positionPopup();

    // 双 rAF 等 layout 稳定再播动画
    requestAnimationFrame(function () {
      requestAnimationFrame(function () {
        popup.classList.add('show');
      });
    });
  }

  function hidePopup() {
    if (!popup) return;
    popup.classList.remove('show');
    selectedText = '';
    setTimeout(function () {
      if (!popup.classList.contains('show')) {
        popup.style.display = 'none';
      }
    }, 160);
  }

  // ==================== 事件处理 ====================
  function onMouseUp(e) {
    // 忽略弹窗自身点击
    if (e.target.closest('#bgm-quick-search-popup')) {
      return;
    }

    mouseX = e.clientX;
    mouseY = e.clientY;

    // 小延迟等 selection 稳定
    setTimeout(function () {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) {
        hidePopup();
        return;
      }
      const text = sel.toString().trim();
      if (!text || text.length > 500) {
        hidePopup();
        return;
      }
      showPopup(text);
    }, 10);
  }

  function onClick(e) {
    if (!e.target.closest('#bgm-quick-search-popup')) {
      hidePopup();
    }
  }

  function onKeyDown(e) {
    if (e.key === 'Escape') {
      hidePopup();
    }
    if (e.key === 'B' && e.ctrlKey && e.shiftKey) {
      e.preventDefault();
      const text = window.getSelection().toString().trim();
      if (text && text.length <= 500) {
        openSearchResult(text);
      }
    }
  }

  // ==================== 启动 ====================
  function init() {
    if (!document.body) {
      setTimeout(init, 50);
      return;
    }

    injectStyles();
    createPopup();
    registerCustomizePanel();

    document.addEventListener('mouseup', onMouseUp, { passive: true });
    document.addEventListener('mousemove', trackMouse, { passive: true });
    document.addEventListener('click', onClick, { passive: true });
    document.addEventListener('keydown', onKeyDown, { passive: false });

    console.log('[BGM搜索] ✅ 脚本就绪 — 选中文字松手即可看到弹窗');
  }

  if (document.body) {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
