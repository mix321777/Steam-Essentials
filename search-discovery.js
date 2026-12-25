'use strict';

function steamSearchReviewFacts(row) {
  const icon = row.querySelector('.search_review_summary');
  const text = icon?.dataset.sdpReviewText ?? icon?.dataset.tooltipHtml ?? icon?.title ?? '';
  const reviews = text.match(/\bof\s+the\s+([\d, .]+)\s+user reviews?/i)?.[1]?.replace(/\D/g, '');
  return {icon, rating: steamSearchReviewPercentage(text),
    reviews: reviews ? Number(reviews) : null};
}

function showSteamSearchRating(row, review) {
  const column = review.icon?.closest('.search_reviewscore');
  const badge = row.querySelector('.sdp-search-review-percent');
  if (review.rating === null || !column) {
    badge?.remove();
    row.classList.remove('sdp-search-has-review-percent');
    return;
  }
  const tone = ['positive', 'mixed', 'negative'].find(tone => review.icon.classList.contains(tone)) ||
    (review.rating >= 70 ? 'positive' : review.rating >= 40 ? 'mixed' : 'negative');
  const score = badge || document.createElement('span');
  const color = 'sdp-search-review-percent sdp-search-review-' + tone;
  if (score.className !== color) score.className = color;
  const label = review.rating + '%';
  if (score.textContent !== label) {
    score.textContent = label;
    score.setAttribute('aria-label', label + ' positive reviews');
  }
  if (score.parentElement !== column) column.append(score);
  row.classList.add('sdp-search-has-review-percent');
}

observeSdpPageSetting('data-sdp-search-review-percent', () => {
  if (!/^\/search(?:\/|$)/.test(location.pathname)) return;
  const results = document.querySelector('#search_results');
  if (!results) return;
  let reviewFrame = 0;
  const showReviewPercentages = () => {
    if (reviewFrame) return;
    reviewFrame = requestAnimationFrame(() => {
      reviewFrame = 0;
      for (const row of results.querySelectorAll('a.search_result_row')) showSteamSearchRating(row, steamSearchReviewFacts(row));
    });
  };
  const observer = new MutationObserver(showReviewPercentages);
  observer.observe(results, {
    subtree: true, childList: true, attributes: true, attributeFilter: ['data-tooltip-html', 'data-sdp-review-text'],
  });
  showReviewPercentages();
  return () => {
    cancelAnimationFrame(reviewFrame);
    observer.disconnect();
    for (const badge of results.querySelectorAll('.sdp-search-review-percent')) badge.remove();
    for (const row of results.querySelectorAll('.sdp-search-has-review-percent')) row.classList.remove('sdp-search-has-review-percent');
  };
});

