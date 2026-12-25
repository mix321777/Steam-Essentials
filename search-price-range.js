'use strict';

function sprt(key, fallback) {
  return typeof sdpT === 'function' ? sdpT(key) : fallback;
}

function installDemoFilter() {
  const freeToPlay = document.querySelector('.tab_filter_control_row[data-param="hidef2p"]');
  const results = document.querySelector('#search_results');
  if (!freeToPlay || !results || document.querySelector('.sdp-search-hide-demos')) return;

  const label = document.createElement('label');
  label.className = 'sdp-search-hide-demos';
  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  const content = document.createElement('span');
  content.className = 'tab_filter_label_container';
  const mark = document.createElement('span');
  mark.className = 'tab_filter_control_checkbox';
  mark.setAttribute('aria-hidden', 'true');
  const text = document.createElement('span');
  text.className = 'tab_filter_control_label';
  text.textContent = sprt('widgetHideDemos', 'Hide demos');
  document.addEventListener('sdp:ui-lang-change', () => {
    text.textContent = sprt('widgetHideDemos', 'Hide demos');
  });
  content.append(mark, text);
  const status = document.createElement('small');
  status.className = 'sdp-search-demo-status';
  status.setAttribute('role', 'status');
  status.hidden = true;
  label.append(checkbox, content);
  freeToPlay.after(label, status);

  const known = new Map();
  let busy = false;
  let failed = false;

  async function filter() {
    const catalog = document.querySelector('.sdp-year-results:not([hidden])');
    const activeResults = catalog && results.classList.contains('sdp-year-search-active') ?
      catalog : results.querySelector('#search_resultsRows');
    const pending = new Set();
    let changed = false;
    for (const row of document.querySelectorAll('#search_resultsRows .search_result_row, .sdp-year-results .search_result_row')) {
      const id = row.dataset.dsAppid;
      const key = `app:${id}`;
      const hide = checkbox.checked && known.get(key) === true;
      if (hide !== row.classList.contains('sdp-search-demo-hidden')) {
        row.classList.toggle('sdp-search-demo-hidden', hide);
        changed = true;
      }
      if (checkbox.checked && activeResults?.contains(row) && /^[1-9]\d{0,9}$/.test(id) &&
          Number(id) <= 4294967295 && !known.has(key)) pending.add(key);
    }
    if (changed) document.dispatchEvent(new Event('sdp:search-demo-filter-change'));
    sdpSteamCatalog?.setProgress('demos', pending.size ? (failed ? 'blocked' : 'checking') : null);
    const message = checkbox.checked && pending.size ?
      (failed ? 'Could not check for demos. Toggle to retry.' : 'Checking for demos…') : '';
    if (status.textContent !== message) status.textContent = message;
    status.hidden = !message;
    if (!pending.size || failed || busy) return;

    const keys = [...pending].slice(0, 40).sort();
    busy = true;
    try {
      const data = await chrome.runtime.sendMessage({type: 'deal-panel:discovery-items', keys, country: steamSearchCountry()});
      if (!Array.isArray(data)) throw new Error('Steam catalog unavailable');
      for (const key of keys) known.set(key, false);
      for (const item of data) known.set(item.key, item.demo === true);
    } catch {
      failed = true;
    } finally {
      busy = false;
      filter();
    }
  }

  checkbox.addEventListener('change', () => {
    failed = false;
    sdpSteamCatalog?.setCriteria('demos', checkbox.checked ? true : null);
    filter();
    if (checkbox.checked) window.dispatchEvent(new Event('scroll'));
  });
  new MutationObserver(filter).observe(results, {childList: true, subtree: true});
  document.addEventListener('sdp:year-search-results', filter);
}

if (/^\/search(?:\/|$)/.test(location.pathname)) installDemoFilter();

