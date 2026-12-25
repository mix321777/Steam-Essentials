'use strict';

const currenciesByRegion = {
  au: 'AUD', be: 'EUR', br: 'BRL', ca: 'CAD', ch: 'CHF', de: 'EUR', dk: 'DKK', es: 'EUR', eu: 'EUR',
  fi: 'EUR', fr: 'EUR', gb: 'GBP', ie: 'EUR', it: 'EUR', nl: 'EUR', no: 'NOK', pl: 'PLN', se: 'SEK', us: 'USD'
};
const openedPageLifetime = 15 * 60_000;
const openedOfferRevision = 2;
let openedPages;
let openedUpdates = Promise.resolve();

function ggProductPath(value) {
  try {
    const url = new URL(value);
    if (url.origin === 'https://gg.deals' && !url.username && !url.password) {
      return url.pathname.match(/^\/(?:[a-z]{2}\/)?((?:game|pack|dlc)\/[a-z0-9-]+)\/?$/i)?.[1] || null;
    }
  } catch {}
  return null;
}

function ggImageAddress(value) {
  try {
    const url = new URL(value);
    if (url.origin === 'https://img.gg.deals' && !url.username && !url.password) return url.href;
  } catch {}
  return null;
}

function readOpenedPages() {
  openedPages ||= (async () => {
    let saved = await chrome.storage.session?.get('openedGGPages').catch(() => null);
    if (!Array.isArray(saved?.openedGGPages)) {
      saved = await chrome.storage.local.get('openedGGPages').catch(() => null);
    }
    return Array.isArray(saved?.openedGGPages) ?
      saved.openedGGPages.filter(page => page?.offerRevision === openedOfferRevision) : [];
  })();
  return openedPages;
}

function sanitizeCoupon(coupon) {
  const {code, percent} = coupon || {};
  if (typeof code !== 'string' || !/^[a-z0-9_-]{3,32}$/i.test(code)) return null;
  if (percent != null && (!Number.isInteger(percent) || percent <= 0 || percent >= 100)) return null;
  return {code, percent: percent ?? null};
}

function sanitizeOpenedOffer(offer, region, currency) {
  if (offer?.currency !== currency || !Number.isFinite(offer.amount) || offer.amount < 0 ||
      offer.steam === false || (offer.keyshop && offer.keyOffer === false) ||
      typeof offer.keyshop !== 'boolean' ||
      typeof offer.name !== 'string' || !offer.name.trim() || offer.name.length > 80) return null;
  try {
    const url = new URL(offer.url);
    const redirect = url.origin === 'https://gg.deals' && new RegExp(`^/${region}/redirect/[a-z0-9]+/?$`, 'i').test(url.pathname);
    const steam = url.origin === 'https://store.steampowered.com' && /^\/(app|sub|bundle)\/\d+(?:\/|$)/.test(url.pathname);
    if (url.username || url.password || !(redirect || (steam && !offer.keyshop))) return null;
    const coupons = (Array.isArray(offer.coupons) ? offer.coupons : [offer.coupon]).slice(0, 32).map(sanitizeCoupon).filter(Boolean);
    const logo = ggImageAddress(offer.logo);
    const logoPreview = logo && ggImageAddress(offer.logoPreview);
    const fee = Number.isFinite(offer.fee) && offer.fee >= 0 && offer.fee <= offer.amount ? offer.fee : null;
    const purchaseType = typeof offer.purchaseType === 'string' ? offer.purchaseType.slice(0, 45) : null;
    const activationRegion = typeof offer.activationRegion === 'string' ? offer.activationRegion.slice(0, 46) : null;
    const storeSlug = typeof offer.storeSlug === 'string' && /^[a-z0-9-]{1,80}$/i.test(offer.storeSlug) ? offer.storeSlug.toLowerCase() : null;
    return {currency, amount: offer.amount, approximate: offer.approximate === true, keyshop: offer.keyshop,
      name: offer.name, storeSlug, url: url.href, coupon: coupons[0] || null, coupons, logo, logoPreview, fee, purchaseType, activationRegion,
      steam: offer.steam === true ? true : null, keyOffer: offer.keyOffer !== false};
  } catch {
    return null;
  }
}

