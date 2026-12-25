'use strict';

// Run in the Steam page world. Update the wishlist query cache so Steam itself
// renders the reordered cards, including rows outside the virtual viewport.
(() => {
  let client;
  let steamId;
  let ranks = new Map();
  let scheduled = false;
  let nativeSort = new URLSearchParams(location.search).get('sort');
  const reordered = new Map();

  function fiberFor(element) {
    const key = element && Object.keys(element).find(name => name.startsWith('__reactFiber$'));
    return key ? element[key] : null;
  }

  function findClient() {
    const row = document.querySelector('[data-index] a[href*="/app/"]');
    for (let fiber = fiberFor(row); fiber; fiber = fiber.return) {
      const candidate = fiber.memoizedProps?.client;
      if (typeof candidate?.setQueryData === 'function' && typeof candidate.getQueryCache === 'function') return candidate;
      for (let dep = fiber.dependencies?.firstContext; dep; dep = dep.next) {
        const value = dep.memoizedValue;
        if (typeof value?.setQueryData === 'function' && typeof value.getQueryCache === 'function') return value;
      }
    }
  }

  function wishlistQueries() {
    return client?.getQueryCache().findAll({queryKey: ['WishlistSortedFiltered']}) || [];
  }

  function applyRanks() {
    scheduled = false;
    if (!client || !steamId) return;
    for (const query of wishlistQueries()) {
      const data = query.state.data;
      if (query.queryKey[1] !== steamId || !Array.isArray(data?.items)) continue;
      const prior = reordered.get(query);
      const native = prior?.applied === data ? prior.native : data;
      const order = ranks.size ? [...native.items].sort((a, b) =>
        (ranks.get(String(a.appid)) ?? Infinity) - (ranks.get(String(b.appid)) ?? Infinity)) : native.items;
      if (order.length === data.items.length && order.every((item, index) => item.appid === data.items[index].appid)) {
        if (!ranks.size) reordered.delete(query);
        continue;
      }
      const applied = client.setQueryData(query.queryKey, {...native, items: order}, {updatedAt: query.state.dataUpdatedAt});
      if (ranks.size) reordered.set(query, {native, applied});
      else reordered.delete(query);
    }
    document.documentElement.classList.toggle('sdp-wishlist-custom-order', ranks.size > 0);
  }

  function connect() {
    if (client) return true;
    client = findClient();
    if (!client) return false;
    client.getQueryCache().subscribe(event => {
      if (event.type === 'removed') reordered.delete(event.query);
      checkNativeSort();
      if (!ranks.size || scheduled || event.query?.queryKey?.[0] !== 'WishlistSortedFiltered' ||
          (event.type !== 'added' && (event.type !== 'updated' || event.action?.type !== 'success'))) return;
      scheduled = true;
      queueMicrotask(applyRanks);
    });
    return true;
  }

  function resetForNativeSort() {
    if (ranks.size) {
      ranks.clear();
      applyRanks();
    }
    document.dispatchEvent(new Event('sdp:native-wishlist-sort'));
  }

  function checkNativeSort() {
    const sort = new URLSearchParams(location.search).get('sort');
    if (sort === nativeSort) return;
    nativeSort = sort;
    resetForNativeSort();
  }

  document.addEventListener('click', event => {
    if (!ranks.size || !(event.target instanceof Element)) return;
    const button = event.target.closest('button, [role="button"]');
    if (button?.closest('._8SeGvT1Jess-')) {
      resetForNativeSort();
      return;
    }
    for (let fiber = fiberFor(button); fiber; fiber = fiber.return) {
      const props = fiber.memoizedProps;
      if (typeof props?.option === 'string' && typeof props.setSelectedSort === 'function') {
        resetForNativeSort();
        return;
      }
    }
  }, true);
  window.addEventListener('popstate', checkNativeSort);

  document.addEventListener('sdp:update-wishlist-order', event => {
    let request;
    try { request = JSON.parse(event.detail); } catch { return; }
    if (!/^\d{17}$/.test(request?.steamId) || !Array.isArray(request.ids) || !connect()) return;
    if (steamId && steamId !== request.steamId) {
      ranks.clear();
      applyRanks();
    }
    steamId = request.steamId;
    nativeSort = new URLSearchParams(location.search).get('sort');
    ranks = new Map(request.ids.filter(id => typeof id === 'string' && /^\d{1,10}$/.test(id)).map((id, index) => [id, index]));
    applyRanks();
    event.preventDefault();
  });

  document.addEventListener('sdp:read-wishlist', () => {
    if (!connect()) return;
    const queries = wishlistQueries().filter(query => Array.isArray(query.state.data?.items));
    const active = queries.find(query => query.getObserversCount() > 0) || queries[0];
    const id = active?.queryKey[1];
    if (typeof id !== 'string' || !/^\d{17}$/.test(id)) return;
    const plain = client.getQueryData(['wishlist', id]);
    const full = queries.find(query => query.queryKey[1] === id && query.queryKey[2] === 0 &&
      Object.keys(query.queryKey[3] || {}).length === 0);
    const items = plain?.items || full?.state.data.items || active.state.data.items;
    const cache = client.getQueryCache();
    const country = cache.findAll({queryKey: ['StoreBrowsePriceStops']})[0]?.queryKey[1];
    const purchases = cache.findAll({queryKey: ['StoreItem']}).flatMap(query => {
      const item = query.state.data;
      const option = item?.best_purchase_option;
      return item?.appid && option ? [[String(item.appid), {
        packageid: option.packageid, bundleid: option.bundleid, formatted_final_price: option.formatted_final_price,
        final_price_in_cents: option.final_price_in_cents,
      }]] : [];
    });
    document.dispatchEvent(new CustomEvent('sdp:wishlist-data', {
      detail: JSON.stringify({steamId: id, country, full: Boolean(plain?.items || full),
        ids: items.map(item => String(item.appid)).filter(id => /^\d{1,10}$/.test(id)), purchases}),
    }));
  });
})();
