'use strict';

function steamSearchReleaseDateReader(language) {
  const normalize = value => value.normalize('NFD').replace(/\p{M}/gu, '').normalize('NFC').toLowerCase();
  const months = new Map([['sept', 9]]);
  function dateFormat(locale, options) {
    return new Intl.DateTimeFormat(locale, {calendar: 'gregory', timeZone: 'UTC', ...options});
  }
  let numericOrder = 'day';
  for (const locale of new Set(['en', language || 'en'])) {
    try {
      const sample = new Date(Date.UTC(2020, 0, 15));
      numericOrder = dateFormat(locale, {month: 'numeric', day: 'numeric'}).formatToParts(sample)
        .find(part => part.type === 'month' || part.type === 'day').type;
      for (const width of ['short', 'long']) {
        for (const day of [undefined, 'numeric']) {
          const formatter = dateFormat(locale, {month: width, day});
          for (let month = 1; month <= 12; month++) {
            const parts = formatter.formatToParts(new Date(Date.UTC(2020, month - 1, 15)));
            const value = parts.find(part => part.type === 'month').value;
            const name = normalize(value).match(/\p{L}+/u)?.[0];
            if (name && !/\d/.test(value)) months.set(name, month);
          }
        }
      }
    } catch { /* The English month names still cover the default Steam date format. */ }
  }
  return row => {
    const text = normalize(row.querySelector('.search_released')?.textContent.trim() || '');
    const yearText = text.match(/\b(?:19|20|21)\d{2}\b/)?.[0];
    if (!yearText) return {year: null, date: null};
    const year = Number(yearText);
    const tokens = text.match(/\p{L}+|\d+/gu) || [];
    const name = tokens.find(token => months.has(token));
    const numbers = tokens.filter(token => token !== yearText && /^\d{1,2}$/.test(token)).map(Number);
    let month = months.get(name) || 0;
    let day = month ? numbers[0] || 0 : 0;
    const eastAsian = text.match(/(\d{1,2})\s*(?:月|월)(?:\s*(\d{1,2})\s*(?:日|일))?/);
    if (eastAsian) {
      month = Number(eastAsian[1]);
      day = Number(eastAsian[2]) || 0;
    } else if (!name && numbers.length === 2) {
      const monthFirst = tokens[0] === yearText || numbers[1] > 12 || numbers[0] <= 12 && numericOrder === 'month';
      [month, day] = monthFirst ? numbers : numbers.slice().reverse();
    }
    if (month > 12) month = 0;
    if (!month || day > 31) day = 0;
    return {year, date: year * 10_000 + month * 100 + day};
  };
}

function steamSearchReviewPercentage(text) {
  const percent = text.match(/(?:^|[^\d])(\d{1,3})\s*[%％]/)?.[1];
  return percent !== undefined && Number(percent) <= 100 ? Number(percent) : null;
}