async function handleOpenedPage(message, source, tabId) {
  const path = ggProductPath(source);
  if (!path) return null;
  const dealSettings = await readDealSettings();
  const {region} = dealSettings;
  const currency = currenciesByRegion[region];
  if (!currency) return null;
  const showRating = dealSettings.showRating !== false;
  if (message.type === 'deal-panel:opened-context') {
    const task = automaticTabs.get(tabId);
    const promoCodesEnabled = dealSettings.showSellerPromoCodes === true;
    const topOffersEnabled = dealSettings.showTopOffers === true;
    let expandOffers = false;
    if (task?.wantOffers && task.path === path && (task.wantPromoCodes ? promoCodesEnabled : topOffersEnabled)) {
      expandOffers = Boolean(await getBackgroundTab(tabId, task).catch(() => null));
    }
    if (task?.verifySteamOffers && task.path === path) {
      expandOffers ||= Boolean(await getBackgroundTab(tabId, task).catch(() => null));
    }
    return {region, currency, showRating, expandOffers};
  }
  if (message.region !== region || !Array.isArray(message.offers) || message.offers.length > 250) return null;

  const offers = message.offers.map(offer => sanitizeOpenedOffer(offer, region, currency)).filter(Boolean);
  const offersListed = message.offersListed === true;
  const keyshopPricesListed = message.keyshopPricesListed === true;
  const steamOffersChecked = offersListed && message.moreOffers !== true;
  const hasRegionalOffer = offers.some(offer => offer.url.startsWith(`https://gg.deals/${region}/redirect/`));
  const cover = ggImageAddress(message.cover);
  const coverPreview = cover && ggImageAddress(message.coverPreview);
  const {score, count} = message.rating || {};
  const rating = showRating && Number.isFinite(score) && score >= 0 && score <= 5 &&
    (count === null || (Number.isSafeInteger(count) && count >= 0)) ? {score, count} : null;
  if (!hasRegionalOffer && !cover && !rating && !offersListed) return null;
  const {type, id} = message.steam || {};
  const steam = itemTypes.includes(type) && typeof id === 'string' && appId.test(id) ? {type, id} : null;
  const update = openedUpdates.then(async () => {
    const pages = await readOpenedPages();
    const updatedAt = Date.now();
    const existing = pages.find(page => page.region === region && page.path === path && page.updatedAt + openedPageLifetime > updatedAt);
    const record = {path, region, currency, steam: steam || existing?.steam, offerRevision: openedOfferRevision,
      offers: hasRegionalOffer || offersListed ? offers : existing?.offers || [], cover: cover || existing?.cover,
      coverPreview: cover ? coverPreview : existing?.coverPreview,
      moreOffers: message.moreOffers === true, offersListed, keyshopPricesListed, steamOffersChecked,
      rating: rating || existing?.rating,
      url: hasRegionalOffer ? source : existing?.url || source, updatedAt};
    const rest = pages.filter(page => page.updatedAt + openedPageLifetime > record.updatedAt &&
      (page.region !== region || page.path !== path));
    const next = [record, ...rest].slice(0, 24);
    openedPages = Promise.resolve(next);
    try {
      await (chrome.storage.session || chrome.storage.local).set({openedGGPages: next});
    } catch {
      // Some Steam Chromium builds expose session storage without accepting writes.
      await chrome.storage.local.set({openedGGPages: next}).catch(() => {});
    }
    if (hasRegionalOffer) resumeOfferPageAfterVisit();
    finishAutomaticPage(tabId, record);
    return true;
  });
  openedUpdates = update.catch(() => {});
  return update;
}

async function findOpenedPage(type, id, region, since, knownUrl) {
  const game = region === previousSettings?.region ? cache.get(`${type}:${id}`)?.game : null;
  const path = ggProductPath(game?.url) || ggProductPath(knownUrl);
  const currency = game?.prices?.currency || currenciesByRegion[region];
  const oldest = Math.max(since, Date.now() - openedPageLifetime);
  const pages = await readOpenedPages();
  return pages.find(page => page.region === region && page.updatedAt > oldest && page.currency === currency &&
    (path ? page.path === path : page.steam?.type === type && page.steam.id === id)) || null;
}
