'use strict';

const steamReviewGroups = [
  {key: 'overall', titleKey: 'widgetGroupOverall', title: 'Overall'},
  {key: 'negative', titleKey: 'widgetGroupDisliked', title: 'What players disliked', icon: '−'},
  {key: 'positive', titleKey: 'widgetGroupLiked', title: 'What players liked', icon: '+'},
];

function ret(key, fallback, vars) {
  return typeof sdpT === 'function' ? sdpT(key, undefined, vars) : fallback;
}
const steamReviewIssues = {
  'steam-unavailable': 'Steam could not supply reviews for the summary. Try again shortly.',
  'no-sample': 'There aren’t enough recent reviews to generate a summary.',
  error: 'Could not generate the review summary. Try again.',
  disabled: 'AI summaries are off in Settings.',
};

function sendReviewMessage(type, fields = {}) {
  return chrome.runtime.sendMessage({type: 'deal-panel:' + type, ...fields}).catch(() => null);
}

function cleanReviewText(text) {
  return text.replace(/\[spoiler\b[^\]]*\][\s\S]*?\[\/spoiler\]/gi, ' [spoiler hidden] ')
    .replace(/\[\/?(?:[a-z]\w*)(?:=[^\]]+)?\]/gi, '').trim();
}

function reviewSearchText(text) {
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu, '');
}

