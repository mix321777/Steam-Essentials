'use strict';

// Read the purchase ID and validated price from the rendered cart line.
document.addEventListener('sdp:read-cart-line', event => {
  const row = event.target;
  if (!(row instanceof Element) || !row.matches('.bKkQiLkI-vk-')) return;
  const key = Object.keys(row).find(name => name.startsWith('__reactFiber$'));
  for (let fiber = key && row[key]; fiber; fiber = fiber.return) {
    const props = fiber.memoizedProps;
    const line = props?.lineItem;
    if (!line || !props?.validatedItem || !props.storeItem) continue;
    const type = line.bundleid ? 'bundle' : line.packageid ? 'sub' : null;
    const id = line.bundleid || line.packageid;
    if (!type || !Number.isSafeInteger(id) || id <= 0 || props.validatedItem.errors?.adult_content_restricted) return;
    const appid = props.storeItem.included_appids?.length === 1 ? props.storeItem.included_appids[0] : null;
    const subtotal = props.validatedItem.subtotal;
    const quantity = props.validatedItem.quantity || line.quantity || 1;
    row.dispatchEvent(new CustomEvent('sdp:cart-line', {detail: JSON.stringify({
      type, id: String(id), appid: Number.isSafeInteger(appid) ? String(appid) : null,
      formatted: quantity === 1 ? subtotal?.formatted_amount : null,
      cents: quantity === 1 ? subtotal?.amount_in_cents : null,
      currencyCode: subtotal?.currency_code,
      quantity,
    })}));
    return;
  }
}, true);
