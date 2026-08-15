// ==UserScript==
// @name         Bangumi 超合金快捷搜索
// @namespace    https://bgm.tv/
// @version      1.2.0
// @description  在 Bangumi 站内选中文本后，通过电脑端或移动端快捷搜索入口进行搜索（跟随当前域名）
// @author       Cuiqi
// @match        *://bgm.tv/*
// @match        *://*.bgm.tv/*
// @match        *://bangumi.tv/*
// @match        *://*.bangumi.tv/*
// @match        *://chii.in/*
// @match        *://*.chii.in/*
// @match        *://bangumi.lol/*
// @match        *://*.bangumi.lol/*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function () {
  'use strict';

  const POPUP_STYLE_STORAGE_KEY = 'bgmQuickSearchPopupStyle';
  const DEFAULT_POPUP_STYLE = 'full';
  const OPEN_MODE_STORAGE_KEY = 'bgmQuickSearchOpenMode';
  const DEFAULT_OPEN_MODE = 'newTab';
  const SHORTCUT_STORAGE_KEY = 'bgmQuickSearchShortcut';
  const MOBILE_POPUP_STYLE_STORAGE_KEY = 'bgmQuickSearchMobilePopupStyle';
  const DEFAULT_MOBILE_POPUP_STYLE = 'bottomBar';
  const MOBILE_POPUP_STYLES = [
    'bottomBar',
    'bottomCompact',
    'bottomCompactLeft',
    'nearSelection',
    'nearSelectionAbove',
    'disabled'
  ];
  const CLOUD_SETTINGS_KEY = 'quick_search_settings';

  /**
   * 根据当前页面域名动态生成搜索地址
   * 用户在哪个域名下就用哪个域名搜索，避免跳到未登录的域名
   */
  function getSearchUrl() {
    return 'https://' + window.location.hostname + '/subject_search/';
  }

  const initialSettings = loadInitialSettings();
  let popup = null;
  let popupTextNode = null;
  let selectedText = '';
  let mouseX = 0;
  let mouseY = 0;
  let popupStyle = initialSettings.popupStyle;
  let openMode = initialSettings.openMode;
  let shortcut = initialSettings.shortcut;
  let mobilePopupStyle = initialSettings.mobilePopupStyle;
  let mobilePopup = null;
  let mobilePopupTextNode = null;
  let mobileSelectedText = '';
  let lastMobileSelection = null;
  let mobileSelectionTimer = 0;
  let mobileHideTimer = 0;
  let suppressMobileSelectionUntil = 0;
  let touchInteractionActive = false;
  let interactionMode = detectInitialInteractionMode();
  let customizePanelRegistered = false;

  // ==================== 个性化设置 ====================
  function getCloudSettingsApi() {
    if (typeof chiiApp !== 'undefined' && chiiApp.cloud_settings) {
      return chiiApp.cloud_settings;
    }
    return null;
  }

  function getCurrentSettings() {
    return {
      popupStyle: popupStyle,
      openMode: openMode,
      shortcut: shortcut,
      mobilePopupStyle: mobilePopupStyle
    };
  }

  function normalizeSettings(value, fallbackSettings) {
    const fallback = fallbackSettings || {
      popupStyle: DEFAULT_POPUP_STYLE,
      openMode: DEFAULT_OPEN_MODE,
      shortcut: null,
      mobilePopupStyle: DEFAULT_MOBILE_POPUP_STYLE
    };
    const source = value && typeof value === 'object' ? value : {};
    const normalizedShortcut = normalizeShortcut(source.shortcut, fallback.shortcut);

    return {
      popupStyle: ['full', 'compact', 'disabled'].includes(source.popupStyle)
        ? source.popupStyle
        : fallback.popupStyle,
      openMode: ['newTab', 'currentPage'].includes(source.openMode)
        ? source.openMode
        : fallback.openMode,
      shortcut: normalizedShortcut,
      mobilePopupStyle: MOBILE_POPUP_STYLES.includes(source.mobilePopupStyle)
        ? source.mobilePopupStyle
        : fallback.mobilePopupStyle
    };
  }

  function normalizeShortcut(value, fallbackValue) {
    if (value === null || value === 'disabled') {
      return null;
    }
    if (isValidShortcut(value)) {
      return value;
    }
    if (value === 'ctrlShiftB') {
      return createLegacyDefaultShortcut();
    }
    if (value === 'ctrlAltB') {
      return createShortcut('KeyB', 'B', true, true, false, false);
    }
    if (value === 'ctrlAltS') {
      return createShortcut('KeyS', 'S', true, true, false, false);
    }
    return fallbackValue || null;
  }

  function saveSettingsToLocal(settings) {
    try {
      const storedShortcut = settings.shortcut
        ? JSON.stringify(settings.shortcut)
        : 'disabled';
      window.localStorage.setItem(POPUP_STYLE_STORAGE_KEY, settings.popupStyle);
      window.localStorage.setItem(OPEN_MODE_STORAGE_KEY, settings.openMode);
      window.localStorage.setItem(SHORTCUT_STORAGE_KEY, storedShortcut);
      window.localStorage.setItem(MOBILE_POPUP_STYLE_STORAGE_KEY, settings.mobilePopupStyle);
    } catch (error) {
      console.warn('[BGM搜索] 无法保存本地设置副本', error);
    }
  }

  function saveSettingsToCloud(settings) {
    const cloudSettings = getCloudSettingsApi();
    if (!cloudSettings) {
      return false;
    }

    try {
      cloudSettings.update({
        [CLOUD_SETTINGS_KEY]: JSON.stringify(settings)
      });
      cloudSettings.save();
      return true;
    } catch (error) {
      console.warn('[BGM搜索] 无法保存云端设置，将继续使用本地设置', error);
      return false;
    }
  }

  function saveCurrentSettingsToCloud() {
    saveSettingsToCloud(getCurrentSettings());
  }

  function loadInitialSettings() {
    const localSettings = {
      popupStyle: loadPopupStyle(),
      openMode: loadOpenMode(),
      shortcut: loadShortcut(),
      mobilePopupStyle: loadMobilePopupStyle()
    };
    const cloudSettings = getCloudSettingsApi();

    if (!cloudSettings) {
      return localSettings;
    }

    try {
      const savedCloudValue = cloudSettings.get(CLOUD_SETTINGS_KEY);
      if (savedCloudValue !== undefined && savedCloudValue !== null && savedCloudValue !== '') {
        const parsedCloudValue = typeof savedCloudValue === 'string'
          ? JSON.parse(savedCloudValue)
          : savedCloudValue;
        const normalizedCloudSettings = normalizeSettings(parsedCloudValue, localSettings);
        saveSettingsToLocal(normalizedCloudSettings);
        return normalizedCloudSettings;
      }

      saveSettingsToCloud(localSettings);
      return localSettings;
    } catch (error) {
      console.warn('[BGM搜索] 无法读取云端设置，将继续使用本地设置', error);
      return localSettings;
    }
  }

  function loadPopupStyle() {
    try {
      const savedStyle = window.localStorage.getItem(POPUP_STYLE_STORAGE_KEY);
      return ['full', 'compact', 'disabled'].includes(savedStyle)
        ? savedStyle
        : DEFAULT_POPUP_STYLE;
    } catch (error) {
      console.warn('[BGM搜索] 无法读取本地设置，将使用完整浮窗', error);
      return DEFAULT_POPUP_STYLE;
    }
  }

  function savePopupStyle(value) {
    popupStyle = ['full', 'compact', 'disabled'].includes(value)
      ? value
      : DEFAULT_POPUP_STYLE;

    try {
      window.localStorage.setItem(POPUP_STYLE_STORAGE_KEY, popupStyle);
    } catch (error) {
      console.warn('[BGM搜索] 无法保存本地设置，本次设置仅在当前页面生效', error);
    }

    applyPopupStyle();
    saveCurrentSettingsToCloud();
  }

  function applyPopupStyle() {
    if (!popup) {
      return;
    }

    const isCompact = popupStyle === 'compact';
    popup.classList.toggle('compact', isCompact);
    popup.title = isCompact ? '在 Bangumi 搜索选中的文字' : '';

    if (popupStyle === 'disabled') {
      hidePopup();
    }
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

    saveCurrentSettingsToCloud();
  }

  function loadShortcut() {
    try {
      const savedShortcut = window.localStorage.getItem(SHORTCUT_STORAGE_KEY);

      if (!savedShortcut || savedShortcut === 'disabled') {
        return null;
      }
      if (savedShortcut === 'ctrlShiftB') {
        return createLegacyDefaultShortcut();
      }
      if (savedShortcut === 'ctrlAltB') {
        return createShortcut('KeyB', 'B', true, true, false, false);
      }
      if (savedShortcut === 'ctrlAltS') {
        return createShortcut('KeyS', 'S', true, true, false, false);
      }
      const parsedShortcut = JSON.parse(savedShortcut);
      return isValidShortcut(parsedShortcut) ? parsedShortcut : null;
    } catch (error) {
      console.warn('[BGM搜索] 无法读取快捷键设置，本次不启用快捷键', error);
      return null;
    }
  }

  function saveShortcut(value) {
    shortcut = value && isValidShortcut(value) ? value : null;

    try {
      const storedValue = shortcut ? JSON.stringify(shortcut) : 'disabled';
      window.localStorage.setItem(SHORTCUT_STORAGE_KEY, storedValue);
    } catch (error) {
      console.warn('[BGM搜索] 无法保存快捷键设置，本次设置仅在当前页面生效', error);
    }

    saveCurrentSettingsToCloud();
  }

  function loadMobilePopupStyle() {
    try {
      const savedStyle = window.localStorage.getItem(MOBILE_POPUP_STYLE_STORAGE_KEY);
      return MOBILE_POPUP_STYLES.includes(savedStyle)
        ? savedStyle
        : DEFAULT_MOBILE_POPUP_STYLE;
    } catch (error) {
      console.warn('[BGM搜索] 无法读取移动端样式，将使用底部操作栏', error);
      return DEFAULT_MOBILE_POPUP_STYLE;
    }
  }

  function saveMobilePopupStyle(value) {
    mobilePopupStyle = MOBILE_POPUP_STYLES.includes(value)
      ? value
      : DEFAULT_MOBILE_POPUP_STYLE;

    try {
      window.localStorage.setItem(MOBILE_POPUP_STYLE_STORAGE_KEY, mobilePopupStyle);
    } catch (error) {
      console.warn('[BGM搜索] 无法保存移动端样式，本次设置仅在当前页面生效', error);
    }

    applyMobilePopupStyle();
    saveCurrentSettingsToCloud();
  }

  function createShortcut(code, key, ctrlKey, altKey, shiftKey, metaKey) {
    return {
      code: code,
      key: key,
      ctrlKey: ctrlKey,
      altKey: altKey,
      shiftKey: shiftKey,
      metaKey: metaKey
    };
  }

  function createLegacyDefaultShortcut() {
    return createShortcut('KeyB', 'B', true, false, true, false);
  }

  function isValidShortcut(value) {
    return Boolean(
      value &&
      typeof value.code === 'string' &&
      typeof value.key === 'string' &&
      typeof value.ctrlKey === 'boolean' &&
      typeof value.altKey === 'boolean' &&
      typeof value.shiftKey === 'boolean' &&
      typeof value.metaKey === 'boolean'
    );
  }

  function createShortcutFromEvent(e) {
    return createShortcut(
      e.code || e.key,
      e.key,
      e.ctrlKey,
      e.altKey,
      e.shiftKey,
      e.metaKey
    );
  }

  function formatShortcut(value) {
    if (!value) {
      return '未设置';
    }

    const parts = [];
    if (value.ctrlKey) parts.push('Ctrl');
    if (value.altKey) parts.push('Alt');
    if (value.shiftKey) parts.push('Shift');
    if (value.metaKey) parts.push('Meta');

    const keyNames = {
      ' ': 'Space',
      ArrowUp: '↑',
      ArrowDown: '↓',
      ArrowLeft: '←',
      ArrowRight: '→'
    };
    let keyLabel = keyNames[value.key] || value.key;
    if (keyLabel.length === 1) {
      keyLabel = keyLabel.toUpperCase();
    }
    parts.push(keyLabel);
    return parts.join(' + ');
  }

  function getShortcutError(value) {
    if (!value.ctrlKey && !value.altKey && !value.metaKey) {
      return '快捷键至少要包含 Ctrl、Alt 或 Meta（Windows / Command）之一';
    }

    const code = value.code;
    const usesCtrlOrMeta = value.ctrlKey || value.metaKey;
    const blockedCtrlKeys = ['KeyL', 'KeyN', 'KeyR', 'KeyT', 'KeyW'];

    if (value.altKey && code === 'F4') {
      return 'Alt + F4 会关闭窗口，不能用作搜索快捷键';
    }
    if (usesCtrlOrMeta && blockedCtrlKeys.includes(code)) {
      return '该组合键属于浏览器的重要快捷键，请换一个组合';
    }
    return '';
  }

  function matchesSearchShortcut(e) {
    if (!shortcut || e.repeat) {
      return false;
    }

    return e.code === shortcut.code &&
      e.ctrlKey === shortcut.ctrlKey &&
      e.altKey === shortcut.altKey &&
      e.shiftKey === shortcut.shiftKey &&
      e.metaKey === shortcut.metaKey;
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
      type: 'custom',
      customContent: function () {
        const fullChecked = popupStyle === 'full' ? ' checked' : '';
        const compactChecked = popupStyle === 'compact' ? ' checked' : '';
        const disabledChecked = popupStyle === 'disabled' ? ' checked' : '';
        const mobileBottomBarChecked = mobilePopupStyle === 'bottomBar' ? ' checked' : '';
        const mobileBottomCompactChecked = isBottomCompactMobileStyle(mobilePopupStyle) ? ' checked' : '';
        const mobileNearSelectionChecked = isNearSelectionMobileStyle(mobilePopupStyle) ? ' checked' : '';
        const mobileDisabledChecked = mobilePopupStyle === 'disabled' ? ' checked' : '';
        const mobileCompactRightChecked = mobilePopupStyle !== 'bottomCompactLeft' ? ' checked' : '';
        const mobileCompactLeftChecked = mobilePopupStyle === 'bottomCompactLeft' ? ' checked' : '';
        const mobileNearBelowChecked = mobilePopupStyle !== 'nearSelectionAbove' ? ' checked' : '';
        const mobileNearAboveChecked = mobilePopupStyle === 'nearSelectionAbove' ? ' checked' : '';
        const mobileCompactSettingHidden = isBottomCompactMobileStyle(mobilePopupStyle) ? '' : ' hidden';
        const mobileNearSettingHidden = isNearSelectionMobileStyle(mobilePopupStyle) ? '' : ' hidden';
        const newTabChecked = openMode === 'newTab' ? ' checked' : '';
        const currentPageChecked = openMode === 'currentPage' ? ' checked' : '';
        const inactiveWarningHidden = popupStyle === 'disabled' && mobilePopupStyle === 'disabled' && !shortcut
          ? ''
          : ' hidden';
        const storageDescription = getCloudSettingsApi()
          ? '设置存储：已连接 Bangumi 账号云端，并在当前浏览器保留本地副本。'
          : '设置存储：当前为本地模式；账号云同步仅在超合金组件中可用。';

        return `
          <div class="bgm-qsearch-settings">
            <p class="bgm-qsearch-setting-description bgm-qsearch-storage-description">${storageDescription}</p>
            <div class="bgm-qsearch-inactive-warning"${inactiveWarningHidden}>
              电脑端入口、移动端入口和快捷键均已关闭，组件当前不会触发搜索。你可以随时回来重新开启。
            </div>

            <section class="bgm-qsearch-setting-section">
              <h3>电脑端快捷搜索入口</h3>
              <div class="bgm-qsearch-radio-list">
                <label>
                  <input type="radio" name="bgm-qsearch-popup-style" value="full"${fullChecked}>
                  完整浮窗：显示图标、提示和选中的文字
                </label>
                <label>
                  <input type="radio" name="bgm-qsearch-popup-style" value="compact"${compactChecked}>
                  精简按钮：只显示图标
                </label>
                <label>
                  <input type="radio" name="bgm-qsearch-popup-style" value="disabled"${disabledChecked}>
                  关闭：选中文字后不显示快捷搜索入口
                </label>
              </div>
            </section>

            <section class="bgm-qsearch-setting-section">
              <h3>移动端快捷搜索入口</h3>
              <p class="bgm-qsearch-setting-description">
                组件会根据本次触摸或鼠标操作自动选择移动端或电脑端样式。
              </p>
              <div class="bgm-qsearch-radio-list">
                <label>
                  <input type="radio" name="bgm-qsearch-mobile-popup-type" value="bottomBar"${mobileBottomBarChecked}>
                  底部完整栏：固定在屏幕底部，显示搜索提示和选中文字（默认）
                </label>
                <label>
                  <input type="radio" name="bgm-qsearch-mobile-popup-type" value="bottomCompact"${mobileBottomCompactChecked}>
                  精简按钮：固定在屏幕底部，只显示搜索图标
                </label>
                <label>
                  <input type="radio" name="bgm-qsearch-mobile-popup-type" value="nearSelection"${mobileNearSelectionChecked}>
                  靠近选区：显示在选中文字附近，方便直接点击
                </label>
                <label>
                  <input type="radio" name="bgm-qsearch-mobile-popup-type" value="disabled"${mobileDisabledChecked}>
                  关闭：触摸选中文字后不显示快捷搜索入口
                </label>
              </div>

              <div class="bgm-qsearch-dependent-setting bgm-qsearch-mobile-compact-setting"${mobileCompactSettingHidden}>
                <p class="bgm-qsearch-dependent-title">精简按钮的位置</p>
                <div class="bgm-qsearch-radio-list">
                  <label>
                    <input type="radio" name="bgm-qsearch-mobile-compact-position" value="right"${mobileCompactRightChecked}>
                    右侧（默认）
                  </label>
                  <label>
                    <input type="radio" name="bgm-qsearch-mobile-compact-position" value="left"${mobileCompactLeftChecked}>
                    左侧
                  </label>
                </div>
              </div>

              <div class="bgm-qsearch-dependent-setting bgm-qsearch-mobile-near-setting"${mobileNearSettingHidden}>
                <p class="bgm-qsearch-dependent-title">靠近选区的位置</p>
                <div class="bgm-qsearch-radio-list">
                  <label>
                    <input type="radio" name="bgm-qsearch-mobile-near-position" value="below"${mobileNearBelowChecked}>
                    下方（Android 建议）
                  </label>
                  <label>
                    <input type="radio" name="bgm-qsearch-mobile-near-position" value="above"${mobileNearAboveChecked}>
                    上方（iOS 建议）
                  </label>
                </div>
                <p class="bgm-qsearch-setting-description bgm-qsearch-dependent-description">
                  一般建议 iOS 选择上方、Android 选择下方；不同浏览器可能不同，可以按实际遮挡情况调整。首选方向空间不足时，入口会自动换到另一侧。
                </p>
              </div>
            </section>

            <section class="bgm-qsearch-setting-section">
              <h3>搜索结果打开方式</h3>
              <div class="bgm-qsearch-radio-list">
                <label>
                  <input type="radio" name="bgm-qsearch-open-mode" value="newTab"${newTabChecked}>
                  新标签页：保留当前页面（默认）
                </label>
                <label>
                  <input type="radio" name="bgm-qsearch-open-mode" value="currentPage"${currentPageChecked}>
                  当前页面：覆盖后可使用返回键返回
                </label>
              </div>
            </section>

            <section class="bgm-qsearch-setting-section">
              <h3>键盘快捷键</h3>
              <p class="bgm-qsearch-setting-description">默认不设置快捷键。如有需要，请点击“录制快捷键”后直接按下新的组合键。</p>
              <div class="bgm-qsearch-shortcut-row">
                <input
                  type="text"
                  class="inputtext bgm-qsearch-shortcut-input"
                  value=""
                  aria-label="当前搜索快捷键"
                  readonly
                >
                <button type="button" class="btnBlue bgm-qsearch-record-shortcut">录制快捷键</button>
              </div>
              <div class="bgm-qsearch-shortcut-actions">
                <button type="button" class="btnGray bgm-qsearch-disable-shortcut">清除快捷键</button>
              </div>
              <p class="bgm-qsearch-shortcut-status" aria-live="polite"></p>
            </section>
          </div>
        `;
      },
      onInit: function (tabSelector, $tabContent) {
        const $shortcutInput = $tabContent.find('.bgm-qsearch-shortcut-input');
        const $recordButton = $tabContent.find('.bgm-qsearch-record-shortcut');
        const $status = $tabContent.find('.bgm-qsearch-shortcut-status');
        const $inactiveWarning = $tabContent.find('.bgm-qsearch-inactive-warning');
        const $mobileCompactSetting = $tabContent.find('.bgm-qsearch-mobile-compact-setting');
        const $mobileNearSetting = $tabContent.find('.bgm-qsearch-mobile-near-setting');
        let isRecording = false;

        function updateInactiveWarning() {
          const isInactive = popupStyle === 'disabled' && mobilePopupStyle === 'disabled' && !shortcut;
          $inactiveWarning.prop('hidden', !isInactive);
        }

        function updateShortcutDisplay(message, isError) {
          $shortcutInput.val(formatShortcut(shortcut));
          $recordButton.text('录制快捷键');
          $status.text(message || '当前快捷键：' + formatShortcut(shortcut));
          $status.toggleClass('error', Boolean(isError));
          isRecording = false;
          updateInactiveWarning();
        }

        function updateMobilePositionSettings() {
          $mobileCompactSetting.prop('hidden', !isBottomCompactMobileStyle(mobilePopupStyle));
          $mobileNearSetting.prop('hidden', !isNearSelectionMobileStyle(mobilePopupStyle));
        }

        $tabContent.find('input[name="bgm-qsearch-popup-style"]').on('change', function () {
          savePopupStyle(this.value);
          updateInactiveWarning();
        });

        $tabContent.find('input[name="bgm-qsearch-open-mode"]').on('change', function () {
          saveOpenMode(this.value);
        });

        $tabContent.find('input[name="bgm-qsearch-mobile-popup-type"]').on('change', function () {
          if (this.value === 'bottomCompact') {
            const compactPosition = $tabContent.find(
              'input[name="bgm-qsearch-mobile-compact-position"]:checked'
            ).val();
            saveMobilePopupStyle(compactPosition === 'left' ? 'bottomCompactLeft' : 'bottomCompact');
          } else if (this.value === 'nearSelection') {
            const nearPosition = $tabContent.find(
              'input[name="bgm-qsearch-mobile-near-position"]:checked'
            ).val();
            saveMobilePopupStyle(nearPosition === 'above' ? 'nearSelectionAbove' : 'nearSelection');
          } else {
            saveMobilePopupStyle(this.value);
          }
          updateMobilePositionSettings();
          updateInactiveWarning();
        });

        $tabContent.find('input[name="bgm-qsearch-mobile-compact-position"]').on('change', function () {
          saveMobilePopupStyle(this.value === 'left' ? 'bottomCompactLeft' : 'bottomCompact');
          updateMobilePositionSettings();
          updateInactiveWarning();
        });

        $tabContent.find('input[name="bgm-qsearch-mobile-near-position"]').on('change', function () {
          saveMobilePopupStyle(this.value === 'above' ? 'nearSelectionAbove' : 'nearSelection');
          updateMobilePositionSettings();
          updateInactiveWarning();
        });

        $recordButton.on('click', function () {
          isRecording = true;
          $shortcutInput.val('请按下新的快捷键…').focus();
          $recordButton.text('等待按键…');
          $status.removeClass('error').text('按 Esc 可以取消录制');
        });

        $shortcutInput.on('keydown', function (event) {
          if (!isRecording) {
            return;
          }

          event.preventDefault();
          event.stopPropagation();

          const originalEvent = event.originalEvent || event;
          if (originalEvent.key === 'Escape') {
            updateShortcutDisplay('已取消录制');
            return;
          }
          if (['Control', 'Alt', 'Shift', 'Meta'].includes(originalEvent.key)) {
            return;
          }

          const newShortcut = createShortcutFromEvent(originalEvent);
          const errorMessage = getShortcutError(newShortcut);
          if (errorMessage) {
            $shortcutInput.val('请重新输入…');
            $status.addClass('error').text(errorMessage);
            return;
          }

          saveShortcut(newShortcut);
          updateShortcutDisplay('快捷键已保存：' + formatShortcut(shortcut));
        });

        $tabContent.find('.bgm-qsearch-disable-shortcut').on('click', function () {
          saveShortcut(null);
          updateShortcutDisplay('快捷键已清除');
        });

        updateMobilePositionSettings();
        updateShortcutDisplay();
      }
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
        color: #444;
        border: 1px solid rgba(240, 145, 153, 0.58);
        border-radius: 15px;
        background: #fff;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.18);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
                     "Microsoft YaHei", sans-serif;
        font-size: 13px;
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
        border-color: rgba(240, 145, 153, 0.9);
        box-shadow: 0 6px 20px rgba(0, 0, 0, 0.22);
        transform: translateY(-2px);
      }
      #bgm-quick-search-popup:active {
        transform: translateY(0) scale(0.96);
      }
      #bgm-quick-search-popup.compact {
        gap: 0;
        padding: 8px;
        border-radius: 50%;
      }
      #bgm-quick-search-popup.compact #bgm-quick-search-label,
      #bgm-quick-search-popup.compact #bgm-quick-search-text {
        display: none;
      }
      #bgm-quick-search-icon {
        width: 18px; height: 18px; flex-shrink: 0; color: #e5737b;
      }
      #bgm-quick-search-text {
        max-width: 180px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        color: #777;
      }
      #bgm-quick-search-label {
        color: #e5737b;
        font-weight: 600;
        letter-spacing: 0.3px;
        flex-shrink: 0;
      }

      #bgm-quick-search-mobile {
        --bgm-qsearch-visual-bottom: 0px;
        position: fixed;
        z-index: 2147483647;
        box-sizing: border-box;
        display: flex;
        align-items: center;
        min-height: 58px;
        color: #444;
        border: 1px solid rgba(240, 145, 153, 0.58);
        background: #fff;
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.18);
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC",
                     "Microsoft YaHei", sans-serif;
        -webkit-tap-highlight-color: transparent;
        touch-action: manipulation;
        user-select: none;
        cursor: pointer;
        visibility: hidden;
        pointer-events: none;
        opacity: 0;
        transform: translateY(12px);
        transition: opacity 0.18s ease, transform 0.18s ease, visibility 0.18s;
      }
      #bgm-quick-search-mobile.show {
        visibility: visible;
        pointer-events: auto;
        opacity: 1;
        transform: translateY(0);
      }
      #bgm-quick-search-mobile.bottom-bar {
        right: 12px;
        bottom: calc(12px + env(safe-area-inset-bottom, 0px) + var(--bgm-qsearch-visual-bottom));
        left: 12px;
        max-width: 620px;
        margin: 0 auto;
        padding: 9px 13px;
        border-radius: 18px;
      }
      #bgm-quick-search-mobile.bottom-compact {
        right: 14px;
        bottom: calc(14px + env(safe-area-inset-bottom, 0px) + var(--bgm-qsearch-visual-bottom));
        width: 54px;
        min-height: 54px;
        padding: 0;
        border-radius: 50%;
        justify-content: center;
      }
      #bgm-quick-search-mobile.bottom-compact.bottom-compact-left {
        right: auto;
        left: 14px;
      }
      #bgm-quick-search-mobile.near-selection {
        right: auto;
        bottom: auto;
        left: 0;
        max-width: min(320px, calc(100vw - 24px));
        min-height: 46px;
        padding: 7px 11px;
        border-radius: 15px;
      }
      .bgm-qsearch-mobile-icon-wrap {
        display: flex;
        align-items: center;
        justify-content: center;
        box-sizing: border-box;
        width: 38px;
        height: 38px;
        flex: 0 0 38px;
        color: #e5737b;
        border: 2px solid rgba(240, 145, 153, 0.84);
        border-radius: 50%;
        background: rgba(255, 255, 255, 0.8);
      }
      .bgm-qsearch-mobile-icon {
        width: 21px;
        height: 21px;
      }
      .bgm-qsearch-mobile-content {
        display: flex;
        flex: 1 1 auto;
        min-width: 0;
        margin: 0 10px;
        flex-direction: column;
        line-height: 1.35;
      }
      .bgm-qsearch-mobile-label {
        overflow: hidden;
        color: #e5737b;
        font-size: 14px;
        font-weight: 600;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .bgm-qsearch-mobile-text {
        overflow: hidden;
        margin-top: 2px;
        color: #777;
        font-size: 12px;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .bgm-qsearch-mobile-arrow {
        flex: 0 0 auto;
        color: #e5737b;
        font-size: 30px;
        font-weight: 300;
        line-height: 1;
      }
      #bgm-quick-search-mobile.bottom-compact .bgm-qsearch-mobile-content,
      #bgm-quick-search-mobile.bottom-compact .bgm-qsearch-mobile-arrow {
        display: none;
      }
      #bgm-quick-search-mobile.bottom-compact .bgm-qsearch-mobile-icon-wrap {
        width: 42px;
        height: 42px;
        flex-basis: 42px;
      }
      #bgm-quick-search-mobile.near-selection .bgm-qsearch-mobile-icon-wrap {
        width: 32px;
        height: 32px;
        flex-basis: 32px;
      }
      #bgm-quick-search-mobile.near-selection .bgm-qsearch-mobile-text {
        display: none;
      }
      #bgm-quick-search-mobile.near-selection .bgm-qsearch-mobile-arrow {
        font-size: 25px;
      }

      [data-theme="dark"] #bgm-quick-search-popup,
      [data-theme="dark"] #bgm-quick-search-mobile {
        color: #ddd;
        border-color: rgba(240, 145, 153, 0.66);
        background: #2c2c30;
        box-shadow: 0 8px 28px rgba(0, 0, 0, 0.42);
      }
      [data-theme="dark"] #bgm-quick-search-text {
        color: #bbb;
      }
      [data-theme="dark"] .bgm-qsearch-mobile-icon-wrap {
        background: rgba(30, 30, 34, 0.82);
      }
      [data-theme="dark"] .bgm-qsearch-mobile-text {
        color: #bbb;
      }

      /* 个性化面板：尽量沿用 Bangumi 原生设置页的简洁排版 */
      .bgm-qsearch-settings {
        color: inherit;
        font-size: 13px;
      }
      .bgm-qsearch-inactive-warning {
        margin: 0 0 18px;
        padding: 8px 10px;
        border-left: 3px solid #e7a532;
        border-radius: 3px;
        background: rgba(231, 165, 50, 0.1);
        color: #8a641f;
        line-height: 1.6;
      }
      .bgm-qsearch-inactive-warning[hidden] {
        display: none;
      }
      .bgm-qsearch-setting-section {
        margin: 0 0 18px;
        padding: 0 0 18px;
        border-bottom: 1px dotted rgba(0, 0, 0, 0.14);
      }
      .bgm-qsearch-setting-section:last-child {
        margin-bottom: 0;
        border-bottom: 0;
      }
      .bgm-qsearch-setting-section h3 {
        margin: 0 0 10px;
        padding: 0;
        font-size: 14px;
        font-weight: 600;
        line-height: 1.5;
      }
      .bgm-qsearch-radio-list {
        display: grid;
        gap: 8px;
      }
      .bgm-qsearch-radio-list label {
        display: flex;
        align-items: center;
        width: fit-content;
        cursor: pointer;
        line-height: 1.5;
      }
      .bgm-qsearch-radio-list input {
        margin: 0 7px 0 0;
        accent-color: #f09199;
      }
      .bgm-qsearch-dependent-setting {
        margin: 11px 0 2px 21px;
        padding-left: 12px;
        border-left: 2px solid rgba(240, 145, 153, 0.48);
      }
      .bgm-qsearch-dependent-setting[hidden] {
        display: none;
      }
      .bgm-qsearch-dependent-title {
        margin: 0 0 8px;
        font-weight: 600;
        line-height: 1.5;
      }
      .bgm-qsearch-dependent-description {
        max-width: 560px;
        margin: 8px 0 0;
      }
      .bgm-qsearch-setting-description,
      .bgm-qsearch-shortcut-status {
        margin: 0 0 9px;
        color: #999;
        font-size: 12px;
        line-height: 1.6;
      }
      .bgm-qsearch-storage-description {
        margin-bottom: 15px;
      }
      .bgm-qsearch-shortcut-row,
      .bgm-qsearch-shortcut-actions {
        display: flex;
        align-items: center;
        flex-wrap: wrap;
        gap: 8px;
      }
      .bgm-qsearch-shortcut-actions {
        margin-top: 9px;
      }
      .bgm-qsearch-shortcut-input.inputtext {
        box-sizing: border-box;
        width: 220px;
        min-height: 30px;
        cursor: default;
      }
      .bgm-qsearch-shortcut-row button,
      .bgm-qsearch-shortcut-actions button {
        min-height: 30px;
        cursor: pointer;
      }
      .bgm-qsearch-shortcut-status {
        min-height: 19px;
        margin: 9px 0 0;
      }
      .bgm-qsearch-shortcut-status.error {
        color: #d33;
      }
      [data-theme="dark"] .bgm-qsearch-setting-section {
        border-bottom-color: rgba(255, 255, 255, 0.16);
      }
      [data-theme="dark"] .bgm-qsearch-setting-description,
      [data-theme="dark"] .bgm-qsearch-shortcut-status {
        color: #aaa;
      }
      [data-theme="dark"] .bgm-qsearch-shortcut-status.error {
        color: #ff7b7b;
      }
      [data-theme="dark"] .bgm-qsearch-inactive-warning {
        background: rgba(231, 165, 50, 0.14);
        color: #e4bd71;
      }
      @media (max-width: 640px) {
        #bgm-quick-search-mobile.bottom-bar {
          max-width: none;
        }
        .bgm-qsearch-shortcut-row {
          align-items: stretch;
          flex-direction: column;
        }
        .bgm-qsearch-shortcut-input.inputtext {
          width: 100%;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        #bgm-quick-search-popup,
        #bgm-quick-search-mobile {
          transition: none;
        }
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
           stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <circle cx="10.8" cy="10.8" r="6.8"></circle>
        <line x1="16" y1="16" x2="21" y2="21"></line>
      </svg>
      <span id="bgm-quick-search-label">在 Bangumi 搜索</span>
      <span id="bgm-quick-search-text"></span>
    `;
    const popupTextElement = popup.querySelector('#bgm-quick-search-text');
    popupTextNode = document.createTextNode('');
    popupTextElement.appendChild(popupTextNode);
    popup.setAttribute('aria-label', '在 Bangumi 搜索选中的文字');
    popup.addEventListener('mousedown', function (e) {
      // 浏览器通常会在按下其他元素时折叠文字选区。
      // 浮窗搜索依赖刚才的选区，因此在真正的 click 发生前保留它。
      if (e.button === 0) {
        e.preventDefault();
      }
    });
    popup.addEventListener('click', doSearch);
    document.body.appendChild(popup);
    applyPopupStyle();
  }

  function detectInitialInteractionMode() {
    const hasTouch = Number(navigator.maxTouchPoints) > 0;
    if (!hasTouch || typeof window.matchMedia !== 'function') {
      return 'mouse';
    }

    const hasCoarsePointer = window.matchMedia('(pointer: coarse)').matches;
    const hasNoHover = window.matchMedia('(hover: none)').matches;
    return hasCoarsePointer || hasNoHover ? 'touch' : 'mouse';
  }

  function isTouchInteraction() {
    return interactionMode === 'touch';
  }

  function isBottomCompactMobileStyle(value) {
    return value === 'bottomCompact' || value === 'bottomCompactLeft';
  }

  function isNearSelectionMobileStyle(value) {
    return value === 'nearSelection' || value === 'nearSelectionAbove';
  }

  function createMobilePopup() {
    if (mobilePopup) {
      return;
    }

    mobilePopup = document.createElement('div');
    mobilePopup.id = 'bgm-quick-search-mobile';
    mobilePopup.setAttribute('role', 'button');
    mobilePopup.setAttribute('tabindex', '0');
    mobilePopup.setAttribute('aria-label', '在 Bangumi 搜索选中的文字');
    mobilePopup.innerHTML = `
      <span class="bgm-qsearch-mobile-icon-wrap" aria-hidden="true">
        <svg class="bgm-qsearch-mobile-icon" viewBox="0 0 24 24" fill="none"
             stroke="currentColor" stroke-width="2.2"
             stroke-linecap="round" stroke-linejoin="round">
          <circle cx="10.8" cy="10.8" r="6.8"></circle>
          <line x1="16" y1="16" x2="21" y2="21"></line>
        </svg>
      </span>
      <span class="bgm-qsearch-mobile-content">
        <span class="bgm-qsearch-mobile-label">在 Bangumi 搜索</span>
        <span class="bgm-qsearch-mobile-text"></span>
      </span>
      <span class="bgm-qsearch-mobile-arrow" aria-hidden="true">›</span>
    `;
    const mobilePopupTextElement = mobilePopup.querySelector('.bgm-qsearch-mobile-text');
    mobilePopupTextNode = document.createTextNode('');
    mobilePopupTextElement.appendChild(mobilePopupTextNode);
    mobilePopup.addEventListener('click', doMobileSearch);
    mobilePopup.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        doMobileSearch(e);
      }
    });
    document.body.appendChild(mobilePopup);
    applyMobilePopupStyle();
  }

  function applyMobilePopupStyle() {
    if (!mobilePopup) {
      return;
    }

    const isBottomCompact = isBottomCompactMobileStyle(mobilePopupStyle);
    mobilePopup.classList.toggle('bottom-bar', mobilePopupStyle === 'bottomBar');
    mobilePopup.classList.toggle('bottom-compact', isBottomCompact);
    mobilePopup.classList.toggle('bottom-compact-left', mobilePopupStyle === 'bottomCompactLeft');
    mobilePopup.classList.toggle('near-selection', isNearSelectionMobileStyle(mobilePopupStyle));
    mobilePopup.classList.toggle('near-selection-above', mobilePopupStyle === 'nearSelectionAbove');
    mobilePopup.title = isBottomCompact
      ? '在 Bangumi 搜索选中的文字'
      : '';

    if (mobilePopupStyle === 'disabled') {
      hideMobilePopup();
      return;
    }

    if (mobilePopup.classList.contains('show') && lastMobileSelection) {
      positionMobilePopup(lastMobileSelection);
    }
  }

  function updateMobileViewportOffset() {
    if (!mobilePopup) {
      return;
    }

    const viewport = window.visualViewport;
    const coveredBottom = viewport
      ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop)
      : 0;
    mobilePopup.style.setProperty('--bgm-qsearch-visual-bottom', coveredBottom + 'px');
  }

  function positionMobilePopup(snapshot) {
    if (!mobilePopup) {
      return;
    }

    mobilePopup.style.removeProperty('left');
    mobilePopup.style.removeProperty('top');
    mobilePopup.style.removeProperty('right');
    mobilePopup.style.removeProperty('bottom');
    updateMobileViewportOffset();

    if (!isNearSelectionMobileStyle(mobilePopupStyle) || !snapshot || !snapshot.range) {
      return;
    }

    const rect = snapshot.range.getBoundingClientRect();
    const viewport = window.visualViewport;
    const viewportLeft = viewport ? viewport.offsetLeft : 0;
    const viewportTop = viewport ? viewport.offsetTop : 0;
    const viewportRight = viewportLeft + (viewport ? viewport.width : window.innerWidth);
    const viewportBottom = viewportTop + (viewport ? viewport.height : window.innerHeight);
    const popupWidth = mobilePopup.offsetWidth || 220;
    const popupHeight = mobilePopup.offsetHeight || 46;
    const margin = 12;

    const topBelow = rect.bottom + margin;
    const topAbove = rect.top - popupHeight - margin;
    const prefersAbove = mobilePopupStyle === 'nearSelectionAbove';
    let left = rect.left + (rect.width - popupWidth) / 2;
    let top = prefersAbove ? topAbove : topBelow;

    if (prefersAbove && topAbove < viewportTop + margin) {
      top = topBelow;
    } else if (!prefersAbove && topBelow + popupHeight > viewportBottom - margin) {
      top = topAbove;
    }

    left = Math.max(viewportLeft + margin, Math.min(viewportRight - popupWidth - margin, left));
    top = Math.max(viewportTop + margin, Math.min(viewportBottom - popupHeight - margin, top));

    mobilePopup.style.left = left + 'px';
    mobilePopup.style.top = top + 'px';
    mobilePopup.style.right = 'auto';
    mobilePopup.style.bottom = 'auto';
  }

  function showMobilePopup(snapshot) {
    if (!isTouchInteraction() || mobilePopupStyle === 'disabled' || !snapshot) {
      hideMobilePopup();
      return;
    }

    if (!mobilePopup) {
      createMobilePopup();
    }

    lastMobileSelection = snapshot;
    mobileSelectedText = snapshot.text;
    const textElement = mobilePopup.querySelector('.bgm-qsearch-mobile-text');
    if (textElement) {
      mobilePopupTextNode.data = snapshot.text;
      textElement.title = snapshot.text;
    }

    clearTimeout(mobileHideTimer);
    applyMobilePopupStyle();
    mobilePopup.classList.add('show');
    positionMobilePopup(snapshot);
  }

  function hideMobilePopup() {
    clearTimeout(mobileHideTimer);
    if (mobilePopup) {
      mobilePopup.classList.remove('show');
    }
    mobileSelectedText = '';
    lastMobileSelection = null;
  }

  function doMobileSearch(e) {
    e.stopPropagation();
    e.preventDefault();
    const keyword = mobileSelectedText.trim();
    if (!keyword) {
      return;
    }
    suppressMobileSelectionUntil = Date.now() + 1000;
    openSearchResult(keyword);
    hideMobilePopup();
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
    if (popupStyle === 'disabled') {
      return;
    }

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
    if (popupStyle === 'disabled') {
      hidePopup();
      return;
    }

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
      // 只修改已有文本节点，避免触发监听 childList 的其他组件。
      // 若改用 textContent，浏览器会替换子节点，可能间接重写短评并折叠选区。
      popupTextNode.data = text.length > 30 ? '"' + text.slice(0, 30) + '…"' : '"' + text + '"';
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

  function captureSelection() {
    const selection = window.getSelection();
    if (!selection || selection.isCollapsed || selection.rangeCount === 0) {
      return null;
    }

    const text = selection.toString().trim();
    if (!text || text.length > 500) {
      return null;
    }

    return {
      text: text,
      range: selection.getRangeAt(0).cloneRange()
    };
  }

  function isSelectionInIgnoredArea(snapshot) {
    if (!snapshot || !snapshot.range) {
      return false;
    }

    const range = snapshot.range;
    const containers = [
      range.commonAncestorContainer,
      range.startContainer,
      range.endContainer
    ];

    return containers.some(function (container) {
      const element = container.nodeType === Node.ELEMENT_NODE
        ? container
        : container.parentElement;

      if (!element) {
        return false;
      }

      // isContentEditable 由浏览器计算，能够识别 true、空属性、
      // plaintext-only，以及从父元素继承的可编辑状态。
      if (element.isContentEditable) {
        return true;
      }

      return Boolean(element.closest(
        '#bgm-quick-search-popup, #bgm-quick-search-mobile, .bgm-qsearch-settings, ' +
        'input, textarea, select'
      ));
    });
  }

  function restoreSelection(snapshot) {
    if (!snapshot || !snapshot.range) {
      return;
    }

    const range = snapshot.range;
    if (!range.startContainer.isConnected || !range.endContainer.isConnected) {
      return;
    }

    const selection = window.getSelection();
    if (!selection || (!selection.isCollapsed && selection.toString().trim() === snapshot.text)) {
      return;
    }

    selection.removeAllRanges();
    selection.addRange(range);
  }

  function captureMobileSelection() {
    const snapshot = captureSelection();
    if (!snapshot || isSelectionInIgnoredArea(snapshot)) {
      return null;
    }

    return snapshot;
  }

  function scheduleMobileSelectionCheck(delay) {
    clearTimeout(mobileSelectionTimer);
    mobileSelectionTimer = setTimeout(function () {
      if (
        !isTouchInteraction() ||
        touchInteractionActive ||
        Date.now() < suppressMobileSelectionUntil ||
        mobilePopupStyle === 'disabled'
      ) {
        return;
      }

      const snapshot = captureMobileSelection();
      if (snapshot) {
        showMobilePopup(snapshot);
        return;
      }

      if (mobilePopup && mobilePopup.classList.contains('show')) {
        clearTimeout(mobileHideTimer);
        mobileHideTimer = setTimeout(function () {
          if (!captureMobileSelection()) {
            hideMobilePopup();
          }
        }, 900);
      }
    }, typeof delay === 'number' ? delay : 220);
  }

  function isMobilePopupTarget(target) {
    return target instanceof Element && Boolean(target.closest('#bgm-quick-search-mobile'));
  }

  function onPointerDown(e) {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      interactionMode = 'touch';
      touchInteractionActive = true;
      hidePopup();
      if (!isMobilePopupTarget(e.target)) {
        hideMobilePopup();
      }
      return;
    }

    if (e.pointerType === 'mouse') {
      interactionMode = 'mouse';
      hideMobilePopup();
    }
  }

  function onPointerUp(e) {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      interactionMode = 'touch';
      touchInteractionActive = false;
      scheduleMobileSelectionCheck(180);
    }
  }

  function onTouchStart(e) {
    interactionMode = 'touch';
    touchInteractionActive = true;
    hidePopup();
    if (!isMobilePopupTarget(e.target)) {
      hideMobilePopup();
    }
  }

  function onTouchEnd() {
    interactionMode = 'touch';
    touchInteractionActive = false;
    scheduleMobileSelectionCheck(180);
  }

  function onSelectionChange() {
    if (isTouchInteraction()) {
      scheduleMobileSelectionCheck(220);
    }
  }

  function onMobileViewportChange() {
    if (mobilePopup && mobilePopup.classList.contains('show') && lastMobileSelection) {
      positionMobilePopup(lastMobileSelection);
    }
  }

  // ==================== 事件处理 ====================
  function onMouseUp(e) {
    if (isTouchInteraction()) {
      return;
    }

    if (popupStyle === 'disabled') {
      hidePopup();
      return;
    }

    // 忽略弹窗自身点击
    if (e.target.closest('#bgm-quick-search-popup')) {
      return;
    }

    mouseX = e.clientX;
    mouseY = e.clientY;

    // 在捕获阶段立即保存 Range。Bangumi 某些评论区域的后续事件处理
    // 可能会折叠原生选区，不能等到 setTimeout 里才第一次读取。
    const snapshot = captureSelection();
    if (!snapshot || isSelectionInIgnoredArea(snapshot)) {
      hidePopup();
      return;
    }

    // 小延迟等 selection 稳定
    setTimeout(function () {
      restoreSelection(snapshot);
      showPopup(snapshot.text);

      // 页面自己的 mouseup / click 回调可能比上面的定时器更晚完成。
      // 只在接下来的两个渲染帧内补偿，不会长期阻止用户改变选区。
      requestAnimationFrame(function () {
        restoreSelection(snapshot);
        requestAnimationFrame(function () {
          restoreSelection(snapshot);
        });
      });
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
      hideMobilePopup();
    }
    if (matchesSearchShortcut(e)) {
      const snapshot = captureSelection();
      if (!snapshot || isSelectionInIgnoredArea(snapshot)) {
        return;
      }
      e.preventDefault();
      openSearchResult(snapshot.text);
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
    createMobilePopup();
    registerCustomizePanel();

    document.addEventListener('pointerdown', onPointerDown, { passive: true, capture: true });
    document.addEventListener('pointerup', onPointerUp, { passive: true, capture: true });
    document.addEventListener('pointercancel', onPointerUp, { passive: true, capture: true });
    document.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    document.addEventListener('touchend', onTouchEnd, { passive: true, capture: true });
    document.addEventListener('touchcancel', onTouchEnd, { passive: true, capture: true });
    document.addEventListener('selectionchange', onSelectionChange, { passive: true });
    document.addEventListener('mouseup', onMouseUp, { passive: true, capture: true });
    document.addEventListener('mousemove', trackMouse, { passive: true });
    document.addEventListener('click', onClick, { passive: true });
    document.addEventListener('keydown', onKeyDown, { passive: false });

    window.addEventListener('resize', onMobileViewportChange, { passive: true });
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', onMobileViewportChange, { passive: true });
      window.visualViewport.addEventListener('scroll', onMobileViewportChange, { passive: true });
    }

    console.log('[BGM搜索] ✅ 脚本就绪，当前交互模式：' + interactionMode);
  }

  if (document.body) {
    init();
  } else {
    document.addEventListener('DOMContentLoaded', init);
  }
})();
