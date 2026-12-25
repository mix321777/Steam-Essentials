(() => {
  'use strict';

  const root = document.documentElement;
  const wishlistPurchase = '._5obTMJByPr0-';
  const wishlistHistory = ':scope > .uIGyst1O6lA- > .TM-A57RBJnw-';
  const wishlistSalePrice = ':scope > ._6QzykeEsckc- [class~="-HQzBzl6lqI-"]';
  const wishlistSaleIcon = ':scope > ._6QzykeEsckc- .rsMD9WnTopA-.OaA5Hz-VGBw-:has(> svg)';
  const storeDiscountBlock = '.discount_block';
  const storeDiscountIcon = ':scope > .discount_icon, :scope > .sdp-discount-icon, .discount_icon, .sdp-discount-icon';
  let enabled = false;

  function readPrice(node) {
    const text = node?.textContent.replace(/[\s\u200e\u200f\u061c]/g, '');
    const parts = text?.match(/^([^\d]*)(\d+(?:[.,'’]\d+)*)([^\d]*)$/);
    if (!parts) return null;
    const [, prefix, digits, suffix] = parts;
    const decimal = digits.match(/[.,](\d{1,2})$/);
    const whole = (decimal ? digits.slice(0, decimal.index) : digits).replace(/[.,'’]/g, '');
    return {currency: prefix + suffix, amount: Number(decimal ? `${whole}.${decimal[1]}` : whole)};
  }

  function discountPercentFromPrices(regularNode, finalNode) {
    const regular = readPrice(regularNode);
    const final = readPrice(finalNode);
    return regular?.currency && regular.currency === final?.currency && regular.amount > 0
      ? Math.round((1 - final.amount / regular.amount) * 100)
      : 0;
  }

  function restoreStoreIcon(icon) {
    delete icon.dataset.sdpDiscountPercent;
    if (icon.classList.contains('sdp-discount-icon')) {
      icon.classList.remove('sdp-discount-icon', 'discount_pct');
      icon.classList.add('discount_icon');
    }
  }

  function updateWishlistDiscount(box) {
    const icon = box.querySelector(wishlistSaleIcon);
    if (!icon) return;
    if (!enabled) {
      delete icon.dataset.sdpDiscountPercent;
      return;
    }
    const percent = discountPercentFromPrices(
      box.querySelector(`${wishlistHistory} > .sNExYpOoTBo- > .r4XxdUG9Bg0-`),
      box.querySelector(wishlistSalePrice),
    );
    if (percent > 0 && percent <= 100) icon.dataset.sdpDiscountPercent = `-${percent}%`;
    else delete icon.dataset.sdpDiscountPercent;
  }

  function readStoreDiscountPercent(block) {
    const direct = Number(block.dataset.discount);
    if (Number.isFinite(direct) && direct > 0 && direct <= 100) return Math.round(direct);
    const bundle = Number(block.dataset.bundlediscount);
    if (Number.isFinite(bundle) && bundle > 0 && bundle <= 100) return Math.round(bundle);
    return discountPercentFromPrices(
      block.querySelector('.discount_original_price, s, del'),
      block.querySelector('.discount_final_price'),
    );
  }

  function updateStoreDiscount(block) {
    const icon = block.querySelector(storeDiscountIcon);
    if (!icon) return;
    if (!enabled) {
      restoreStoreIcon(icon);
      return;
    }
    const percent = readStoreDiscountPercent(block);
    if (percent > 0 && percent <= 100) {
      icon.classList.add('sdp-discount-icon', 'discount_pct');
      icon.classList.remove('discount_icon');
      icon.dataset.sdpDiscountPercent = `-${percent}%`;
    } else {
      restoreStoreIcon(icon);
    }
  }

  function scanRoot(target) {
    if (!(target instanceof Element)) return;
    if (target.matches(wishlistPurchase)) updateWishlistDiscount(target);
    else target.querySelectorAll(wishlistPurchase).forEach(updateWishlistDiscount);
    if (target.matches(storeDiscountBlock)) updateStoreDiscount(target);
    else target.querySelectorAll(storeDiscountBlock).forEach(updateStoreDiscount);
  }

  function syncSetting() {
    enabled = root.dataset.sdpDiscountPercent === 'on';
    if (!enabled) {
      document.querySelectorAll('.sdp-discount-icon').forEach(restoreStoreIcon);
      document.querySelectorAll('.rsMD9WnTopA-.OaA5Hz-VGBw-[data-sdp-discount-percent]').forEach(icon => {
        delete icon.dataset.sdpDiscountPercent;
      });
      return;
    }
    if (document.body) scanRoot(document.body);
  }

  new MutationObserver(syncSetting).observe(root, {attributes: true, attributeFilter: ['data-sdp-discount-percent']});
  syncSetting();

  new MutationObserver(records => {
    if (!enabled) return;
    const wishlistBoxes = new Set();
    const storeBlocks = new Set();
    for (const {target, addedNodes} of records) {
      const el = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
      const wBox = el?.closest(wishlistPurchase);
      if (wBox) wishlistBoxes.add(wBox);
      const sBlock = el?.closest(storeDiscountBlock);
      if (sBlock) storeBlocks.add(sBlock);
      for (const node of addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) continue;
        if (node.matches(wishlistPurchase)) wishlistBoxes.add(node);
        else node.querySelectorAll(wishlistPurchase).forEach(added => wishlistBoxes.add(added));
        if (node.matches(storeDiscountBlock)) storeBlocks.add(node);
        else node.querySelectorAll(storeDiscountBlock).forEach(added => storeBlocks.add(added));
      }
    }
    wishlistBoxes.forEach(updateWishlistDiscount);
    storeBlocks.forEach(updateStoreDiscount);
  }).observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ['data-discount', 'data-bundlediscount'],
  });
})();
