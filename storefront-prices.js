'use strict';

(() => {
  const isSearch = /^\/search(?:\/|$)/.test(location.pathname);
  const isHome = location.pathname === '/' || /^\/featured(?:\/|$)/.test(location.pathname);
  const fullPriceWidgets = '.StoreSalePriceWidgetContainer, .discount_block, [class*="SalePriceWidget"], [class*="price_widget"], .capsule_price, .store_capsule_price';
  const finalPrices = '.discount_final_price, [class*="FinalPrice"], [class*="PriceFinal"], [class*="PriceValue"], [class*="final_price"]';
  const discountsSection = '#module_discounts_and_events, [data-featuretarget="discounts-and-events"]';
  const abovePriceSections = [discountsSection, '#sale_under10_area', '#module_community_recommendations',
    '#home_maincap_v7', '#module_recommender', '#home_wishlistdlc_section', '#home_tags_section',
    '#content_more .home_content:is(.twowide, .fourwide)'].join(', ');
  // The sale carousel groups the original price, final price and discount in this widget.
  const discountPriceWidget = ':is(' + discountsSection + ') div[role="link"][aria-label]';
  const priceWidgets = [fullPriceWidgets, '.discount_prices', '.search_price_discount_combined', '[data-price-final]',
    finalPrices, discountPriceWidget].join(', ');
  const productPath = /^\/(?:agecheck\/)?(app|sub|bundle)\/([1-9]\d{0,9})(?:\/|$)/;
  const productLink = 'a[href*="/app/"], a[href*="/sub/"], a[href*="/bundle/"]';
  const itemAttributes = ['data-ds-itemkey', 'data-ds-appid', 'data-appid', 'data-app-id',
    'data-ds-packageid', 'data-packageid', 'data-ds-bundleid', 'data-bundleid'];
  const itemMarker = itemAttributes.map(attribute => '[' + attribute + ']').join(', ');
  const artworkSelector = 'img[src], img[data-src], img[data-lazy-src], [srcset], [style*="/apps/"], [style*="/subs/"], [style*="/bundles/"]';
  const artworkPath = /(?:https?:)?\/\/(?:[\w-]+\.)*(?:steamstatic\.com|steamusercontent\.com|steamcdn-a\.akamaihd\.net)\/(?:[^\s"'(),/]+\/)*(apps|subs|bundles)\/([1-9]\d{0,9})\//gi;
  const originalPrices = 's, del, .discount_original_price, [class*="OriginalPrice"], [class*="original_price"]';
  const nativePriceNoise = '.sdp-storefront-key, .discount_aria_label, ' + originalPrices;
  const discountLabels = '.discount_pct, [class*="DiscountPercent"], [class*="discount_pct"]';
  const priceCandidates = isSearch ? priceWidgets : priceWidgets + ', div, span, small';
  const storefrontAmount = /^(?:\p{Sc}\s*)?\d[\d.,\s]*(?:\p{Sc}|[A-Z]{3}|zł|kr|руб\.?)?$/iu;
  const storefrontPrefetch = 350;
  const offers = new Map();
  const currencyFormats = new Map();
  const featuredPrices = new Map();
  const pendingDetails = new Map();
  let settings = sdpCatalogPriceSettings;
  let candidateRoot;
  const candidates = new Set();
  let active = false;
  let detailsActive = false;
  let scheduled = 0;
  let retryAt = 0;
  let retryTimer = 0;
  let version = 0;
  let error = '';

  function showPrices() {
    return settings?.configured === true && (isHome ? settings?.showHome !== false :
      isSearch ? settings?.showSearch !== false : settings?.showCreator !== false);
  }

  function linkedProduct(link) {
    const match = link?.origin === location.origin && link.pathname.match(productPath);
    return match && {type: match[1], id: match[2], owner: link};
  }

  function markedProduct(node) {
    const key = node.dataset.dsItemkey?.match(/^(App|Sub|Bundle)[_:]([1-9]\d{0,9})$/i);
    if (key) return {type: key[1].toLowerCase(), id: key[2], owner: node};
    for (const [type, names] of [
      ['bundle', ['data-ds-bundleid', 'data-bundleid']], ['sub', ['data-ds-packageid', 'data-packageid']],
      ['app', ['data-ds-appid', 'data-appid', 'data-app-id']],
    ]) {
      const id = names.map(name => node.getAttribute(name)).find(value => /^[1-9]\d{0,9}$/.test(value));
      if (id) return {type, id, owner: node};
    }
    return null;
  }

  function artworkProducts(node) {
    return [...node.querySelectorAll(artworkSelector)].flatMap(art =>
      [art.getAttribute('src'), art.getAttribute('data-src'), art.getAttribute('data-lazy-src'),
        art.getAttribute('srcset'), art.getAttribute('style')]
        .filter(Boolean).flatMap(value => [...value.matchAll(artworkPath)].map(match =>
          ({type: match[1].slice(0, -1).toLowerCase(), id: match[2]}))));
  }

  function widgetProduct(widget) {
    const direct = linkedProduct(widget.closest(productLink));
    if (isSearch) {
      const app = direct?.owner.dataset.dsAppid;
      return direct?.type === 'app' && /^[1-9]\d{0,9}$/.test(app) ? {...direct, id: app} : direct;
    }
    if (direct) return direct;
    // Personalized cards can render the art, title link and price as siblings.
    for (let node = widget.parentElement, depth = 0; node && node !== document.body && depth < 8;
      node = node.parentElement, depth++) {
      const marked = markedProduct(node);
      if (marked) return marked;
      const links = [...node.querySelectorAll(productLink)].map(linkedProduct).filter(Boolean);
      const artworkLinks = links.filter(item => item.owner.querySelector('img, video'));
      const markers = [...node.querySelectorAll(itemMarker)].filter(element => !widget.contains(element))
        .map(markedProduct).filter(Boolean);
      const cardProducts = [...artworkLinks, ...markers];
      const artwork = cardProducts.length ? [] : artworkProducts(node);
      const products = cardProducts.length ? cardProducts : artwork.length ? artwork : links;
      if (!products.length) continue;
      const [first] = products;
      if (products.some(item => item.id !== first.id || item.type !== first.type)) return null;
      const position = widget.getBoundingClientRect();
      if ([...node.querySelectorAll('.discount_block')].some(other => {
        if (other.contains(widget) || widget.contains(other)) return false;
        const bounds = other.getBoundingClientRect();
        return bounds.width && bounds.height && (Math.abs(position.right - bounds.right) > 5 ||
          Math.abs(position.bottom - bounds.bottom) > 5) && other.checkVisibility?.({opacityProperty: true}) !== false;
      })) return null;
      return {...first, owner: node};
    }
    return markedProduct(widget);
  }

  function activeSearchList() {
    return document.querySelector('#search_results.sdp-year-search-active .sdp-year-results:not([hidden]) .sdp-year-results-list') ||
      document.querySelector('#search_resultsRows');
  }

  function updateCandidate(node) {
    if (node.matches(priceWidgets)) {
      candidates.add(node);
      return true;
    }
    if (!isSearch && settings?.currency && node.matches('div, span, small') && !node.firstElementChild && !node.closest(nativePriceNoise)) {
      const label = node.firstChild?.textContent.trim() || '';
      if (label.length <= 40 && storefrontAmount.test(label) &&
          (priceTextAmount(label, settings.currency) !== null || node.matches('[class*="price" i]'))) {
        candidates.add(node);
        return true;
      }
    }
    return candidates.delete(node);
  }

  function indexCandidates(root) {
    for (const node of root.querySelectorAll(priceCandidates)) updateCandidate(node);
  }

  function canonicalWidget(price) {
    return price.closest('.discount_block') || price.closest(fullPriceWidgets) ||
      price.closest('.search_price_discount_combined') || price.closest('[data-price-final]') ||
      price.closest(discountPriceWidget) || price;
  }

  function findCards() {
    const cards = [];
    const seen = new Set();
    const byOwner = new Map();
    const root = isSearch ? activeSearchList() : document.body;
    if (!root) return cards;
    if (root !== candidateRoot) {
      candidateRoot = root;
      candidates.clear();
      indexCandidates(root);
    }
    for (const price of candidates) {
      if (!root.contains(price)) {
        candidates.delete(price);
        continue;
      }
      if (price.closest(nativePriceNoise)) continue;
      const widget = canonicalWidget(price);
      if (seen.has(widget) || widget.querySelector(fullPriceWidgets)) continue;
      seen.add(widget);
      if (widget.closest('[hidden]')) continue;
      const row = isSearch ? widget.closest('.search_result_row') : null;
      if (isSearch && !row) continue;
      const bounds = widget.getBoundingClientRect();
      const {height, width, bottom, top, left, right} = bounds;
      const prefetch = isSearch ? 180 : storefrontPrefetch;
      if (!width || !height || bottom < -prefetch || top > innerHeight + prefetch || right < 0 || left > innerWidth ||
          widget.checkVisibility?.({opacityProperty: true, visibilityProperty: true}) === false) continue;
      const priority = Math.max(0, -bottom, top - innerHeight);
      const item = widgetProduct(widget);
      if (!item) continue;
      const mount = row && widget.closest('.search_price_discount_combined') ||
        widget.querySelector('.discount_prices') || widget;
      if (!row && nativePrice(widget, settings?.currency) === null) {
        const final = widget.querySelector(finalPrices) || widget;
        if (!(final.textContent.trim() && (final !== widget || widget.matches(finalPrices) ||
            storefrontAmount.test(final.textContent.trim()) || widget.hasAttribute('data-price-final')))) continue;
      }
      const card = {widget, mount, row, ...item, priority, bounds, key: item.type + ':' + item.id};
      if (isSearch) cards.push(card);
      else if (!byOwner.has(item.owner)) byOwner.set(item.owner, card);
    }
    for (const card of byOwner.values()) {
      // Some capsules contain a visual price and an almost identical responsive copy.
      if (!cards.some(other => other.key === card.key &&
        Math.abs(other.bounds.right - card.bounds.right) < 5 &&
        Math.abs(other.bounds.bottom - card.bounds.bottom) < 5)) cards.push(card);
    }
    return cards.sort((left, right) => left.priority - right.priority);
  }

  function nativePrice(widget, currency) {
    const labels = widget.matches(finalPrices) ? [widget] : [...widget.querySelectorAll(finalPrices)];
    const candidates = labels.length ? labels.reverse() : [widget, ...widget.querySelectorAll('*')].reverse();
    for (const node of candidates) {
      if (node.closest(nativePriceNoise + ', [hidden]') ||
          (!isSearch && node.checkVisibility?.({visibilityProperty: true}) === false)) continue;
      if (node.matches('.free')) return 0;
      const label = [...node.childNodes].filter(child => child.nodeType === Node.TEXT_NODE ||
        labels.length && child.nodeType === Node.ELEMENT_NODE && !child.matches(nativePriceNoise))
        .map(child => child.textContent).join('').trim();
      if (/^(?:free(?: to play)?|darmowa gra|za darmo|bezpłatne)$/i.test(label)) return 0;
      const amount = priceTextAmount(label, currency);
      if (amount !== null) return amount;
    }
    return null;
  }

  function visibleOffer(card, cached) {
    const offer = cached?.offers.find(offer => !offer.keyshop || settings?.showKeyshops !== false);
    if (!offer) return {};
    const native = nativePrice(card.widget, offer.currency);
    const expensive = native !== null && offer.amount > native;
    return expensive && (settings?.showHigherKeyshop ?? cached.showHigherKeyshop) === false ? {} :
      {offer, expensive, comparable: native !== null};
  }

  function removeFeaturedPrice(widget) {
    const entry = featuredPrices.get(widget);
    if (!entry) return;
    const {host, badge} = entry;
    badge.remove();
    if (!host.querySelector(':scope > .sdp-featured-key')) host.classList.remove('sdp-featured-price-anchor');
    featuredPrices.delete(widget);
  }

  function getFeaturedPrice(card) {
    let host = card.owner;
    // Attach the badge to the card, outside Steam's clipped price widget.
    while (host.parentElement && host !== document.body && (!host.offsetWidth || !host.offsetHeight || host === card.widget)) {
      host = host.parentElement;
    }
    const previous = featuredPrices.get(card.widget);
    if (previous?.host === host) return previous;
    removeFeaturedPrice(card.widget);
    const badge = document.createElement('span');
    if (getComputedStyle(host).position === 'static') host.classList.add('sdp-featured-price-anchor');
    const entry = {host, badge, label: '', widths: new Map()};
    featuredPrices.set(card.widget, entry);
    return entry;
  }

  function nativePriceBounds(widget) {
    const bounds = widget.getBoundingClientRect();
    const nativeLabels = [finalPrices, originalPrices, discountLabels].join(', ');
    const labels = [...widget.querySelectorAll(nativeLabels)].filter(node =>
      !node.closest('.discount_aria_label, [hidden]') && node.checkVisibility?.({visibilityProperty: true}) !== false);
    const blocks = labels.map(node => {
      if (node.matches(discountLabels)) return node.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(node);
      return range.getBoundingClientRect();
    }).filter(rect => rect.width && rect.height);
    const priceGroup = widget.querySelector('.discount_prices')?.getBoundingClientRect();
    if (priceGroup?.width && priceGroup.width < bounds.width) blocks.push(priceGroup);
    if (!blocks.length) return bounds;
    return {
      left: Math.max(bounds.left, Math.min(...blocks.map(rect => rect.left))),
      right: Math.min(bounds.right, Math.max(...blocks.map(rect => rect.right))),
      top: bounds.top, bottom: bounds.bottom, height: bounds.height,
    };
  }

  function layoutFeaturedPrice(widget, entry, label, shortType, localAmount) {
    const {host, badge} = entry;
    const tabRow = widget.closest('#home_tabs_row .tab_row_item');
    const below = Boolean(widget.closest('#recommended_creators_carousel'));
    const vertical = below || tabRow || widget.closest(abovePriceSections);
    badge.toggleAttribute('data-sdp-below-price', below);
    const price = vertical ? widget.getBoundingClientRect() : nativePriceBounds(widget);
    const hostRect = host.getBoundingClientRect();
    const column = tabRow && widget.closest('.tab_item_price');
    const boundary = (column || widget.closest('.store_main_capsule .info, .tab_item_content'))?.getBoundingClientRect() || hostRect;
    const scaleX = hostRect.width / host.offsetWidth || 1;
    const scaleY = hostRect.height / host.offsetHeight || 1;
    const gap = 4 * scaleX;
    const leftLimit = boundary.left + gap;
    const rightLimit = boundary.right - gap;
    const availableRight = rightLimit - price.right - gap;
    const availableLeft = price.left - gap - leftLimit;
    const alignedRight = Math.min(price.right, boundary.right);
    const available = vertical ? alignedRight - boundary.left : Math.max(availableRight, availableLeft);
    const selectLabel = (text, stacked = false) => {
      badge.toggleAttribute('data-sdp-stacked', stacked);
      if (badge.textContent !== text) badge.textContent = text;
    };
    if (entry.label !== label) {
      entry.label = label;
      entry.widths.clear();
    }
    const variants = [label, shortType + ' ' + localAmount];
    if (!vertical && price.height >= 24 * scaleY) variants.push(shortType + '\n' + localAmount);
    let selected = 0;
    for (; selected < variants.length - 1; selected++) {
      const text = variants[selected];
      if (!entry.widths.has(text)) {
        badge.style.maxWidth = '';
        selectLabel(text);
        entry.widths.set(text, badge.getBoundingClientRect().width / scaleX);
      }
      if (entry.widths.get(text) * scaleX <= available) break;
    }
    selectLabel(variants[selected], selected === 2);
    badge.style.maxWidth = vertical ? Math.max(0, available / scaleX) + 'px' : '';
    const measured = badge.getBoundingClientRect();
    let x;
    let y;
    if (vertical) {
      x = Math.max(boundary.left, alignedRight - measured.width);
      y = below ? price.bottom + 3 * scaleY : price.top - measured.height - 3 * scaleY;
    } else {
      x = measured.width <= availableRight ? price.right + gap :
        measured.width <= availableLeft ? price.left - gap - measured.width : rightLimit - measured.width;
      y = measured.width <= available ? price.top + Math.max(0, (price.height - measured.height) / 2) : price.bottom + 2 * scaleY;
    }
    const left = (x - hostRect.left) / scaleX - host.clientLeft + host.scrollLeft;
    const top = (y - hostRect.top) / scaleY - host.clientTop + host.scrollTop;
    badge.style.left = left + 'px';
    badge.style.top = top + 'px';
  }

  function display(card, {offer, expensive, comparable}) {
    if (!showPrices()) return;
    if (!isSearch && (!offer || !card.widget.getClientRects().length)) {
      removeFeaturedPrice(card.widget);
      return;
    }
    const featured = isSearch ? null : getFeaturedPrice(card);
    const host = featured?.host || card.mount;
    const previous = featured?.badge || host.querySelector(':scope > .sdp-storefront-key');
    if (!offer) {
      previous?.remove();
      host.classList.remove('sdp-storefront-price-mount');
      return;
    }
    const badge = previous || document.createElement('span');
    const classes = ['sdp-storefront-key'];
    if (expensive) classes.push('sdp-storefront-key-expensive');
    if (!comparable) classes.push('sdp-storefront-key-neutral');
    if (featured) classes.push('sdp-featured-key');
    const className = classes.join(' ');
    if (badge.className !== className) badge.className = className;
    const gift = offer.purchaseType === 'Steam Gift';
    const label = (gift ? 'Steam Gift ' : 'Key ') + money(offer.amount, offer.currency, offer.approximate);
    const description = gift ? 'Steam Gift' : offer.steam === true ? 'Steam key' : 'Activation platform not specified';
    badge.title = label + ' · ' + description + ' · ' + offer.name;
    if (featured) {
      if (badge.parentElement !== host) host.append(badge);
      let format = currencyFormats.get(offer.currency);
      if (!format) {
        format = new Intl.NumberFormat(document.documentElement.lang || undefined,
          {style: 'currency', currency: offer.currency, currencyDisplay: 'narrowSymbol'});
        currencyFormats.set(offer.currency, format);
      }
      const localAmount = (offer.approximate ? '≈' : '') + format.format(offer.amount);
      layoutFeaturedPrice(card.widget, featured, label, gift ? 'Gift' : 'Key', localAmount);
    } else {
      if (badge.textContent !== label) badge.textContent = label;
      if (badge.parentElement !== host) host.append(badge);
      host.classList.add('sdp-storefront-price-mount');
    }
  }

  async function quote(card, game, options) {
    const summaries = ggPriceSummaries(card, game);
    const checked = summaries.length ? await loadVerifiedSteamOffers(card, game, options, true) : null;
    const candidates = [...(checked?.offers || []), ...(checked?.keyshopPricesListed ? [] : summaries)];
    const available = candidates.filter(offer => offer.steam !== false && offer.keyOffer &&
      safeUrl(offer.url)?.origin === ggOrigin).sort((left, right) =>
      left.amount - right.amount || Number(right.steam === true) - Number(left.steam === true));
    return {offers: available, showHigherKeyshop: options.showHigherKeyshop,
      until: Date.now() + (checked?.offersListed || !summaries.length ? 15 : 3) * 60_000};
  }

  function storefrontSummary(card, game, options) {
    const summaries = ggPriceSummaries(card, game);
    return {offers: summaries.filter(offer => offer.keyOffer), showHigherKeyshop: options.showHigherKeyshop,
      until: Date.now() + 15 * 60_000, details: summaries.length ? {game, options} : null};
  }

  async function loadCatalogOfferDetails() {
    if (detailsActive || document.hidden || !pendingDetails.size) return;
    detailsActive = true;
    const card = pendingDetails.values().next().value;
    pendingDetails.delete(card.key);
    const entry = offers.get(card.key);
    if (!entry?.details) {
      detailsActive = false;
      return;
    }
    const {game, options} = entry.details;
    try {
      const result = await quote(card, game, options);
      if (offers.get(card.key) === entry) offers.set(card.key, result);
    } catch {
      if (offers.get(card.key) === entry) entry.details = null;
    } finally {
      detailsActive = false;
      schedule();
    }
  }

  function render() {
    const show = showPrices();
    const cards = show ? findCards() : [];
    if (!isSearch && featuredPrices.size) {
      const widgets = new Set(cards.map(card => card.widget));
      for (const [widget, {host}] of featuredPrices) {
        if (widgets.has(widget)) continue;
        const {top, bottom} = widget.getBoundingClientRect();
        if (!widget.isConnected || !host.isConnected || !show ||
            top <= innerHeight + storefrontPrefetch && bottom >= -storefrontPrefetch) removeFeaturedPrice(widget);
      }
    }
    const pending = new Map();
    const now = Date.now();
    pendingDetails.clear();
    for (const card of cards) {
      const cached = offers.get(card.key);
      const ready = cached?.until > now;
      const visible = visibleOffer(card, ready ? cached : null);
      if (show) display(card, visible);
      if (!ready) pending.set(card.key, card);
      if (ready && cached.details) pendingDetails.set(card.key, card);
    }
    return pending;
  }

  async function scan() {
    scheduled = 0;
    if (document.hidden) return;
    if (isSearch && active) return;
    const pending = render();
    void loadCatalogOfferDetails();
    if (active || retryAt > Date.now() || !pending.size) return;
    active = true;
    const requestVersion = version;
    try {
      const first = pending.values().next().value;
      const group = [...pending.values()].filter(card => card.type === first.type &&
        (isSearch || first.priority > 0 || card.priority === 0)).slice(0, isSearch ? 10 : 32);
      const reply = await chrome.runtime.sendMessage({type: 'deal-panel:prices',
        itemType: first.type, ids: group.map(card => card.id), storefrontBatch: true}).catch(() => null);
      if (version !== requestVersion) return;
      const {priceOptions = {}, data = {}} = reply || {};
      error = '';
      if (reply?.status !== 'ok') {
        const now = Date.now();
        retryAt = reply?.retryAt > now ? reply.retryAt : now + 60_000;
        clearTimeout(retryTimer);
        retryTimer = setTimeout(schedule, retryAt - now);
        const messages = {
          'missing-key': 'Add a GG.deals API key in Steam Essentials settings.',
          denied: 'GG.deals rejected the API key. Check it in Steam Essentials settings.',
          rate: 'GG.deals limit reached. Checking will resume automatically.',
        };
        error = messages[reply?.status] || 'Key prices are temporarily unavailable.';
      }
      for (const card of group) {
        if (!showPrices()) break;
        if (!Object.hasOwn(data, card.id)) continue;
        offers.set(card.key, storefrontSummary(card, data[card.id], priceOptions));
      }
    } finally {
      active = false;
      if (version === requestVersion && !document.hidden) {
        render();
        void loadCatalogOfferDetails();
      }
      schedule();
    }
  }

  function schedule() {
    if (!scheduled && (!isSearch || !active)) scheduled = setTimeout(scan, 150);
  }

  document.addEventListener('sdp:catalog-price-settings', () => {
    const next = sdpCatalogPriceSettings;
    const reset = next.region !== settings?.region || next.configured !== settings?.configured ||
      next.keyRevision !== settings?.keyRevision;
    if (reset) {
      candidateRoot = undefined;
      candidates.clear();
      offers.clear();
      version++;
      retryAt = 0;
      clearTimeout(retryTimer);
      error = '';
      for (const widget of featuredPrices.keys()) removeFeaturedPrice(widget);
    }
    settings = next;
    if (reset || !showPrices()) {
      for (const widget of featuredPrices.keys()) removeFeaturedPrice(widget);
      for (const mount of document.querySelectorAll('.sdp-storefront-price-mount')) {
        mount.querySelector(':scope > .sdp-storefront-key')?.remove();
        mount.classList.remove('sdp-storefront-price-mount');
      }
    }
    render();
    schedule();
  });
  new MutationObserver(records => {
    let changed = false;
    if (!showPrices()) {
      candidateRoot = undefined;
      candidates.clear();
      return;
    }
    for (const record of records) {
      const node = record.target.nodeType === Node.ELEMENT_NODE ? record.target : record.target.parentElement;
      if (!node || node.closest('.sdp-storefront-key')) continue;
      if (record.type === 'childList') {
        const nativeChange = [...record.addedNodes, ...record.removedNodes].some(child =>
          child.nodeType !== Node.ELEMENT_NODE || !child.matches('.sdp-storefront-key'));
        if (!nativeChange) continue;
        if (candidateRoot?.contains(node)) {
          updateCandidate(node);
          for (const child of record.addedNodes) {
            if (child.nodeType !== Node.ELEMENT_NODE) continue;
            updateCandidate(child);
            indexCandidates(child);
          }
        }
        changed = true;
      } else if (record.attributeName === 'class') {
        const nativeClasses = value => (value || '').split(/\s+/).filter(name => name && !name.startsWith('sdp-')).join(' ');
        if (nativeClasses(record.oldValue) === nativeClasses(node.getAttribute('class'))) continue;
        if (candidateRoot?.contains(node)) updateCandidate(node);
        changed = true;
      } else {
        if (candidateRoot?.contains(node)) {
          updateCandidate(node);
          if (record.attributeName === 'data-featuretarget') indexCandidates(node);
        }
        changed = true;
      }
    }
    if (changed) schedule();
  }).observe(document.body, {
    childList: true, characterData: true, subtree: true, attributes: true, attributeOldValue: true,
    attributeFilter: ['class', 'href', 'src', 'srcset', 'data-src', 'data-lazy-src', 'aria-hidden', 'aria-label', 'hidden',
      'data-price-final', 'data-featuretarget', ...itemAttributes],
  });
  document.addEventListener('sdp:year-search-results', schedule);
  document.addEventListener('sdp:year-price-filter-change', schedule);
  document.addEventListener('sdp:year-review-filter-change', schedule);
  document.addEventListener('sdp:search-demo-filter-change', schedule);
  addEventListener('scroll', schedule, {passive: true, capture: true});
  addEventListener('click', schedule, {passive: true, capture: true});
  addEventListener('animationend', schedule, {capture: true});
  addEventListener('transitionend', schedule, {capture: true});
  addEventListener('resize', schedule);
  addEventListener('popstate', schedule);
  document.addEventListener('visibilitychange', schedule);
  setInterval(() => {
    for (const [key, cached] of offers) if (cached.until <= Date.now()) offers.delete(key);
    schedule();
  }, 30_000);
  schedule();
})();
