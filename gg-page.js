'use strict';

(() => {
  let timer;
  let previous = '';
  let checking = false;
  const expanded = new WeakSet();
  const requestedOffer = /^#sdp-offer=([a-z]{2}),([A-Z]{3}),(\d{1,10}),(keyshops|official-stores)$/.exec(location.hash);
  const offerDeadline = Date.now() + 8000;

  function openRequestedOffer() {
    if (!requestedOffer || window.top !== window || location.hash !== requestedOffer[0]) return false;
    const [, region, currency, cents, section] = requestedOffer;
    const offer = readOfferDocument(document, region, currency).find(offer =>
      offer.keyshop === (section === 'keyshops') && Math.round(offer.amount * 100) === Number(cents));
    if (offer) {
      location.replace(offer.url);
      return true;
    }
    if (Date.now() < offerDeadline) {
      schedule();
    } else {
      const heading = [...document.querySelectorAll('h2')].find(node => node.textContent.trim() ===
        (section === 'keyshops' ? 'Compare prices in Keyshops' : 'Compare prices in Official Stores'));
      history.replaceState(history.state, '', `#${section}`);
      (document.getElementById(section) || heading)?.scrollIntoView();
    }
    return false;
  }

  function steamIdentity() {
    const firstOffers = [...document.querySelectorAll('h2')].find(heading => /^Compare prices in /i.test(heading.textContent.trim()));
    if (!firstOffers) return null;
    const prolog = document.querySelectorAll('a[href^="https://store.steampowered.com/"]');
    const candidates = new Map();
    for (const link of prolog) {
      if (!(link.compareDocumentPosition(firstOffers) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
      const url = safeUrl(link.href);
      const match = url?.pathname.match(/^\/(app|sub|bundle)\/([1-9]\d{0,9})(?:\/|$)/);
      if (match) candidates.set(`${match[1]}:${match[2]}`, {type: match[1], id: match[2]});
    }
    return candidates.size === 1 ? candidates.values().next().value : null;
  }

  async function publish() {
    timer = undefined;
    if (checking) {
      schedule();
      return;
    }
    checking = true;
    try {
      await publishOffers();
    } finally {
      checking = false;
    }
  }

  async function publishOffers() {
    if (openRequestedOffer()) return;
    const config = await chrome.runtime.sendMessage({type: 'deal-panel:opened-context'}).catch(() => null);
    if (!config) return;
    const {region, currency} = config;
    const buttons = moreOfferButtons(document).filter(button => window.top !== window || button.getClientRects().length);
    if (config.expandOffers) {
      for (const button of buttons) {
        if (button.disabled || expanded.has(button)) continue;
        expanded.add(button);
        button.click();
        schedule();
      }
    }
    const moreOffers = moreOfferButtons(document).some(button => window.top !== window || button.getClientRects().length);
    const listed = {};
    const offers = readOfferDocument(document, region, currency, false, listed).slice(0, 250);
    const {cover, coverPreview} = productCoverVariants(document);
    const rating = config.showRating ? productRating(document) : null;
    const offersListed = Boolean(listed.retailPricesListed || listed.keyshopPricesListed);
    if (!offers.length && !cover && !rating && !offersListed) return;
    const signature = JSON.stringify([location.pathname, region, cover, coverPreview, rating, offers, moreOffers, listed]);
    if (signature === previous) return;
    const saved = await chrome.runtime.sendMessage({type: 'deal-panel:opened-offers', region, cover, coverPreview, rating, offers, moreOffers,
      offersListed, ...listed, steam: steamIdentity()}).catch(() => false);
    if (saved) previous = signature;
  }

  function schedule() {
    if (!timer) timer = setTimeout(() => publish().catch(() => {}), 500);
  }

  new MutationObserver(schedule).observe(document.documentElement, {
    subtree: true, childList: true, characterData: true, attributes: true,
    attributeFilter: ['src', 'data-src', 'srcset', 'data-srcset', 'href', 'alt', 'content', 'width', 'height', 'title',
      'aria-label', 'data-tooltip-content', 'data-tippy-content', 'data-clipboard-text', 'aria-expanded', 'aria-disabled',
      'data-expired', 'data-status', 'disabled', 'hidden']
  });
  document.addEventListener('load', schedule, true);
  window.addEventListener('focus', schedule);
  publish().catch(() => {});
})();
