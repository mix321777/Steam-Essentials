'use strict';

const regionalDisplayNamesCache = new Map();
const regionalFormatters = new Map();

function rpt(key, fallback, vars) {
  return typeof sdpT === 'function' ? sdpT(key, undefined, vars) : fallback;
}

function regionalCountryName(code) {
  const locale = typeof resolveUiLanguage === 'function' ? resolveUiLanguage() : 'en';
  if (!regionalDisplayNamesCache.has(locale)) {
    try {
      regionalDisplayNamesCache.set(locale, new Intl.DisplayNames([locale], {type: 'region'}));
    } catch {
      regionalDisplayNamesCache.set(locale, new Intl.DisplayNames(['en'], {type: 'region'}));
    }
  }
  return regionalDisplayNamesCache.get(locale).of(code);
}
let regionalPanel;
let activeRegionalButton;
let regionalRenderId = 0;
let regionalPricesEnabled;
let regionalSettingsRequest;
let wishlistSSRNode;
let wishlistCountry;
let wishlistSSRQueries = [];
let wishlistPageData;
let lastWishlistQuery = 0;
const wishlistPurchases = new Map();

function readLiveWishlist() {
  const receive = event => {
    try {
      const data = JSON.parse(event.detail);
      if (!/^\d{17}$/.test(data?.steamId) || !Array.isArray(data.ids)) return;
      wishlistPageData = data;
      if (/^[A-Z]{2}$/.test(data.country)) wishlistCountry = data.country;
      for (const [id, purchase] of data.purchases || []) wishlistPurchases.set(id, purchase);
    } catch { /* Steam may still be mounting the wishlist. */ }
  };
  document.addEventListener('sdp:wishlist-data', receive, {once: true});
  document.dispatchEvent(new CustomEvent('sdp:read-wishlist'));
  document.removeEventListener('sdp:wishlist-data', receive);
  return wishlistPageData;
}

function readWishlistStoreData() {
  const node = document.getElementById('valve-ssr-data');
  if (!node || node === wishlistSSRNode) {
    if (!wishlistCountry && location.pathname.startsWith('/wishlist/') && Date.now() - lastWishlistQuery > 750) {
      lastWishlistQuery = Date.now();
      readLiveWishlist();
    }
    return;
  }
  wishlistSSRNode = node;
  wishlistCountry = '';
  wishlistSSRQueries = [];
  wishlistPurchases.clear();
  try {
    const data = JSON.parse(node.textContent);
    wishlistCountry = data.Config?.COUNTRY;
    const serialized = data.renderContext?.queryData;
    const queryData = typeof serialized === 'string' ? JSON.parse(serialized) : serialized;
    if (Array.isArray(queryData?.queries)) wishlistSSRQueries = queryData.queries;
    for (const query of wishlistSSRQueries) {
      const item = query.state?.data;
      if (item?.appid && item.best_purchase_option) wishlistPurchases.set(String(item.appid), item.best_purchase_option);
    }
  } catch { /* Use the visible price and look up the edition on demand. */ }
}

function wishlistSteamPrice(row) {
  return row.querySelector('.discount_final_price, .game_purchase_price, [class*="FinalPrice"], [class*="PriceFinal"], .\\-HQzBzl6lqI-');
}