function createReviewExplorer(id, settings, compact = false, signal) {
  const node = regionalElement;
  const panel = node('section', 'sdp-discovery sdp-review-explorer');
  panel.hidden = settings.show === false;
  const header = node('header', 'sdp-review-header');
  const title = node(compact ? 'h3' : 'h2', 'sdp-review-title', 'Review Explorer');
  const model = node('span', 'sdp-review-model');
  model.hidden = !settings.ai;
  header.append(title, model);

  const nav = node('div', 'sdp-review-tabs');
  const overviewTab = node('button', '', ret('widgetOverview', 'Overview'));
  const searchTab = node('button', '', ret('widgetSearchReviews', 'Search reviews'));
  const tabs = [searchTab, overviewTab];
  for (const tab of tabs) tab.type = 'button';
  nav.append(...tabs);

  const overview = node('div', 'sdp-review-body');
  const state = node('div', 'sdp-review-state');
  const message = node('span', '', '');
  message.setAttribute('role', 'status');
  const retry = node('button', 'sdp-discovery-button sdp-review-generate', ret('widgetGenerateSummary', 'Generate summary'));
  const options = node('button', 'sdp-discovery-button sdp-review-settings-button', ret('widgetOpenReviewSettings', 'Open Review settings'));
  retry.type = options.type = 'button';
  retry.hidden = options.hidden = true;
  state.append(message, retry, options);
  const digest = node('div', 'sdp-review-digest');
  const search = node('div', 'sdp-review-body sdp-review-search');
  const toolbar = node('div', 'sdp-review-toolbar');
  const input = node('input', '');
  input.type = 'search';
  input.placeholder = ret('widgetSearchReviewPlaceholder', 'Search review text');
  input.setAttribute('aria-label', input.placeholder);
  const filter = node('select', '');
  filter.setAttribute('aria-label', 'Review type');
  for (const [value, label] of [
    ['0', ret('widgetAllReviews', 'All reviews')],
    ['2', ret('widgetNegative', 'Negative')],
    ['1', ret('widgetPositive', 'Positive')],
  ]) {
    const option = node('option', '', label);
    option.value = value;
    filter.append(option);
  }
  toolbar.append(input, filter);
  const browseStatus = node('p', 'sdp-discovery-muted');
  browseStatus.setAttribute('role', 'status');
  const list = node('div', 'sdp-review-matches sdp-scrollbar');
  list.setAttribute('role', 'region');
  list.setAttribute('aria-label', 'Matching reviews');
  const toggleLoading = node('button', 'sdp-discovery-button', ret('widgetPauseLoading', 'Pause loading'));
  toggleLoading.type = 'button';
  const actions = node('div', 'sdp-review-actions');
  actions.append(toggleLoading);
  search.append(toolbar, browseStatus, list, actions);
  overview.append(state, digest);
  panel.append(header, nav, search, overview);

  const reviewIds = new Set();
  const reviews = [];
  const cursors = new Set(['*']);
  const reviewCounts = [0, 0, 0];
  const displayNumber = new Intl.NumberFormat();
  let cursor = '*';
  let total = null;
  let matches = [];
  let queryWords = [];
  let queryType = 0;
  let loadingReviews = false;
  let paused = false;
  let timer;
  let retryTime = 0;
  let reviewFailures = 0;
  let status = '';
  let ai = null;
  let loadingAi = false;
  let visibleCount = 8;
  let nearViewport = false;
  let shownDigest;
  let summaryRequest;

  function setTab(browse) {
    for (const [index, tab] of tabs.entries()) tab.setAttribute('aria-pressed', String((index === 0) === browse));
    search.hidden = !browse;
    overview.hidden = browse;
    if (browse) updateQuery();
    else startAutomaticSummary();
    syncReviewLoading();
  }

  function startAutomaticSummary() {
    if (!document.hidden && !panel.hidden && settings.auto !== false && !ai && !loadingAi) summarize();
  }

  function renderOverview() {
    const ready = ai?.status === 'ready';
    const local = ai?.provider === 'local';
    model.hidden = !settings.ai;
    const provider = settings.providerName || 'AI provider';
    model.textContent = (!settings.hasKey || local) ? ret('widgetLocalSummary', 'Local summary') : (settings.modelName || provider);
    panel.classList.toggle('sdp-review-processing', loadingAi && !ready);
    const description = local ? `Local summary from ${ai.count} recent Steam reviews · excerpts in their original languages` :
      loadingAi ? 'Summarizing recent Steam reviews…' :
      ready ? `AI summary of ${ai.count} recent Steam reviews` :
      ai?.status ? steamReviewIssues[ai.status] || steamReviewIssues.error :
      !settings.ai ? steamReviewIssues.disabled : 'Generate an overview of recent Steam reviews.';
    const statusText = local && loadingAi ? description + ` · Waiting for ${provider}…` : description;
    if (message.textContent !== statusText) message.textContent = statusText;
    options.hidden = loadingAi || (ready && !local);
    retry.hidden = !settings.ai || loadingAi || (ready && (!local || !settings.hasKey)) || ai?.status === 'no-sample';
    retry.textContent = local ? `Try ${provider} again` : ai?.status ? ret('widgetTryAgain', 'Try again') : ret('widgetGenerateSummary', 'Generate summary');
    const rendered = ready ? ai.summary : loadingAi ? 'loading' : null;
    if (rendered === shownDigest) return;
    shownDigest = rendered;
    if (!rendered) {
      digest.replaceChildren();
      return;
    }
    digest.replaceChildren(...steamReviewGroups.map(group => {
      const block = node('section', 'sdp-review-group sdp-review-group-' + group.key);
      const top = node('div', 'sdp-review-group-header');
      if (group.icon) {
        const mark = node('span', 'sdp-review-group-icon', group.icon);
        mark.setAttribute('aria-hidden', 'true');
        top.append(mark);
      }
      const label = node('h4', '', ret(group.titleKey, group.title));
      top.append(label);
      block.append(top);
      if (!ready) {
        const skeleton = node('div', 'sdp-review-skeleton');
        skeleton.setAttribute('aria-hidden', 'true');
        block.append(skeleton);
      } else if (ready && ai.summary[group.key]) {
        block.append(node('p', 'sdp-review-summary-text', ai.summary[group.key]));
      } else {
        block.append(node('p', 'sdp-discovery-muted', 'No excerpts of this type in the summary.'));
      }
      return block;
    }));
  }

  function matchesQuery(review) {
    if (queryType && review.positive !== (queryType === 1)) return false;
    if (!queryWords.length) return true;
    return queryWords.every(word => review.searchText.includes(word));
  }

  function updateQuery() {
    queryType = Number(filter.value);
    queryWords = reviewSearchText(input.value).trim().split(/\s+/).filter(Boolean);
    matches = reviews.filter(matchesQuery);
    renderSearch();
  }

  function renderSearch() {
    if (search.hidden) return;
    const count = reviewCounts[0];
    const loaded = displayNumber.format(count) + (total !== null && cursor ? ' / ' + displayNumber.format(Math.max(count, total)) : '');
    const stateText = paused ? 'Loading paused' : status ||
      (cursor ? 'Loading reviews…' : 'All available reviews loaded');
    browseStatus.textContent =
      `${displayNumber.format(matches.length)} ${matches.length === 1 ? 'match' : 'matches'}` +
      (queryType ? ` of ${displayNumber.format(reviewCounts[queryType])} in this group` : '') +
      ` · ${loaded} loaded · ${stateText}`;
    toggleLoading.hidden = !cursor;
    toggleLoading.textContent = paused ? ret('widgetResumeLoading', 'Resume loading') : ret('widgetPauseLoading', 'Pause loading');
    list.tabIndex = matches.length ? 0 : -1;
    const shown = Math.min(matches.length, visibleCount);
    if (list.childElementCount > shown ||
        [...list.children].some((card, index) => card.dataset.reviewId !== matches[index]?.id)) list.replaceChildren();
    appendReviewCards(shown);
    while (list.childElementCount < matches.length && list.clientHeight > 0 && list.scrollHeight <= list.clientHeight) {
      visibleCount += 8;
      appendReviewCards(visibleCount);
    }
  }

  function appendReviewCards(limit) {
    const cards = matches.slice(list.childElementCount, limit).map(review => {
      const card = node('article', 'sdp-review-result');
      card.dataset.reviewId = review.id;
      const meta = node('div', 'sdp-review-result-meta');
      meta.append(node('strong', review.positive ? 'sdp-review-positive' : 'sdp-review-negative',
        review.positive ? ret('widgetRecommendedReview', 'Recommended') : ret('widgetNotRecommendedReview', 'Not recommended')));
      if (review.date) meta.append(node('span', '', new Date(review.date * 1000).toLocaleDateString()));
      card.append(meta, node('p', '', review.text));
      return card;
    });
    list.append(...cards);
  }

  function canLoadReviews() {
    return nearViewport && !document.hidden && !panel.hidden && !search.hidden &&
      panel.isConnected && !signal?.aborted && Boolean(cursor) && !paused;
  }

  function syncReviewLoading() {
    if (canLoadReviews()) {
      if (!loadingReviews && timer === undefined) void loadReviews();
    } else {
      clearTimeout(timer);
      timer = undefined;
    }
  }

  function scheduleReviews(delay) {
    clearTimeout(timer);
    timer = canLoadReviews() ? setTimeout(() => { timer = undefined; void loadReviews(); }, delay) : undefined;
  }

  async function loadReviews() {
    if (!canLoadReviews() || loadingReviews) return;
    const wait = retryTime - Date.now();
    if (wait > 0) {
      scheduleReviews(wait);
      return;
    }
    loadingReviews = true;
    status = '';
    renderSearch();
    const page = await sendReviewMessage('review-page', {id, cursor, kind: 0});
    loadingReviews = false;
    if (!panel.isConnected || signal?.aborted) return;
    if (page && Array.isArray(page.reviews)) {
      reviewFailures = 0;
      total = page.total ?? total;
      for (const review of page.reviews) {
        if (reviewIds.has(review.id)) continue;
        const text = cleanReviewText(review.text);
        if (!text) continue;
        const item = {...review, text, searchText: reviewSearchText(text)};
        reviewIds.add(review.id);
        reviews.push(item);
        reviewCounts[0]++;
        reviewCounts[review.positive ? 1 : 2]++;
        if (matchesQuery(item)) matches.push(item);
      }
      cursor = typeof page.cursor === 'string' && !cursors.has(page.cursor) ? page.cursor : '';
      if (cursor) cursors.add(cursor);
    } else {
      reviewFailures++;
      const limited = page?.status === 'limited';
      const delay = limited ? Math.max(1000, Number(page.retryMs) || 20_000) :
        Math.min(30_000, 1000 * 2 ** Math.min(reviewFailures, 5));
      retryTime = Date.now() + delay;
      status = limited ? `Steam limit · resuming in ${Math.ceil(delay / 1000)} s` :
        `Steam temporarily unavailable · retrying in ${Math.ceil(delay / 1000)} s`;
    }
    renderSearch();
    scheduleReviews(Math.max(150, retryTime - Date.now()));
  }

  async function summarize(retryProvider = false) {
    if (!settings.ai || panel.hidden || loadingAi || signal?.aborted) return;
    const request = Symbol();
    summaryRequest = request;
    loadingAi = true;
    renderOverview();
    // A live message keeps Chromium's extension worker available during generation.
    const keepAlive = setInterval(() => sendReviewMessage('review-settings'), 15_000);
    const stopKeepAlive = () => clearInterval(keepAlive);
    signal?.addEventListener('abort', stopKeepAlive, {once: true});
    const requestSettings = settings;
    const localPreview = settings.hasKey && ai?.provider !== 'local' ?
      sendReviewMessage('review-ai', {id, localOnly: true}).then(result => {
        if (result?.status !== 'ready' || summaryRequest !== request || !sameSummarySettings(requestSettings, settings) ||
            !panel.isConnected || signal?.aborted) return;
        ai = result;
        renderOverview();
      }) : null;
    try {
      const result = await sendReviewMessage('review-ai', {id, retryProvider}) || {status: 'error'};
      if (result.status !== 'ready') await localPreview;
      if (sameSummarySettings(requestSettings, settings) && (result.status === 'ready' || ai?.provider !== 'local')) ai = result;
    } finally {
      stopKeepAlive();
      signal?.removeEventListener('abort', stopKeepAlive);
      summaryRequest = undefined;
      loadingAi = false;
      if (panel.isConnected && !signal?.aborted) {
        renderOverview();
        if (!overview.hidden && !sameSummarySettings(requestSettings, settings)) startAutomaticSummary();
      }
    }
  }

  function sameSummarySettings(a, b) {
    return a.show === b.show && a.provider === b.provider && a.model === b.model && a.language === b.language && a.ai === b.ai &&
      a.hasKey === b.hasKey && a.tokenRevision === b.tokenRevision;
  }

  function connectSettings() {
    if (signal?.aborted || !chrome.runtime?.id) return;
    let port;
    try { port = chrome.runtime.connect({name: 'deal-panel:review-settings'}); } catch { return; }
    const disconnect = () => port.disconnect();
    signal?.addEventListener('abort', disconnect, {once: true});
    port.onMessage.addListener(next => {
      if (!sameSummarySettings(settings, next)) ai = null;
      settings = next;
      panel.hidden = next.show === false;
      renderOverview();
      syncReviewLoading();
      if (!overview.hidden) startAutomaticSummary();
    });
    port.onDisconnect.addListener(() => {
      void chrome.runtime?.lastError;
      signal?.removeEventListener('abort', disconnect);
      if (!signal?.aborted) setTimeout(connectSettings, 2000);
    });
  }

  overviewTab.addEventListener('click', () => setTab(false));
  searchTab.addEventListener('click', () => setTab(true));
  function resetReviewList() {
    visibleCount = 8;
    list.scrollTop = 0;
    updateQuery();
  }
  input.addEventListener('input', resetReviewList);
  filter.addEventListener('change', resetReviewList);
  list.addEventListener('scroll', () => {
    if (matches.length > visibleCount && list.scrollHeight - list.scrollTop - list.clientHeight < 120) {
      visibleCount += 8;
      renderSearch();
    }
  });
  toggleLoading.addEventListener('click', () => {
    paused = !paused;
    syncReviewLoading();
    renderSearch();
  });
  retry.addEventListener('click', () => summarize(ai?.provider === 'local'));
  options.addEventListener('click', async () => {
    options.disabled = true;
    try {
      if (!await sendReviewMessage('options', {section: 'reviews'})) {
        message.textContent = 'Open Steam Essentials from the extensions menu and select Review Explorer.';
      }
    } finally {
      options.disabled = false;
    }
  });
  setTab(true);
  renderOverview();

  const observer = new IntersectionObserver(([entry]) => {
    nearViewport = entry.isIntersecting;
    syncReviewLoading();
  }, {rootMargin: '250px 0px'});
  observer.observe(panel);
  signal?.addEventListener('abort', () => {
    clearTimeout(timer);
    observer.disconnect();
  }, {once: true});
  function localizeStatic() {
    overviewTab.textContent = ret('widgetOverview', 'Overview');
    searchTab.textContent = ret('widgetSearchReviews', 'Search reviews');
    options.textContent = ret('widgetOpenReviewSettings', 'Open Review settings');
    input.placeholder = ret('widgetSearchReviewPlaceholder', 'Search review text');
    input.setAttribute('aria-label', input.placeholder);
    const filterLabels = {
      '0': ret('widgetAllReviews', 'All reviews'),
      '2': ret('widgetNegative', 'Negative'),
      '1': ret('widgetPositive', 'Positive'),
    };
    for (const opt of filter.options) {
      if (filterLabels[opt.value]) opt.textContent = filterLabels[opt.value];
    }
    shownDigest = undefined;
    renderOverview();
    list.replaceChildren();
    renderSearch();
  }
  document.addEventListener('sdp:ui-lang-change', localizeStatic, {signal});
  document.addEventListener('visibilitychange', () => {
    syncReviewLoading();
    if (!overview.hidden) startAutomaticSummary();
  }, {signal});
  connectSettings();
  return panel;
}

(() => {
  const id = location.pathname.match(/^\/app\/([1-9]\d{0,9})(?:\/|$)/)?.[1];
  if (!id) return;
  sendReviewMessage('review-settings').then(settings => {
    if (!settings) return;
    function mount() {
      const native = document.querySelector('#app_reviews_hash, .app_reviews_area') ||
        document.querySelector('#userreviews, .user_reviews_container');
      if (!native) return false;
      if (document.getElementById('sdp-store-review-explorer')) return true;
      const panel = createReviewExplorer(id, settings);
      panel.id = 'sdp-store-review-explorer';
      if (native.matches('#app_reviews_hash, .app_reviews_area')) native.prepend(panel);
      else native.before(panel);
      return true;
    }
    if (mount()) return;
    const observer = new MutationObserver(() => { if (mount()) observer.disconnect(); });
    observer.observe(document.body, {childList: true, subtree: true});
  });
})();
