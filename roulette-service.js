'use strict';

const rouletteFactsCache = new Map();

async function fetchRouletteFacts(ids, country) {
  const url = new URL('https://api.steampowered.com/IStoreBrowseService/GetItems/v1/');
  url.searchParams.set('input_json', JSON.stringify({
    ids: ids.map(appid => ({appid})),
    context: {language: 'english', country_code: country || 'US'},
    data_request: {include_tag_count: 20, include_assets: true, include_release: true, include_best_purchase_option: Boolean(country)},
  }));
  const response = await fetch(url, {credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(8_000)});
  if (!response.ok) throw new Error('Steam game data unavailable');
  const {response: result} = await response.json();
  if (!Array.isArray(result?.store_items)) throw new Error('Steam game data missing');
  const wanted = new Set(ids);
  const facts = new Map();
  for (const item of result.store_items) {
    if (!wanted.has(item.id) || item.item_type !== 0 || item.success !== 1 || !item.name?.trim()) continue;
    const asset = item.assets?.main_capsule || item.assets?.header;
    const format = item.assets?.asset_url_format;
    const image = typeof format === 'string' && format.startsWith('steam/apps/' + item.id + '/') &&
      typeof asset === 'string' && /^(?:[a-f0-9]+\/)?[\w.-]+\.(?:jpg|png|webp)$/i.test(asset)
      ? 'https://shared.akamai.steamstatic.com/store_item_assets/' + format.replace('${FILENAME}', asset) : '';
    const unreleased = (item.release?.is_coming_soon ?? item.is_coming_soon) === true;
    const cents = item.best_purchase_option?.final_price_in_cents;
    let priceCents = null;
    if (country && item.visible !== false) {
      if (item.is_free === true && !unreleased) priceCents = 0;
      else if (/^\d+$/.test(cents) && Number.isSafeInteger(Number(cents))) priceCents = Number(cents);
    }
    facts.set(item.id, {
      id: item.id, name: item.name, isGame: item.type === 0, image,
      unreleased, priceCents,
      modes: (item.categories?.supported_player_categoryids || []).filter(Number.isInteger),
      tags: (item.tagids || item.tags?.map(tag => tag.tagid) || []).filter(Number.isInteger),
    });
  }
  return facts;
}

async function searchRouletteCatalog(term) {
  const direct = term.match(/^(?:https:\/\/store\.steampowered\.com\/app\/)?([1-9]\d{0,9})(?:\/[^\s]*)?$/);
  if (direct && Number(direct[1]) <= 4294967295) {
    return (await getRouletteFacts([Number(direct[1])])).filter(item => item.isGame);
  }
  const url = new URL('https://store.steampowered.com/api/storesearch/');
  url.search = new URLSearchParams({term, l: 'english', cc: 'us'});
  const response = await fetch(url, {credentials: 'omit', redirect: 'error', signal: AbortSignal.timeout(4500)});
  if (!response.ok) return [];
  const {items} = await response.json();
  if (!Array.isArray(items)) return [];
  const ids = items.filter(item => item.type === 'app' && Number.isInteger(item.id) && item.id > 0)
    .slice(0, 20).map(item => item.id);
  return (await getRouletteFacts(ids)).filter(item => item.isGame);
}

async function getRouletteFacts(ids, country) {
  const unique = [...new Set(ids)];
  const now = Date.now();
  for (const [id, entry] of rouletteFactsCache) {
    if (entry.expires <= now) rouletteFactsCache.delete(id);
  }
  const keyFor = id => (country || '') + ':' + id;
  const missing = unique.filter(id => !rouletteFactsCache.has(keyFor(id)));
  if (missing.length) {
    const batch = fetchRouletteFacts(missing, country);
    for (const id of missing) {
      const key = keyFor(id);
      const entry = {expires: now + (country ? 5 : 20) * 60_000};
      entry.fact = batch.then(result => {
        const fact = result.get(id);
        if (!fact) entry.expires = Date.now() + 90_000;
        return fact;
      }, () => {
        if (rouletteFactsCache.get(key) === entry) rouletteFactsCache.delete(key);
        return undefined;
      });
      rouletteFactsCache.set(key, entry);
    }
  }
  const facts = await Promise.all(unique.map(id => rouletteFactsCache.get(keyFor(id))?.fact));
  return facts.filter(Boolean);
}
