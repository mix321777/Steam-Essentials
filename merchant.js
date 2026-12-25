'use strict';

const ggOrigin = 'https://gg.deals';
const currencyLocales = ['en-US', 'en-CA', 'en-AU', 'pl-PL', 'de-DE', 'fr-FR', 'pt-BR', 'sv-SE'];
const currencySymbols = new Map();
const approximatePricePrefix = /^\s*[~≈∼]\s*/;
const nonSteamPlatforms = [
  'Xbox(?: Series(?: X(?:\\s*[|/]\\s*S)?| S)?| One| Live| 360)?',
  'Microsoft Store', 'Epic Games(?: Store)?', 'GOG(?: Galaxy)?', 'EA app', 'Origin',
  'Ubisoft Connect', 'Uplay', 'Battle\\.net', 'Rockstar Games Launcher', 'PlayStation(?: [45])?',
  'Nintendo(?: Switch(?: 2)?)?', 'DRM[ -]Free',
].join('|');
const activationMetadata = new RegExp('\\b(?:DRM|Activation platform|Platform):\\s*(Steam|' + nonSteamPlatforms + ')\\b', 'gi');
const nonSteamOfferLabel = new RegExp('^(?:' + nonSteamPlatforms + ')$|\\b(?:' + nonSteamPlatforms +
  ')\\s+(?:(?:CD\\s+)?Key|Gift|Account)\\b|\\((?:' + nonSteamPlatforms + ')\\)', 'i');

