'use strict';

(() => {
  const root = document.documentElement;
  let ageGateAttempted = false;
  let playerCountBadge;
  let playerCountTitle;
  let playerCountValue = null;
  let playerCountRequestedFor = '';
  let drmBanner;

  function activeLang() {
    return root.dataset.sdpUiLang || 'auto';
  }

  function currentAppId() {
    return location.pathname.match(/^\/app\/([1-9]\d{0,9})(?:\/|$)/)?.[1] || '';
  }

  // 1. Auto-skip Steam Age Gate
  function trySkipAgeGate() {
    if (root.dataset.sdpAutoSkipAgeGate !== 'on') return;
    // Set standard Steam age-check cookies so future age gates are bypassed automatically.
    try {
      const attrs = 'path=/; max-age=31536000; SameSite=Lax';
      document.cookie = `birthtime=631152001; ${attrs}`;
      document.cookie = `lastagecheckage=1-0-1990; ${attrs}`;
      document.cookie = `wants_mature_content=1; ${attrs}`;
    } catch {}

    if (ageGateAttempted) return;
    const isAgeCheck = /^\/agecheck\//.test(location.pathname) ||
      Boolean(document.querySelector('#app_agegate, .agegate_birthday_selector, #view_product_page_btn'));
    if (!isAgeCheck) return;

    const year = document.querySelector('#ageYear');
    if (year instanceof HTMLSelectElement) {
      const current = Number(year.value);
      const maxYear = new Date().getFullYear() - 21;
      if (!Number.isFinite(current) || current > maxYear) {
        const day = document.querySelector('#ageDay');
        const month = document.querySelector('#ageMonth');
        if (day instanceof HTMLSelectElement) day.value = '1';
        if (month instanceof HTMLSelectElement) month.value = 'January';
        year.value = '1990';
        year.dispatchEvent(new Event('change', {bubbles: true}));
      }
    }
    const button = document.querySelector('#view_product_page_btn, .agegate_text_container a.btnv6_blue_hoverfade, .agegate_text_container .btn_green_steamui');
    if (button) {
      ageGateAttempted = true;
      button.click();
    }
  }

  // 2. Live Player Count on /app/<id> pages
  function clearPlayerCount() {
    playerCountBadge?.remove();
    playerCountBadge = null;
    playerCountTitle?.classList.remove('sdp-title-inline');
    playerCountTitle = null;
  }

  function renderPlayerCount() {
    if (root.dataset.sdpPlayerCount !== 'on' || playerCountValue === null) {
      clearPlayerCount();
      return;
    }
    const appid = currentAppId();
    if (!appid) return;
    const title = document.querySelector('#appHubAppName, .apphub_AppName');
    const anchor = title || document.querySelector('#game_area_purchase, .game_area_purchase');
    if (!anchor) return;
    if (!playerCountBadge) {
      playerCountBadge = document.createElement('span');
      playerCountBadge.className = 'sdp-player-count';
      const dot = document.createElement('span');
      dot.className = 'sdp-player-dot';
      dot.setAttribute('aria-hidden', 'true');
      const text = document.createElement('span');
      text.className = 'sdp-player-text';
      playerCountBadge.append(dot, text);
    }
    const locale = resolveUiLanguage(activeLang());
    const formatted = playerCountValue.toLocaleString(locale === 'en' ? 'en-US' : locale);
    const label = sdpT('playersInGame', locale, {count: formatted});
    playerCountBadge.title = sdpT('playersInGameTitle', locale);
    const textNode = playerCountBadge.querySelector('.sdp-player-text');
    if (textNode && textNode.textContent !== label) textNode.textContent = label;
    if (title) {
      if (playerCountTitle && playerCountTitle !== title) playerCountTitle.classList.remove('sdp-title-inline');
      playerCountTitle = title;
      title.classList.add('sdp-title-inline');
      if (title.nextElementSibling !== playerCountBadge) title.after(playerCountBadge);
    } else if (!playerCountBadge.isConnected) {
      anchor.before(playerCountBadge);
    }
  }

  function syncPlayerCount() {
    if (root.dataset.sdpPlayerCount !== 'on') {
      renderPlayerCount();
      return;
    }
    const appid = currentAppId();
    if (!appid) return;
    if (playerCountRequestedFor === appid) {
      renderPlayerCount();
      return;
    }
    playerCountRequestedFor = appid;
    playerCountValue = null;
    chrome.runtime.sendMessage({type: 'deal-panel:player-count', appid}).then(reply => {
      if (currentAppId() !== appid) return;
      if (Number.isSafeInteger(reply?.count) && reply.count >= 0) {
        playerCountValue = reply.count;
        renderPlayerCount();
      }
    }).catch(() => {});
  }

  // 3. Prominent DRM & 3rd-party launcher warnings on /app/<id> pages
  function classifyDrmNotice(text) {
    const lower = text.toLowerCase();
    if (/denuvo|securom|tages|starforce|vmprotect|drm/i.test(lower)) return {level: 'high', tagKey: 'drmDenuvoTag'};
    if (/anti[- ]?cheat|battleye|easy anti-cheat|vanguard|ricochet|kernel/i.test(lower)) return {level: 'high', tagKey: 'drmAnticheatTag'};
    return {level: 'warn', tagKey: 'drmLauncherTag'};
  }

  function readDrmNotices() {
    const notices = [];
    const seen = new Set();
    for (const node of document.querySelectorAll('.DRM_notice')) {
      if (node.closest('.sdp-drm-banner')) continue;
      const text = node.textContent.replace(/\s+/g, ' ').trim();
      if (!text || text.length < 4 || seen.has(text.toLowerCase())) continue;
      seen.add(text.toLowerCase());
      notices.push({text, ...classifyDrmNotice(text)});
    }
    return notices;
  }

  function syncDrmWarnings() {
    if (root.dataset.sdpDrmWarnings !== 'on' || !currentAppId()) {
      drmBanner?.remove();
      drmBanner = null;
      return;
    }
    const notices = readDrmNotices();
    if (!notices.length) {
      drmBanner?.remove();
      drmBanner = null;
      return;
    }
    const anchor = document.querySelector('#game_area_purchase, .game_area_purchase, #game_area_purchase_section');
    if (!anchor) return;
    const locale = resolveUiLanguage(activeLang());
    const signature = locale + '|' + notices.map(item => item.text).join('\n');
    if (drmBanner?.isConnected && drmBanner.dataset.signature === signature) return;

    const banner = drmBanner || document.createElement('section');
    banner.className = 'sdp-drm-banner' + (notices.some(item => item.level === 'high') ? ' sdp-drm-high' : '');
    banner.dataset.signature = signature;
    const header = document.createElement('div');
    header.className = 'sdp-drm-header';
    const icon = document.createElement('span');
    icon.className = 'sdp-drm-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = '⚠';
    const heading = document.createElement('strong');
    heading.textContent = sdpT('drmWarningHeading', locale);
    header.append(icon, heading);

    const list = document.createElement('ul');
    list.className = 'sdp-drm-list';
    for (const item of notices) {
      const li = document.createElement('li');
      const tag = document.createElement('span');
      tag.className = 'sdp-drm-tag' + (item.level === 'high' ? ' sdp-drm-tag-high' : '');
      tag.textContent = sdpT(item.tagKey, locale);
      const copy = document.createElement('span');
      copy.textContent = item.text;
      li.append(tag, copy);
      list.append(li);
    }
    banner.replaceChildren(header, list);
    drmBanner = banner;
    const dealCard = anchor.previousElementSibling?.classList.contains('sdp-card') ? anchor.previousElementSibling : anchor;
    if (banner.nextElementSibling !== dealCard) dealCard.before(banner);
  }

  function syncAll() {
    trySkipAgeGate();
    syncPlayerCount();
    syncDrmWarnings();
  }

  new MutationObserver(syncAll).observe(root, {
    attributes: true,
    attributeFilter: ['data-sdp-auto-skip-age-gate', 'data-sdp-player-count', 'data-sdp-drm-warnings', 'data-sdp-ui-lang'],
  });
  if (document.body) {
    let timer = 0;
    new MutationObserver(() => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = 0;
        syncAll();
      }, 180);
    }).observe(document.body, {childList: true, subtree: true});
  }
  syncAll();
})();
