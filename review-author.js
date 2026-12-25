'use strict';

(() => {
  const app = location.pathname.match(/^\/app\/([1-9]\d{0,9})(?:\/|$)/)?.[1];
  const reviews = document.querySelector('#app_reviews_hash, .app_reviews_area') ||
    document.querySelector('#userreviews, .user_reviews_container');
  if (!app || !reviews) return;

  const community = 'https://steamcommunity.com';
  const numbers = new Intl.NumberFormat(undefined, {maximumFractionDigits: 1});
  const dates = new Intl.DateTimeFormat(undefined, {dateStyle: 'medium'});
  const duration = minutes => minutes < 60 ? `${minutes} min` : `${numbers.format(minutes / 60)} h`;
  const tr = (key, fallback) => (typeof sdpT === 'function' ? sdpT(key) : fallback);
  let activity;
  let activityRequest;

  function authorId(profile) {
    if (profile?.origin !== community) return '';
    const id = profile.pathname.match(/^\/profiles\/(\d{17})\/?$/)?.[1];
    if (id) return id;
    const account = Number(profile.dataset.miniprofile);
    if (/^\/id\/[^/]+\/?$/.test(profile.pathname) && Number.isInteger(account) && account > 0 && account <= 4294967295) {
      return String(76561197960265728n + BigInt(account));
    }
    return '';
  }

  function displayedPlaytimeChange(hours) {
    const values = hours?.textContent.match(/\d(?:[\d.,\u00a0\u202f ]*\d)?/g);
    if (values?.length !== 2) return 0;
    const [total, atReview] = values.map(value => {
      // Steam displays at most one decimal place and localizes the separators.
      const tenths = value.match(/[.,](\d)$/)?.[1];
      const digits = Number(value.replace(/\D/g, ''));
      return tenths === undefined ? digits * 10 : digits;
    });
    return Math.max(0, (total - atReview) * 6);
  }

  function reviewLanguages() {
    try {
      const language = JSON.parse(document.querySelector('#application_config')?.dataset.config || '{}').LANGUAGE;
      const root = reviews.querySelector('[data-featuretarget="appreviews"]');
      const props = JSON.parse(root?.dataset.props || '{}');
      const visibleLanguages = props.summary_options?.rgDisplayedScoreLanguages;
      if (Array.isArray(visibleLanguages) && visibleLanguages.length) return visibleLanguages;
      if (typeof language === 'string') return [language];
    } catch {}
    return ['english'];
  }

  function renderDetails(column, profileId, hours) {
    const facts = activity?.[profileId];
    const rows = [];
    const estimate = displayedPlaytimeChange(hours);
    if (facts?.afterReview > 0) rows.push([tr('widgetAfterReview', 'After review'), duration(facts.afterReview)]);
    else if (estimate > 0) rows.push([tr('widgetAfterReview', 'After review'), `≈ ${duration(estimate)}`]);
    if (Number.isInteger(facts?.recent)) rows.push([tr('widgetLast14Days', 'Last 14 days'), duration(facts.recent)]);
    if (facts?.lastPlayed > 0 && facts.lastPlayed * 1000 <= Date.now() + 86_400_000) {
      rows.push([tr('widgetLastPlayed', 'Last played'), dates.format(facts.lastPlayed * 1000)]);
    }

    const panel = column.querySelector(':scope > .sdp-review-author');
    if (!rows.length) {
      panel?.remove();
      return;
    }
    const details = panel || document.createElement('dl');
    const values = rows.flat();
    const cells = details.querySelectorAll('dt, dd');
    if (cells.length === values.length && Array.from(cells).every((cell, index) => cell.textContent === values[index])) return;
    details.replaceChildren(...rows.map(([label, value]) => {
      const row = document.createElement('div');
      const term = document.createElement('dt');
      const definition = document.createElement('dd');
      term.textContent = label;
      definition.textContent = value;
      row.append(term, definition);
      return row;
    }));
    if (!panel) {
      details.className = 'sdp-review-author';
      details.setAttribute('aria-label', 'Playtime details for this game');
      column.append(details);
    }
  }

  observeSdpPageSetting('data-sdp-review-author-info', () => {
    let nearViewport = false;
    let watchingActivity = false;
    let stopped = false;
    let frame = 0;

    function render() {
      frame = 0;
      const columns = new Map();
      for (const card of reviews.querySelectorAll('.review_box')) {
        const column = card.querySelector('.leftcol');
        if (!column) continue;
        const profile = column.querySelector('.avatar a[href], .persona_name a[href]');
        columns.set(column, [authorId(profile), card.querySelector('.rightcol .hours')]);
      }
      for (const link of reviews.querySelectorAll(`a[href*="/recommended/${app}"]`)) {
        if (link.origin !== community || link.pathname.split('/').filter(Boolean).at(-1) !== app) continue;
        // Steam's review header sits in the content column alongside the author's profile links.
        const column = link.parentElement?.previousElementSibling;
        const profile = column?.querySelector('a[data-miniprofile]');
        if (!profile || columns.has(column)) continue;
        const identity = [...column.children].find(child => child.querySelector('a[data-miniprofile]'));
        columns.set(identity ?? column, [authorId(profile), link.querySelector('.zrWiY5l1Qvs-')]);
      }
      for (const panel of reviews.querySelectorAll('.sdp-review-author')) {
        if (!columns.has(panel.parentElement)) panel.remove();
      }
      let hasAuthor = false;
      for (const [column, [id, hours]] of columns) {
        hasAuthor ||= Boolean(id);
        renderDetails(column, id, hours);
      }
      if (hasAuthor && !watchingActivity && (nearViewport || activityRequest)) {
        watchingActivity = true;
        activityRequest ??= chrome.runtime.sendMessage({type: 'deal-panel:review-author-activity', languages: reviewLanguages()})
          .then(result => { activity = result; }, () => {}).finally(() => {
            if (!activity) activityRequest = undefined;
          });
        activityRequest.then(schedule);
      }
    }

    function schedule() {
      if (!stopped && !frame) frame = requestAnimationFrame(render);
    }

    const observer = new MutationObserver(schedule);
    observer.observe(reviews, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ['href']});
    const viewport = new IntersectionObserver(([entry]) => {
      nearViewport = entry.isIntersecting;
      if (nearViewport) schedule();
    }, {rootMargin: '250px 0px'});
    viewport.observe(reviews);
    document.addEventListener('sdp:ui-lang-change', schedule);
    schedule();
    return () => {
      stopped = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      viewport.disconnect();
      document.removeEventListener('sdp:ui-lang-change', schedule);
      for (const panel of reviews.querySelectorAll('.sdp-review-author')) panel.remove();
    };
  });
})();
