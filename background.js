'use strict';

importScripts('settings-defaults.js', 'i18n.js', 'theme-style.js', 'opened-gg-pages.js', 'steam-markets.js', 'steam-regional-service.js', 'wishlist-service.js', 'roulette-service.js', 'steam-discovery-service.js', 'review-ai.js');

const appId = /^[1-9]\d{0,9}$/;
const rouletteLibraryUrl = /^https:\/\/steamloopback\.host\/(?:index\.html(?:[?#]|$)|(?:routes|library)(?:[/?#]|$)|[?#]|$)/;
const rouletteWishlistUrl = /^https:\/\/store\.steampowered\.com\/wishlist\//;
const itemTypes = ['app', 'sub', 'bundle'];
const cacheTime = 15 * 60_000;
const automaticPageLimit = 40_000;
const automaticPageReuseTime = 5 * 60_000;
const optionalDetailsTabGrace = 5_000;
const offerPopupSize = {width: 480, height: 360};
const helperEndpoint = 'http://127.0.0.1:47183/offer-page/';
const cache = new Map();
const offerRequests = new Map();
const featuredCovers = new Map();
const automaticTabs = new Map();
const recentPageLoads = new Map();
const helperRequests = new Map();
const helperPages = new Map();
const playerCountCache = new Map();
const euFallbackCountries = new Set(['at', 'bg', 'cy', 'cz', 'ee', 'gr', 'hr', 'hu', 'is', 'li', 'lt', 'lu', 'lv', 'mc', 'mt', 'pt', 'ro', 'si', 'sk', 'sm', 'va']);
let detectedSteamCountry = '';
const steamCountryReady = chrome.storage.local.get('steamDetectedCountry').then(({steamDetectedCountry}) => {
  if (!detectedSteamCountry && typeof steamDetectedCountry === 'string' && /^[A-Z]{2}$/.test(steamDetectedCountry)) {
    detectedSteamCountry = steamDetectedCountry;
  }
}).catch(() => {});

function resolvePriceRegion(savedRegion, steamCountry = detectedSteamCountry) {
  if (savedRegion && savedRegion !== 'auto' && Object.hasOwn(currenciesByRegion, savedRegion)) return savedRegion;
  const code = typeof steamCountry === 'string' ? steamCountry.toLowerCase() : '';
  if (Object.hasOwn(currenciesByRegion, code)) return code;
  if (euFallbackCountries.has(code)) return 'eu';
  return 'us';
}
let rouletteTick;
let previousSettings;
let retryAt = 0;
let priceQuota;
let requestQueue = Promise.resolve();
let settingsQueue = Promise.resolve();
let offerQueue = Promise.resolve();
let nextOfferRequest = 0;
let offersBlockedUntil = 0;
let offerChallengeUntil = 0;

chrome.storage.local.setAccessLevel?.({accessLevel: 'TRUSTED_CONTEXTS'}).catch(() => {});
function reviewSettingsForPage(settings) {
  const {id: provider, name: providerName, model, modelName, tokens} = reviewProviderConfig(settings || {});
  return {show: settings?.showReviewExplorer !== false, ai: settings?.enableReviewAi !== false,
    hasKey: tokens.length > 0, tokenRevision: revisionForReviewTokens(tokens), auto: settings?.autoReviewSummary !== false,
    provider, providerName, model, modelName, language: settings?.reviewAiLanguage};
}

chrome.runtime.onConnect.addListener(port => {
  const sender = port.sender;
  if (sender?.id !== chrome.runtime.id) return;
  const name = port.name;
  const onStore = sender.url?.startsWith('https://store.steampowered.com/');
  if (name === 'deal-panel:theme' && (onStore || sender.url?.startsWith('https://steamloopback.host/'))) {
    let active = true;
    let changed = false;
    function sendTheme(settings) {
      if (active) port.postMessage({
        theme: dealTheme(settings?.theme),
        uiLanguage: validUiLanguage(settings?.uiLanguage) ? settings.uiLanguage : 'auto',
        motion: settings?.themeAnimations !== false,
        priceRange: settings?.showSearchPriceRange !== false,
        releaseFilters: settings?.showReleaseReviewFilters !== false,
        searchReviewPercent: settings?.showSearchReviewPercent !== false,
        playerCount: settings?.showPlayerCount !== false,
        drmWarnings: settings?.showDrmWarnings !== false,
        autoSkipAgeGate: settings?.autoSkipAgeGate !== false,
        trailerAutoplay: settings?.autoplayWishlistTrailers !== false,
        updateSizes: settings?.showUpdateSizes !== false,
        reviewAuthorInfo: settings?.showReviewAuthorInfo !== false,
        wishlistPreviews: settings?.showWishlistPreviews !== false,
        wishlistPrices: settings?.showWishlistKeyPrices !== false,
        wishlistSort: settings?.showWishlistSortBar !== false,
        cartPrices: settings?.showCartKeyPrices !== false,
        dealCard: settings?.showDealCard !== false,
        copyDeal: settings?.showCopyDeal !== false,
        discountPercent: settings?.showDiscountPercent !== false,
        catalogPrices: onStore ? (() => {
          const effectiveRegion = resolvePriceRegion(settings?.region ?? dealSettingsDefaults.region);
          return {region: effectiveRegion,
            currency: currenciesByRegion[effectiveRegion],
            keyRevision: settings?.priceKeyRevision ?? 0,
            showHome: settings?.showHomeKeyPrices !== false, showSearch: settings?.showSearchKeyPrices !== false,
            showCreator: settings?.showCreatorKeyPrices !== false,
            showKeyshops: settings?.showKeyshops !== false, showHigherKeyshop: settings?.showHigherKeyshop !== false,
            configured: typeof settings?.key === 'string' && Boolean(settings.key.trim()) &&
              validWindowHelperCode(settings?.windowHelperCode)};
        })() : undefined,
        custom: settings?.theme === 'custom' ?
          normalizeCustomStyle(selectedCustomStyle(normalizeCustomStyles(settings.customStyles))) : null,
      });
    }
    function onThemeChange(changes, area) {
      if (area !== 'local') return;
      if (changes.dealSettings) {
        changed = true;
        sendTheme(changes.dealSettings.newValue);
      } else if (changes.steamDetectedCountry) {
        const next = changes.steamDetectedCountry.newValue;
        if (typeof next === 'string' && /^[A-Z]{2}$/.test(next)) detectedSteamCountry = next;
        readDealSettings().then(sendTheme).catch(() => {});
      }
    }
    chrome.storage.onChanged.addListener(onThemeChange);
    port.onDisconnect.addListener(() => {
      active = false;
      chrome.storage.onChanged.removeListener(onThemeChange);
    });
    Promise.all([readDealSettings(), steamCountryReady]).then(([settings]) => { if (!changed) sendTheme(settings); }).catch(() => {});
    return;
  }
  const forReviews = name === 'deal-panel:review-settings' &&
    /^https:\/\/store\.steampowered\.com\/(?:app\/[1-9]\d{0,9}(?:[/?#]|$)|wishlist\/)/.test(sender.url);
  const key = name === 'deal-panel:library-roulette' && rouletteLibraryUrl.test(sender.url) ? 'showLibraryRoulette'
    : name === 'deal-panel:wishlist-roulette' && rouletteWishlistUrl.test(sender.url) ? 'showWishlistRoulette' : null;
  if (!key && !forReviews) return;

  let current = true;
  let changed = false;
  function send(settings) {
    if (current) port.postMessage(forReviews ? reviewSettingsForPage(settings) :
      {enabled: settings?.[key] !== false, sound: settings?.rouletteSound !== false,
        speed: savedRouletteSpeed(settings?.rouletteSpeed)});
  }

  function onChange(changes, area) {
    if (area !== 'local' || !changes.dealSettings) return;
    changed = true;
    send(changes.dealSettings.newValue);
  }

  chrome.storage.onChanged.addListener(onChange);
  if (key) port.onMessage.addListener(message => {
    const speed = message?.speed;
    if (!current || savedRouletteSpeed(speed) !== speed) return;
    const write = settingsQueue.then(async () => {
      const {dealSettings} = await chrome.storage.local.get('dealSettings');
      if (dealSettings?.rouletteSpeed !== speed) {
        await chrome.storage.local.set({dealSettings: {...dealSettings, rouletteSpeed: speed}});
      }
    });
    settingsQueue = write.catch(() => {});
  });
  port.onDisconnect.addListener(() => {
    current = false;
    chrome.storage.onChanged.removeListener(onChange);
  });
  readDealSettings().then(settings => {
    if (!changed) send(settings);
  }).catch(() => {});
});

chrome.windows?.onFocusChanged?.addListener?.(windowId => {
  for (const task of automaticTabs.values()) {
    if (task.windowId === windowId) task.interacted = true;
  }
});

function rateLimitReset(response) {
  const now = Date.now();
  const retryAfter = response.headers.get('Retry-After');
  if (retryAfter) {
    const time = /^\d+$/.test(retryAfter) ? now + Number(retryAfter) * 1000 : Date.parse(retryAfter);
    if (time > now) return time;
  }
  const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
  return reset > now ? reset : now + 60_000;
}

async function offerPagePath(itemType, id, region, knownUrl) {
  const [settings] = await Promise.all([readDealSettings(), steamCountryReady]);
  const key = typeof settings.key === 'string' ? settings.key.trim() : '';
  const effectiveRegion = resolvePriceRegion(settings.region);
  if (!key || region !== effectiveRegion || !Object.hasOwn(currenciesByRegion, region)) return null;
  const game = region === previousSettings?.region && key === previousSettings.key ?
    cache.get(`${itemType}:${id}`)?.game : null;
  return ggProductPath(game?.url) || ggProductPath(knownUrl);
}

async function getOfferPage(itemType, id, region, knownUrl) {
  const path = await offerPagePath(itemType, id, region, knownUrl);
  if (!path) return null;
  const address = `https://gg.deals/${region}/${path}/`;
  const cached = offerRequests.get(address);
  if (cached) return cached;

  const request = offerQueue.then(async () => {
    if (Date.now() < Math.max(offersBlockedUntil, offerChallengeUntil)) return {unavailable: true};
    const delay = nextOfferRequest - Date.now();
    if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
    nextOfferRequest = Date.now() + 1000;
    try {
      const options = {credentials: 'include', redirect: 'manual', signal: AbortSignal.timeout(6000)};
      let response = await fetch(address, options);
      if (response.type === 'opaqueredirect' || (response.status >= 300 && response.status < 400)) {
        response = await fetch(`https://gg.deals/${path}/`, options);
      }
      if (response.headers.get('cf-mitigated') === 'challenge') {
        offerChallengeUntil = Date.now() + 10 * 60_000;
        return {unavailable: true};
      }
      if (response.status === 403 || response.status === 429 || response.status === 503) {
        offersBlockedUntil = Date.now() + 10 * 60_000;
        return {unavailable: true};
      }
      if (!response.ok || !response.headers.get('content-type')?.includes('text/html')) return null;
      const html = await response.text();
      return html.length <= 2_000_000 ? {html, region} : null;
    } catch {
      return null;
    }
  });
  offerRequests.set(address, request);
  offerQueue = request.then(() => {
    offerRequests.delete(address);
  });
  return request;
}

function resumeOfferPageAfterVisit() {
  offerChallengeUntil = 0;
}

async function getBackgroundTab(tabId, task) {
  if (task.windowId == null) {
    const tab = await chrome.tabs.get(tabId);
    return tab?.active === false ? tab : null;
  }
  const popup = await chrome.windows.get(task.windowId, {populate: true});
  if (task.interacted || popup?.focused !== false || popup.tabs?.length !== 1) return null;
  if (popup.state === 'fullscreen' || popup.state === 'maximized') return null;
  return popup.tabs[0].id === tabId ? popup.tabs[0] : null;
}

async function closeAutomaticTab(tabId) {
  const task = automaticTabs.get(tabId);
  if (!task || task.closing) return;
  task.closing = true;
  clearTimeout(task.closeTimer);
  clearTimeout(task.settleTimer);
  try {
    const tab = await getBackgroundTab(tabId, task);
    if (task.interacted || ggProductPath(tab?.url || tab?.pendingUrl) !== task.path) return;
    if (task.windowId == null) await chrome.tabs.remove(tabId);
    else await chrome.windows.remove(task.windowId);
  } catch {
    // Chromium may already have closed the background page.
  } finally {
    if (automaticTabs.get(tabId) === task) automaticTabs.delete(tabId);
  }
}

async function openAutomaticPage(url, sourceTab) {
  const tabs = chrome.tabs;
  if (Number.isInteger(sourceTab?.id) && sourceTab.id >= 0 && tabs?.create && tabs.get && tabs.remove) {
    try {
      const source = await tabs.get(sourceTab.id);
      if (Number.isInteger(source?.windowId) && source.windowId >= 0) {
        const tab = await tabs.create({windowId: source.windowId, url, active: false});
        if (Number.isInteger(tab?.id) && tab.id >= 0) {
          if (tab.active && source.active) await tabs.update?.(sourceTab.id, {active: true}).catch(() => {});
          return {tabId: tab.id};
        }
      }
    } catch {}
  }
  const windows = chrome.windows;
  if (!windows?.create || !windows.get || !windows.remove) return null;
  try {
    const popup = await windows.create({url, type: 'popup', state: 'normal', focused: false, ...offerPopupSize});
    const windowId = popup?.id;
    if (!Number.isInteger(windowId) || windowId < 0) return null;
    const current = await windows.get(windowId, {populate: true}).catch(() => popup);
    const popupTabs = current?.tabs || popup.tabs;
    const tabId = popupTabs?.[0]?.id;
    if (!Number.isInteger(tabId) || tabId < 0 || popupTabs.length !== 1) return null;
    return {tabId, windowId, interacted: current?.focused === true};
  } catch {
    return null;
  }
}

async function readHelperPage(response, job) {
  if (!response.headers.get('content-type')?.startsWith('application/x-ndjson')) return response.json();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let pending = '';
  let total = 0;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) return null;
      total += value.byteLength;
      if (total > 12_000_000) return null;
      pending += decoder.decode(value, {stream: true});
      let newline;
      while ((newline = pending.indexOf('\n')) !== -1) {
        const frame = JSON.parse(pending.slice(0, newline));
        pending = pending.slice(newline + 1);
        if (Object.hasOwn(frame, 'html')) return frame;
        if (typeof frame.stage === 'string') job.stage = frame.stage;
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function loadWithWindowHelper(path, region, code, expand, deadline, refresh) {
  const key = `${region}:${path}:${expand}`;
  if (helperRequests.has(key)) return helperRequests.get(key).request;
  const cached = helperPages.get(key);
  if (!refresh && cached?.expires > Date.now()) return cached.result;
  const address = new URL(helperEndpoint);
  address.search = new URLSearchParams({region, path, expand: expand ? '1' : '0', progress: '1'});
  const job = {stage: 'queued'};
  job.request = (async () => {
    try {
      const signal = AbortSignal.timeout(Math.max(1, Math.min(29_000, deadline - Date.now())));
      const options = {method: 'POST', redirect: 'error', credentials: 'omit',
        headers: {Authorization: `Bearer ${code}`},
        signal};
      let response = await fetch(address, options);
      if (response.status === 429 && deadline - Date.now() > 8_000) {
        await new Promise(resolve => setTimeout(resolve, 750));
        response = await fetch(address, options);
      }
      if (!response.ok) return {helperUnavailable: true};
      const page = await readHelperPage(response, job);
      if (typeof page?.html !== 'string' || !page.html || page.html.length > 2_000_000) return {helperUnavailable: true};
      const result = {page: {html: page.html, region}};
      helperPages.delete(key);
      helperPages.set(key, {result, expires: Date.now() + 90_000});
      if (helperPages.size > 8) helperPages.delete(helperPages.keys().next().value);
      return result;
    } catch {
      return {helperUnavailable: true};
    }
  })().finally(() => helperRequests.delete(key));
  helperRequests.set(key, job);
  return job.request;
}

async function startAutomaticPage(message, sourceTab) {
  const {itemType, id, region, productUrl, amount, keyshop, wantCover, wantRating, wantLogo, wantCoupon, wantOffers, refresh} = message;
  const path = await offerPagePath(itemType, id, region, productUrl);
  if (!path) return null;
  const wantPromoCodes = message.wantPromoCodes === true;
  const requestType = wantPromoCodes ? 'promo-codes' : wantOffers ? 'offers' : 'details';
  const key = `${region}:${path}:${requestType}`;
  const now = Date.now();
  const deadline = Math.min(message.deadline ?? Infinity, now + automaticPageLimit);
  if (!Number.isFinite(deadline) || deadline <= now) return null;
  const {windowHelperCode} = await readDealSettings();
  if (!validWindowHelperCode(windowHelperCode)) return {helperMissing: true};
  return loadWithWindowHelper(path, region, windowHelperCode, wantOffers || wantPromoCodes, deadline, refresh);
}

function finishAutomaticPage(tabId, record) {
  const task = automaticTabs.get(tabId);
  if (!task || record.path !== task.path) return;
  const offer = record.offers.find(offer => offer.amount === task.amount && offer.keyshop === task.keyshop);
  const waitingForListing = (task.amount !== null && !offer) || (task.wantCover && !record.cover) ||
    (task.wantOffers && !record.steamOffersChecked && (!record.offers.length || record.moreOffers));
  if (waitingForListing) {
    clearTimeout(task.settleTimer);
    task.settleTimer = undefined;
    return;
  }
  if ((task.wantRating && !record.rating) || (task.wantLogo && !offer?.logo) || (task.wantCoupon && !offer?.coupon)) {
    task.settleTimer ??= setTimeout(() => closeAutomaticTab(tabId), optionalDetailsTabGrace);
    return;
  }
  closeAutomaticTab(tabId);
}

async function getFeaturedCover(itemType, id, region, knownUrl) {
  const path = await offerPagePath(itemType, id, region, knownUrl);
  if (!path) return null;

  let cached = featuredCovers.get(region);
  if (!cached || cached.expires <= Date.now()) {
    const url = new URL('https://api.gg.deals/extension/mainpage/deals/');
    url.search = new URLSearchParams({region, platform: 'all', showKeyshops: 'true'});
    const request = fetch(url, {credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(5000)})
      .then(response => response.ok ? response.json() : null).catch(() => null);
    cached = {request, expires: Date.now() + cacheTime};
    featuredCovers.set(region, cached);
  }
  const result = await cached.request;
  if (result?.success !== true || !Array.isArray(result.data)) return null;
  for (const section of result.data) {
    if (!Array.isArray(section?.items)) continue;
    const match = section.items.find(item => ggProductPath(item?.game?.url) === path);
    const coverPreview = ggImageAddress(match?.game?.images?.['1x']);
    const cover = ggImageAddress(match?.game?.images?.['2x']) || coverPreview;
    if (cover) return {cover, coverPreview};
  }
  return null;
}

async function getPrices(itemType, ids, refreshIds = [], storefrontBatch = false) {
  const [{key: savedKey, region: savedRegion, showKeyshops, showHigherKeyshop, showRetailHistory, showKeyshopHistory,
    showRating, showTopOffers, showSellerPromoCodes, showCheckoutBreakdown, windowHelperCode}] =
    await Promise.all([readDealSettings(), steamCountryReady]);
  const region = resolvePriceRegion(savedRegion);
  const key = typeof savedKey === 'string' ? savedKey.trim() : '';
  const priceOptions = {region, currency: currenciesByRegion[region], showKeyshops, showRetailHistory,
    showKeyshopHistory, showRating, showHigherKeyshop, showTopOffers, showSellerPromoCodes, showCheckoutBreakdown,
    useWindowHelper: validWindowHelperCode(windowHelperCode)};
  if (key !== previousSettings?.key || region !== previousSettings?.region) {
    cache.clear();
    retryAt = 0;
    priceQuota = undefined;
    previousSettings = {key, region};
  }
  if (!key) return {status: 'missing-key'};
  if (!validWindowHelperCode(windowHelperCode)) return {status: 'missing-helper'};
  if (!region) return {status: 'missing-region'};

  const now = Date.now();
  for (const [entryKey, entry] of cache) {
    if (entry.expires <= now) cache.delete(entryKey);
  }
  const missing = ids.filter(id => refreshIds.includes(id) || !cache.has(`${itemType}:${id}`));
  const quota = storefrontBatch && priceQuota?.reset > now ? priceQuota : null;
  const batch = quota ? missing.slice(0, quota.remaining) : missing;
  let waitingUntil = Math.max(retryAt, quota?.remaining === 0 ? quota.reset : 0);
  let status = 'ok';

  if (missing.length && waitingUntil > now) {
    status = 'rate';
  } else if (batch.length) {
    const url = new URL(`https://api.gg.deals/v1/prices/by-steam-${itemType}-id/`);
    url.search = new URLSearchParams({key, region, ids: batch.join(',')});
    try {
      const response = await fetch(url, {
        credentials: 'omit', redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000)
      });
      const remaining = response.headers.get('x-ratelimit-remaining');
      const reset = Number(response.headers.get('x-ratelimit-reset')) * 1000;
      if (remaining !== null && /^\d+$/.test(remaining) && reset > Date.now()) {
        priceQuota = {remaining: Number(remaining), reset};
      }
      if (response.status === 429) {
        status = 'rate';
        retryAt = rateLimitReset(response);
      } else if ([401, 403].includes(response.status)) {
        status = 'denied';
      } else if (response.ok) {
        const result = await response.json();
        if (result.success !== true || !result.data || typeof result.data !== 'object') {
          status = 'unavailable';
        } else {
          for (const id of batch) {
            cache.set(`${itemType}:${id}`, {game: result.data[id] ?? null, expires: Date.now() + cacheTime});
          }
        }
      } else {
        status = 'unavailable';
      }
    } catch {
      status = 'unavailable';
    }
  }

  const data = {};
  for (const id of ids) {
    const entry = cache.get(`${itemType}:${id}`);
    if (entry) data[id] = entry.game;
  }
  if (status === 'ok' && batch.length < missing.length) {
    status = 'rate';
    waitingUntil = Math.max(waitingUntil, priceQuota?.reset || quota.reset);
  }
  return {status, data, priceOptions, retryAt: Math.max(retryAt, waitingUntil)};
}

async function openDealSettings(section) {
  const url = new URL(chrome.runtime.getURL('options.html'));
  if (section) {
    url.hash = section;
    try {
      const tab = await chrome.tabs?.create?.({url: url.href, active: true});
      if (tab) {
        if (Number.isInteger(tab.windowId)) {
          try {
            await chrome.windows?.update?.(tab.windowId, {focused: true});
          } catch {
            // The settings tab is open even if Chromium cannot focus its window.
          }
        }
        return true;
      }
    } catch {
      // Extendium can expose the Tabs API without being able to create a tab.
    }
    await chrome.storage.local.set({
      dealSettingsDestination: {section, expires: Date.now() + 15_000},
    }).catch(() => {});
  }
  try {
    await chrome.runtime.openOptionsPage();
    return true;
  } catch {
    try {
      return Boolean(await chrome.windows?.create?.({url: url.href, type: 'popup', focused: true}));
    } catch {
      return false;
    }
  }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (sender.id !== chrome.runtime.id) return;
  const fromOptions = sender.url?.split(/[?#]/)[0] === chrome.runtime.getURL('options.html');
  if (message?.type === 'deal-panel:custom-style-preset' && fromOptions) {
    const {action, id, preset} = message;
    if (action === 'save' ? !validCustomStyleId(preset?.id) : action !== 'delete' || !validCustomStyleId(id)) return;
    const write = settingsQueue.then(async () => {
      const {dealSettings} = await chrome.storage.local.get('dealSettings');
      const styles = normalizeCustomStyles(dealSettings?.customStyles);
      let theme = dealTheme(dealSettings?.theme);
      if (action === 'save') {
        styles.presets.push(preset);
        styles.active = preset.id;
        theme = 'custom';
      } else styles.presets = styles.presets.filter(style => style.id !== id);
      const customStyles = normalizeCustomStyles(styles);
      await chrome.storage.local.set({dealSettings: {...dealSettings, customStyles, theme}});
      return {styles: customStyles, theme};
    });
    settingsQueue = write.catch(() => {});
    write.then(respond, () => respond(null));
    return true;
  }
  if (message?.type === 'deal-panel:steam-country' &&
      sender.url?.startsWith('https://store.steampowered.com/') &&
      typeof message.country === 'string' && /^[A-Z]{2}$/.test(message.country)) {
    if (detectedSteamCountry !== message.country) {
      detectedSteamCountry = message.country;
      chrome.storage.local.set({steamDetectedCountry: message.country}).catch(() => {});
    }
    return;
  }
  if (message?.type === 'deal-panel:steam-language' &&
      (sender.url?.startsWith('https://store.steampowered.com/') || sender.url?.startsWith('https://steamloopback.host/')) &&
      typeof message.language === 'string' && Object.hasOwn(sdpTranslations, message.language)) {
    chrome.storage.local.get('steamDetectedLanguage').then(({steamDetectedLanguage}) => {
      if (steamDetectedLanguage !== message.language) {
        return chrome.storage.local.set({steamDetectedLanguage: message.language});
      }
    }).catch(() => {});
    return;
  }
  if (message?.type === 'deal-panel:reset-settings' && fromOptions) {
    const write = settingsQueue.then(async () => {
      cache.clear();
      featuredCovers.clear();
      playerCountCache.clear();
      await chrome.storage.local.set({dealSettings: {...dealSettingsDefaults}});
    });
    settingsQueue = write.catch(() => {});
    write.then(() => respond(true), () => respond(false));
    return true;
  }
  if (message?.type === 'deal-panel:player-count' &&
      /^https:\/\/store\.steampowered\.com\/app\/[1-9]\d{0,9}(?:[/?#]|$)/.test(sender.url) &&
      appId.test(message.appid)) {
    const id = message.appid;
    const cached = playerCountCache.get(id);
    if (cached && cached.expires > Date.now()) {
      respond({count: cached.count});
      return;
    }
    fetch(`https://api.steampowered.com/ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=${id}`, {
      credentials: 'omit',
      signal: AbortSignal.timeout(8_000),
    }).then(response => response.ok ? response.json() : null).then(payload => {
      const count = payload?.response?.result === 1 && Number.isSafeInteger(payload.response.player_count)
        ? payload.response.player_count : null;
      if (count !== null) {
        if (playerCountCache.size > 100) playerCountCache.delete(playerCountCache.keys().next().value);
        playerCountCache.set(id, {count, expires: Date.now() + 2 * 60_000});
      }
      respond({count});
    }).catch(() => respond({count: null}));
    return true;
  }
  if (message?.type === 'deal-panel:save-setting' && fromOptions) {
    const {key, value} = message;
    if (!Object.hasOwn(dealSettingsDefaults, key)) return;
    if (key === 'uiLanguage' && !validUiLanguage(value)) return;
    if (key === 'rouletteSpeed' && savedRouletteSpeed(value) !== value) return;
    if (key === 'reviewAiProvider' && !validReviewProvider(value)) return;
    const cloud = Object.values(reviewCloudProviders).find(item => key === item.keysSetting || key === item.modelSetting);
    if (cloud && key === cloud.keysSetting &&
        (!Array.isArray(value) || value.length > maxReviewTokens || !value.every(validReviewToken))) return;
    if (cloud && key === cloud.modelSetting && value !== '' && !validReviewModelId(value)) return;
    const write = settingsQueue.then(async () => {
      const {dealSettings} = await chrome.storage.local.get('dealSettings');
      const updated = {...dealSettings, [key]: key === 'customStyles' ? normalizeCustomStyles(value) : value};
      if (key === 'reviewAiTokens') delete updated.reviewAiToken;
      if (cloud?.keySetting && key === cloud.keysSetting) delete updated[cloud.keySetting];
      if ((key === 'key' && (dealSettings?.key || '') !== value) ||
          (key === 'windowHelperCode' && (dealSettings?.windowHelperCode || '') !== value)) {
        updated.priceKeyRevision = (Number(dealSettings?.priceKeyRevision) || 0) + 1;
      }
      await chrome.storage.local.set({dealSettings: updated});
    });
    settingsQueue = write.catch(() => {});
    write.then(() => respond(true), () => respond(false));
    return true;
  }
  if (message?.type === 'deal-panel:review-ai-keepalive' && fromOptions) {
    respond(true);
    return;
  }
  if (message?.type === 'deal-panel:review-ai-health' && fromOptions) {
    const {provider, tokens, model} = message;
    if (!validReviewProvider(provider) || provider !== 'local' && (!Array.isArray(tokens) ||
        !tokens.length || tokens.length > maxReviewTokens || !tokens.every(validReviewToken) ||
        !(provider === 'puter' ? validReviewModel(model) : validReviewModelId(model)))) return;
    const language = Object.hasOwn(reviewAiLanguages, message.language) ? message.language : 'english';
    checkReviewProvider(provider, tokens, model, language).then(respond, () => respond({status: 'error'}));
    return true;
  }
  if (message?.type === 'deal-panel:roulette-tick' &&
      (rouletteLibraryUrl.test(sender.url) || rouletteWishlistUrl.test(sender.url))) {
    rouletteTick ??= fetch(chrome.runtime.getURL('audio/roulette-tick.ogg')).then(async response => {
      if (!response.ok) throw new Error('Roulette recording missing');
      const bytes = new Uint8Array(await response.arrayBuffer());
      return btoa(String.fromCharCode(...bytes));
    }).catch(() => {
      rouletteTick = undefined;
      return '';
    });
    rouletteTick.then(respond);
    return true;
  }
  if (message?.type === 'deal-panel:roulette-search' && rouletteLibraryUrl.test(sender.url) &&
      typeof message.term === 'string' && message.term.trim() && message.term.length <= 100) {
    searchRouletteCatalog(message.term.trim()).then(respond, () => respond([]));
    return true;
  }
  const fromWishlistRoulette = rouletteWishlistUrl.test(sender.url);
  if (message?.type === 'deal-panel:roulette-facts' &&
      (rouletteLibraryUrl.test(sender.url) || fromWishlistRoulette) &&
      Array.isArray(message.ids) && message.ids.length > 0 && message.ids.length <= 36 &&
      message.ids.every(id => Number.isInteger(id) && id > 0 && id <= 4294967295)) {
    const country = fromWishlistRoulette && typeof message.country === 'string' &&
      /^[A-Z]{2}$/.test(message.country) && steamPriceMarket(message.country) ? message.country : undefined;
    getRouletteFacts(message.ids, country).then(respond, () => respond([]));
    return true;
  }
  if (message?.type === 'deal-panel:opened-context' || message?.type === 'deal-panel:opened-offers') {
    if (!ggProductPath(sender.url)) return;
    handleOpenedPage(message, sender.url, sender.tab?.id).then(respond, () => respond(null));
    return true;
  }
  if (!sender.url?.startsWith('https://store.steampowered.com/')) return;
  const storePath = new URL(sender.url).pathname;
  const fromWishlist = storePath.startsWith('/wishlist/');
  const storeApp = storePath.match(/^\/app\/([1-9]\d{0,9})(?:\/|$)/)?.[1];
  if (message?.type === 'deal-panel:wishlist-trailer-volume' && fromWishlist) {
    const key = 'wishlistTrailerVolume';
    const {volume} = message;
    if (volume !== undefined && (!Number.isFinite(volume) || volume < 0 || volume > 1)) return;
    const request = volume === undefined ? chrome.storage.local.get(key).then(settings => settings[key]) :
      chrome.storage.local.set({[key]: volume});
    request.then(value => respond(value ?? null), () => respond(null));
    return true;
  }
  if (message?.type === 'deal-panel:search-price-step' && /^\/search(?:\/|$)/.test(storePath)) {
    const key = 'steamSearchPriceStep';
    const request = searchPriceSteps.includes(message.step) ? chrome.storage.local.set({[key]: message.step}) :
      chrome.storage.local.get(key).then(settings => settings[key]);
    request.then(respond, () => respond(null));
    return true;
  }
  if (message?.type === 'deal-panel:review-settings' && (fromWishlist || storeApp)) {
    readDealSettings().then(reviewSettingsForPage).then(respond, () => respond(null));
    return true;
  }
  if (message?.type === 'deal-panel:review-author-activity' && storeApp && Number(storeApp) <= 4294967295 &&
      Array.isArray(message.languages) && message.languages.length > 0 && message.languages.length <= 31 &&
      message.languages.every(language => typeof language === 'string' && /^[a-z]{2,20}$/.test(language))) {
    const languages = [...new Set(message.languages)].sort();
    readDealSettings().then(settings => settings.showReviewAuthorInfo ? readReviewAuthorActivity(storeApp, languages) : null)
      .then(respond, () => respond(null));
    return true;
  }
  if (message?.type === 'deal-panel:review-ai' && (fromWishlist || storeApp === message.id) &&
      typeof message.id === 'string' && appId.test(message.id) && Number(message.id) <= 4294967295) {
    readAiReviewSummary(message.id, message.retryProvider === true || message.retryPuter === true, message.localOnly === true)
      .then(respond, () => respond({status: 'error'}));
    return true;
  }
  if (message?.type === 'deal-panel:review-page' && (fromWishlist || storeApp === message.id) &&
      typeof message.id === 'string' && appId.test(message.id) && Number(message.id) <= 4294967295 &&
      [0, 1, 2].includes(message.kind) && typeof message.cursor === 'string' && message.cursor.length <= 512) {
    readReviewPage(message.id, message.cursor, message.kind).then(respond, error => {
      respond(error.status === 429 ? {status: 'limited', retryMs: error.retryMs} : {status: 'unavailable'});
    });
    return true;
  }
  if (message?.type === 'deal-panel:discovery-items' && /^\/search(?:\/|$)/.test(storePath) &&
      Array.isArray(message.keys) && message.keys.length > 0 && message.keys.length <= 40 &&
      message.keys.every(key => typeof key === 'string' &&
        /^(app|sub|bundle):[1-9]\d{0,9}$/.test(key) &&
        Number(key.split(':')[1]) <= 4294967295)) {
    const country = typeof message.country === 'string' && /^[A-Z]{2}$/.test(message.country) ? message.country : 'US';
    readDiscoveryItems(message.keys, country).then(respond, () => respond(null));
    return true;
  }
  if (message?.type === 'deal-panel:wishlist-reviews' && fromWishlist &&
      typeof message.id === 'string' && appId.test(message.id) && Number(message.id) <= 4294967295) {
    const country = typeof message.country === 'string' && /^[A-Z]{2}$/.test(message.country) ? message.country : 'US';
    readWishlistReviewSummary(message.id, country).then(respond, () => respond(null));
    return true;
  }
  if (message?.type === 'deal-panel:wishlist-ids' && fromWishlist &&
      typeof message.steamId === 'string' && /^\d{17}$/.test(message.steamId)) {
    getPublicWishlistIds(message.steamId).then(respond, () => respond(null));
    return true;
  }
  if (message?.type === 'deal-panel:show-steam-regional-prices') {
    readDealSettings().then(settings => respond(settings.showRegionalPrices !== false), () => respond(false));
    return true;
  }
  if (message?.type === 'deal-panel:steam-regional-prices' && ['packageid', 'bundleid', 'appid'].includes(message.field) &&
      typeof message.id === 'string' && appId.test(message.id) && Number(message.id) <= 4294967295 &&
      typeof message.country === 'string' && /^(?:[A-Z]{2})?$/.test(message.country)) {
    if (message.field === 'appid') {
      if (!message.country || !Number.isSafeInteger(message.cents) || message.cents < 0 ||
          !new URL(sender.url).pathname.startsWith('/wishlist/')) return;
      resolveWishlistPurchase(message.id, message.country, message.cents).then(purchase => purchase ?
        loadSteamRegionalPrices(purchase.field, purchase.id, message.country).then(data => ({...data, field: purchase.field})) :
        {unmatched: true}).then(respond, () => respond(null));
    } else {
      loadSteamRegionalPrices(message.field, message.id, message.country).then(respond, () => respond(null));
    }
    return true;
  }
  if (message?.type === 'deal-panel:helper-progress' && /^[a-z]{2}$/.test(message.region) &&
      typeof message.expand === 'boolean') {
    const path = ggProductPath(message.productUrl);
    respond(path ? helperRequests.get(`${message.region}:${path}:${message.expand}`)?.stage ?? null : null);
    return;
  }
  if (message?.type === 'deal-panel:read-opened' && itemTypes.includes(message.itemType) &&
      typeof message.id === 'string' && appId.test(message.id) && /^[a-z]{2}$/.test(message.region)) {
    const since = Number.isFinite(message.since) ? message.since : 0;
    findOpenedPage(message.itemType, message.id, message.region, since, message.productUrl).then(page => {
      if (!page || message.pricesOnly !== true) return page;
      const {offers, offersListed, keyshopPricesListed, steamOffersChecked} = page;
      return {offersListed, keyshopPricesListed, steamOffersChecked, offers: offers.map(({name, url, amount, currency, approximate, keyshop, steam, keyOffer, purchaseType}) =>
        ({name, url, amount, currency, approximate, keyshop, steam, keyOffer, purchaseType}))};
    }).then(respond, () => respond(null));
    return true;
  }
  if (message?.type === 'deal-panel:options') {
    const section = ['reviews', 'connection'].includes(message.section) ? message.section : null;
    openDealSettings(section).then(respond, () => respond(false));
    return true;
  }
  if (message?.type === 'deal-panel:offer-page' && itemTypes.includes(message.itemType) &&
      typeof message.id === 'string' && appId.test(message.id)) {
    getOfferPage(message.itemType, message.id, message.region, message.productUrl).then(respond, () => respond(null));
    return true;
  }
  if (message?.type === 'deal-panel:featured-cover' && itemTypes.includes(message.itemType) &&
      typeof message.id === 'string' && appId.test(message.id)) {
    getFeaturedCover(message.itemType, message.id, message.region, message.productUrl).then(respond, () => respond(null));
    return true;
  }
  if (message?.type === 'deal-panel:auto-product-page' && itemTypes.includes(message.itemType) &&
      typeof message.id === 'string' && appId.test(message.id) &&
      (message.amount === null || Number.isFinite(message.amount))) {
    startAutomaticPage(message, sender.tab).then(respond, () => respond(null));
    return true;
  }
  const wishlistSteamPrices = fromWishlist && message?.type === 'deal-panel:wishlist-steam-prices';
  if ((!wishlistSteamPrices && (message?.type !== 'deal-panel:prices' || !itemTypes.includes(message.itemType))) ||
      !Array.isArray(message?.ids) || message.ids.length > 48) return;

  const ids = [...new Set(message.ids)].filter(id => typeof id === 'string' && appId.test(id));
  if (!ids.length) return;

  if (wishlistSteamPrices) {
    if (typeof message.country !== 'string' || !/^[A-Z]{2}$/.test(message.country)) return;
    getWishlistSteamAmounts(ids, message.country).then(respond, () => respond(null));
    return true;
  }

  const refreshIds = Array.isArray(message.refreshIds) ? ids.filter(id => message.refreshIds.includes(id)) : [];
  const request = requestQueue.then(() => getPrices(message.itemType, ids, refreshIds, message.storefrontBatch === true));
  requestQueue = request.catch(() => {});
  request.then(respond, () => respond({status: 'unavailable'}));
  return true;
});
