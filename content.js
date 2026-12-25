'use strict';

(() => {
  const store = 'https://store.steampowered.com';
  const provider = 'https://gg.deals';
  const panelClass = 'sdp-panel';
  const detailsTimeout = 40_000;
  const lateDetailsDelay = 5_000;
  const optionalDetailsGrace = 3_500;
  const topOfferLimit = 20;
  const wishlistPriceBatchSize = 48;
  const rowSelector = '[data-index], .wishlist_row';
  const itemPath = /^\/(app|sub|bundle)\/([1-9]\d{0,9})(?:\/|$)/;
  const setupErrors = new Map([
    ['missing-key', 'GG.deals API key is missing. Enter it in the extension settings.'],
    ['missing-helper', 'Steam Essentials Windows Helper is required. Install it and paste the pairing code in Settings.'],
    ['missing-region', 'No price region selected. Choose a region in the extension settings.']
  ]);
  const messages = {
    denied: 'GG.deals rejected the request. Check your API key in Settings.',
    rate: 'GG.deals rate limit reached. Prices will update later.',
    unavailable: 'GG.deals is temporarily unavailable.',
    empty: 'There are no prices for this item in the selected region.'
  };
  const entries = new WeakMap();
  const imageUpgrades = new WeakMap();
  const imagePreviewWait = 600;
  const wishlistResults = new Map();
  const wishlistChecks = new Map();
  let wishlistSort;
  let wishlistWheel;
  let wishlistBatch;
  let scheduled = 0;
  let loading = false;
  let openProduct;
  let headingMeasure;
  const headingResize = new ResizeObserver(changes => {
    for (const {target, contentRect} of changes) {
      if (contentRect.width > 0) alignBestDealToStars(target);
    }
  });

  function t(key, fallback, vars) {
    return typeof sdpT === 'function' ? sdpT(key, undefined, vars) : fallback;
  }

  function element(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text) node.textContent = text;
    return node;
  }

  function productFromHref(href) {
    const url = new URL(href, store);
    const match = url.origin === store && url.pathname.match(itemPath);
    return match && {type: match[1], id: match[2]};
  }

  function productOffersUrl(item, url) {
    const destination = safeUrl(url);
    return destination?.origin === provider ? destination.href : `${provider}/steam/${item.type}/${item.id}/`;
  }

  function offerLink(name, url) {
    const link = element('a', 'sdp-link', name);
    link.href = url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    return link;
  }

  function steamOffer(entry, currency) {
    if (entry.cart) {
      const {steamAmount, steamCurrency} = entry.cart;
      if (steamCurrency !== currency || !Number.isFinite(steamAmount)) return null;
      return {name: 'Steam', keyshop: false, amount: steamAmount, currency, comparable: true,
        url: `${store}/${entry.item.type}/${entry.item.id}/`};
    }
    const scope = entry.compact ? entry.anchor : entry.anchor.querySelector('.game_area_purchase_game');
    const price = entry.compact ? wishlistSteamPrice(scope) :
      scope?.querySelector('.discount_final_price, .game_purchase_price, [class*="FinalPrice"], [class*="PriceFinal"]');
    const text = price?.textContent.trim();
    if (!text || text.length > 26) return null;

    const pageCurrency = document.querySelector('meta[itemprop="priceCurrency"]')?.content;
    const wishlistPrice = entry.compact ? wishlistRegionalPurchase(scope, entry.item, entry.title) : null;
    const displayCurrency = wishlistPrice?.currency || pageCurrency || currency;
    const displayAmount = wishlistPrice ? wishlistPrice.cents / 100 : priceTextAmount(text, displayCurrency);
    const amount = displayCurrency === currency ? displayAmount : null;
    const pagePrice = document.querySelector('meta[itemprop="price"]')?.content;
    const comparable = amount !== null && (entry.compact ||
      pageCurrency === currency && pagePrice && priceTextAmount(`${pagePrice} ${pageCurrency}`, pageCurrency) === amount);
    return {
      name: 'Steam', keyshop: false, text, amount, currency, displayAmount, displayCurrency, comparable,
      approximate: approximatePricePrefix.test(text),
      url: `${store}/${entry.item.type}/${entry.item.id}/`,
      logo: 'https://store.fastly.steamstatic.com/public/shared/images/header/logo_steam.svg?t=962016'
    };
  }

  function cheapestOffer(offers, showKeyshops) {
    return offers.reduce((best, offer) => {
      if (!offer || (offer.keyshop && !showKeyshops)) return best;
      if (!best) return offer;
      if (offer.amount === null) return best;
      if (best.amount === null) return offer;
      if (best.currency !== offer.currency) return best;
      if (offer.amount < best.amount) return offer;
      if (offer.amount === best.amount && best.keyshop && !offer.keyshop) return offer;
      return best;
    }, null);
  }

  function isSteamOffer(offer) {
    return /^(Steam|Steam Store)$/i.test(offer?.name) || safeUrl(offer?.url)?.origin === store;
  }

  function selectOffer(entry, {game, priceOptions = {}, offers = [], opened, steamAmount, steamCurrency, offersListed}) {
    const {showKeyshops = true, showHigherKeyshop} = priceOptions;
    const currency = game?.prices?.currency || opened?.currency || priceOptions.currency;
    const listings = [...offers, ...(opened?.offers || [])].filter(offer =>
      offer.steam !== false && (!offer.keyshop || offer.keyOffer !== false));
    const details = listings.length || offersListed || opened?.offersListed ?
      listings : ggPriceSummaries(entry.item, game, showKeyshops);
    const actualSteam = (entry.anchor && steamOffer(entry, currency)) ||
      (steamCurrency === currency && Number.isFinite(steamAmount) ? {
        name: 'Steam', amount: steamAmount, currency, comparable: true, keyshop: false,
      } : null);
    const comparableSteam = actualSteam?.comparable ? actualSteam : null;
    const availableOffers = details.filter(offer => (showKeyshops || !offer.keyshop) && offer.currency === currency);
    const currentOffers = comparableSteam ? availableOffers.filter(offer => !isSteamOffer(offer)) : availableOffers;
    const best = cheapestOffer([comparableSteam, ...currentOffers], showKeyshops) || actualSteam;
    const steam = comparableSteam || (entry.compact && actualSteam?.amount != null ? actualSteam :
      cheapestOffer(details.filter(isSteamOffer), true));
    const result = {best, currency, steam, availableOffers};
    if (showKeyshops && showHigherKeyshop && isSteamOffer(best) && Number.isFinite(best.amount)) {
      const keyshop = cheapestOffer(currentOffers.filter(offer => offer.keyshop && offer.currency === best.currency), true);
      if (keyshop && keyshop.amount > best.amount) result.best = {...keyshop, higherThanSteam: true};
    }
    return result;
  }

  function addHistory(parent, source, value, currency) {
    const amount = priceAmount(value);
    const available = amount !== null && /^[A-Z]{3}$/.test(currency);
    const row = element('div', 'sdp-history');
    row.append(element('span', '', t('widgetHistoricalLow', `Historical low (${source})`, {source})),
      element('strong', 'sdp-history-value', available ? money(amount, currency, approximatePricePrefix.test(value)) : t('widgetNoData', 'No data')));
    parent.append(row);
  }

  function ratingStars({score, count}) {
    const noRatings = count === 0 || score === 0;
    const votes = count === null ? '' : ` (${count} ${count === 1 ? 'rating' : 'ratings'})`;
    const label = noRatings ? 'GG.deals community rating: no ratings yet' : `GG.deals community rating: ${score} out of 5 stars${votes}`;
    const rating = element('span', 'sdp-rating');
    const stars = element('span', 'sdp-rating-stars');
    stars.tabIndex = 0;
    stars.setAttribute('role', 'img');
    stars.setAttribute('aria-label', label);
    for (let index = 0; index < 5; index += 1) {
      const star = element('span', 'sdp-star', '★');
      const fraction = Math.max(0, Math.min(1, score - index));
      star.style.setProperty('--sdp-star-fill', `${noRatings ? 0 : Math.round(fraction * 100)}%`);
      star.setAttribute('aria-hidden', 'true');
      stars.append(star);
    }
    const tooltip = element('span', 'sdp-rating-tooltip', label);
    tooltip.setAttribute('aria-hidden', 'true');
    stars.append(tooltip);
    rating.append(stars);
    return rating;
  }

  function glyphCenter(node, text) {
    headingMeasure ||= document.createElement('canvas').getContext('2d');
    if (!headingMeasure) return null;
    const {fontWeight, fontSize, fontFamily} = getComputedStyle(node);
    headingMeasure.font = `${fontWeight} ${fontSize} ${fontFamily}`;
    const {actualBoundingBoxAscent, actualBoundingBoxDescent} = headingMeasure.measureText(text);
    if (!Number.isFinite(actualBoundingBoxAscent) || !Number.isFinite(actualBoundingBoxDescent)) return null;
    // The zero-height inline box sits on the baseline of the rendered text.
    const marker = element('span');
    marker.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
    node.append(marker);
    const baseline = marker.getBoundingClientRect().top;
    marker.remove();
    return baseline + (actualBoundingBoxDescent - actualBoundingBoxAscent) / 2;
  }

  function alignBestDealToStars(heading) {
    const title = heading.querySelector('.sdp-title-best');
    const star = heading.querySelector('.sdp-star');
    if (!title || !star) return;
    title.style.removeProperty('--sdp-title-offset');
    const textY = glyphCenter(title, title.textContent.toUpperCase());
    const starY = glyphCenter(star, star.textContent);
    if (textY !== null && starY !== null) title.style.setProperty('--sdp-title-offset', `${starY - textY}px`);
  }

  function portraitSource(...sources) {
    return sources.map(ggArtwork).find(url => url && artworkOrientation(url) !== false);
  }

  function createImage(className) {
    const image = element('img', className);
    image.alt = '';
    image.referrerPolicy = 'no-referrer';
    image.decoding = 'async';
    return image;
  }

  function makeImage(className, url, preview, portrait = false) {
    const image = createImage(className);
    const small = (portrait ? portraitSource(preview) : ggArtwork(preview));
    const progressive = small && small !== url;
    const usable = candidate => candidate.naturalWidth > 0 &&
      (!portrait || candidate.naturalHeight > candidate.naturalWidth);
    if (portrait) image.style.visibility = 'hidden';
    const check = () => {
      if (usable(image)) image.style.removeProperty('visibility');
      else if (!progressive) image.remove();
    };
    image.addEventListener('load', check, {once: true});
    image.addEventListener('error', check, {once: true});
    if (progressive) {
      imageUpgrades.set(image, () => {
        const upgrade = async () => {
          if (!image.isConnected || !imageUpgrades.delete(image)) return;
          const full = createImage(className);
          full.fetchPriority = 'low';
          full.src = url;
          try {
            await full.decode();
            if (usable(full) && image.isConnected) image.replaceWith(full);
            else if (!usable(image)) image.remove();
          } catch {
            if (!usable(image)) image.remove();
          }
        };
        if (image.complete) requestAnimationFrame(upgrade);
        else {
          image.addEventListener('load', upgrade, {once: true});
          image.addEventListener('error', upgrade, {once: true});
        }
      });
    }
    image.src = progressive ? small : url;
    return image;
  }

  async function copyText(text, button, feedback) {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const field = element('textarea', 'sdp-copy-field');
      field.value = text;
      field.readOnly = true;
      document.body.append(field);
      try {
        field.select();
        if (!document.execCommand('copy')) throw new Error('Clipboard write failed');
      } finally {
        field.remove();
        button.focus({preventScroll: true});
      }
    }
    feedback.textContent = t('widgetCopied', 'Copied');
    setTimeout(() => { feedback.textContent = ''; }, 1500);
  }

  function couponRow(coupon, label = t('widgetPromoCode', 'Promo code')) {
    const row = element('div', 'sdp-coupon');
    const button = element('button', 'sdp-copy-code');
    button.type = 'button';
    button.title = t('widgetCopyPromoCode', 'Copy promo code');
    button.setAttribute('aria-label', `${t('widgetCopyPromoCode', 'Copy promo code')} ${coupon.code}`);
    button.append(element('code', '', coupon.code));
    const feedback = element('span', 'sdp-copy-feedback');
    feedback.setAttribute('role', 'status');
    button.addEventListener('click', () => {
      copyText(coupon.code, button, feedback).catch(() => { feedback.textContent = 'Could not copy'; });
    });
    if (label) row.append(element('span', '', label));
    row.append(button);
    if (coupon.percent != null) row.append(element('span', 'sdp-coupon-cut', `−${coupon.percent}%`));
    row.append(feedback);
    return row;
  }

  function shareableDeal(title, offer) {
    const link = safeUrl(offer?.url);
    const gameTitle = typeof title === 'string' ? title.replace(/\s+/g, ' ').trim() : '';
    if (!gameTitle || !link || !offer.name || offer.summary) return null;
    const amount = offer.displayAmount ?? offer.amount;
    const currency = offer.displayCurrency || offer.currency;
    const price = Number.isFinite(amount) && /^[A-Z]{3}$/.test(currency) ?
      money(amount, currency, offer.approximate).replace('\u00a0', ' ') : offer.text?.trim();
    if (!price) return null;
    const lines = [gameTitle, `${price} at ${offer.name}`];
    if (offer.coupon?.code) {
      const discount = Number.isFinite(offer.coupon.percent) ? ` (−${offer.coupon.percent}%)` : '';
      lines.push(`Promo code: ${offer.coupon.code}${discount}`);
    }
    return [...lines, link.href].join('\n');
  }

  function copyDealControl(text) {
    const control = element('div', 'sdp-share');
    const button = element('button', 'sdp-share-button');
    button.type = 'button';
    button.title = t('widgetCopyDeal', 'Copy deal');
    button.setAttribute('aria-label', t('widgetCopyDeal', 'Copy deal'));
    button.append(element('span', 'sdp-copy-icon'));
    const feedback = element('span', 'sdp-copy-feedback');
    feedback.setAttribute('role', 'status');
    button.addEventListener('click', () => {
      copyText(text, button, feedback).catch(() => { feedback.textContent = 'Could not copy'; });
    });
    control.append(button, feedback);
    return control;
  }

  function promoSources(view) {
    return view.opened?.offers?.length ? view.opened : view;
  }

  function promoNeedsMoreOffers(view) {
    const {offers, moreOffers} = promoSources(view);
    return Boolean(view.game?.url) && (!offers.length || moreOffers !== false);
  }

  function setDisclosureExpanded(toggle, panel, expanded) {
    toggle.setAttribute('aria-expanded', String(expanded));
    panel.setAttribute('aria-hidden', String(!expanded));
    panel.inert = !expanded;
  }

  function disclosurePanel(toggle, id, expanded) {
    const panel = element('div', 'sdp-disclosure');
    const body = element('div', 'sdp-disclosure-body');
    panel.id = id;
    panel.append(body);
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', id);
    setDisclosureExpanded(toggle, panel, expanded);
    return {panel, body};
  }

  function promoStatus(view, hasCodes) {
    if (view.promoLoading) return 'Checking more offers…';
    if (promoNeedsMoreOffers(view)) return view.promoChecked ? 'Some offers could not be checked.' : '';
    return hasCodes ? '' : 'GG.deals lists no other codes for this store.';
  }

  function sellerPromoCodes(entry, view, featured) {
    const featuredName = featured.name.toLowerCase();
    const featuredSeller = featured.storeSlug || featuredName;
    const primaryCode = featured.coupon.code.toUpperCase();
    const codes = new Map();
    const offers = [featured, ...promoSources(view).offers].filter(offer => {
      const sameSeller = featured.storeSlug && offer.storeSlug ? featured.storeSlug === offer.storeSlug :
        offer.name.toLowerCase() === featuredName;
      return sameSeller && offer.currency === featured.currency;
    });
    for (const offer of offers) {
      const coupons = offer.coupons || (offer.coupon ? [offer.coupon] : []);
      for (const coupon of coupons) {
        const key = coupon.code.toUpperCase();
        const previous = codes.get(key);
        if (key !== primaryCode && (!previous || (previous.percent == null && coupon.percent != null))) codes.set(key, coupon);
      }
    }
    const expanded = view.expandedPromoSeller === featuredSeller;
    const toggle = element('button', 'sdp-settings sdp-promo-toggle',
      codes.size ? t('widgetMoreCodesCount', `More codes (${codes.size})`, {count: codes.size}) : t('widgetMoreCodes', 'More codes'));
    const {panel, body} = disclosurePanel(toggle, `sdp-promo-codes-${entry.item.type}-${entry.item.id}`, expanded);
    const details = element('div', 'sdp-promo-codes');
    body.append(details);
    const list = element('ul');
    for (const coupon of codes.values()) {
      const item = element('li');
      item.append(couponRow(coupon, ''));
      list.append(item);
    }
    if (list.childElementCount) details.append(list);
    const status = element('div', 'sdp-promo-status', promoStatus(view, codes.size > 0));
    status.setAttribute('role', 'status');
    details.append(status);
    toggle.addEventListener('click', () => {
      const opening = toggle.getAttribute('aria-expanded') === 'false';
      view.expandedPromoSeller = opening ? featuredSeller : null;
      setDisclosureExpanded(toggle, panel, opening);
      if (opening && promoNeedsMoreOffers(view) && !view.promoLoading && !view.promoChecked) {
        loadPromoCodes(entry, view);
      }
    });
    return {toggle, panel};
  }

  function refreshPromoStatus(entry, view) {
    const codes = entry.content.querySelector('.sdp-promo-codes');
    const status = codes?.querySelector('.sdp-promo-status');
    if (status) status.textContent = promoStatus(view, Boolean(codes.querySelector('li')));
  }

  async function loadPromoCodes(entry, view) {
    if (entry.view !== view) return;
    view.promoLoading = true;
    refreshPromoStatus(entry, view);
    try {
      await loadProductPage(entry, view, {}, {couponLookup: true});
    } catch {
      // Keep the codes already reported for the featured store.
    } finally {
      view.promoLoading = false;
      view.promoChecked = true;
      if (entry.view === view && entry.node.isConnected) refreshPromoStatus(entry, view);
    }
  }

  function steamDifference(offer, steam) {
    if (offer?.amount == null || steam?.amount == null || offer.currency !== steam.currency) return null;
    return Math.round((steam.amount - offer.amount) * 100) / 100;
  }

  function purchaseLabels(offer) {
    return [offer.purchaseType || offer.activation, offer.activationRegion].filter(Boolean).join(' · ');
  }

  function checkoutBreakdown(offer) {
    const hasFee = Number.isFinite(offer.fee) && offer.fee >= 0 && offer.fee <= offer.amount;
    const base = hasFee ? offer.amount - offer.fee : !offer.keyshop ? offer.amount : null;
    const notReported = t('widgetNotReported', 'Not reported');
    const items = [[t('widgetKeyPrice', 'Key price'), base === null ? notReported : money(base, offer.currency, offer.approximate)],
      [t('widgetFee', 'Fee'), hasFee ? money(offer.fee, offer.currency) : notReported],
      [t('widgetTotal', 'Total'), money(offer.amount, offer.currency, offer.approximate)]];
    const list = element('dl', 'sdp-checkout');
    for (const [label, value] of items) {
      const item = element('div');
      item.append(element('dt', '', label), element('dd', '', value));
      list.append(item);
    }
    return list;
  }

  function rankedOffers(offers, best) {
    const vendorId = name => name?.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
    const featuredVendor = vendorId(best?.name);
    const vendors = new Map();
    for (const offer of offers) {
      const vendor = vendorId(offer.name);
      if (!vendor || vendor === featuredVendor || isSteamOffer(offer) || offer.summary) continue;
      const previous = vendors.get(vendor);
      if (!previous || offer.amount < previous.amount || (offer.amount === previous.amount && offer.coupon && !previous.coupon)) {
        vendors.set(vendor, offer);
      }
    }
    return [...vendors.values()].sort((left, right) => left.amount - right.amount).slice(0, topOfferLimit);
  }

  function topOffers(entry, view, offers, best, steam) {
    const ranked = rankedOffers(offers, best);
    if (!ranked.length) return null;
    const details = element('div', 'sdp-top-offers');
    const toggle = element('button', 'sdp-top-toggle', t('widgetTopOffers', `Top offers (${ranked.length})`, {count: ranked.length}));
    const chevron = element('span', 'sdp-top-chevron');
    chevron.setAttribute('aria-hidden', 'true');
    toggle.append(chevron);
    const {panel, body} = disclosurePanel(toggle, `sdp-top-offers-${entry.item.type}-${entry.item.id}`, view.topOffersExpanded === true);
    toggle.addEventListener('click', () => {
      view.topOffersExpanded = !view.topOffersExpanded;
      setDisclosureExpanded(toggle, panel, view.topOffersExpanded);
    });
    const list = element('ol');
    let marked = false;
    for (const offer of ranked) {
      const item = element('li');
      const difference = steamDifference(offer, steam);
      if (!marked && difference !== null && difference < 0) {
        const boundary = element('div', 'sdp-top-boundary');
        const steamPrice = money(steam.amount, steam.currency, steam.approximate);
        boundary.append(element('span', '', t('widgetMoreExpensiveThanSteam', `More expensive than Steam (${steamPrice})`, {price: steamPrice})));
        item.append(boundary);
        marked = true;
      }
      const link = offerLink(offer.name, offer.url);
      item.append(link, element('strong', 'sdp-top-price', money(offer.amount, offer.currency, offer.approximate)));
      const labels = purchaseLabels(offer);
      if (labels) item.append(element('span', 'sdp-top-details', labels));
      if (offer.coupon) item.append(couponRow(offer.coupon));
      list.append(item);
    }
    body.append(list);
    details.append(toggle, panel);
    return {details, toggle};
  }

  function addOffer(parent, offer, steam, promos, share) {
    const row = element('div', 'sdp-deal');
    const price = offer.summary ? offerLink('', offer.url) : element('strong', 'sdp-amount');
    price.classList.add('sdp-amount');
    if (offer.approximate) {
      price.append(element('span', 'sdp-approx', '≈ '));
      price.title = 'Approximate price';
    }
    const amount = offer.displayAmount ?? offer.amount;
    const currency = offer.displayCurrency || offer.currency;
    if (amount === null) {
      price.append(offer.text.replace(approximatePricePrefix, ''));
    } else {
      price.append(`${formatPriceAmount(amount, currency)}\u00a0`, element('span', 'sdp-currency', currency));
    }
    row.append(price);
    if (offer.higherThanSteam) row.append(element('span', 'sdp-detail sdp-steam-cheaper', t('widgetSteamCostsLess', 'Steam costs less')));
    const difference = steamDifference(offer, steam);
    if (!isSteamOffer(offer) && difference !== null) {
      const approximate = offer.approximate;
      const percent = steam.amount > 0 ? ` (${approximate ? '≈ ' : ''}${(Math.abs(difference) / steam.amount * 100).toFixed(1)}%)` : '';
      const text = difference === 0 ? 'Same listed price as Steam' :
        `${money(Math.abs(difference), offer.currency, approximate)} ${difference > 0 ? 'less' : 'more'} than Steam${percent}`;
      row.append(element('span', 'sdp-detail sdp-steam-difference', text));
    }
    if (offer.steam === null && !isSteamOffer(offer)) {
      row.append(element('span', 'sdp-detail', 'Activation platform not specified'));
    }
    if (offer.summary) {
      price.classList.add('sdp-summary');
      row.append(element('span', 'sdp-detail', offer.name));
      parent.append(row);
      return;
    }
    const labels = purchaseLabels(offer);
    if (labels) row.append(element('span', 'sdp-detail sdp-purchase-labels', labels));
    if (offer.coupon) {
      const mainCoupon = couponRow(offer.coupon);
      if (promos) {
        const group = element('div', 'sdp-promo-group');
        mainCoupon.append(promos.toggle);
        group.append(mainCoupon, promos.panel);
        row.append(group);
      } else {
        row.append(mainCoupon);
      }
    }
    const link = element('a', 'sdp-shop');
    link.href = offer.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    if (offer.logo) link.append(makeImage('sdp-logo', offer.logo, offer.logoPreview));
    const storeKind = offer.keyshop ? t('widgetKeyshopKind', '(Keyshop)') : t('widgetOfficialKind', '(Official store)');
    const goStore = t('widgetGoToStore', 'Go to store →');
    link.append(element('span', 'sdp-shop-name', offer.name), element('span', 'sdp-shop-kind', storeKind),
      element('span', 'sdp-shop-action', goStore));
    link.setAttribute('aria-label', `${goStore.replace(/\s*→$/, '')}: ${offer.name}`);
    const shop = element('div', 'sdp-shop-row');
    shop.append(link);
    if (share) shop.append(copyDealControl(share));
    row.append(shop);
    parent.append(row);
  }

  function hasGGStoreDetails(offer) {
    return Boolean(offer && !isSteamOffer(offer));
  }

  function settingsButton(section) {
    const button = element('button', 'sdp-settings', t('widgetSettings', 'Settings'));
    button.type = 'button';
    button.addEventListener('click', async () => {
      const opened = await chrome.runtime.sendMessage({type: 'deal-panel:options', section}).catch(() => false);
      if (!opened) button.textContent = 'Open extension settings in Chromium';
    });
    return button;
  }

  function requestPrice(entry, refresh = false) {
    if (entry.node.classList.contains('sdp-loading')) return;
    entry.requested = true;
    entry.refresh = refresh;
    entry.nextCheck = 0;
    schedule();
  }

  function refreshButton(entry) {
    const button = element('button', 'sdp-settings sdp-refresh');
    const icon = element('span', 'sdp-refresh-icon');
    button.type = 'button';
    const refreshLabel = t('widgetRefreshPrices', 'Refresh prices');
    button.title = refreshLabel;
    button.setAttribute('aria-label', refreshLabel);
    icon.setAttribute('aria-hidden', 'true');
    button.append(icon);
    button.addEventListener('click', async () => {
      if (entry.spinningRefresh || entry.requested || entry.node.classList.contains('sdp-loading')) return;
      entry.spinningRefresh = true;
      button.disabled = true;
      try {
        const duration = sdpAnimationTime(icon, '--sdp-refresh-ms', 600);
        if (icon.animate && duration) {
          await icon.animate({transform: ['rotate(0deg)', 'rotate(360deg)']},
            {duration, easing: 'cubic-bezier(.19, 1, .22, 1)'}).finished.catch(() => {});
        }
        if (entry.node.isConnected) requestPrice(entry, true);
      } finally {
        button.disabled = false;
        entry.spinningRefresh = false;
      }
    });
    return button;
  }

  function priceButton(entry, label = t('widgetLoadPrice', 'Load price')) {
    const button = element('button', 'sdp-settings', label);
    button.type = 'button';
    button.addEventListener('click', () => requestPrice(entry));
    return button;
  }

  function compactPriceLink(offer, steam) {
    const price = offer.amount == null ? offer.text : money(offer.amount, offer.currency, offer.approximate);
    const label = offer.purchaseType === 'Steam Gift' ? 'Steam Gift ' + price : price;
    const url = safeUrl(offer.url);
    if (!url) return element('strong', 'sdp-amount sdp-wishlist-price', label);
    const link = offerLink(label, url.href);
    link.classList.add('sdp-amount', 'sdp-wishlist-price');
    if (offer.keyshop) link.classList.add(steamDifference(offer, steam) < 0 ? 'sdp-key-price-expensive' : 'sdp-key-price');
    const source = offer.keyshop ? offer.name || 'Keyshop' : offer.name || 'Official store';
    link.title = `${source}${offer.steam === null ? ' · Activation platform not specified' : ''}${offer.higherThanSteam ? ' · Steam costs less' : ''} · Open offer`;
    return link;
  }

  function savingsLabel(saving, currency, approximate, percent) {
    const label = percent === undefined ? money(Math.abs(saving), currency, approximate) :
      `${approximate ? '≈ ' : ''}${Math.abs(percent).toFixed(1)}%`;
    const tone = saving > 0 ? 'sdp-wishlist-saving-positive' : saving < 0 ? 'sdp-wishlist-saving-negative' : '';
    const text = saving > 0 ? t('widgetSaveAmount', `Save ${label}`, {amount: label}) :
      saving < 0 ? t('widgetMoreThanSteam', `${label} more`, {amount: label}) :
      t('widgetSameAsSteam', 'Same as Steam');
    return element('span', ['sdp-wishlist-saving', percent === undefined ? 'sdp-saving-amount' : 'sdp-saving-percent', tone]
      .filter(Boolean).join(' '), text);
  }

  function setPanelLoading(entry, message, stage) {
    const {node, indicator, content} = entry;
    const wasLoading = node.classList.contains('sdp-loading');
    if (message) {
      if (!wasLoading) {
        for (const animation of entry.transition || []) animation.cancel();
        entry.transition = null;
        node.classList.remove('sdp-transitioning');
      }
      node.classList.add('sdp-loading');
      content.setAttribute('aria-busy', 'true');
      indicator.removeAttribute('aria-hidden');
      const heading = entry.compact ? '' : t('widgetLoading', 'Loading…');
      const caption = entry.compact ? '' : stage || '';
      if (entry.compact) indicator.setAttribute('aria-label', 'Loading price');
      if (indicator.firstElementChild?.textContent !== heading) {
        indicator.replaceChildren(element('span', 'sdp-loading-heading', heading));
      }
      const current = indicator.querySelector('.sdp-loading-stage');
      if (current?.textContent !== caption) {
        current?.remove();
        if (caption) indicator.append(element('span', 'sdp-loading-stage', caption));
      }
      return;
    }
    if (!wasLoading) return;
    const from = node.getBoundingClientRect().height;
    node.classList.remove('sdp-loading');
    content.removeAttribute('aria-busy');
    indicator.setAttribute('aria-hidden', 'true');
    indicator.removeAttribute('aria-label');
    const duration = sdpAnimationTime(node, '--sdp-panel-ms', 300);
    if (entry.compact || !node.animate || !duration) {
      indicator.textContent = '';
      return;
    }
    const to = node.getBoundingClientRect().height;
    const timing = {duration, easing: getComputedStyle(node).getPropertyValue('--sdp-motion-ease').trim() || 'ease-out'};
    node.classList.add('sdp-transitioning');
    const transition = [node.animate({height: [`${from}px`, `${to}px`]}, timing),
      content.animate({opacity: [0, 1]}, timing), indicator.animate({opacity: [1, 0]}, timing)];
    entry.transition = transition;
    transition[2].onfinish = () => {
      if (entry.transition !== transition) return;
      indicator.textContent = '';
      node.classList.remove('sdp-transitioning');
      entry.transition = null;
    };
  }

  function setDetailStage(entry, view, stage) {
    if (entry.view !== view || !view.loadingOffers || view.detailStage === stage) return;
    view.detailStage = stage;
    updateDetailLoading(entry);
  }

  function updateDetailLoading(entry) {
    const details = entry.detailStatus;
    if (!details || !entry.node.isConnected) return;
    const {view, coverImage, logoImage} = details;
    const now = Date.now();
    const waitingCover = coverImage && !coverImage.complete;
    const waitingLogo = logoImage && !logoImage.complete;
    const waitingImages = waitingCover || waitingLogo;
    if (!view.detailsRevealed && !view.loadingOffers && waitingImages && !view.imageDeadline) {
      view.imageDeadline = now + imagePreviewWait;
      setTimeout(() => {
        if (entry.view === view) updateDetailLoading(entry);
      }, imagePreviewWait);
    }
    const isLoading = !view.detailsRevealed && now < view.detailDeadline &&
      (view.loadingOffers || (waitingImages && now < view.imageDeadline));
    if (!isLoading) view.detailsRevealed = true;
    let stage = view.detailStage || 'Checking saved offer details…';
    if (waitingCover && waitingLogo) stage = 'Loading the poster and store logo…';
    else if (waitingCover) stage = 'Loading the game poster…';
    else if (waitingLogo) stage = 'Loading the store logo…';
    setPanelLoading(entry, isLoading ? 'Loading deal details…' : '', stage);
    if (!isLoading && !details.upgradesStarted) {
      details.upgradesStarted = true;
      for (const image of [coverImage, logoImage]) imageUpgrades.get(image)?.();
    }
  }

  function setupErrorMessage(status) {
    if (status === 'missing-helper') {
      return t('widgetMissingHelper', setupErrors.get('missing-helper'));
    }
    return setupErrors.get(status);
  }

  function render(entry, view) {
    const {status, priceOptions = {}, opened, cover, rating} = view;
    const {node, content, item, compact} = entry;
    if (!compact) headingResize.disconnect();
    const setupError = setupErrorMessage(status);
    node.classList.toggle('sdp-error', Boolean(setupError));
    if (setupError || status === 'loading' || status === 'idle') {
      entry.detailStatus = null;
      if (setupError) {
        const message = element('span', 'sdp-setup-error', setupError);
        message.setAttribute('role', 'alert');
        const row = element('div', 'sdp-setup-row');
        row.append(message);
        if (!compact || entry.cart) row.append(settingsButton(status === 'missing-helper' ? 'helper' : 'connection'));
        content.replaceChildren(row);
      } else if (status === 'idle') {
        content.replaceChildren(priceButton(entry));
      } else {
        content.replaceChildren();
      }
      setPanelLoading(entry, status === 'loading' ? 'Loading prices…' : '', 'Requesting prices from GG.deals…');
      return;
    }
    const {showRetailHistory, showKeyshopHistory, showRating = true, showTopOffers, showCheckoutBreakdown} = priceOptions;
    const {game} = view;
    const {best, currency, steam, availableOffers} = selectOffer(entry, view);
    const currentRating = opened?.rating || rating;
    const ggUrl = productOffersUrl(item, opened?.url || game?.url);
    if (compact) {
      const statement = best ? compactPriceLink(best, steam) : element('span', 'sdp-status', messages[status] || messages.empty);
      const link = offerLink('GG.deals', ggUrl);
      entry.detailStatus = {view};
      const saving = steamDifference(best, steam);
      const price = element('span', 'sdp-wishlist-quote');
      price.append(statement);
      if (Number.isFinite(saving)) {
        price.append(savingsLabel(saving, currency, best.approximate));
        if (steam.amount > 0 && !entry.cart) price.append(savingsLabel(saving, currency, best.approximate, 100 * saving / steam.amount));
      }
      if (best?.coupon && !entry.cart) price.append(couponRow(best.coupon, ''));
      if (entry.cart && best) {
        price.prepend(element('span', 'sdp-cart-source', best.name || (best.keyshop ? 'Keyshop' : 'Official store')));
      }
      content.replaceChildren(price, link);
      if (view.priceSummary && availableOffers.some(offer => offer.summary)) content.append(priceButton(entry, t('widgetCheckOffer', 'Check offer')));
      if (!entry.cart) entry.anchor.dispatchEvent(new Event('sdp:wishlist-price-change'));
      updateDetailLoading(entry);
      return;
    }
    const body = element('div', 'sdp-prices');
    const focusedPromoToggle = document.activeElement === content.querySelector('.sdp-promo-toggle');
    const focusedTopToggle = document.activeElement === content.querySelector('.sdp-top-toggle');
    const promos = priceOptions.showSellerPromoCodes === true && best?.coupon ? sellerPromoCodes(entry, view, best) : null;
    if (best) addOffer(body, best, steam, promos, shareableDeal(entry.title || game?.title, best));
    const history = element('div', 'sdp-history-list');
    if (showRetailHistory === true) addHistory(history, t('officialStores', 'Official stores'), game?.prices?.historicalRetail, currency);
    if (showKeyshopHistory === true) addHistory(history, t('keyshops', 'Keyshops'), game?.prices?.historicalKeyshops, currency);

    const controls = element('div', 'sdp-controls');
    controls.append(offerLink('GG.deals', ggUrl));
    const heading = element('div', 'sdp-heading');
    const isBestDeal = !best?.higherThanSteam && !best?.summary;
    const title = best?.higherThanSteam ? t('widgetKeyshopOffer', 'Keyshop offer') :
      best?.summary ? t('widgetLowestOnGG', 'Lowest price on GG.deals') : t('widgetBestDeal', 'Best deal');
    heading.append(element('h2', isBestDeal ? 'sdp-title sdp-title-best' : 'sdp-title', title));
    if (showRating && currentRating) heading.append(ratingStars(currentRating));
    const actions = element('div', 'sdp-actions');
    actions.append(settingsButton(), refreshButton(entry));
    controls.append(actions);
    heading.append(controls);
    if (!best) {
      const message = messages[status === 'ok' ? 'empty' : status] || messages.unavailable;
      body.prepend(element('span', 'sdp-status', message));
    }
    const coverUrl = portraitSource(cover, opened?.cover, view.featuredCover);
    const coverPreview = coverUrl === cover ? view.coverPreview :
      coverUrl === opened?.cover ? opened?.coverPreview : view.featuredCoverPreview;
    const coverImage = coverUrl ? makeImage('sdp-cover', coverUrl, coverPreview, true) : null;
    const layout = element('div', 'sdp-layout');
    if (coverImage) layout.append(coverImage);
    layout.append(body);
    const logoImage = body.querySelector('.sdp-logo');
    entry.detailStatus = {view, coverImage, logoImage};
    const alternatives = showTopOffers === true ? topOffers(entry, view, availableOffers, best, steam) : null;
    content.replaceChildren(heading, layout);
    if (isBestDeal && showRating && currentRating) headingResize.observe(heading);
    for (const image of [coverImage, logoImage]) {
      image?.addEventListener('load', () => updateDetailLoading(entry), {once: true});
      image?.addEventListener('error', () => updateDetailLoading(entry), {once: true});
    }
    if (showCheckoutBreakdown === true && best && !best.summary && !isSteamOffer(best) && best.amount != null) {
      content.append(checkoutBreakdown(best));
    }
    if (history.childElementCount) content.append(history);
    if (alternatives) content.append(alternatives.details);
    if (view.helperUnavailable) {
      content.append(element('p', 'sdp-detail', t('widgetHelperUnavailable', 'Steam Essentials Windows Helper is not running or could not load offer details.')));
    }
    if (focusedTopToggle) alternatives?.toggle.focus({preventScroll: true});
    if (focusedPromoToggle) promos?.toggle.focus({preventScroll: true});
    updateDetailLoading(entry);
  }

  async function loadOpened(entry, view = entry?.view) {
    const region = view?.priceOptions?.region;
    if (!region || setupErrors.has(view.status) || !entry.node.isConnected || view.checkingOpened) return;
    view.checkingOpened = true;
    try {
      const {type: itemType, id} = entry.item;
      const since = view.opened?.updatedAt || 0;
      const opened = await chrome.runtime.sendMessage({type: 'deal-panel:read-opened', itemType, id, region, since,
        productUrl: view.game?.url});
      if (opened && entry.view === view && entry.node.isConnected) {
        view.opened = opened;
        render(entry, view);
      }
    } finally {
      view.checkingOpened = false;
    }
  }

  const helperStageLabels = Object.freeze({
    queued: 'Waiting for the Windows helper…',
    preparing: 'Preparing the background browser…',
    opening: 'Opening the game listing on GG.deals…',
    waiting: 'Waiting for GG.deals to load store offers…',
    expanding: 'Loading additional store offers…',
    reading: 'Reading prices, promo codes and artwork…',
    retrying: 'Reconnecting to GG.deals…',
  });

  async function loadProductPage(entry, view, {offer, needsCover, needsRating, needsLogo, needsCoupon, needsOffers, verifySteamOffers},
    {couponLookup = false, retry = false} = {}) {
    const {type: itemType, id} = entry.item;
    const {region} = view.priceOptions;
    const requestedDeadline = couponLookup || retry ? Date.now() + detailsTimeout : view.detailDeadline;
    const productUrl = view.game?.url;
    const expand = Boolean(needsOffers || verifySteamOffers || couponLookup);
    const trackHelper = !entry.compact && view.priceOptions.useWindowHelper && view.loadingOffers && productUrl;
    setDetailStage(entry, view, trackHelper ? 'Connecting to the Windows helper…' : 'Requesting offer details from GG.deals…');
    let progressTimer;
    let finished = false;
    async function pollProgress() {
      if (finished || entry.view !== view || !entry.node.isConnected) return;
      const stage = await chrome.runtime.sendMessage({type: 'deal-panel:helper-progress', region, productUrl, expand}).catch(() => null);
      if (finished || entry.view !== view || !entry.node.isConnected) return;
      if (Object.hasOwn(helperStageLabels, stage)) setDetailStage(entry, view, helperStageLabels[stage]);
      progressTimer = setTimeout(pollProgress, 300);
    }

    let result;
    try {
      if (trackHelper) progressTimer = setTimeout(pollProgress, 300);
      result = await chrome.runtime.sendMessage({type: 'deal-panel:auto-product-page', itemType, id, region, productUrl,
        amount: offer?.summary ? null : offer?.amount ?? null, keyshop: offer?.keyshop, wantCover: needsCover, wantRating: needsRating,
        wantLogo: needsLogo, wantCoupon: needsCoupon, wantOffers: expand, wantPromoCodes: couponLookup, verifySteamOffers,
        refresh: view.refresh || retry, deadline: requestedDeadline, helperOnly: entry.compact});
    } finally {
      finished = true;
      clearTimeout(progressTimer);
    }
    if (entry.view !== view || !entry.node.isConnected) return;
    if (result?.page) {
      view.helperUnavailable = false;
      applyOfferPage(entry, view, result.page, true);
      return;
    }
    if (result?.helperUnavailable || result?.helperMissing) {
      view.helperUnavailable = true;
      render(entry, view);
      return;
    }
    if (!result?.started) return;
    const deadline = Math.min(result.deadline, requestedDeadline);
    let readySince = null;
    while (entry.view === view && entry.node.isConnected && Date.now() < deadline) {
      const {needed, needsSeller, needsCover, needsOffers} = couponLookup ?
        {needed: promoNeedsMoreOffers(view), needsOffers: true} : pendingDetails(entry, view);
      if (!needed) break;
      const now = Date.now();
      if (needsSeller || needsCover || needsOffers) {
        readySince = null;
      } else {
        readySince ??= now;
        if (now - readySince >= optionalDetailsGrace) break;
      }
      await new Promise(resolve => setTimeout(resolve, Math.max(0, Math.min(750, deadline - now))));
      await loadOpened(entry, view).catch(() => {});
    }
  }

  function pendingDetails(entry, view) {
    const {game, priceOptions, opened, cover, rating} = view;
    const {best, availableOffers} = selectOffer(entry, view);
    const offer = hasGGStoreDetails(best) ? best : null;
    const verifySteamOffers = Boolean(game?.url && !view.steamOffersChecked && !opened?.steamOffersChecked &&
      (priceAmount(game.prices?.currentRetail) !== null ||
        priceOptions.showKeyshops !== false && priceAmount(game.prices?.currentKeyshops) !== null));
    const needsCover = !entry.compact && Boolean(game?.url) && !portraitSource(cover, opened?.cover, view.featuredCover);
    const needsRating = !entry.compact && Boolean(game?.url) && priceOptions.showRating !== false && !opened?.rating && !rating;
    const needsLogo = !entry.compact && Boolean(offer) && !offer.logo;
    const needsCoupon = !entry.compact && Boolean(offer) && !offer.coupon;
    const moreOffers = opened?.moreOffers ?? view.moreOffers;
    const noGGOffers = !view.offers.length && !opened?.offers?.length;
    const needsOffers = !entry.compact && priceOptions.showTopOffers === true && Boolean(game?.url) &&
      (noGGOffers || (moreOffers && rankedOffers(availableOffers, best).length < topOfferLimit));
    return {offer, needsSeller: verifySteamOffers, needsCover, needsRating, needsLogo, needsCoupon, needsOffers, verifySteamOffers,
      needed: verifySteamOffers || needsCover || needsRating || needsLogo || needsCoupon || needsOffers};
  }

  function needsLateDetails(entry, view) {
    if (entry.compact || !view.game?.url) return false;
    const {needsSeller, needsCover} = pendingDetails(entry, view);
    return needsSeller || needsCover;
  }

  function applyOfferPage(entry, view, page, preferPage = false) {
    const currency = view.game?.prices?.currency || view.priceOptions.currency;
    if (!/^[A-Z]{3}$/.test(currency)) return;
    const {offers, cover, coverPreview, rating, moreOffers, steamOffersChecked, offersListed} = readOfferPage(page, currency);
    if (offersListed || offers.length) {
      view.offers = offers;
      view.offersListed = offersListed;
      view.moreOffers = moreOffers;
      view.steamOffersChecked = steamOffersChecked;
      if (preferPage) view.opened = null;
    }
    if (cover) {
      view.cover = cover;
      view.coverPreview = coverPreview;
    }
    if (view.priceOptions.showRating !== false && rating) view.rating = rating;
    render(entry, view);
  }

  async function loadOffers(entry, view, retry = false) {
    const {game, priceOptions} = view;
    const {region} = priceOptions;
    if (!region) return;
    await loadOpened(entry, view).catch(() => {});
    if (entry.view !== view || !entry.node.isConnected || (retry && !needsLateDetails(entry, view))) return;
    const {type: itemType, id} = entry.item;
    const productUrl = game?.url;
    const helperFirst = !entry.compact && priceOptions.useWindowHelper && Boolean(productUrl);
    if (helperFirst) {
      const needs = pendingDetails(entry, view);
      if (needs.needed || view.refresh) await loadProductPage(entry, view, needs, {retry}).catch(() => {});
      if (entry.view !== view || !entry.node.isConnected) return;
      const remaining = pendingDetails(entry, view);
      if (!remaining.needed || (!view.helperUnavailable && !remaining.needsCover && !remaining.needsOffers &&
          (view.offers.length || view.opened?.offers?.length))) return;
    }
    if (game?.url && /^[A-Z]{3}$/.test(game.prices?.currency) && (view.refresh || pendingDetails(entry, view).needed)) {
      setDetailStage(entry, view, 'Checking the listing on GG.deals…');
      const page = await chrome.runtime.sendMessage({type: 'deal-panel:offer-page', itemType, id, region, productUrl}).catch(() => null);
      if (entry.view !== view || !entry.node.isConnected) return;
      if (page?.unavailable) view.detailsBlocked = true;
      if (page?.html) {
        view.detailsBlocked = false;
        applyOfferPage(entry, view, page);
      }
    }
    const requirements = pendingDetails(entry, view);
    if (entry.compact && requirements.verifySteamOffers && priceOptions.useWindowHelper) {
      await loadProductPage(entry, view, requirements);
      return;
    }
    const fallbackCover = requirements.needsCover &&
      chrome.runtime.sendMessage({type: 'deal-panel:featured-cover', itemType, id, region, productUrl}).then(featured => {
        const portrait = portraitSource(featured?.cover);
        if (!portrait || entry.view !== view || !entry.node.isConnected || portraitSource(view.cover, view.opened?.cover)) return;
        view.featuredCover = portrait;
        view.featuredCoverPreview = featured.coverPreview;
        render(entry, view);
      }).catch(() => {});
    const automatic = !helperFirst && !entry.compact && productUrl && requirements.needed &&
      loadProductPage(entry, view, requirements, {retry});
    await Promise.allSettled([automatic]);
    if (fallbackCover && !portraitSource(view.cover, view.opened?.cover, view.featuredCover)) {
      setDetailStage(entry, view, 'Looking for the game poster…');
      await fallbackCover;
    }
  }

  function placePanel(anchor, item, compact, title, cart = null) {
    const existing = entries.get(anchor);
    const mount = cart ? anchor.querySelector('.T7ZPZdCVy-E-') || anchor : compact ? anchor.querySelector('._5obTMJByPr0-, .purchase_area') ||
      anchor.querySelector('.S5hFnwUsp6o-, .mid_container, .PE-3oq-yIvg- .P-zVPa2bdmQ-') || anchor : null;
    if (existing?.node.isConnected && existing.item.id === item.id && existing.item.type === item.type) {
      if (mount && existing.node.parentElement !== mount) {
        if (cart) mount.append(existing.node);
        else mount.prepend(existing.node);
      }
      if (cart && (existing.cart?.steamAmount !== cart.steamAmount || existing.cart?.steamCurrency !== cart.steamCurrency ||
          existing.cart?.quantity !== cart.quantity || existing.cart?.fallbackApp !== cart.fallbackApp)) {
        existing.cart = cart;
        if (existing.view) render(existing, existing.view);
      }
      return existing;
    }
    existing?.node.remove();
    existing?.regionalButton?.remove();
    existing?.previewButton?.remove();
    existing?.previewHost?.classList.remove('sdp-preview-added-host');
    existing?.previewActions?.remove();
    const node = element(compact ? 'div' : 'section', `${panelClass} ${compact ? 'sdp-compact' : 'sdp-card'}`);
    const indicator = element('span', 'sdp-detail-loading');
    indicator.setAttribute('role', 'status');
    indicator.setAttribute('aria-atomic', 'true');
    const content = element('div', 'sdp-panel-content');
    node.append(indicator, content);
    const entry = {node, content, indicator, item, compact, anchor, nextCheck: 0, title, cart};
    if (cart) {
      node.classList.add('sdp-cart-quote');
      mount.append(node);
    } else if (compact) {
      node.classList.add('sdp-wishlist-comparison');
      mount.prepend(node);
    } else anchor.before(node);
    if (cart) {
      entry.view = {status: 'idle'};
      entry.requested = true;
      render(entry, entry.view);
    } else if (compact) {
      renderWishlistCheck(entry);
    } else {
      render(entry, {status: 'loading'});
    }
    entries.set(anchor, entry);
    return entry;
  }

  function wishlistEntries() {
    const result = [];
    for (const row of document.querySelectorAll(rowSelector)) {
      const {top, bottom, height} = row.getBoundingClientRect();
      if (!height || bottom < -500 || top > innerHeight + 500) continue;
      const links = [...row.querySelectorAll('a[href*="/app/"]')].filter(link => productFromHref(link.href));
      for (const link of links) {
        const item = productFromHref(link.href);
        if (!item || link.closest(rowSelector) !== row) continue;
        const titleLink = links.find(candidate => candidate.closest(rowSelector) === row && candidate.textContent.trim());
        const title = titleLink?.textContent.trim() || link.querySelector('img')?.alt;
        const cover = links.find(candidate => candidate.closest(rowSelector) === row &&
          productFromHref(candidate.href)?.id === item.id && candidate.querySelector('img'));
        const entry = placePanel(row, item, true, title);
        mountWishlistPreview(entry, cover, async () => {
          const steam = wishlistRegionalPurchase(row, item, title);
          let view = entry.view?.status === 'ok' ? entry.view : wishlistChecks.get(item.id);
          if (!view) {
            const reply = await chrome.runtime.sendMessage({type: 'deal-panel:prices', itemType: 'app', ids: [item.id]});
            view = {game: reply?.data?.[item.id], priceOptions: reply?.priceOptions || {}};
          }
          if (!view.steamOffersChecked && !view.opened?.steamOffersChecked && !view.offers?.length) {
            const checked = await loadVerifiedSteamOffers(item, view.game, view.priceOptions);
            if (checked) view = {...view, offers: checked.offers, offersListed: checked.offersListed};
          }
          const {best, steam: comparedSteam} = selectOffer(entry, {...view, steamAmount: steam && steam.cents / 100, steamCurrency: steam?.currency});
          if (!best) return null;
          return {link: compactPriceLink(best, comparedSteam), seller: best.name || (best.keyshop ? 'Keyshop' : 'Official store')};
        });
        mountWishlistRegionalPrices(entry, schedule);
        result.push(entry);
        break;
      }
    }
    if (result.length) mountWishlistSort(result[0].anchor);
    return result;
  }

  function cartEntries() {
    const result = [];
    for (const row of document.querySelectorAll('.bKkQiLkI-vk-, .cart_item')) {
      let purchase;
      const read = event => {
        try { purchase = JSON.parse(event.detail); } catch { /* Ignore malformed page data. */ }
      };
      row.addEventListener('sdp:cart-line', read, {once: true});
      row.dispatchEvent(new Event('sdp:read-cart-line', {bubbles: true}));
      row.removeEventListener('sdp:cart-line', read);
      const link = row.querySelector('a[href*="/app/"], a[href*="/sub/"], a[href*="/bundle/"]');
      const linkedItem = link && productFromHref(link.href);
      const item = purchase && ['sub', 'bundle'].includes(purchase.type) && /^[1-9]\d{0,9}$/.test(purchase.id) ?
        {type: purchase.type, id: purchase.id} : row.matches('.cart_item') ? linkedItem : null;
      if (!item) continue;
      const price = row.querySelector('.\\-nS4ZC0Bruo-, .discount_final_price, .price');
      const currency = steamCartCurrencies[purchase?.currencyCode] ||
        document.querySelector('meta[itemprop="priceCurrency"]')?.content || steamPriceMarket(steamPageCountry())?.currency;
      const text = price?.textContent.trim();
      const quantity = Number.isSafeInteger(purchase?.quantity) && purchase.quantity > 0 ? purchase.quantity : 1;
      const amount = quantity !== 1 ? null :
        text && text === purchase?.formatted && /^\d+$/.test(purchase.cents) ? Number(purchase.cents) / 100 : priceTextAmount(text, currency);
      result.push(placePanel(row, item, true, '', {
        steamAmount: amount, steamCurrency: currency, quantity,
        fallbackApp: item.type === 'sub' && /^[1-9]\d{0,9}$/.test(purchase?.appid) ? purchase.appid : null,
      }));
    }
    return result;
  }

  function findCartTotalRow() {
    const native = document.querySelector('.fWNjRJXvRgI-, #cart_estimated_total');
    if (native?.getClientRects().length) return native.parentElement;
    // The desktop and signed-in cart can render a different checkout summary.
    const labels = /^(?:estimated total|szacowana suma|szacunkowa suma|szacunkowy koszt całkowity|примерная сумма|ориентировочная сумма)[:：]?$/iu;
    for (const label of document.querySelectorAll('div, span, dt, th')) {
      if (label.childElementCount || !labels.test(label.textContent.trim()) || !label.getClientRects().length) continue;
      let row = label.parentElement;
      while (row && row.childElementCount === 1) row = row.parentElement;
      if (row && /\d/.test(row.textContent) && !row.querySelector('button, a, .sdp-cart-quote')) return row;
    }
    return null;
  }

  function updateCartKeyTotal(entries) {
    const existing = document.querySelector('.sdp-cart-total');
    if (!entries.length) {
      existing?.remove();
      return;
    }
    const result = existing || element('div', 'sdp-cart-total');
    const nativeRow = findCartTotalRow();
    const anchor = nativeRow || entries.at(-1).anchor;
    if (result.previousElementSibling !== anchor) anchor.after(result);
    result.classList.toggle('sdp-cart-total-fallback', !nativeRow);
    const currency = entries.find(entry => entry.cart.steamCurrency)?.cart.steamCurrency ||
      entries.find(entry => entry.view?.priceOptions?.currency)?.view.priceOptions.currency;
    let cents = 0;
    let count = 0;
    let disabled = false;
    for (const entry of entries) {
      const {view} = entry;
      if (!view) continue;
      disabled ||= view.priceOptions?.showKeyshops === false;
      const {availableOffers} = selectOffer(entry, view);
      const key = cheapestOffer(availableOffers.filter(offer => offer.keyshop && offer.currency === currency &&
        Number.isFinite(offer.amount)), view.priceOptions?.showKeyshops !== false);
      if (key) {
        cents += Math.round(key.amount * 100) * entry.cart.quantity;
        count++;
      }
    }
    const total = [...document.querySelectorAll('.bKkQiLkI-vk-, .cart_item')].length;
    const loading = entries.some(entry => entry.requested || entry.view?.status === 'loading' || entry.view?.loadingOffers);
    const price = count ? money(cents / 100, currency, true) : '—';
    const label = disabled ? t('widgetKeyshopsDisabled', 'Keyshop prices disabled') :
      count === total ? t('widgetEstKeyTotal', 'Estimated key total') :
      count ? t('widgetEstKeysPartial', `Est. keys (${count}/${total})`, {count, total}) :
      loading ? t('widgetCheckingKeyPrices', 'Checking key prices…') :
      t('widgetKeyTotalUnavailable', 'Key total unavailable');
    const signature = `${label}:${price}`;
    if (result.dataset.value !== signature) {
      result.dataset.value = signature;
      result.replaceChildren(element('span', '', label), element('strong', '', price));
      result.title = 'Based on available offers. Checkout fees may vary.';
    }
  }

  function localizeWishlistSort() {
    if (!wishlistSort?.node.isConnected) return;
    const {caption, select, loadAll, settingsBtn} = wishlistSort;
    if (caption) caption.nodeValue = t('widgetSortCheckedPrices', 'Sort checked prices');
    const labels = {
      original: t('widgetSteamOrder', 'Steam order'),
      saving: t('widgetBiggestSavings', 'Biggest savings vs Steam'),
      savingPercent: t('widgetBiggestPctSaving', 'Biggest % saving vs Steam'),
      lowestPrice: t('widgetLowestPrice', 'Lowest price first'),
      highestPrice: t('widgetHighestPrice', 'Highest price first'),
    };
    for (const option of select.options) {
      if (labels[option.value]) option.textContent = labels[option.value];
    }
    loadAll.textContent = t('widgetLoadAllPrices', 'Load all prices');
    if (settingsBtn) settingsBtn.textContent = t('widgetSettings', 'Settings');
  }

  function mountWishlistSort(row) {
    if (wishlistSort?.node.isConnected) return;
    const node = element('section', 'sdp-panel sdp-wishlist-sort');
    const label = element('label');
    const caption = document.createTextNode(t('widgetSortCheckedPrices', 'Sort checked prices'));
    const select = element('select');
    for (const [name, value] of [
      [t('widgetSteamOrder', 'Steam order'), 'original'],
      [t('widgetBiggestSavings', 'Biggest savings vs Steam'), 'saving'],
      [t('widgetBiggestPctSaving', 'Biggest % saving vs Steam'), 'savingPercent'],
      [t('widgetLowestPrice', 'Lowest price first'), 'lowestPrice'],
      [t('widgetHighestPrice', 'Highest price first'), 'highestPrice'],
    ]) {
      select.add(new Option(name, value));
    }
    label.append(caption, select);
    const loadAll = element('button', 'sdp-settings', t('widgetLoadAllPrices', 'Load all prices'));
    loadAll.type = 'button';
    const progress = element('span', 'sdp-wishlist-progress');
    progress.setAttribute('role', 'status');
    const actions = element('div', 'sdp-wishlist-actions');
    actions.append(progress, loadAll);
    const controls = element('div', 'sdp-wishlist-controls');
    const sortControls = element('div', 'sdp-wishlist-sort-controls');
    const settingsBtn = settingsButton();
    sortControls.append(settingsBtn, label);
    controls.append(sortControls, actions);
    node.append(controls);
    let list = row.closest('[data-virtuoso-scroller], [data-viewport-type]') || row.parentElement;
    if (list === row.parentElement && list.style.position === 'absolute') list = list.parentElement;
    (list === document.body ? row : list).before(node);
    wishlistSort = {node, caption, select, loadAll, progress, settingsBtn};
    select.addEventListener('change', updateWishlistRanks);
    loadAll.addEventListener('click', loadAllWishlistPrices);
    updateWishlistRanks();
  }

  function syncWishlistRoulette() {
    const enabled = location.pathname.startsWith('/wishlist/') &&
      document.documentElement.getAttribute('data-sdp-wishlist-roulette') === 'on';
    if (!enabled) {
      wishlistWheel?.dispose();
      wishlistWheel = undefined;
      return;
    }
    if (typeof globalThis.mountDealPanelRoulette !== 'function') return;
    wishlistWheel ??= globalThis.mountDealPanelRoulette(document, {
      title: 'Wishlist roulette', wishlist: true,
      playSound: () => document.documentElement.getAttribute('data-sdp-roulette-sound') !== 'off',
      loadTick: () => chrome.runtime.sendMessage({type: 'deal-panel:roulette-tick'}),
      readFacts: ids => chrome.runtime.sendMessage({type: 'deal-panel:roulette-facts', ids}),
      async games(isCurrent) {
        const {ids, complete} = await allWishlistIds();
        const country = steamPageCountry();
        const currency = steamPriceMarket(country)?.currency || '';
        const facts = await globalThis.loadDealPanelRouletteFacts(ids.map(Number), batch =>
          chrome.runtime.sendMessage({type: 'deal-panel:roulette-facts', ids: batch, country: currency ? country : ''}), isCurrent);
        const games = ids.map(id => facts.get(Number(id))).filter(item => item?.isGame);
        const warning = !complete ? 'The full Steam wishlist is unavailable.'
          : facts.size < ids.length ? 'Some wishlist entries have no Steam data.' : '';
        return {games, facts, warning, currency};
      },
      navigate: game => location.assign('https://store.steampowered.com/app/' + game.id + '/'),
    });
  }

  function wishlistSource() {
    readWishlistStoreData();
    const queries = wishlistSSRQueries.filter(query => query.queryKey?.[0] === 'WishlistSortedFiltered');
    const data = queries[0]?.state?.data;
    const steamId = wishlistPageData?.steamId || queries[0]?.queryKey?.[1] || data?.steamid ||
      location.pathname.match(/^\/wishlist\/profiles\/(\d{17})(?:\/|$)/)?.[1];
    const unfiltered = wishlistSSRQueries.find(({queryKey, state}) =>
      queryKey?.[1] === steamId && Array.isArray(state?.data?.items) &&
      (queryKey[0] === 'wishlist' || queryKey[0] === 'WishlistSortedFiltered' &&
        queryKey[2] === 0 && Object.keys(queryKey[3] || {}).length === 0));
    const items = unfiltered?.state.data.items || queries.flatMap(query => query.state?.data?.items || []);
    const ids = [...new Set(items.map(item => String(item.appid)).filter(id => /^[1-9]\d{0,9}$/.test(id)))];
    return {steamId, ids, complete: Boolean(unfiltered)};
  }

  function wishlistPriceEntries() {
    return [...document.querySelectorAll(rowSelector)].map(row => entries.get(row)).filter(entry => entry?.node.isConnected);
  }

  function renderWishlistCheck(entry) {
    const saved = wishlistChecks.get(entry.item.id);
    const view = wishlistBatch?.pending.has(entry.item.id) ? {status: 'loading'} : saved || {status: 'idle'};
    entry.view = view;
    render(entry, view);
  }

  function updateWishlistRanks() {
    if (!wishlistSort) return;
    const {select} = wishlistSort;
    const mode = select.value;
    select.disabled = wishlistResults.size === 0;
    if (mode === 'original' && !wishlistSort.orderApplied) return;
    const {steamId} = wishlistSource();
    const descending = ['saving', 'savingPercent', 'highestPrice'].includes(mode);
    const ranked = mode === 'original' ? [] : [...wishlistResults].filter(([, deal]) => Number.isFinite(deal[mode]))
      .sort(([, a], [, b]) => descending ? b[mode] - a[mode] : a[mode] - b[mode]);
    const detail = JSON.stringify({steamId, ids: ranked.map(([id]) => id)});
    const applied = !document.dispatchEvent(new CustomEvent('sdp:update-wishlist-order', {detail, cancelable: true}));
    wishlistSort.orderApplied = applied && mode !== 'original';
    if (applied && mode !== 'original') document.documentElement.dataset.sdpWishlistSort = mode;
    else delete document.documentElement.dataset.sdpWishlistSort;
    if (!applied) {
      select.value = 'original';
      wishlistSort.progress.textContent = 'Steam’s wishlist sort is not ready. Try again after it finishes loading.';
    }
  }

  document.addEventListener('sdp:native-wishlist-sort', () => {
    if (!wishlistSort) return;
    wishlistSort.select.value = 'original';
    wishlistSort.orderApplied = false;
    delete document.documentElement.dataset.sdpWishlistSort;
  });

  function saveWishlistResult(entry, view) {
    wishlistChecks.set(entry.item.id, view);
    const result = selectOffer(entry, view);
    const {best, steam, currency} = result;
    if (best?.amount == null || !currency) {
      wishlistResults.delete(entry.item.id);
      return result;
    }
    const saving = steamDifference(best, steam);
    wishlistResults.set(entry.item.id, {
      saving, savingPercent: Number.isFinite(saving) && steam.amount > 0 ? saving / steam.amount : null,
      lowestPrice: best.amount, highestPrice: best.amount,
    });
    return result;
  }

  async function allWishlistIds() {
    readWishlistStoreData();
    const native = readLiveWishlist();
    const {steamId, ids, complete} = wishlistSource();
    const fullIds = native?.full ? native.ids : complete ? ids : null;
    const publicIds = !fullIds && steamId ?
      await chrome.runtime.sendMessage({type: 'deal-panel:wishlist-ids', steamId}).catch(() => null) : null;
    const mounted = wishlistPriceEntries().map(entry => entry.item.id);
    const candidates = [...(fullIds || publicIds || native?.ids || ids), ...mounted];
    return {ids: [...new Set(candidates.filter(id => typeof id === 'string' && /^[1-9]\d{0,9}$/.test(id)))],
       complete: Boolean(fullIds || publicIds)};
  }

  function wishlistProgress(batch, label = '') {
    const {progress, loadAll} = wishlistSort;
    const spinner = element('span', 'sdp-loading-heading');
    spinner.setAttribute('aria-hidden', 'true');
    const count = batch.total ? `${batch.done} / ${batch.total}` : '';
    progress.replaceChildren(spinner, element('span', '', [count, label].filter(Boolean).join(' · ')));
    loadAll.disabled = true;
  }

  async function completeWishlistSteamPrices(batch, ids, country, currency) {
    const missing = ids.filter(id => !batch.steamAmounts.has(id));
    let available = true;
    for (let start = 0; start < missing.length && !batch.stopSteam; start += wishlistPriceBatchSize * 2) {
      const groups = [start, start + wishlistPriceBatchSize].filter(offset => offset < missing.length)
        .map(offset => missing.slice(offset, offset + wishlistPriceBatchSize));
      const replies = await Promise.all(groups.map(ids =>
        chrome.runtime.sendMessage({type: 'deal-panel:wishlist-steam-prices', ids, country}).catch(() => null)));
      const valid = replies.filter(reply => reply?.steamCurrency === currency);
      available &&= valid.length === replies.length;
      if (!valid.length) break;
      const mounted = new Map(wishlistPriceEntries().map(entry => [entry.item.id, entry]));
      let updated = false;
      for (const [id, amount] of valid.flatMap(reply => Object.entries(reply.steamAmounts))) {
        batch.steamAmounts.set(id, amount);
        const view = wishlistChecks.get(id);
        if (batch.pending.has(id) || view?.priceOptions?.currency !== currency) continue;
        view.steamAmount = amount;
        view.steamCurrency = currency;
        const entry = mounted.get(id);
        const current = entry?.view;
        if (current && current !== view && current.priceOptions?.currency === currency) {
          current.steamAmount = amount;
          current.steamCurrency = currency;
        }
        saveWishlistResult(entry || {item: {type: 'app', id}, compact: true}, view);
        if (current?.priceOptions?.currency === currency) render(entry, current);
        updated = true;
      }
      if (updated) updateWishlistRanks();
    }
    return available;
  }

  async function loadAllWishlistPrices() {
    if (wishlistBatch) return;
    const batch = {pending: new Set(), steamAmounts: new Map(), done: 0, total: 0, priced: 0};
    wishlistBatch = batch;
    wishlistProgress(batch, 'Reading wishlist…');
    let completion;
    let steamRequest;
    let checkingSteam = false;
    try {
      const {ids, complete} = await allWishlistIds();
      batch.total = ids.length;
      batch.pending = new Set(ids);
      for (const entry of wishlistPriceEntries()) if (batch.pending.has(entry.item.id)) renderWishlistCheck(entry);
      wishlistProgress(batch);
      const country = steamPageCountry();
      const steamCurrency = steamPriceMarket(country)?.currency;
      if (steamCurrency) {
        for (const id of ids) {
          const cents = wishlistPurchases.get(id)?.final_price_in_cents;
          if (/^\d+$/.test(cents) && Number.isSafeInteger(Number(cents))) batch.steamAmounts.set(id, Number(cents) / 100);
        }
      }
      for (let start = 0; start < ids.length;) {
        const group = ids.slice(start, start + wishlistPriceBatchSize).filter(id => batch.pending.has(id));
        const reply = await chrome.runtime.sendMessage({
          type: 'deal-panel:prices', itemType: 'app', ids: group,
        }).catch(() => null);
        const rateLimited = reply?.status === 'rate' && Number.isFinite(reply.retryAt);
        if (reply?.status !== 'ok' && !rateLimited) {
          completion = setupErrorMessage(reply?.status) || messages[reply?.status] || messages.unavailable;
          break;
        }
        const {data = {}, priceOptions = {}} = reply;
        if (!steamRequest && steamCurrency && steamCurrency === priceOptions.currency && batch.steamAmounts.size < ids.length) {
          checkingSteam = true;
          steamRequest = completeWishlistSteamPrices(batch, ids, country, steamCurrency).catch(() => false)
            .finally(() => { checkingSteam = false; });
        }
        const mounted = new Map(wishlistPriceEntries().map(entry => [entry.item.id, entry]));
        for (const id of group) {
          if (rateLimited && !Object.hasOwn(data, id)) continue;
          const game = data[id];
          const view = {status: game ? 'ok' : 'empty', game, priceOptions, offers: [], priceSummary: true,
            steamAmount: batch.steamAmounts.get(id), steamCurrency};
          batch.pending.delete(id);
          const entry = mounted.get(id);
          const {availableOffers} = saveWishlistResult(entry || {item: {type: 'app', id}, compact: true}, view);
          if (entry) renderWishlistCheck(entry);
          if (availableOffers.some(offer => offer.keyshop)) batch.priced++;
          batch.done++;
        }
        updateWishlistRanks();
        if (rateLimited && group.some(id => batch.pending.has(id))) {
          wishlistProgress(batch, 'Waiting for GG.deals rate limit…');
          await new Promise(resolve => setTimeout(resolve, Math.max(1000, reply.retryAt - Date.now() + 300)));
          continue;
        }
        start += wishlistPriceBatchSize;
        wishlistProgress(batch);
      }
      batch.stopSteam = Boolean(completion);
      if (!completion && checkingSteam) wishlistProgress(batch, 'Comparing with Steam…');
      const steamAvailable = await steamRequest;
      completion ||= batch.total ? [`${batch.priced} with keyshop prices`, !complete && 'Full wishlist unavailable',
        steamAvailable === false && 'Some Steam prices unavailable'].filter(Boolean).join(' · ') : 'No wishlist games found';
    } catch {
      batch.stopSteam = true;
      await steamRequest;
      completion = 'Could not load the wishlist.';
    } finally {
      wishlistBatch = null;
      for (const entry of wishlistPriceEntries()) if (batch.pending.has(entry.item.id)) renderWishlistCheck(entry);
      wishlistSort.loadAll.disabled = false;
      wishlistSort.progress.textContent = batch.total ? `${batch.done} / ${batch.total} checked · ${completion}` : completion;
      updateWishlistRanks();
    }
  }

  async function scan() {
    scheduled = 0;
    if (loading || document.hidden) return;
    if (wishlistWheel || location.pathname.startsWith('/wishlist/')) syncWishlistRoulette();
    const product = productFromHref(location.href);
    let mounted = [];
    if (product) {
      mountRegionalPrices();
      if (document.documentElement.dataset.sdpDealCard === 'on') {
        const anchor = document.querySelector('#game_area_purchase, .game_area_purchase, #game_area_purchase_section, #game_area_description');
        const title = document.querySelector('#appHubAppName, h1')?.textContent.trim();
        if (anchor) {
          openProduct = placePanel(anchor, product, false, title);
          mounted = [openProduct];
        }
      } else if (openProduct) {
        openProduct.node.remove();
        openProduct = null;
      }
    } else if (location.pathname.startsWith('/wishlist/')) {
      mounted = wishlistEntries();
    } else if (/^\/cart\/?$/.test(location.pathname)) {
      if (document.documentElement.dataset.sdpCartPrices === 'on') {
        mounted = cartEntries();
        updateCartKeyTotal(mounted);
      } else {
        document.querySelectorAll('.sdp-cart-quote').forEach(node => node.remove());
        updateCartKeyTotal([]);
      }
    }
    const pending = mounted.filter(entry => entry.nextCheck <= Date.now() &&
      (!entry.compact || entry.requested && !wishlistBatch?.pending.has(entry.item.id)));
    const due = pending.filter(entry => entry.item.type === pending[0].item.type);
    if (!due.length) return;

    const ids = [...new Set(due.map(entry => entry.item.id))].slice(0, 48);
    const refreshIds = due.filter(entry => entry.refresh && ids.includes(entry.item.id)).map(entry => entry.item.id);
    loading = true;
    try {
      for (const entry of due) {
        if (!ids.includes(entry.item.id)) continue;
        entry.requested = false;
        entry.refresh = false;
        entry.view = {status: 'loading'};
        render(entry, entry.view);
      }
      const reply = await chrome.runtime.sendMessage({
        type: 'deal-panel:prices', itemType: due[0].item.type, ids, refreshIds
      }).catch(() => null);

      for (const entry of due) {
        if (!ids.includes(entry.item.id) || (!entry.compact && !entry.node.isConnected)) continue;
        let game = reply?.data?.[entry.item.id];
        let priceOptions = reply?.priceOptions || {};
        let status = game ? 'ok' : reply?.status || 'unavailable';
        if (!game && status === 'ok' && entry.cart?.fallbackApp) {
          const fallback = await chrome.runtime.sendMessage({type: 'deal-panel:prices', itemType: 'app',
            ids: [entry.cart.fallbackApp]}).catch(() => null);
          if (!entry.node.isConnected) continue;
          game = fallback?.data?.[entry.cart.fallbackApp];
          if (game) priceOptions = fallback.priceOptions || priceOptions;
        }
        const now = Date.now();
        const delay = status === 'ok' ? 15 * 60_000 : 60_000;
        entry.nextCheck = Math.max(now + delay, status === 'rate' ? reply.retryAt || 0 : 0);
        const refresh = refreshIds.includes(entry.item.id);
        const view = {status, game, priceOptions, offers: [], loadingOffers: Boolean(priceOptions.region),
          detailDeadline: now + detailsTimeout, refresh};
        const checked = entry.compact && !entry.cart ? wishlistChecks.get(entry.item.id) : null;
        if (checked && checked.steamCurrency === priceOptions.currency) {
          view.steamCurrency = checked.steamCurrency;
          view.steamAmount = checked.steamAmount;
        }
        if (entry.compact && wishlistBatch?.pending.has(entry.item.id)) continue;
        if (entry.compact && !entry.node.isConnected) {
          view.loadingOffers = false;
          if (!entry.cart) {
            saveWishlistResult(entry, view);
            updateWishlistRanks();
          }
          continue;
        }
        entry.view = view;
        render(entry, view);
        if (setupErrors.has(status)) continue;
        const detailTimer = setTimeout(() => {
          if (entry.view === view) updateDetailLoading(entry);
        }, detailsTimeout);
        loadOffers(entry, view).catch(() => {}).finally(() => {
          view.loadingOffers = false;
          if (entry.view !== view) return;
          if (entry.compact && !entry.cart && !wishlistBatch?.pending.has(entry.item.id)) {
            saveWishlistResult(entry, view);
            updateWishlistRanks();
          }
          if (!entry.node.isConnected) return;
          updateDetailLoading(entry);
          if (entry.cart) schedule();
          if (!view.detailsBlocked && needsLateDetails(entry, view)) view.detailRetryAt = Date.now() + lateDetailsDelay;
          if (view.detailsRevealed) clearTimeout(detailTimer);
        });
      }
    } finally {
      loading = false;
      schedule();
    }
  }

  function schedule() {
    if (!scheduled && !loading) scheduled = setTimeout(scan, 130);
  }

  async function checkOpenProduct() {
    const entry = openProduct;
    const view = entry?.view;
    if (document.hidden || !entry?.node.isConnected || !view) return;
    await loadOpened(entry, view).catch(() => {});
    if (entry.view !== view || !view.detailRetryAt || view.detailRetryAt > Date.now()) return;
    view.detailRetryAt = 0;
    if (needsLateDetails(entry, view)) await loadOffers(entry, view, true).catch(() => {});
  }

  const observer = new MutationObserver(schedule);
  observer.observe(document.body, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href']});
  new MutationObserver(schedule).observe(document.documentElement, {
    attributes: true, attributeFilter: ['data-sdp-deal-card', 'data-sdp-cart-prices'],
  });
  window.addEventListener('scroll', schedule, {passive: true, capture: true});
  window.addEventListener('resize', schedule, {passive: true});
  document.addEventListener('visibilitychange', schedule);
  window.addEventListener('focus', checkOpenProduct);
  if (location.pathname.startsWith('/wishlist/')) {
    observeWishlistPreviewSetting(schedule);
    syncWishlistRoulette();
    new MutationObserver(syncWishlistRoulette).observe(document.documentElement, {
      attributes: true, attributeFilter: ['data-sdp-wishlist-roulette'],
    });
  }
  document.addEventListener('sdp:ui-lang-change', () => {
    if (openProduct?.view && openProduct.node.isConnected) render(openProduct, openProduct.view);
    localizeWishlistSort();
    for (const entry of wishlistPriceEntries()) if (entry.view) render(entry, entry.view);
    if (/^\/cart\/?$/.test(location.pathname)) schedule();
  });
  setInterval(checkOpenProduct, 4000);
  setInterval(schedule, 30_000);
  schedule();
})();
