'use strict';

const steamRegionalCache = new Map();
const steamRegionalRequests = new Map();
let steamRegionalQueue = Promise.resolve();
let steamRateRequest;
let steamRateLimitUntil = 0;

async function readSteamRegionalItem(field, id, country, dataRequest = {}) {
  const url = new URL('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/');
  url.searchParams.set('input_json', JSON.stringify({
    ids: [{[field]: Number(id)}],
    context: {language: 'english', country_code: country},
    data_request: dataRequest,
  }));
  const response = await fetch(url, {credentials: 'omit', signal: AbortSignal.timeout(6_000)});
  if (response.status === 429) {
    steamRateLimitUntil = Date.now() + 30_000;
    throw new Error('Steam rate limit');
  }
  if (!response.ok) throw new Error('Steam Store unavailable');
  const items = (await response.json())?.response?.store_items;
  if (!Array.isArray(items)) throw new Error('Missing Steam price data');
  const type = {appid: 0, packageid: 1, bundleid: 2}[field];
  return items.find(item => item.id === Number(id) && item.item_type === type);
}

async function readSteamRegion(field, id, country) {
  const item = await readSteamRegionalItem(field, id, country);
  if (!item || item.success !== 1 || item.visible === false) return null;
  const purchase = item.best_purchase_option;
  if (!purchase || purchase[field] !== Number(id) || !/^\d+$/.test(purchase.final_price_in_cents ?? '')) return null;
  const cents = Number(purchase.final_price_in_cents);
  return Number.isSafeInteger(cents) ? cents : null;
}

async function resolveWishlistPurchase(id, country, cents) {
  const item = await readSteamRegionalItem('appid', id, country);
  const option = item?.best_purchase_option;
  if (item?.success !== 1 || item.visible === false || !/^\d+$/.test(option?.final_price_in_cents) ||
      Number(option.final_price_in_cents) !== cents) return null;
  const field = option.bundleid ? 'bundleid' : 'packageid';
  const purchaseId = option[field];
  return Number.isSafeInteger(purchaseId) && purchaseId > 0 ? {field, id: String(purchaseId)} : null;
}

async function readSteamRates() {
  if (steamRateRequest) return steamRateRequest;
  steamRateRequest = (async () => {
    const key = 'steamRegionalFx';
    let cached;
    try {
      cached = (await chrome.storage.local.get(key))[key];
      if (cached?.rates && Date.now() - cached.updated < 6 * 60 * 60_000) return cached.rates;
      const url = new URL('https://api.frankfurter.dev/v2/rates');
      url.searchParams.set('base', 'USD');
      url.searchParams.set('quotes', [...new Set(steamMarkets.map(market => market.currency))].filter(code => code !== 'USD').join(','));
      const response = await fetch(url, {credentials: 'omit', signal: AbortSignal.timeout(6_000)});
      if (!response.ok) throw new Error('Exchange rates unavailable');
      const rows = await response.json();
      const rates = {USD: 1};
      for (const {base, quote, rate} of rows) {
        if (base === 'USD' && /^[A-Z]{3}$/.test(quote) && Number.isFinite(rate) && rate > 0) rates[quote] = rate;
      }
      if (Object.keys(rates).length < 2) return cached?.rates || rates;
      await chrome.storage.local.set({[key]: {rates, updated: Date.now()}}).catch(() => {});
      return rates;
    } catch {
      return cached?.rates || {USD: 1};
    }
  })().finally(() => { steamRateRequest = null; });
  return steamRateRequest;
}

function loadSteamRegionalPrices(field, id, homeCountry) {
  const key = `${field}:${id}:${homeCountry}`;
  const cached = steamRegionalCache.get(key);
  if (cached?.expires > Date.now()) return Promise.resolve(cached.data);
  if (steamRegionalRequests.has(key)) return steamRegionalRequests.get(key);
  const job = steamRegionalQueue.then(async () => {
    const countries = [...new Set([homeCountry, ...steamMarkets.map(market => market.country)])].filter(Boolean);
    const results = {};
    const ratesRequest = readSteamRates();
    const deadline = Date.now() + 20_000;
    let next = 0;
    async function readRegions() {
      while (next < countries.length && Date.now() < deadline && Date.now() >= steamRateLimitUntil) {
        const country = countries[next++];
        try {
          results[country] = await readSteamRegion(field, id, country);
        } catch {
          // An omitted result represents a failed request rather than an unavailable offer.
        }
      }
    }
    await Promise.all(Array.from({length: 5}, readRegions));
    const rates = await ratesRequest;
    const data = {results, rates};
    steamRegionalCache.delete(key);
    const complete = countries.length === Object.keys(results).length;
    steamRegionalCache.set(key, {expires: Date.now() + (complete ? 8 * 60_000 : 30_000), data});
    if (steamRegionalCache.size > 24) steamRegionalCache.delete(steamRegionalCache.keys().next().value);
    return data;
  });
  steamRegionalRequests.set(key, job);
  steamRegionalQueue = job.catch(() => {});
  return job.finally(() => steamRegionalRequests.delete(key));
}