function regionalElement(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function regionalAmount(amount, currency) {
  if (!regionalFormatters.has(currency)) {
    regionalFormatters.set(currency, new Intl.NumberFormat('en', {style: 'currency', currency, currencyDisplay: 'code'}));
  }
  const parts = regionalFormatters.get(currency).formatToParts(amount);
  return parts.filter(part => part.type !== 'currency' && part.type !== 'literal').map(part => part.value).join('');
}

function regionalMoney(amount, currency) {
  return regionalAmount(amount, currency) + ' ' + currency;
}

function steamPageCountry() {
  readWishlistStoreData();
  try {
    const {COUNTRY} = JSON.parse(document.querySelector('#application_config')?.dataset.config || '{}');
    const country = COUNTRY || wishlistCountry;
    return typeof country === 'string' && /^[A-Z]{2}$/.test(country) ? country : '';
  } catch {
    return '';
  }
}

function wishlistRegionalPurchase(row, item, title) {
  const price = wishlistSteamPrice(row);
  const text = price?.textContent.trim();
  if (!text || !/\d/.test(text)) return null;
  const homeCountry = steamPageCountry();
  const declaredCurrency = document.querySelector('meta[itemprop="priceCurrency"]')?.content;
  const market = steamPriceMarket(homeCountry, declaredCurrency);
  const currency = declaredCurrency || market?.currency || (homeCountry ? 'USD' : '');
  const option = wishlistPurchases.get(item.id);
  const normalized = value => value?.replace(/\s|[\u200e\u200f\u061c]/g, '');
  const exact = option?.formatted_final_price && normalized(text) === normalized(option.formatted_final_price) &&
    /^\d+$/.test(option.final_price_in_cents);
  const amount = exact ? Number(option.final_price_in_cents) / 100 : priceTextAmount(text, currency);
  if (!Number.isFinite(amount) || !currency || !homeCountry) return null;
  const field = exact && option.bundleid ? 'bundleid' : exact && option.packageid ? 'packageid' : 'appid';
  const id = field === 'appid' ? item.id : String(option[field]);
  return {field, id, cents: Math.round(amount * 100), currency, homeCountry, market, title};
}

function regionalPurchase(box, bar) {
  const bundle = box.querySelector('input[name="bundleid"]')?.value || box.dataset.dsBundleid;
  const id = bundle || box.querySelector('input[name="subid"]')?.value || box.dataset.dsPackageid;
  const rawPrice = bar.querySelector('[data-price-final]')?.dataset.priceFinal;
  if (!/^[1-9]\d{0,9}$/.test(id) || !/^\d+$/.test(rawPrice)) return null;
  const cents = Number(rawPrice);
  if (!Number.isSafeInteger(cents)) return null;
  const country = steamPageCountry();
  const declaredCurrency = document.querySelector('meta[itemprop="priceCurrency"]')?.content;
  const market = steamPriceMarket(country, declaredCurrency);
  const currency = /^[A-Z]{3}$/.test(declaredCurrency) ? declaredCurrency : market?.currency || (country ? 'USD' : '');
  const homeCountry = country || market?.country || '';
  const title = box.querySelector('h1, h2')?.innerText.split('\n')[0]?.trim() || 'Steam purchase';
  return {field: bundle ? 'bundleid' : 'packageid', id, cents, currency, homeCountry, market, title};
}

function placeRegionalPopover() {
  if (!activeRegionalButton || !regionalPanel.matches(':popover-open')) return;
  const rect = activeRegionalButton.getBoundingClientRect();
  const width = regionalPanel.offsetWidth;
  const scroll = regionalPanel.lastElementChild;
  if (!activeRegionalButton.isConnected || rect.bottom < 0 || rect.top > innerHeight) {
    closeRegionalPrices();
    return;
  }
  const spaceBelow = innerHeight - rect.bottom - 14;
  const spaceAbove = rect.top - 14;
  const chromeHeight = regionalPanel.offsetHeight - scroll.offsetHeight;
  const above = spaceBelow < Math.min(480, scroll.scrollHeight + chromeHeight) && spaceAbove > spaceBelow;
  const available = Math.max(0, above ? spaceAbove : spaceBelow);
  regionalPanel.style.setProperty('--sdp-popup-max-height', `${Math.min(480, available)}px`);
  regionalPanel.style.left = `${Math.max(8, Math.min(rect.right - width, innerWidth - width - 8))}px`;
  regionalPanel.style.top = `${above ? Math.max(8, rect.top - regionalPanel.offsetHeight - 6) : rect.bottom + 6}px`;
}

function closeRegionalPrices() {
  activeRegionalButton?.setAttribute('aria-expanded', 'false');
  activeRegionalButton = null;
  regionalRenderId++;
  if (regionalPanel?.matches(':popover-open')) regionalPanel.hidePopover();
}

function getRegionalPopover() {
  if (regionalPanel) return regionalPanel;
  regionalPanel = regionalElement('section', 'sdp-regional-popover');
  regionalPanel.id = 'sdp-steam-regional-prices';
  regionalPanel.setAttribute('aria-label', rpt('widgetRegionalHeading', 'Steam regional prices'));
  // Native light dismiss sees the trigger as an outside click on some Chromium versions.
  regionalPanel.setAttribute('popover', 'manual');
  document.body.append(regionalPanel);
  document.addEventListener('click', event => {
    if (activeRegionalButton && !activeRegionalButton.contains(event.target) && !regionalPanel.contains(event.target)) {
      closeRegionalPrices();
    }
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !activeRegionalButton) return;
    event.preventDefault();
    const trigger = activeRegionalButton;
    closeRegionalPrices();
    trigger.focus({preventScroll: true});
  }, true);
  window.addEventListener('resize', placeRegionalPopover, {passive: true});
  window.addEventListener('scroll', event => {
    if (!(event.target instanceof Node) || !regionalPanel.contains(event.target)) placeRegionalPopover();
  }, {passive: true, capture: true});
  return regionalPanel;
}

