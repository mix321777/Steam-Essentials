'use strict';

let sdpCatalogPriceSettings;

(() => {
  const root = document.documentElement;
  const desktop = location.hostname === 'steamloopback.host';
  if (desktop) root.dataset.sdpThemeSheet = chrome.runtime.getURL('themes.css');
  function detectSteamLocale() {
    const cookieLang = document.cookie.match(/(?:^|;\s*)Steam_Language=([^;]+)/i)?.[1];
    const raw = (cookieLang || root.lang || '').trim().toLowerCase();
    const map = {
      english: 'en', russian: 'ru', ukrainian: 'uk', polish: 'pl', german: 'de',
      french: 'fr', spanish: 'es', latam: 'es', portuguese: 'pt', brazilian: 'pt',
      italian: 'it', turkish: 'tr', schinese: 'zh', tchinese: 'zh', japanese: 'ja', koreana: 'ko',
    };
    const code = map[raw] || raw.slice(0, 2);
    return ['en', 'ru', 'uk', 'pl', 'de', 'fr', 'es', 'pt', 'it', 'tr', 'zh', 'ja', 'ko'].includes(code) ? code : '';
  }
  const steamLocale = detectSteamLocale();
  if (steamLocale) {
    root.dataset.sdpSteamLang = steamLocale;
    chrome.runtime.sendMessage({type: 'deal-panel:steam-language', language: steamLocale}).catch(() => {});
  }
  if (!desktop) {
    let detectedCountry = '';
    try {
      const value = JSON.parse(document.querySelector('#application_config')?.dataset.config || '{}').COUNTRY;
      if (/^[A-Z]{2}$/.test(value)) detectedCountry = value;
    } catch {}
    if (!detectedCountry) {
      const cookie = document.cookie.match(/(?:^|;\s*)steamCountry=([a-z]{2})/i)?.[1];
      if (cookie) detectedCountry = cookie.toUpperCase();
    }
    if (/^[A-Z]{2}$/.test(detectedCountry)) {
      chrome.runtime.sendMessage({type: 'deal-panel:steam-country', country: detectedCountry}).catch(() => {});
    }
  }
  function connect() {
    if (!chrome.runtime?.id) return;
    try {
      const port = chrome.runtime.connect({name: 'deal-panel:theme'});
      port.onMessage.addListener(settings => {
        applySteamTheme(root, settings);
        if (desktop) root.toggleAttribute('data-sdp-theme-ready', true);
        const uiLang = settings.uiLanguage || 'auto';
        if (root.dataset.sdpUiLang !== uiLang) {
          root.dataset.sdpUiLang = uiLang;
          document.dispatchEvent(new Event('sdp:ui-lang-change'));
        }
        root.dataset.sdpSearchPrice = settings.priceRange ? 'on' : 'off';
        root.dataset.sdpSearchRelease = settings.releaseFilters ? 'on' : 'off';
        root.dataset.sdpSearchReviewPercent = settings.searchReviewPercent !== false ? 'on' : 'off';
        root.dataset.sdpPlayerCount = settings.playerCount !== false ? 'on' : 'off';
        root.dataset.sdpDrmWarnings = settings.drmWarnings !== false ? 'on' : 'off';
        root.dataset.sdpAutoSkipAgeGate = settings.autoSkipAgeGate !== false ? 'on' : 'off';
        root.dataset.sdpTrailerAutoplay = settings.trailerAutoplay ? 'on' : 'off';
        root.dataset.sdpUpdateSizes = settings.updateSizes ? 'on' : 'off';
        const reviewAuthorInfo = settings.reviewAuthorInfo !== false ? 'on' : 'off';
        if (root.dataset.sdpReviewAuthorInfo !== reviewAuthorInfo) root.dataset.sdpReviewAuthorInfo = reviewAuthorInfo;
        const wishlistPreviews = settings.wishlistPreviews !== false ? 'on' : 'off';
        const wishlistPrices = settings.wishlistPrices !== false ? 'on' : 'off';
        const wishlistSort = settings.wishlistSort !== false ? 'on' : 'off';
        const cartPrices = settings.cartPrices !== false ? 'on' : 'off';
        const dealCard = settings.dealCard !== false ? 'on' : 'off';
        const copyDeal = settings.copyDeal !== false ? 'on' : 'off';
        if (root.dataset.sdpWishlistPreviews !== wishlistPreviews) root.dataset.sdpWishlistPreviews = wishlistPreviews;
        if (root.dataset.sdpWishlistPrices !== wishlistPrices) root.dataset.sdpWishlistPrices = wishlistPrices;
        if (root.dataset.sdpWishlistSort !== wishlistSort) root.dataset.sdpWishlistSort = wishlistSort;
        if (root.dataset.sdpCartPrices !== cartPrices) root.dataset.sdpCartPrices = cartPrices;
        if (root.dataset.sdpDealCard !== dealCard) root.dataset.sdpDealCard = dealCard;
        if (root.dataset.sdpCopyDeal !== copyDeal) root.dataset.sdpCopyDeal = copyDeal;
        const discountPercent = settings.discountPercent !== false ? 'on' : 'off';
        if (root.dataset.sdpDiscountPercent !== discountPercent) root.dataset.sdpDiscountPercent = discountPercent;
        const prices = settings.catalogPrices;
        if (prices && (!sdpCatalogPriceSettings ||
            Object.keys(prices).some(key => prices[key] !== sdpCatalogPriceSettings[key]))) {
          sdpCatalogPriceSettings = prices;
          document.dispatchEvent(new Event('sdp:catalog-price-settings'));
        }
      });
      port.onDisconnect.addListener(() => {
        void chrome.runtime?.lastError;
        setTimeout(connect, 2000);
      });
    } catch {}
  }
  connect();
})();

function sdpAnimationTime(element, property, fallback) {
  const view = element.ownerDocument.defaultView;
  if (view.matchMedia('(prefers-reduced-motion: reduce)').matches ||
      element.ownerDocument.documentElement.dataset.sdpMotion === 'off') return 0;
  const value = view.getComputedStyle(element).getPropertyValue(property).trim();
  return value.endsWith('ms') && Number.isFinite(parseFloat(value)) ? Math.max(0, parseFloat(value)) : fallback;
}

function observeSdpPageSetting(attribute, mount) {
  const root = document.documentElement;
  let unmount;
  const sync = () => {
    if (root.getAttribute(attribute) === 'on') {
      unmount ??= mount();
    } else if (unmount) {
      unmount();
      unmount = undefined;
    }
  };
  new MutationObserver(sync).observe(root, {attributes: true, attributeFilter: [attribute]});
  sync();
}

function steamSearchCountry() {
  try {
    const value = JSON.parse(document.querySelector('#application_config')?.dataset.config || '{}').COUNTRY;
    if (/^[A-Z]{2}$/.test(value)) return value;
  } catch {}
  return (document.cookie.match(/(?:^|;\s*)steamCountry=([a-z]{2})/i)?.[1] || 'US').toUpperCase();
}

function matchSteamSearchFieldColors(control) {
  const field = document.querySelector('#TagSuggest, .block:not(.sdp-search-discovery) input.text_filter');
  if (!field) return;
  const style = getComputedStyle(field);
  if (style.backgroundColor !== 'rgba(0, 0, 0, 0)') {
    control.style.setProperty('--sdp-search-field-bg', style.backgroundColor);
  }
  if (style.borderTopColor !== 'rgba(0, 0, 0, 0)' && style.borderTopStyle !== 'none') {
    control.style.setProperty('--sdp-search-field-border', style.borderTopColor);
  }
}