observeSdpPageSetting('data-sdp-search-release', () => {
  if (!/^\/search(?:\/|$)/.test(location.pathname)) return;
  const price = document.querySelector('#price_range')?.closest('.block');
  const results = document.querySelector('#search_results');
  if (!price || !results || document.querySelector('.sdp-search-discovery')) return;

  const sdt = (key, fallback) => (typeof sdpT === 'function' ? sdpT(key) : fallback);
  const element = (tag, className, text = '') =>
    Object.assign(document.createElement(tag), {className, textContent: text});
  const discovery = element('div', 'block sdp-search-discovery');
  const lifecycle = new AbortController();
  const {signal} = lifecycle;
  const heading = element('div', 'block_header');
  const toggle = element('button', 'sdp-search-discovery-toggle', sdt('widgetReleaseReviews', 'Release & reviews'));
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'true');
  toggle.setAttribute('aria-controls', 'sdp-release-review-controls');
  heading.append(toggle);
  const content = element('div', 'sdp-search-discovery-collapse');
  content.id = 'sdp-release-review-controls';
  const block = element('div', 'block_content');
  toggle.addEventListener('click', () => {
    const expanded = toggle.getAttribute('aria-expanded') === 'true';
    if (expanded) {
      releaseSort.close(false);
      ratingSort.close(false);
    }
    toggle.setAttribute('aria-expanded', String(!expanded));
    content.inert = expanded;
    content.classList.toggle('sdp-search-discovery-collapsed', expanded);
  });
  const body = element('div', 'block_content_inner sdp-search-discovery-content');
  const minYear = 1970;
  const maxYear = new Date().getFullYear() + 5;
  let sortDirection = '';
  let ratingSortOrder = '';
  function makeSort(id, label, choices, select) {
    const control = element('div', 'sdp-search-year-sort');
    const caption = element('span', '', label);
    caption.id = id + '-caption';
    const button = element('button', 'sdp-search-year-sort-button');
    button.type = 'button';
    button.id = id + '-value';
    button.setAttribute('aria-labelledby', caption.id + ' ' + button.id);
    button.setAttribute('aria-haspopup', 'menu');
    const menu = element('div', 'sdp-search-year-sort-menu');
    menu.id = id + '-menu';
    menu.setAttribute('role', 'menu');
    menu.setAttribute('aria-labelledby', caption.id);
    button.setAttribute('aria-controls', menu.id);

    const options = choices.map(([value, label]) => {
      const option = element('button', '', label);
      option.type = 'button';
      option.tabIndex = -1;
      option.dataset.direction = value;
      option.setAttribute('role', 'menuitemradio');
      option.addEventListener('click', () => {
        select(value);
        close(true);
        schedule();
      });
      return option;
    });
    function set(value) {
      button.textContent = choices.find(([choice]) => value === choice)[1];
      for (const option of options) option.setAttribute('aria-checked', String(option.dataset.direction === value));
    }
    function close(restoreFocus) {
      if (restoreFocus) button.focus({preventScroll: true});
      if (menu.matches(':popover-open')) menu.hidePopover();
      menu.hidden = true;
      button.setAttribute('aria-expanded', 'false');
    }
    function positionMenu() {
      if (menu.hidden) return;
      const {left, top, bottom, width} = button.getBoundingClientRect();
      const gap = 4;
      const below = innerHeight - bottom - gap;
      const above = top - gap;
      const needed = menu.scrollHeight + 2;
      const up = below < needed && above > below;
      Object.assign(menu.style, {
        left: Math.max(gap, left) + 'px',
        width: Math.min(width, innerWidth - Math.max(gap, left) - gap) + 'px',
        maxHeight: Math.max(0, (up ? above : below) - gap) + 'px',
        top: up ? 'auto' : bottom + gap + 'px',
        bottom: up ? innerHeight - top + gap + 'px' : 'auto',
      });
    }
    function open(index = options.findIndex(option => option.getAttribute('aria-checked') === 'true')) {
      menu.hidden = false;
      if (menu.showPopover) {
        menu.setAttribute('popover', 'manual');
        menu.showPopover();
        positionMenu();
      }
      button.setAttribute('aria-expanded', 'true');
      options[index].focus({preventScroll: true});
    }

    button.addEventListener('click', () => menu.hidden ? open() : close(false));
    button.addEventListener('keydown', event => {
      if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
      event.preventDefault();
      open(event.key === 'ArrowUp' ? options.length - 1 : 0);
    });
    menu.addEventListener('keydown', event => {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close(true);
        return;
      }
      const index = options.indexOf(event.target);
      const last = options.length - 1;
      const next = {ArrowDown: index === last ? 0 : index + 1, ArrowUp: index <= 0 ? last : index - 1, Home: 0, End: last}[event.key];
      if (next === undefined) return;
      event.preventDefault();
      options[next].focus({preventScroll: true});
    });
    control.addEventListener('focusout', event => {
      if (!control.contains(event.relatedTarget)) close(false);
    });
    document.addEventListener('pointerdown', event => {
      if (!menu.hidden && !control.contains(event.target)) close(false);
    }, {signal});
    window.addEventListener('resize', positionMenu, {signal});
    window.addEventListener('scroll', positionMenu, {signal, capture: true, passive: true});
    menu.append(...options);
    control.append(caption, button, menu);
    set('');
    close(false);
    return {control, set, close};
  }

  const releaseSort = makeSort('sdp-release-sort', sdt('widgetSortReleaseYear', 'Sort by release year'),
    [['', sdt('widgetSteamOrder', 'Steam order')], ['newest', sdt('widgetNewestFirst', 'Newest first')], ['oldest', sdt('widgetOldestFirst', 'Oldest first')]], value => {
      automaticSort = !value && (from !== null || to !== null);
      setSort(automaticSort ? 'newest' : value);
    });
  const ratingSort = makeSort('sdp-rating-sort', sdt('widgetSortPositiveReviews', 'Sort by positive reviews'),
    [['', sdt('widgetSteamOrder', 'Steam order')], ['lowest', sdt('widgetLowestFirst', 'Lowest first')], ['highest', sdt('widgetHighestFirst', 'Highest first')]], value => {
      ratingSortOrder = value;
      ratingSort.set(value);
    });

  function setSort(value) {
    sortDirection = value;
    releaseSort.set(value);
  }

  function rangeControl(title, min, max, labels, describe, applyRange, unit = '') {
    const control = element('div', 'sdp-search-year-range');
    const rail = element('div', 'sdp-search-rail');
    const display = element('div', 'sdp-search-range-label');
    const sliders = labels.map((label, index) => {
      const input = element('input', 'sdp-search-thumb');
      Object.assign(input, {type: 'range', min: String(min), max: String(max), step: '1',
        value: String(index ? max : min)});
      input.setAttribute('aria-label', label);
      return input;
    });
    const values = () => sliders.map(slider => Number(slider.value));
    const scale = value => (100 * (value - min) / (max - min)) + '%';
    function render() {
      const [low, high] = values();
      rail.style.setProperty('--sdp-range-low', scale(low));
      rail.style.setProperty('--sdp-range-high', scale(high));
      rail.classList.toggle('sdp-range-meets', low === high);
      sliders[0].setAttribute('aria-valuetext', low + unit);
      sliders[1].setAttribute('aria-valuetext', high + unit);
      display.textContent = describe(low, high);
    }
    function move(index, value) {
      const other = Number(sliders[1 - index].value);
      sliders[index].value = String(index ? Math.max(value, other) : Math.min(value, other));
      render();
    }
    sliders.forEach((slider, index) => {
      slider.addEventListener('input', () => move(index, Number(slider.value)));
      slider.addEventListener('change', () => applyRange(...values()));
    });
    rail.addEventListener('pointerdown', event => {
      if (event.target !== rail || event.button !== 0) return;
      const {left, width} = rail.getBoundingClientRect();
      if (width <= 16) return;
      const fraction = Math.max(0, Math.min(1, (event.clientX - left - 8) / (width - 16)));
      const value = Math.round(min + fraction * (max - min));
      const [low, high] = values();
      const index = Math.abs(value - low) < Math.abs(value - high) || (low === high && value < low) ? 0 : 1;
      sliders[index].focus({preventScroll: true});
      move(index, value);
      applyRange(...values());
    });
    rail.append(...sliders);
    control.append(element('div', '', title), rail, display);
    render();
    return {control, reset() {
      sliders[0].value = String(min);
      sliders[1].value = String(max);
      render();
    }};
  }

  const range = rangeControl(sdt('widgetReleaseYears', 'Release years'), minYear, maxYear, ['From year', 'To year'], (low, high) =>
    low === minYear ? (high === maxYear ? sdt('widgetAnyYear', 'Any year') : '≤ ' + high) :
      high === maxYear ? '≥ ' + low : low === high ? String(low) : low + ' – ' + high, commitYears);
  const ratingRange = rangeControl(sdt('widgetPositiveReviews', 'Positive reviews'), 0, 100, ['Minimum positive review percentage', 'Maximum positive review percentage'],
    (low, high) => low === high ? low + '%' : low + '% – ' + high + '%', (low, high) => {
      minRating = low;
      maxRating = high;
      schedule();
    }, '%');
  const fields = element('div', 'sdp-search-discovery-fields');
  const reviewCountLabel = element('label', '', sdt('widgetMinimumReviews', 'Minimum reviews'));
  const reviewCount = element('input', '');
  Object.assign(reviewCount, {type: 'number', inputMode: 'numeric', min: '0', max: '10000000', step: '1', placeholder: sdt('widgetAny', 'Any')});
  reviewCountLabel.append(reviewCount);
  fields.append(reviewCountLabel);

  const status = element('p', 'sdp-discovery-muted');
  status.setAttribute('aria-live', 'polite');
  const actions = element('div', 'sdp-search-discovery-actions');
  const retry = element('button', 'sdp-discovery-button', sdt('widgetRetry', 'Retry'));
  const reset = element('button', 'sdp-discovery-button', sdt('widgetResetFilters', 'Reset release & review filters'));
  retry.type = reset.type = 'button';
  actions.append(reset, retry);
  body.append(range.control, releaseSort.control, ratingRange.control, ratingSort.control, fields, actions, status);
  block.append(body);
  content.append(block);
  discovery.append(heading, content);
  price.after(discovery);
  matchSteamSearchFieldColors(discovery);

  const facts = new Map();
  const pending = new Set();
  const catalog = sdpSteamCatalog;
  let from = null;
  let to = null;
  let minRating = 0;
  let maxRating = 100;
  let automaticSort = false;
  let scheduled = 0;
  let busy = false;
  let failed = false;

  function itemKey(row) {
    const path = row.pathname.match(/^\/(app|sub|bundle)\/(\d{1,10})(?:\/|$)/);
    return path ? `${path[1]}:${path[2]}` : '';
  }

  function commitYears(low, high) {
    from = low === minYear ? null : low;
    to = high === maxYear ? null : high;
    if ((from !== null || to !== null) && !sortDirection) {
      setSort('newest');
      automaticSort = true;
    } else if (from === null && to === null && automaticSort) {
      setSort('');
      automaticSort = false;
    }
    schedule();
  }

  async function readNext() {
    if (busy || failed || !pending.size) return;
    const keys = [...pending].slice(0, 40).sort();
    busy = true;
    try {
      const data = await chrome.runtime.sendMessage({
        type: 'deal-panel:discovery-items', keys, country: steamSearchCountry(),
      });
      if (!Array.isArray(data)) throw new Error('Steam catalog unavailable');
      keys.forEach(key => facts.set(key, null));
      for (const item of data) facts.set(item.key, item);
    } catch {
      failed = true;
    } finally {
      keys.forEach(key => pending.delete(key));
      busy = false;
      schedule();
    }
  }

  function apply() {
    scheduled = 0;
    const minReviews = reviewCount.valueAsNumber || null;
    const ratingLimited = minRating !== 0 || maxRating !== 100;
    const active = ratingLimited || minReviews !== null || Boolean(ratingSortOrder);
    const invalid = !reviewCount.validity.valid;
    catalog.setCriteria('years', sortDirection || from !== null || to !== null ? {direction: sortDirection, from, to} : null);
    catalog.setCriteria('reviews', active && !invalid ? {minRating, maxRating, minReviews, order: ratingSortOrder} : null);
    const ranking = ratingSortOrder ? new Map() : null;
    let matched = 0;
    let checking = 0;
    let unknown = 0;
    let loaded = 0;
    pending.clear();
    const selector = 'a.search_result_row';
    const nativeRows = results.querySelectorAll('#search_resultsRows ' + selector);
    const useCatalog = !catalog.root.hidden && results.classList.contains('sdp-year-search-active');
    if (useCatalog) for (const row of nativeRows) row.classList.remove('sdp-search-outside-discovery');
    const rows = useCatalog ? catalog.list.querySelectorAll(selector) : nativeRows;
    for (const row of rows) {
      let hide = false;
      if (active && !invalid) {
        const key = itemKey(row);
        const info = facts.get(key);
        const native = steamSearchReviewFacts(row);
        const rating = native.rating ?? info?.rating ?? null;
        const count = native.reviews ?? info?.reviews ?? null;
        if (ranking && Number.isFinite(rating)) ranking.set(row, ratingSortOrder === 'lowest' ? rating : 100 - rating);
        const missing = (ratingLimited && rating === null) || (minReviews !== null && count === null);
        hide = (rating !== null && (rating < minRating || rating > maxRating)) ||
          (count !== null && minReviews !== null && count < minReviews);
        const excluded = row.matches('.sdp-search-outside-range, .sdp-search-demo-hidden');
        const needsFacts = !excluded && !hide && (missing || ranking && rating === null) &&
          key && !facts.has(key) && !failed;
        if (needsFacts) {
          pending.add(key);
          checking++;
        }
        if (!excluded) {
          loaded++;
          if (!hide && missing) {
            if (!needsFacts) unknown++;
          } else if (!hide) {
            matched++;
          }
        }
        hide ||= missing;
      }
      row.classList.toggle('sdp-search-outside-discovery', hide);
    }
    retry.hidden = !active || !failed;
    reset.hidden = !active && !invalid && !sortDirection && from === null && to === null;
    actions.hidden = retry.hidden && reset.hidden;
    const message = invalid ? 'Check the rating and review limits.' :
      !active ? '' : `${matched} of ${loaded} loaded results match` +
      (checking ? ` · checking ${checking}` : '') + (unknown ? ` · ${unknown} missing data` : '') +
      (failed ? ' · Steam data unavailable' : '');
    if (status.textContent !== message) status.textContent = message;
    catalog.setReviewRanking(ranking);
    catalog.setProgress('reviews', checking ? 'checking' : null);
    if (active && pending.size) readNext();
    document.dispatchEvent(new Event('sdp:year-review-filter-change'));
  }

  function schedule() {
    if (!signal.aborted && !scheduled) scheduled = requestAnimationFrame(apply);
  }

  retry.addEventListener('click', () => { failed = false; schedule(); });
  reset.addEventListener('click', () => {
    range.reset();
    ratingRange.reset();
    setSort('');
    ratingSort.set('');
    ratingSortOrder = '';
    reviewCount.value = '';
    from = to = null;
    automaticSort = false;
    minRating = 0;
    maxRating = 100;
    failed = false;
    cancelAnimationFrame(scheduled);
    apply();
    toggle.focus({preventScroll: true});
  });
  reviewCount.addEventListener('input', schedule);
  const resultsObserver = new MutationObserver(records => {
    if (records.some(record => record.type === 'childList' ||
      (record.oldValue?.includes('sdp-search-outside-range') ?? false) !==
      record.target.classList.contains('sdp-search-outside-range'))) schedule();
  });
  resultsObserver.observe(results, {childList: true, subtree: true, attributes: true, attributeFilter: ['class'], attributeOldValue: true});
  document.addEventListener('sdp:year-price-filter-change', schedule, {signal});
  document.addEventListener('sdp:search-demo-filter-change', schedule, {signal});
  document.addEventListener('sdp:year-search-results', schedule, {signal});
  window.addEventListener('popstate', schedule, {signal});
  apply();
  return () => {
    lifecycle.abort();
    cancelAnimationFrame(scheduled);
    resultsObserver.disconnect();
    catalog.setCriteria('years', null);
    catalog.setCriteria('reviews', null);
    catalog.setReviewRanking(null);
    discovery.remove();
    for (const row of results.querySelectorAll('.sdp-search-outside-discovery')) row.classList.remove('sdp-search-outside-discovery');
    document.dispatchEvent(new Event('sdp:year-search-results'));
  };
});
