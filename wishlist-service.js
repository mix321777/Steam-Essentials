'use strict';

async function readWishlistReviewSummary(id, country) {
  const url = new URL('https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/');
  url.searchParams.set('input_json', JSON.stringify({
    appid: Number(id), languages: ['all'], review_type: 0, purchase_type: 0, num_per_page: 1,
  }));
  try {
    const response = await fetch(url, {credentials: 'omit', signal: AbortSignal.timeout(5_000)});
    if (response.ok) {
      const summary = (await response.json())?.response?.query_summary;
      const {total_reviews: total, total_negative: negative, total_positive: positive, review_score_desc: label} = summary || {};
      if ([total, negative, positive].every(value => Number.isSafeInteger(value) && value >= 0) &&
          total > 0 && total === positive + negative) {
        return {review_count: total, review_score_label: label, percent_positive: Math.floor(100 * positive / total),
          negative_count: negative};
      }
    }
  } catch { /* Fall back to Steam's storefront summary when the reviews service is unavailable. */ }
  const item = await readSteamRegionalItem('appid', id, country, {include_reviews: true});
  return item?.reviews?.summary_filtered ?? null;
}

async function getPublicWishlistIds(steamId) {
  const url = new URL('https://api.steampowered.com/IWishlistService/GetWishlist/v1/');
  url.searchParams.set('steamid', steamId);
  const response = await fetch(url, {credentials: 'omit', signal: AbortSignal.timeout(8_000)});
  if (!response.ok) return null;
  const {response: body} = await response.json();
  if (!Array.isArray(body?.items)) return null;
  return [...new Set(body.items.map(item => String(item.appid)).filter(id => appId.test(id)))];
}

async function getWishlistSteamAmounts(ids, country) {
  const market = steamPriceMarket(country);
  if (!market) return null;
  const url = new URL('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/');
  url.searchParams.set('input_json', JSON.stringify({
    ids: ids.map(id => ({appid: Number(id)})),
    context: {language: 'english', country_code: country},
    data_request: {},
  }));
  const response = await fetch(url, {credentials: 'omit', signal: AbortSignal.timeout(6_000)});
  if (!response.ok) return null;
  const {response: data} = await response.json();
  const steamAmounts = {};
  const requested = new Set(ids);
  for (const item of data?.store_items || []) {
    const id = String(item.id);
    const cents = item.best_purchase_option?.final_price_in_cents;
    if (!requested.has(id) || item.item_type !== 0 || item.success !== 1 || item.visible === false ||
        !/^\d+$/.test(cents) || !Number.isSafeInteger(Number(cents))) continue;
    steamAmounts[id] = Number(cents) / 100;
  }
  return {steamCurrency: market.currency, steamAmounts};
}