function regionalTableRow(body, market, local, converted, percent, home = false) {
  const row = regionalElement('tr', home ? 'sdp-regional-home' : '');
  const name = regionalElement('th');
  name.scope = 'row';
  const label = regionalElement('span', 'sdp-regional-country');
  if (market.flag) {
    const image = regionalElement('img', 'sdp-regional-flag');
    image.alt = '';
    image.width = 20;
    image.height = 14;
    image.src = chrome.runtime.getURL(`steam-flags/${market.flag}.png`);
    label.append(image);
  }
  label.append(regionalElement('span', '', market.label));
  if (market.members) label.title = market.members.map(code => regionalCountryName(code)).join(', ');
  name.append(label);
  const difference = regionalElement('td', percent > 0 ? 'sdp-regional-pricier' : percent < 0 ? 'sdp-regional-cheaper' : '');
  difference.textContent = percent === null ? '—' : `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent).toFixed(1)}%`;
  row.append(name, regionalElement('td', 'sdp-regional-money', converted),
    regionalElement('td', 'sdp-regional-money', local), difference);
  body.append(row);
}

function renderRegionalPrices(panel, purchase, {results = {}, rates = {USD: 1}}) {
  const {currency, cents, homeCountry, market: homeMarket, field} = purchase;
  const fullBundle = field === 'bundleid' && results[homeCountry] !== cents;
  const table = regionalElement('table', 'sdp-regional-table');
  const head = table.createTHead().insertRow();
  for (const name of [rpt('widgetColRegion', 'Region'), currency || rpt('widgetColConverted', 'Converted'),
    rpt('widgetColLocalPrice', 'Local price'), rpt('widgetColDifference', 'Difference')]) {
    const cell = regionalElement('th', '', name);
    cell.scope = 'col';
    head.append(cell);
  }
  const body = table.createTBody();
  const rate = code => Object.hasOwn(rates, code) && Number.isFinite(rates[code]) && rates[code] > 0 ? rates[code] : null;
  const reference = cents / 100;
  const homeName = homeCountry ? regionalCountryName(homeCountry) : '';
  const homeLabel = homeName ? `${homeName} · ${rpt('widgetYourPrice', 'Your price')}` : rpt('widgetYourSteamPrice', 'Your Steam price');
  const homeFlag = steamMarkets.find(market => market.flag === homeCountry.toLowerCase())?.flag || homeMarket?.flag;
  if (currency) {
    regionalTableRow(body, {label: homeLabel, flag: homeFlag},
      regionalMoney(reference, currency), regionalAmount(reference, currency), 0, true);
  }

  const rows = steamMarkets.filter(market => !currency || !(market === homeMarket && (market.country === homeCountry ||
    results[market.country] === cents))).map(market => {
    const value = results[market.country];
    const local = Number.isFinite(value) ? value / 100 : null;
    const from = rate(market.currency);
    const to = rate(currency);
    const converted = local === null || !currency ? null : currency === market.currency ? local :
      from && to ? local / from * to : null;
    const percent = converted !== null && reference > 0 && !fullBundle ?
      Math.round((converted / reference - 1) * 1000) / 10 : null;
    return {market, value, local, converted, percent};
  });
  rows.sort((a, b) => (a.converted ?? Infinity) - (b.converted ?? Infinity) || a.market.label.localeCompare(b.market.label));
  for (const {market, value, local, converted, percent} of rows) {
    const price = local === null ? value === null ? rpt('widgetUnavailable', 'Unavailable') : rpt('widgetNoData', 'No data') : regionalMoney(local, market.currency);
    regionalTableRow(body, market, price, converted === null ? '—' : regionalAmount(converted, currency), percent);
  }
  const note = panel.querySelector('.sdp-regional-note');
  note.textContent = fullBundle ? 'Other regions show the full bundle price. The comparison requires a matching local bundle price.' :
    Object.keys(results).length < steamMarkets.length ? 'Steam did not return every regional price.' :
    'Grouped countries share a Steam pricing region. Converted prices are estimates.';
  panel.querySelector('.sdp-regional-content').replaceChildren(table);
}