function createSteamSearchCatalog(nativeResults) {
  const pageSize = 50;
  const root = document.createElement('section');
  root.className = 'sdp-year-results';
  root.setAttribute('aria-label', 'Filtered Steam catalog results');
  root.hidden = true;
  const status = document.createElement('p');
  status.className = 'sdp-year-results-status';
  status.setAttribute('role', 'status');
  const list = document.createElement('div');
  list.className = 'sdp-year-results-list';
  const more = document.createElement('button');
  more.type = 'button';
  more.className = 'sdp-discovery-button';
  root.append(status, list, more);
  const criteria = new Map();
  const progress = new Map();
  const steamOrder = new WeakMap();
  const releaseDates = new WeakMap();
  const readReleaseDate = steamSearchReleaseDateReader(document.documentElement.lang);
  const hiddenMatch = '.sdp-search-outside-range, .sdp-search-outside-discovery, .sdp-search-demo-hidden, [hidden]';
  let reviewRanking;
  let active;
  let syncTimer;
  let advanceTimer;
  let footerVisible = false;

  function decorateRows() {
    list.dispatchEvent(new Event('sdp:decorate-year-results', {bubbles: true}));
  }

  function orderRows() {
    if (!active) return;
    const rows = [...list.children];
    const difference = (order, a, b) => (order?.get(a) ?? Infinity) - (order?.get(b) ?? Infinity);
    const releaseDirection = active.direction === 'oldest' ? 1 : active.direction === 'newest' ? -1 : 0;
    rows.sort((a, b) => difference(reviewRanking, a, b) ||
      releaseDirection * (releaseDates.get(a) - releaseDates.get(b)) ||
      steamOrder.get(a) - steamOrder.get(b));
    let cursor = list.firstElementChild;
    for (const row of rows) {
      if (cursor === row) cursor = cursor.nextElementSibling;
      else list.insertBefore(row, cursor);
    }
  }

  function render(job) {
    if (active !== job) return;
    const matched = list.children.length - list.querySelectorAll(':scope > :is(' + hiddenMatch + ')').length;
    const waiting = [...progress.values()].some(state => state === 'checking');
    const message = job.error || [
      job.total === undefined ? 'Searching the Steam catalog…' : job.scanned.toLocaleString() + ' of ' +
        job.total.toLocaleString() + ' Steam results checked',
      job.total === undefined ? '' : matched.toLocaleString() + ' ' + (matched === 1 ? 'match' : 'matches'),
      waiting ? 'Checking filters…' : job.busy ? 'Loading a Steam page…' : '',
    ].filter(Boolean).join(' · ');
    if (status.textContent !== message) status.textContent = message;
    const tr = (key, fallback) => (typeof sdpT === 'function' ? sdpT(key) : fallback);
    const label = job.error ? tr('widgetRetry', 'Retry') : job.busy ? tr('widgetLoading', 'Loading…') :
      job.rows.size ? tr('widgetLoadMoreResults', 'Load more results') : tr('widgetSearchMoreResults', 'Search more results');
    if (more.textContent !== label) more.textContent = label;
    more.disabled = job.busy || waiting;
    more.hidden = job.ended && !job.error;
    return matched;
  }

  function nativePage(job, page) {
    if (job.nativePages.has(page)) return job.nativePages.get(page);
    const request = (async () => {
      const params = new URLSearchParams(job.parameters);
      params.set('page', String(page));
      const signal = AbortSignal.any([job.controller.signal, AbortSignal.timeout(15_000)]);
      const response = await fetch('/search/?' + params, {credentials: 'same-origin', signal});
      if (!response.ok) throw Object.assign(new Error('Steam storefront search failed'), {
        searchStatus: `Steam returned HTTP ${response.status} for this search. Retry to continue.`,
      });
      const markup = new DOMParser().parseFromString(await response.text(), 'text/html');
      const list = markup.querySelector('#search_resultsRows');
      if (!list) throw Object.assign(new Error('Steam storefront search layout missing'), {
        searchStatus: 'Steam returned a page without search results. Retry to continue.',
      });
      const rows = [...list.querySelectorAll('a.search_result_row')];
      const pagination = markup.querySelector('.search_pagination_left')?.textContent.trim();
      const amounts = pagination?.match(/\d(?:[\d.,\s\u00a0\u202f]*\d)?/g)?.map(value => Number(value.replace(/\D/g, '')));
      const [first, last, total] = amounts?.length === 3 ? amounts : [];
      if (page === 1 && total === undefined && job.total === undefined &&
          markup.querySelector('.search_pagination_right a[href*="page="]')) {
        throw Object.assign(new Error('Steam storefront count missing'), {
          searchStatus: 'Steam did not report how many results this search has. Retry to continue.',
        });
      }
      return {rows, first, last, total};
    })().catch(error => {
      job.nativePages.delete(page);
      throw error;
    });
    job.nativePages.set(page, request);
    if (job.nativePages.size > 50) job.nativePages.delete(job.nativePages.keys().next().value);
    return request;
  }

  async function nativeWindow(job, index) {
    const first = await nativePage(job, 1);
    const total = first.total ?? job.total ?? first.rows.length;
    const size = first.first === 1 && first.last > 0 ? first.last : first.rows.length;
    if (!size && total) throw Object.assign(new Error('Steam search page is empty'), {
      searchStatus: 'Steam returned an empty page for this search. Retry to continue.',
    });
    if (!size) return {total, rows: []};
    const start = index * pageSize;
    const end = Math.min(start + pageSize, total);
    const rows = [];
    for (let page = Math.floor(start / size) + 1; page <= Math.ceil(end / size); page++) {
      const result = await nativePage(job, page);
      const offset = (page - 1) * size;
      if (Number.isInteger(result.first) && result.first !== offset + 1) {
        throw Object.assign(new Error('Steam returned a different search page'), {
          searchStatus: 'Steam returned a different search page. Retry to continue.',
        });
      }
      rows.push(...result.rows.slice(Math.max(0, start - offset), end - offset));
    }
    return {total, rows};
  }

  async function fetchSearchWindow(job, index) {
    if (!job.useNative) {
      const params = new URLSearchParams(job.parameters);
      params.set('infinite', '1');
      params.set('count', String(pageSize));
      params.set('start', String(index * pageSize));
      const signal = AbortSignal.any([job.controller.signal, AbortSignal.timeout(15_000)]);
      const response = await fetch('/search/results/?' + params, {credentials: 'same-origin', signal})
        .catch(error => { if (signal.aborted) throw error; return null; });
      if (response?.status === 429) throw Object.assign(new Error('Steam rate limit'), {
        searchStatus: 'Steam is limiting search requests. Wait a moment and retry.',
      });
      const data = response?.ok ? await response.json().catch(() => null) : null;
      const total = Number(data?.total_count);
      if ([1, true, '1'].includes(data?.success) && typeof data.results_html === 'string' &&
          data.total_count != null && Number.isSafeInteger(total) && total >= 0 &&
          (data.start == null || Number(data.start) === index * pageSize)) {
        const markup = new DOMParser().parseFromString(data.results_html, 'text/html');
        return {total, rows: [...markup.querySelectorAll('a.search_result_row')]};
      }
    }
    const result = await nativeWindow(job, index);
    job.useNative = true;
    return result;
  }

  function requestPage(job, index) {
    if (job.pages.has(index)) return job.pages.get(index);
    const request = fetchSearchWindow(job, index).then(page => {
      const rows = page.rows.map(row => ({row, ...readReleaseDate(row)}));
      const years = rows.map(item => item.year).filter(Number.isInteger).sort((a, b) => a - b);
      return {total: page.total, rows, median: years[Math.floor(years.length / 2)] ?? null};
    }).catch(error => {
      job.pages.delete(index);
      throw error;
    });
    job.pages.set(index, request);
    if (job.pages.size > 50) job.pages.delete(job.pages.keys().next().value);
    return request;
  }

  async function findPage(job, last, year, strictlyBefore) {
    let low = 0;
    let high = last + 1;
    while (low < high) {
      const middle = Math.floor((low + high) / 2);
      const {median} = await requestPage(job, middle);
      if (median !== null && (strictlyBefore ? median >= year : median > year)) low = middle + 1;
      else high = middle;
    }
    return Math.min(last, low);
  }

  async function setWindow(job) {
    const first = await requestPage(job, 0);
    const {total} = first;
    job.total = total;
    if (!total) {
      job.ended = true;
      return;
    }
    const last = Math.floor((total - 1) / pageSize);
    job.last = last;
    if (job.lowReviews && last > 0) {
      const probes = [...new Set([Math.floor(last / 2), Math.floor(last * .75), Math.floor(last * .9), last])]
        .filter(index => index > 0);
      const results = await Promise.allSettled(probes.map(async index => ({index, ...await requestPage(job, index)})));
      const pages = results.flatMap(result => result.status === 'fulfilled' ? [result.value] : []);
      pages.push({index: 0, ...first});
      function distance(page) {
        let best = Infinity;
        for (const {row} of page.rows) {
          const icon = row.querySelector('.search_review_summary');
          const score = steamSearchReviewPercentage(icon?.dataset.tooltipHtml ?? icon?.title ?? '');
          if (score !== null && score >= job.reviewMin && score <= job.reviewMax) best = Math.min(best, score - job.reviewMin);
        }
        return best;
      }
      const nearest = pages.map(page => ({index: page.index, distance: distance(page)}))
        .sort((a, b) => a.distance - b.distance || b.index - a.index);
      job.index = nearest[0].index;
      job.probedPages = nearest.slice(1).filter(page => Number.isFinite(page.distance)).map(page => page.index);
      job.reviewBefore = job.index - 1;
      job.reviewAfter = job.index + 1;
      job.reviewVisited = new Set();
      return;
    }
    if (job.direction === 'oldest') {
      job.index = job.from === null ? last : Math.min(last, (await findPage(job, last, job.from, true)) + 2);
    } else if (job.direction) {
      job.index = job.to === null ? 0 : Math.max(0, (await findPage(job, last, job.to, false)) - 2);
    } else job.index = 0;
  }

  function advancePage(job) {
    if (!job.reviewVisited) {
      job.index += job.direction === 'oldest' ? -1 : 1;
      return;
    }
    job.reviewVisited.add(job.index);
    while (job.probedPages.length) {
      const next = job.probedPages.shift();
      if (job.reviewVisited.has(next)) continue;
      job.index = next;
      return;
    }
    while (job.reviewBefore >= 0 && job.reviewVisited.has(job.reviewBefore)) job.reviewBefore--;
    while (job.reviewAfter <= job.last && job.reviewVisited.has(job.reviewAfter)) job.reviewAfter++;
    const before = job.reviewBefore >= 0 && (job.reviewAfter > job.last || job.pagesLoaded % 2 === 0);
    job.index = before ? job.reviewBefore-- : job.reviewAfter++;
  }

  // Preserve Steam’s layout while importing only storefront markup and image URLs.
  const cardElements = new Set(['a', 'div', 'span', 'img', 'br', 'strong', 'b', 'i', 'em', 'small', 's']);
  const cardAttributes = /^(?:class|role|title|alt|width|height|aria-[a-z-]+|data-ds-(?:appid|packageid|bundleid|itemkey|tagids|crtrids|descids)|data-(?:price-final|discount|bundlediscount))$/;

  function copyCardElement(source, href) {
    const tag = source.localName;
    if (!cardElements.has(tag) || (tag === 'a' && !href)) return;
    const node = document.createElement(tag);
    for (const attribute of source.attributes) {
      if (cardAttributes.test(attribute.name)) node.setAttribute(attribute.name, attribute.value);
    }
    if (href) node.href = href.href;
    if (tag === 'img') {
      const image = source.getAttribute('data-src') || source.getAttribute('src');
      try {
        const asset = new URL(image || '', location.origin);
        const storefrontAsset = asset.origin === location.origin && asset.pathname.startsWith('/public/images/');
        if (!image || asset.protocol !== 'https:' || asset.username || asset.password || asset.port ||
            (!storefrontAsset && !/(?:^|\.)(?:steamstatic\.com|steamcdn\.com|akamaihd\.net)$/.test(asset.hostname))) return;
        node.src = asset.href;
        node.loading = 'lazy';
      } catch { return; }
    }
    const tooltip = source.getAttribute('data-tooltip-html');
    if (tooltip) {
      const text = tooltip.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').trim();
      node.title = text;
      if (node.classList.contains('search_review_summary')) node.dataset.sdpReviewText = text;
    }
    for (const child of source.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) node.append(child.textContent);
      if (child.nodeType === Node.ELEMENT_NODE) {
        const safe = copyCardElement(child);
        if (safe) node.append(safe);
      }
    }
    return node;
  }

  function renderRow(source) {
    let href;
    try { href = new URL(source.getAttribute('href') || '', location.origin); } catch { return; }
    if (href.origin !== location.origin || !/^\/(?:app|sub|bundle)\/\d+(?:\/|$)/.test(href.pathname) ||
        !source.querySelector('.title')?.textContent.trim()) return;
    const row = copyCardElement(source, href);
    const price = row.querySelector('.search_price_discount_combined');
    const amount = price?.querySelector('[data-price-final]')?.dataset.priceFinal;
    if (price && price.dataset.priceFinal === undefined && amount !== undefined) price.dataset.priceFinal = amount;
    return row;
  }

  function scheduleAdvance() {
    if (advanceTimer) return;
    advanceTimer = setTimeout(() => {
      advanceTimer = 0;
      const job = active;
      if (!job || job.busy || document.hidden) return;
      const matched = render(job);
      if (job.error || job.ended || [...progress.values()].some(Boolean)) return;
      const wantsMore = job.reviewSearch && job.nextPageRequested && matched > 0;
      if (wantsMore) {
        job.nextPageRequested = false;
        extend(job);
      } else {
        const needsMorePages = job.direction === 'oldest' && job.pagesLoaded < 2;
        if (!job.budget || matched >= job.target && !needsMorePages) return;
      }
      load(job);
    }, 280);
  }

  function extend(job) {
    job.budget = 8;
    job.target = (render(job) || 0) + (job.reviewSearch ? pageSize : 25);
  }

  async function load(job) {
    if (!job || job.busy || job.ended) return;
    job.error = '';
    job.busy = true;
    if (job.budget > 0) job.budget--;
    render(job);
    try {
      if (job.index === null) await setWindow(job);
      if (job.ended || active !== job) return;
      const {rows} = await requestPage(job, job.index);
      if (active !== job) return;
      const oldest = job.direction === 'oldest';
      const fragment = document.createDocumentFragment();
      for (const {row, year, date} of rows) {
        if ((job.direction && year === null) || job.from !== null && year < job.from ||
            job.to !== null && year > job.to) continue;
        const link = renderRow(row);
        if (!link) continue;
        const key = link.dataset.dsItemkey?.toLowerCase() || link.pathname.match(/^\/(app|sub|bundle)\/\d+/)[0];
        if (job.rows.has(key)) continue;
        steamOrder.set(link, job.rows.size);
        releaseDates.set(link, date);
        job.rows.add(key);
        fragment.append(link);
      }
      job.scanned += rows.length;
      job.pagesLoaded++;
      const known = rows.map(item => item.year).filter(Number.isInteger);
      const past = known.length && (oldest ? job.to !== null && known.every(year => year > job.to) :
        job.from !== null && known.every(year => year < job.from));
      job.past = past ? job.past + 1 : 0;
      advancePage(job);
      job.ended = job.index < 0 || job.index > job.last || job.past >= 2;
      list.append(fragment);
      orderRows();
      decorateRows();
    } catch (error) {
      if (active !== job) return;
      job.error = error.searchStatus || (['AbortError', 'TimeoutError'].includes(error.name) ?
        'Steam took too long to respond. Retry to continue.' :
        'Could not connect to Steam search. Retry to continue.');
    } finally {
      job.busy = false;
      if (active === job) {
        render(job);
        document.dispatchEvent(new Event('sdp:year-search-results'));
        scheduleAdvance();
      }
    }
  }

  more.addEventListener('click', () => {
    if (!active || active.busy) return;
    extend(active);
    load(active);
  });

  new IntersectionObserver(([entry]) => {
    const visible = entry.isIntersecting;
    if (visible && !footerVisible && active?.reviewSearch) {
      active.nextPageRequested = true;
      scheduleAdvance();
    }
    footerVisible = visible;
  }, {rootMargin: '0px 0px 240px 0px'}).observe(more);

  addEventListener('scroll', event => {
    const job = active;
    if (!event.isTrusted || !job || job.busy || job.ended || job.error ||
        [...progress.values()].some(Boolean) || !list.querySelector(':scope > :not(' + hiddenMatch + ')')) return;
    const footer = more.getBoundingClientRect();
    if (footer.top > innerHeight + 180 || footer.bottom < 0) return;
    extend(job);
    load(job);
  }, {passive: true});

  function sync() {
    const enabled = criteria.size > 0;
    root.hidden = !enabled;
    if (!enabled) {
      if (!active) return;
      clearTimeout(advanceTimer);
      advanceTimer = 0;
      nativeResults.classList.remove('sdp-year-search-active');
      active.controller.abort();
      active = undefined;
      list.replaceChildren();
      document.dispatchEvent(new Event('sdp:year-search-results'));
      return;
    }

    const years = criteria.get('years');
    const price = criteria.get('price');
    const review = criteria.get('reviews');
    const direction = years?.direction || '';
    const from = years?.from ?? null;
    const to = years?.to ?? null;
    const lowReviews = !direction && review?.order === 'lowest';
    const params = new URLSearchParams(location.search);
    for (const key of ['page', 'start', 'count', 'infinite', 'force_infinite', 'snr', 'ndl']) params.delete(key);
    if (direction) {
      params.set('sort_by', 'Released_DESC');
      params.delete('sort_order');
    } else if (review?.order) {
      params.set('sort_by', 'Reviews_DESC');
      params.delete('sort_order');
    }
    if (price?.maxprice === null) params.delete('maxprice');
    else if (price?.maxprice !== undefined) params.set('maxprice', price.maxprice);
    params.sort();
    const parameters = params.toString();
    const key = JSON.stringify([parameters, direction, from, to, lowReviews ? [review.minRating, review.maxRating] : null]);
    const reattached = root.parentElement !== nativeResults;
    if (reattached) nativeResults.prepend(root);
    nativeResults.classList.add('sdp-year-search-active');

    if (active?.key === key) {
      if (reattached && list.firstElementChild) decorateRows();
      if (active.criteriaChanged) {
        active.criteriaChanged = false;
        active.reviewSearch = Boolean(review);
        extend(active);
      }
      scheduleAdvance();
      return;
    }

    active?.controller.abort();
    list.replaceChildren();
    progress.clear();
    active = {key, parameters, direction, from, to, lowReviews,
      reviewMin: review?.minRating, reviewMax: review?.maxRating,
      reviewSearch: Boolean(review), nextPageRequested: false,
      controller: new AbortController(), pages: new Map(), nativePages: new Map(),
      rows: new Set(), index: null, last: 0, busy: false, error: '', ended: false, past: 0, scanned: 0,
      pagesLoaded: 0, budget: 8, target: review ? pageSize : 25};
    document.dispatchEvent(new Event('sdp:year-search-results'));
    load(active);
  }

  function scheduleSync() {
    clearTimeout(syncTimer);
    syncTimer = setTimeout(sync, 80);
  }

  function setCriteria(name, value) {
    if (JSON.stringify(criteria.get(name) ?? null) === JSON.stringify(value)) return;
    if (value === null) {
      criteria.delete(name);
      progress.delete(name);
    } else criteria.set(name, value);
    if (active) active.criteriaChanged = true;
    scheduleSync();
  }

  function setProgress(name, state) {
    if (!criteria.has(name)) return;
    if (progress.get(name) === state) return;
    if (state) progress.set(name, state);
    else progress.delete(name);
    scheduleAdvance();
  }

  new MutationObserver(() => {
    if (!active) return;
    const nativeList = nativeResults.querySelector('#search_resultsRows');
    if (root.parentElement !== nativeResults || nativeList !== active.nativeList) {
      active.nativeList = nativeList;
      scheduleSync();
    }
  }).observe(nativeResults, {childList: true, subtree: true});
  addEventListener('popstate', scheduleSync);
  window.navigation?.addEventListener('currententrychange', scheduleSync);
  document.addEventListener('visibilitychange', scheduleAdvance);
  for (const event of ['sdp:year-review-filter-change', 'sdp:search-demo-filter-change']) {
    document.addEventListener(event, () => {
      if (active) scheduleAdvance();
    });
  }
  return {
    setCriteria, setProgress, root, list,
    setReviewRanking(ranking) {
      if (!ranking && !reviewRanking) return;
      reviewRanking = ranking;
      orderRows();
    },
  };
}

const sdpSteamCatalog = /^\/search(?:\/|$)/.test(location.pathname) && document.querySelector('#search_results') ?
  createSteamSearchCatalog(document.querySelector('#search_results')) : null;