observeSdpPageSetting('data-sdp-search-price', () => {
  // Chromium includes the query string in manifest path matching.
  if (!/^\/search(?:\/|$)/.test(location.pathname)) return;
  const native = document.querySelector('#price_range');
  const priceBlock = native?.closest('.range_container');
  const nativeLabel = priceBlock?.querySelector('#price_range_display');
  if (!nativeLabel || priceBlock.querySelector('.sdp-search-range')) return;

  // Steam provides the price stops and formatted labels for the active currency.
  const stopScript = [...priceBlock.querySelectorAll('script')].find(script => script.textContent.includes('rgPriceStopData'));
  const serialized = stopScript?.textContent.match(/\brgPriceStopData\s*=\s*(\[[^\r\n]+?\])\s*;/)?.[1];
  let stops;
  try { stops = JSON.parse(serialized); } catch { return; }
  const last = stops?.length - 1;
  if (last !== Number(native.max) || last < 2 || stops[0]?.price !== 'free' || stops[last]?.price !== null ||
      stops.slice(1, last).some(stop => !Number.isFinite(stop?.price) || stop.price <= 0)) return;

  const priceSteps = [10, 100, 500, 1000, 2000];
  let step = 100;
  const amounts = stops.map(stop => stop.price === 'free' ? 0 : stop.price === null ? Infinity : Math.round(stop.price * 100));
  const ceiling = Math.ceil(amounts[last - 1] / 2000) * 2000;
  let nativeIndex = Number(native.value);
  let minimum = 0;
  let maximum = amounts[nativeIndex];
  const element = (tag, className) => Object.assign(document.createElement(tag), {className});
  const controls = element('div', 'sdp-search-range');
  const rail = element('div', 'sdp-search-rail');
  const text = element('div', 'sdp-search-range-label');
  text.setAttribute('aria-live', 'polite');
  const status = element('p', 'sdp-search-range-status');
  status.setAttribute('role', 'status');
  status.hidden = true;
  const stepLabel = element('label', 'sdp-search-step');
  const stepCaption = document.createTextNode(sprt('widgetPriceStep', 'Price step'));
  stepLabel.append(stepCaption);
  const stepSelect = document.createElement('select');
  for (const units of priceSteps) {
    const option = document.createElement('option');
    option.value = String(units);
    option.textContent = String(units / 100);
    stepSelect.append(option);
  }
  stepSelect.value = String(step);
  stepLabel.append(stepSelect);

  const low = makeSlider('Minimum price');
  const high = makeSlider('Maximum price');
  rail.append(low, high);
  controls.append(rail, text, stepLabel, status);
  const nativeHidden = native.hidden;
  const labelHidden = nativeLabel.hidden;
  const lifecycle = new AbortController();
  const {signal} = lifecycle;
  native.hidden = nativeLabel.hidden = true;
  priceBlock.before(controls);
  matchSteamSearchFieldColors(controls);

  function makeSlider(label) {
    const slider = element('input', 'sdp-search-thumb');
    slider.type = 'range';
    slider.min = '0';
    slider.step = 'any';
    slider.setAttribute('aria-label', label);
    return slider;
  }

  const example = stops[1].label.match(/(?:[\p{L}]{0,3}\p{Sc}\s*)?\d.*$/u)?.[0] || '';
  const numeric = example.match(/\d(?:[\d.,\s\u00a0\u202f'’]*\d)?/)?.[0];
  const decimal = numeric?.match(/([.,])\d{2}$/)?.[1] || '.';
  function priceLabel(amount) {
    if (amount === Infinity) return stops[last].label;
    if (amount === 0) return stops[0].label;
    const value = (amount / 100).toFixed(2).replace('.', decimal);
    return numeric ? example.replace(numeric, value) : value;
  }

  function render() {
    const limit = ceiling + step;
    const upper = maximum === Infinity ? limit : maximum;
    low.max = high.max = String(limit);
    low.value = String(minimum);
    high.value = String(upper);
    const start = priceLabel(minimum);
    const end = priceLabel(maximum);
    low.setAttribute('aria-valuetext', start);
    high.setAttribute('aria-valuetext', end);
    rail.style.setProperty('--sdp-range-low', `${100 * minimum / limit}%`);
    rail.style.setProperty('--sdp-range-high', `${100 * upper / limit}%`);
    rail.classList.toggle('sdp-range-meets', minimum === maximum);
    const range = minimum === 0 && maximum === Infinity ? end : minimum === maximum ? start : `${start} – ${end}`;
    if (text.textContent !== range) text.textContent = range;
  }

  function filterResults() {
    const active = minimum > 0 || maximum < Infinity;
    const yearResults = document.querySelector('.sdp-year-results:not([hidden])');
    const visibleResults = yearResults && yearResults.parentElement.classList.contains('sdp-year-search-active') ?
      yearResults : document.querySelector('#search_resultsRows');
    const results = document.querySelectorAll('#search_resultsRows .search_result_row, .sdp-year-results .search_result_row');
    let loaded = 0;
    let shown = 0;
    for (const row of results) {
      const price = row.querySelector('.search_price_discount_combined[data-price-final]');
      const cents = Number(price?.dataset.priceFinal);
      const knownPrice = Number.isSafeInteger(cents) && (cents > 0 ||
        cents === 0 && Boolean(price.querySelector('.discount_final_price.free, .discount_block[data-price-final="0"] .discount_final_price')));
      const hide = active && (!knownPrice || cents < minimum || cents > maximum);
      row.classList.toggle('sdp-search-outside-range', hide);
      if (visibleResults?.contains(row) && !row.classList.contains('sdp-search-demo-hidden')) {
        loaded++;
        if (!hide && !row.hidden && row.style.display !== 'none' && !row.classList.contains('sdp-search-outside-discovery')) shown++;
      }
    }
    const message = !visibleResults?.closest('.sdp-year-results') && active && loaded && !shown ?
      'No matches in the results loaded so far.' : '';
    if (status.textContent !== message) status.textContent = message;
    if (status.hidden !== !message) status.hidden = !message;
  }

  function notifyPriceChange() {
    filterResults();
    document.dispatchEvent(new Event('sdp:year-price-filter-change'));
  }

  function setNativeLimit(index) {
    if (index === nativeIndex) return;
    nativeIndex = index;
    native.value = String(index);
    native.dispatchEvent(new Event('input', {bubbles: true}));
    native.dispatchEvent(new Event('change', {bubbles: true}));
  }

  function updateCatalogPrice() {
    const bounds = {minimum, maximum: Number.isFinite(maximum) ? maximum : null};
    sdpSteamCatalog?.setCriteria('price', minimum > 0 || maximum < Infinity ?
      {maxprice: maximum === Infinity ? null : stops[nativeIndex]?.price, ...bounds} : null);
  }

  function commitUpper() {
    // Ask Steam for the next broader bucket, then apply the exact cap locally.
    setNativeLimit(maximum === 0 ? 0 : maximum === Infinity ? last : amounts.findIndex(amount => amount > maximum));
  }

  function move(slider, value) {
    const snapped = Math.max(0, Math.min(ceiling + step, Math.round(value / step) * step));
    if (slider === low) minimum = Math.min(maximum, ceiling, snapped);
    else maximum = snapped > ceiling ? Infinity : Math.max(minimum, snapped);
    render();
    notifyPriceChange();
  }
  function commit(slider) {
    if (slider === high) commitUpper();
    updateCatalogPrice();
    document.dispatchEvent(new Event('sdp:year-price-filter-change'));
    window.dispatchEvent(new Event('scroll'));
  }
  for (const slider of [low, high]) {
    slider.addEventListener('input', () => move(slider, Number(slider.value)));
    slider.addEventListener('change', () => commit(slider));
    slider.addEventListener('keydown', event => {
      const keys = {ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1, PageDown: -10, PageUp: 10};
      let value;
      if (event.key === 'Home') value = 0;
      else if (event.key === 'End') value = slider === high ? ceiling + step : ceiling;
      else if (Object.hasOwn(keys, event.key)) {
        const current = Number(slider.value) / step;
        const direction = keys[event.key];
        value = ((direction > 0 ? Math.floor(current) : Math.ceil(current)) + direction) * step;
      } else return;
      event.preventDefault();
      move(slider, value);
      commit(slider);
    });
  }
  function syncNative() {
    const index = Number(native.value);
    if (nativeIndex === index) return;
    nativeIndex = index;
    maximum = amounts[index];
    minimum = Math.min(minimum, maximum);
    render();
    notifyPriceChange();
    updateCatalogPrice();
  }
  native.addEventListener('input', syncNative, {signal});
  // Back/forward navigation sets the native input through jQuery.
  const nativeObserver = new MutationObserver(syncNative);
  nativeObserver.observe(nativeLabel, {childList: true, characterData: true, subtree: true});
  rail.addEventListener('pointerdown', event => {
    if (event.target !== rail || event.button !== 0) return;
    const {left, width} = rail.getBoundingClientRect();
    if (!width) return;
    const position = (ceiling + step) * (event.clientX - left - 8) / Math.max(1, width - 16);
    const fromLow = Math.abs(position - Number(low.value));
    const fromHigh = Math.abs(position - Number(high.value));
    const slider = fromLow < fromHigh || (fromLow === fromHigh && position < Number(high.value)) ? low : high;
    slider.focus({preventScroll: true});
    move(slider, position);
    commit(slider);
  });
  let selectedStep = false;
  stepSelect.addEventListener('change', () => {
    step = Number(stepSelect.value);
    selectedStep = true;
    render();
    chrome.runtime.sendMessage({type: 'deal-panel:search-price-step', step}).catch(() => {});
  });
  chrome.runtime.sendMessage({type: 'deal-panel:search-price-step'}).then(savedStep => {
    if (signal.aborted || selectedStep || !priceSteps.includes(savedStep)) return;
    step = savedStep;
    stepSelect.value = String(step);
    render();
  }).catch(() => {});

  const results = document.querySelector('#search_results');
  const resultsObserver = new MutationObserver(filterResults);
  if (results) resultsObserver.observe(results, {childList: true, subtree: true});
  document.addEventListener('sdp:year-search-results', filterResults, {signal});
  document.addEventListener('sdp:year-review-filter-change', filterResults, {signal});
  document.addEventListener('sdp:search-demo-filter-change', filterResults, {signal});
  document.addEventListener('sdp:ui-lang-change', () => {
    stepCaption.nodeValue = sprt('widgetPriceStep', 'Price step');
  }, {signal});
  render();
  notifyPriceChange();
  updateCatalogPrice();
  return () => {
    lifecycle.abort();
    resultsObserver.disconnect();
    nativeObserver.disconnect();
    controls.remove();
    native.hidden = nativeHidden;
    nativeLabel.hidden = labelHidden;
    sdpSteamCatalog?.setCriteria('price', null);
    for (const row of document.querySelectorAll('.sdp-search-outside-range')) row.classList.remove('sdp-search-outside-range');
    document.dispatchEvent(new Event('sdp:year-price-filter-change'));
  };
});