async function openRegionalPrices(button, purchase) {
  const panel = getRegionalPopover();
  if (activeRegionalButton === button && panel.matches(':popover-open')) {
    closeRegionalPrices();
    return;
  }
  activeRegionalButton?.setAttribute('aria-expanded', 'false');
  activeRegionalButton = button;
  button.setAttribute('aria-expanded', 'true');
  const renderId = ++regionalRenderId;
  const header = regionalElement('div', 'sdp-regional-heading');
  header.append(regionalElement('strong', '', rpt('widgetRegionalHeading', 'Steam regional prices')), regionalElement('span', '', purchase.title));
  const content = regionalElement('div', 'sdp-regional-content');
  const status = regionalElement('p', 'sdp-regional-status');
  const compact = button.classList.contains('sdp-wishlist-regional');
  const loadingText = rpt('widgetLoadingRegional', 'Loading Steam regional prices…');
  if (compact) {
    status.setAttribute('aria-label', loadingText);
  }
  status.append(regionalElement('span', 'sdp-loading-heading', compact ? '' : loadingText));
  status.setAttribute('role', 'status');
  content.append(status);
  const footer = regionalElement('div', 'sdp-regional-footer');
  const rates = regionalElement('a', '', rpt('widgetRatesByFrankfurter', 'Exchange rates by Frankfurter ↗'));
  rates.href = 'https://frankfurter.dev/';
  rates.target = '_blank';
  rates.rel = 'noopener noreferrer';
  footer.append(regionalElement('span', 'sdp-regional-note'), rates);
  const scroll = regionalElement('div', 'sdp-regional-scroll sdp-popup-scroll sdp-scrollbar');
  scroll.append(content, footer);
  panel.replaceChildren(header, scroll);
  if (!panel.matches(':popover-open')) panel.showPopover({source: button});
  placeRegionalPopover();

  const result = await chrome.runtime.sendMessage({
    type: 'deal-panel:steam-regional-prices', field: purchase.field, id: purchase.id, country: purchase.homeCountry, cents: purchase.cents
  }).catch(() => null);
  if (renderId !== regionalRenderId || !panel.matches(':popover-open')) return;
  if (result?.results) renderRegionalPrices(panel, {...purchase, field: result.field || purchase.field}, result);
  else {
    status.removeAttribute('aria-label');
    status.textContent = result?.unmatched ? 'Could not match this price to a Steam edition. Check the game’s store page.' :
      'Could not load Steam prices. Close and reopen to retry.';
  }
  placeRegionalPopover();
}

function canMountRegionalPrices(onReady) {
  if (!HTMLElement.prototype.showPopover) return false;
  if (regionalPricesEnabled === undefined) {
    regionalSettingsRequest ??= chrome.runtime.sendMessage({type: 'deal-panel:show-steam-regional-prices'})
      .catch(() => false).then(enabled => {
        regionalPricesEnabled = enabled === true;
        if (regionalPricesEnabled) onReady();
      });
  }
  return regionalPricesEnabled === true;
}

function regionalPriceButton(readPurchase, wishlist = false) {
  const classes = wishlist ? 'sdp-regional-toggle sdp-wishlist-regional' : 'sdp-regional-toggle';
  const button = regionalElement('button', classes);
  button.type = 'button';
  button.title = rpt('widgetCompareRegional', 'Compare Steam regional prices');
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', 'sdp-steam-regional-prices');
  button.append(regionalElement('span', 'sdp-regional-chevron'));
  button.addEventListener('click', event => {
    event.preventDefault();
    event.stopPropagation();
    if (activeRegionalButton === button) {
      closeRegionalPrices();
      return;
    }
    const purchase = readPurchase();
    if (purchase) openRegionalPrices(button, purchase);
  });
  return button;
}

function mountRegionalPrices() {
  if (!canMountRegionalPrices(mountRegionalPrices)) return;
  for (const bar of document.querySelectorAll('.game_area_purchase_game .game_purchase_action_bg')) {
    if (bar.querySelector('.sdp-regional-toggle')) continue;
    const cart = bar.querySelector(':scope > .btn_addtocart');
    const box = bar.closest('.game_area_purchase_game');
    if (!cart || !regionalPurchase(box, bar)) continue;
    cart.before(regionalPriceButton(() => regionalPurchase(box, bar)));
  }
}

function mountWishlistRegionalPrices(entry, onReady) {
  if (!canMountRegionalPrices(onReady)) return;
  const {anchor: row, item, title} = entry;
  const price = wishlistSteamPrice(row);
  const link = price?.closest('a');
  const cart = row.querySelector('.E4PXslhR-fI-, .btn_addtocart');
  const priceControl = link && row.contains(link) ? link : price;
  const target = cart && cart.parentElement === priceControl?.parentElement ? cart : priceControl;
  if (entry.regionalButton && entry.regionalButton.parentElement !== target?.parentElement) entry.regionalButton.remove();
  if (!target || entry.regionalButton?.isConnected) return;
  const readPurchase = () => wishlistRegionalPurchase(row, item, title || 'Wishlist game');
  if (!readPurchase()) return;
  const button = regionalPriceButton(readPurchase, true);
  if (target === cart) target.before(button);
  else target.after(button);
  entry.regionalButton = button;
}
