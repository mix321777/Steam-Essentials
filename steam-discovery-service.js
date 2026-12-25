'use strict';

const discoveryCache = new Map();
const discoveryFields = {app: 'appid', sub: 'packageid', bundle: 'bundleid'};
let reviewQueue = Promise.resolve();
let nextReviewRequest = 0;
let steamReviewCooldown = 0;

function discoveryRequest(key, load, minutes = 10) {
  const cached = discoveryCache.get(key);
  if (cached?.expires > Date.now()) return cached.result;
  if (discoveryCache.size >= 150) discoveryCache.delete(discoveryCache.keys().next().value);
  const result = load().catch(error => {
    if (discoveryCache.get(key)?.result === result) discoveryCache.delete(key);
    throw error;
  });
  discoveryCache.set(key, {result, expires: Date.now() + minutes * 60_000});
  return result;
}

async function discoveryFetch(service, params) {
  const url = new URL(service, 'https://api.steampowered.com/');
  url.searchParams.set('input_json', JSON.stringify(params));
  const response = await fetch(url, {credentials: 'omit', signal: AbortSignal.timeout(8_000)});
  if (!response.ok) {
    const retry = response.headers.get('Retry-After');
    const delay = retry && (/^\d+$/.test(retry) ? Number(retry) * 1000 : Date.parse(retry) - Date.now());
    throw Object.assign(new Error('Steam data unavailable'), {status: response.status, retryMs: delay || 0});
  }
  return (await response.json()).response;
}

function fetchSteamReviews(parameters) {
  const page = reviewQueue.then(async () => {
    if (steamReviewCooldown > Date.now()) {
      throw Object.assign(new Error('Steam rate limit'), {status: 429, retryMs: steamReviewCooldown - Date.now()});
    }
    const delay = nextReviewRequest - Date.now();
    if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
    nextReviewRequest = Date.now() + 700;
    try {
      const data = await discoveryFetch('IUserReviewsService/GetAppReviews/v1/', {purchase_type: 1, ...parameters});
      if (!data) throw new Error('Steam reviews unavailable');
      return data;
    } catch (error) {
      if (error.status === 429) {
        error.retryMs = Math.max(20_000, Math.min(600_000, error.retryMs || 0));
        steamReviewCooldown = Date.now() + error.retryMs;
      }
      throw error;
    }
  });
  reviewQueue = page.catch(() => {});
  return page;
}

function readReviewPage(id, cursor, kind) {
  return discoveryRequest(`reviews:${id}:${kind}:${cursor}`, async () => {
    const data = await fetchSteamReviews({appid: Number(id), filter: 1, languages: ['all'],
      review_type: kind, cursor, num_per_page: kind ? 30 : 100});
    const items = Array.isArray(data.reviews) ? data.reviews : [];
    const reviews = items.filter(review => review.recommendationid != null &&
      typeof review.review === 'string' && review.review.trim() &&
      typeof review.voted_up === 'boolean').map(review => ({
      id: String(review.recommendationid), text: review.review.slice(0, 12_000), positive: review.voted_up,
      language: typeof review.language === 'string' ? review.language : '',
      date: Number(review.timestamp_created) || 0,
    }));
    const total = Number(data.total_matching);
    return {reviews, total: Number.isSafeInteger(total) && total > 0 ? total : null,
      cursor: items.length && typeof data.cursor === 'string' && data.cursor !== cursor ? data.cursor : ''};
  });
}

async function readReviewAuthorActivity(id, languages) {
  const readActivity = filter => discoveryRequest(`review-activity:${id}:${languages.join(',')}:${filter}`, async () => {
    const data = await fetchSteamReviews({appid: Number(id), filter, languages, num_per_page: 100});
    const items = Array.isArray(data.reviews) ? data.reviews : [];
    const amount = value => Number.isSafeInteger(value) && value >= 0 ? value : null;
    return items.flatMap(({author}) => {
      if (typeof author?.steamid !== 'string' || !/^\d{17}$/.test(author.steamid)) return [];
      const total = amount(author.playtime_forever);
      const atReview = amount(author.playtime_at_review);
      return [[author.steamid, {
        afterReview: total !== null && atReview !== null && total >= atReview ? total - atReview : null,
        recent: amount(author.playtime_last_two_weeks),
        lastPlayed: amount(author.last_played),
      }]];
    });
  });
  const pages = await Promise.allSettled([readActivity(1), readActivity(0)]);
  return Object.fromEntries(pages.flatMap(page => page.status === 'fulfilled' ? page.value : []));
}

function readDiscoveryItems(keys, country) {
  return discoveryRequest(`items:${country}:${keys.join(',')}`, async () => {
    const ids = keys.map(key => {
      const [type, id] = key.split(':');
      return {[discoveryFields[type]]: Number(id)};
    });
    const data = await discoveryFetch('IStoreBrowseService/GetItems/v1/', {
      ids, context: {language: 'english', country_code: country},
      data_request: {include_reviews: true},
    });
    if (!Array.isArray(data?.store_items)) throw new Error('Steam catalog unavailable');
    return data.store_items.filter(item => item.success === 1 && item.visible !== false).map(item => {
      const key = `${['app', 'sub', 'bundle'][item.item_type]}:${item.id}`;
      const summary = item.reviews?.summary_filtered ?? item.reviews?.summary_unfiltered;
      return {key, rating: summary?.percent_positive, reviews: summary?.review_count,
        demo: item.item_type === 0 && item.type === 1};
    });
  });
}