function safeUrl(value, base = ggOrigin) {
  if (!value) return null;
  try {
    const url = new URL(value, base);
    return url.protocol === 'https:' && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

function ggArtwork(value) {
  const url = safeUrl(value);
  return url?.origin === 'https://img.gg.deals' ? url.href : null;
}

function artworkOrientation(url, width, height) {
  const dimensions = new URL(url).pathname.match(/_(\d{1,5})(?:x|xr|cr)(\d{1,5})\.[a-z]+$/i);
  if (dimensions) return Number(dimensions[2]) > Number(dimensions[1]);
  if (width > 0 && height > 0) return height > width;
  return null;
}

function artworkVariants(image, portraitOnly = false) {
  if (!image) return {};
  const width = Number(image.getAttribute('width')) || 152;
  const sources = [image, ...(image.closest('picture')?.querySelectorAll('source') || [])];
  const current = ggArtwork(image.currentSrc);
  const fits = (url, source) => {
    if (!url || !portraitOnly) return Boolean(url);
    if (url === current && image.naturalWidth > 0) return image.naturalHeight > image.naturalWidth;
    return artworkOrientation(url, Number(source.getAttribute('width')), Number(source.getAttribute('height'))) === true;
  };
  const variants = sources.flatMap(source => ['data-srcset', 'srcset'].flatMap(attribute =>
    (source.getAttribute(attribute) || '').split(',').map(entry => {
      const [candidate, size = '1x'] = entry.trim().split(/\s+/);
      const url = ggArtwork(candidate);
      return {url: fits(url, source) ? url : null, size: parseFloat(size) * (size.endsWith('x') ? width : 1)};
    }).filter(variant => variant.url && Number.isFinite(variant.size))));
  variants.sort((left, right) => right.size - left.size);
  const fallback = [ggArtwork(image.getAttribute('data-src')), ggArtwork(image.getAttribute('src')), current];
  const primary = variants[0];
  const preview = variants.findLast(variant => variant.url !== primary?.url && variant.size < primary.size);
  return {full: primary?.url || fallback.find(url => fits(url, image)), preview: preview?.url};
}

function productCoverVariants(root) {
  const title = root.querySelector('h1')?.textContent.trim().toLowerCase();
  const covers = root.querySelectorAll('img[alt]');
  for (const photo of covers) {
    const label = photo.alt.trim().toLowerCase();
    if (label.length < 3 || !title?.includes(label)) continue;
    const {full, preview} = artworkVariants(photo, true);
    if (full) return {cover: full, coverPreview: preview};
  }
  const og = root.querySelector('meta[property="og:image:secure_url"], meta[property="og:image"]');
  const cover = ggArtwork(og?.content);
  const width = Number(root.querySelector('meta[property="og:image:width"]')?.content);
  const height = Number(root.querySelector('meta[property="og:image:height"]')?.content);
  return cover && artworkOrientation(cover, width, height) === true ? {cover} : {};
}

function productRating(root) {
  const content = root.body || root;
  const textNodes = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
  while (textNodes.nextNode()) {
    const label = textNodes.currentNode;
    if (!/^\s*GG rating\b/i.test(label.data) || label.parentElement?.closest('script, style, template')) continue;
    for (let section = label.parentElement; section && section !== content; section = section.parentElement) {
      const text = section.textContent.replace(/\s+/g, ' ');
      if (text.length > 500) break;
      const match = text.match(/GG rating\s*:\s*(\d(?:[.,]\d+)?)\s*\/\s*5\s*(?:\(([\d,. ]+)\s*(?:ratings?|votes?)\))?/i);
      if (!match) continue;
      const score = Number(match[1].replace(',', '.'));
      const count = match[2] ? Number(match[2].replace(/\D/g, '')) : null;
      if (score <= 5 && (count === null || Number.isSafeInteger(count))) return {score, count};
    }
  }
  return null;
}

function priceTextAmount(text, currency) {
  if (!text || !/^[A-Z]{3}$/.test(currency)) return null;
  let symbols = currencySymbols.get(currency);
  if (!symbols) {
    symbols = new Set([currency.toLowerCase()]);
    for (const locale of currencyLocales) {
      const formatter = new Intl.NumberFormat(locale, {style: 'currency', currency});
      const symbol = formatter.formatToParts(1).find(part => part.type === 'currency')?.value;
      if (symbol) symbols.add(symbol.toLowerCase());
    }
    currencySymbols.set(currency, symbols);
  }
  const compact = text.replace(approximatePricePrefix, '').replace(/[\s\u200e\u200f\u061c]/g, '');
  const parts = compact.match(/^([^\d]*)([\d.,]+)([^\d]*)$/);
  if (!parts || !symbols.has((parts[1] + parts[3]).toLowerCase())) return null;
  const cents = parts[2].match(/([.,])(\d{1,2})$/);
  const whole = (cents ? parts[2].slice(0, cents.index) : parts[2]).replace(/[.,]/g, '');
  if (!whole) return null;
  const amount = Number(cents ? `${whole}.${cents[2]}` : whole);
  return Number.isFinite(amount) ? amount : null;
}

function priceAmount(value) {
  const price = typeof value === 'string' ? value.replace(approximatePricePrefix, '').trim() : value;
  if (typeof price !== 'number' && (typeof price !== 'string' || !price)) return null;
  const amount = Number(price);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function formatPriceAmount(amount, currency) {
  return new Intl.NumberFormat('en', {style: 'currency', currency, currencyDisplay: 'code'}).formatToParts(amount)
    .filter(({type}) => type !== 'currency' && type !== 'literal')
    .map(({value}) => value).join('');
}

function money(amount, currency, approximate = false) {
  return `${approximate ? '≈ ' : ''}${formatPriceAmount(amount, currency)}\u00a0${currency}`;
}

function offerPrice(link, currency) {
  const visible = link.textContent.trim();
  if (approximatePricePrefix.test(visible)) {
    const amount = priceTextAmount(visible, currency);
    if (amount !== null) return {amount, approximate: true};
  }
  const nodes = [link, ...link.querySelectorAll('[title], [aria-label], .price-inner.numeric')];
  let quote = null;
  for (const node of nodes) {
    for (const text of [node.title, node.getAttribute('aria-label'), node.textContent]) {
      if (!text) continue;
      const normalized = text.replace(/\s+/g, ' ').trim();
      const disclosed = normalized.match(/Current price:\s*(.+)$/i)?.[1] || normalized;
      const amount = priceTextAmount(disclosed, currency);
      if (amount === null) continue;
      const approximate = approximatePricePrefix.test(disclosed);
      if (!quote) quote = {amount, approximate};
      else if (amount === quote.amount && approximate) quote.approximate = true;
    }
  }
  return quote;
}

function offerUrl(link) {
  const url = safeUrl(link.getAttribute('href'));
  if (url?.origin === ggOrigin && /^\/[a-z]{2}\/redirect\/[a-z0-9]+\/?$/i.test(url.pathname)) return url;
  if (url?.origin === 'https://store.steampowered.com' && /^\/(app|sub|bundle)\/\d+(?:\/|$)/.test(url.pathname)) return url;
  return null;
}

function readCoupons(row, fields) {
  const inactive = '[data-expired="true"], [data-status="expired"], [aria-disabled="true"], .expired, .coupon-expired, .voucher-expired';
  const texts = fields.filter(node => !node.closest(inactive))
    .flatMap(node => [node.title, node.getAttribute('aria-label'), node.getAttribute('data-tooltip-content')]);
  if (!row.querySelector(inactive) && !row.closest(inactive)) texts.push(row.textContent);
  const coupons = new Map();
  for (const node of row.querySelectorAll('.copy-clipboard-action[data-clipboard-text]')) {
    if (node.closest(inactive)) continue;
    const code = node.getAttribute('data-clipboard-text').trim();
    if (!/^[a-z0-9][a-z0-9_-]{2,31}$/i.test(code)) continue;
    const percent = Number(node.textContent.trim().match(/^[-−]?\s*(\d{1,2})%\s+with\b/i)?.[1]);
    const key = code.toUpperCase();
    if (!coupons.has(key) || (percent > 0 && percent < 100)) {
      coupons.set(key, {code, percent: percent > 0 && percent < 100 ? percent : null});
    }
  }
  for (const text of texts) {
    if (!text || /\b(?:expired|no longer valid|invalid code)\b/i.test(text)) continue;
    const matches = text.matchAll(/(?:Discount|Coupon|Promo) code:\s*[-−]?\s*(\d{1,2})%\s+with\s+([a-z0-9][a-z0-9_-]{2,31})(?![a-z0-9_-])/gi);
    for (const [, discount, code] of matches) {
      const percent = Number(discount);
      if (percent > 0 && percent < 100) coupons.set(code.toUpperCase(), {code, percent});
    }
    const code = text.trim().match(/^(?:discount|coupon|promo) code:\s*([A-Z0-9][A-Z0-9_-]{2,31})$/i)?.[1];
    if (code && !coupons.has(code.toUpperCase())) coupons.set(code.toUpperCase(), {code, percent: null});
  }
  return [...coupons.values()];
}

function reportedFee(row, currency) {
  const tooltip = row.querySelector('.price-fee-icon[data-tippy-content]')?.getAttribute('data-tippy-content');
  if (!tooltip || tooltip.length > 8_000) return undefined;
  const template = document.createElement('template');
  template.innerHTML = tooltip;
  for (const line of template.content.querySelectorAll('.price-tooltip .line')) {
    if (!/^\s*Fee(?:\s*\(|\s*:)/i.test(line.textContent)) continue;
    const amount = priceTextAmount(line.querySelector('.pull-right')?.textContent.trim(), currency);
    if (amount !== null) return amount;
  }
}

function sellerDetails(link, address, currency, pricesOnly) {
  const slug = text => text.toLowerCase().replace(/[^a-z0-9]/g, '');
  for (let row = link.parentElement; row; row = row.parentElement) {
    const links = [...row.querySelectorAll('a[href]')];
    const seen = links.map(candidate => [candidate, offerUrl(candidate)]).filter(([, url]) => url);
    if (seen.some(([, url]) => url.origin !== address.origin || url.pathname !== address.pathname)) return null;
    const shops = new Set(links.map(candidate => safeUrl(candidate.getAttribute('href'))).flatMap(url => {
      if (url?.origin !== ggOrigin) return [];
      return url.pathname.match(/^\/(?:[a-z]{2}\/)?store\/([a-z0-9-]+)\/?$/i)?.[1] || [];
    }));
    if (shops.size > 1) return null;
    const [shop] = shops;
    const images = [...row.querySelectorAll('img')];
    const titles = seen.map(([candidate]) => candidate.textContent.trim()).filter(Boolean);
    const names = [...titles.flatMap(title => title.split(/\s+[-–—]\s+/)), ...images.map(image => image.alt)];
    const name = address.origin === 'https://store.steampowered.com' ? 'Steam' :
      names.find(text => shop && slug(text) === slug(shop))?.trim() || shop;
    if (!name) continue;

    const metadata = [...row.querySelectorAll('[title], [aria-label], [data-tooltip-content], [data-tippy-content]')];
    const fields = metadata.flatMap(node => [node.title, node.getAttribute('aria-label'), node.getAttribute('data-tooltip-content'),
      node.getAttribute('data-tippy-content')?.replace(/<[^>]*>/g, ' ').replace(/&nbsp;|&#160;/gi, ' ')]);
    fields.push(...titles, row.textContent);
    const details = fields.filter(Boolean);
    const offerTitle = titles.find(title => slug(title).endsWith(slug(name)) && title.length > name.length + 4) || '';
    const drm = details.flatMap(text => [...text.matchAll(activationMetadata)]
      .map(match => match[1].toLowerCase()));
    const platformLabels = [...titles, ...images.map(image => image.alt),
      ...metadata.map(node => node.title || node.getAttribute('aria-label') || '')];
    const steamGift = details.some(label => /\bSteam\s+Gift\b(?!\s+Cards?\b)|(?:^|[\s(])Gift\s*\(Steam\)/i.test(label));
    const steamLabel = steamGift || platformLabels.some(label =>
      /^(?:DRM:\s*)?Steam$|\bSteam\s+(?:(?:CD\s+)?Key|Gift|Account)\b|\(Steam\)|\s[-–—]\sSteam$/i.test(label.trim()));
    const otherPlatform = platformLabels.some(label => nonSteamOfferLabel.test(label.trim()));
    const steam = address.origin === 'https://store.steampowered.com' || drm.includes('steam') ? true :
      drm.length ? false : steamLabel ? true : otherPlatform ? false : null;
    const keyOffer = ![...platformLabels, ...fields.slice(0, -1)].some(title =>
      /\b(?:Steam\s+Account|Gift Cards?)\b|[([]\s*account\s*[)\]]/i.test(title || ''));
    const gift = steamGift || steam === true && platformLabels.some(label => /(?:^gift$|[([]\s*gift\s*[)\]])/i.test(label.trim()));
    const purchaseType = gift && keyOffer ? 'Steam Gift' : offerTitle.replace(/\s+/g, ' ').match(
      /\b((?:Steam|GOG|Epic Games|Xbox (?:Series X(?:\s*[|/]\s*S)?|Series S|One|Live)) (?:CD )?Key|(?:Steam|Xbox) Account|CD Key)\b/i)?.[1];
    const seller = {name, storeSlug: shop?.toLowerCase(), url: address.href, steam, keyOffer, purchaseType};
    if (pricesOnly) return seller;
    const shopLink = links.find(candidate => {
      const url = safeUrl(candidate.getAttribute('href'));
      return url?.origin === ggOrigin && url.pathname.endsWith(`/store/${shop}/`);
    });
    const logo = images.find(image => slug(image.alt) === slug(name)) || shopLink?.querySelector('img');
    const coupons = readCoupons(row, metadata);
    const fee = reportedFee(row, currency) ?? details.flatMap(text => [text.match(/\bwith\s+([^;<>\n]{1,29}?)\s+fee\b/i)?.[1],
      text.match(/\b(?:payment|service|marketplace) fee:\s*([^;<>\n]{1,29})/i)?.[1]])
      .map(text => priceTextAmount(text, currency)).find(amount => amount !== null);
    const activationRegion = details.map(text => text.match(/^\s*(?:Activation region|Region):\s*([a-z][a-z ,/&-]{1,45})\s*$/i)?.[1]).find(Boolean) ||
      offerTitle.match(/\b(GLOBAL|ROW|EUROPE|EU|UNITED STATES|POLAND|UK|LATAM|ASIA)(?=\s*(?:[)\]]|[-–—]|(?:Steam |Xbox )?(?:CD )?Key\b))/i)?.[1];
    const artwork = artworkVariants(logo);
    return {
      ...seller,
      logo: artwork.full, logoPreview: artwork.preview, fee, activationRegion,
      coupon: coupons[0] || null, coupons
    };
  }
  return null;
}

function readOfferPage({html, region}, currency, pricesOnly = false) {
  const page = document.implementation.createHTMLDocument().createElement('template');
  page.innerHTML = html;
  const moreOffers = moreOfferButtons(page.content).length > 0;
  const listed = {};
  const offers = readOfferDocument(page.content, region, currency, pricesOnly, listed);
  const offersListed = Boolean(listed.retailPricesListed || listed.keyshopPricesListed);
  return {offers, ...listed,
    ...(pricesOnly ? {} : {...productCoverVariants(page.content), rating: productRating(page.content)}),
    moreOffers, offersListed, steamOffersChecked: offersListed && !moreOffers};
}

function ggPriceSummaries(item, game, includeKeyshops = true) {
  const prices = game?.prices;
  if (!/^[A-Z]{3}$/.test(prices?.currency)) return [];
  const url = safeUrl(game.url);
  const address = url?.origin === ggOrigin ? url.href : `${ggOrigin}/steam/${item.type}/${item.id}/`;
  return [[false, prices.currentRetail], [true, prices.currentKeyshops]].flatMap(([keyshop, value]) => {
    const amount = priceAmount(value);
    return amount === null || (keyshop && !includeKeyshops) ? [] : [{
      amount, currency: prices.currency, approximate: approximatePricePrefix.test(value),
      url: address, keyshop, keyOffer: keyshop, steam: null, summary: true,
      name: keyshop ? 'Keyshops' : 'Official stores',
    }];
  });
}

async function loadVerifiedSteamOffers(item, game, priceOptions, pricesOnly = false) {
  const {type: itemType, id} = item;
  const {region, useWindowHelper} = priceOptions;
  const productUrl = game?.url;
  const currency = game?.prices?.currency;
  if (!productUrl || !region || !/^[A-Z]{3}$/.test(currency)) return null;
  const request = {itemType, id, region, productUrl};
  const send = (type, fields = {}) => chrome.runtime.sendMessage({type: 'deal-panel:' + type, ...request, ...fields}).catch(() => null);
  const opened = await send('read-opened', {pricesOnly});
  if (opened?.steamOffersChecked && opened.offersListed) return opened;
  const page = await send('offer-page');
  const parsed = page?.html ? readOfferPage(page, currency, pricesOnly) : null;
  const available = parsed?.offersListed ? parsed : opened?.offersListed ? opened : null;
  if (pricesOnly || parsed?.steamOffersChecked || !useWindowHelper) return available;
  const helper = await send('auto-product-page', {amount: null, wantOffers: true, verifySteamOffers: true, helperOnly: true});
  const expanded = helper?.page ? readOfferPage(helper.page, currency) : null;
  return expanded?.offersListed ? expanded : available;
}

function moreOfferButtons(root) {
  return [...root.querySelectorAll('button')].filter(button => !button.closest('[hidden]') &&
    button.getAttribute('aria-expanded') !== 'true' && /^Show all\s+\d[\d,.\s]*\s+(?:deals|offers)$/i.test(button.textContent.trim()));
}

function readOfferDocument(root, region, currency, pricesOnly = false, listed) {
  const headings = [...root.querySelectorAll('h2')];
  const offers = [];
  for (const [keyshop, title] of [[false, 'Compare prices in Official Stores'], [true, 'Compare prices in Keyshops']]) {
    const index = headings.findIndex(heading => heading.textContent.replace(/\s+/g, ' ').trim() === title);
    if (index < 0) continue;
    const range = document.createRange();
    range.setStartAfter(headings[index]);
    if (headings[index + 1]) range.setEndBefore(headings[index + 1]);
    else {
      const end = root.body || root;
      range.setEnd(end, end.childNodes.length);
    }
    const seen = new Set();
    for (const link of range.cloneContents().querySelectorAll('a[href]')) {
      const address = offerUrl(link);
      if (!address || seen.has(address.pathname)) continue;
      if (address.origin === ggOrigin && !address.pathname.startsWith(`/${region}/redirect/`)) continue;
      if (keyshop && address.origin !== ggOrigin) continue;
      const price = offerPrice(link, currency);
      if (!price) continue;
      if (listed) listed[keyshop ? 'keyshopPricesListed' : 'retailPricesListed'] = true;
      const seller = sellerDetails(link, address, currency, pricesOnly);
      if (!seller || seller.steam === false || (keyshop && !seller.keyOffer)) continue;
      seen.add(address.pathname);
      offers.push({...seller, ...price, currency, keyshop});
    }
  }
  return offers;
}
