'use strict';

let activeWishlistPreview;
let wishlistPreviewsEnabled = false;
let wishlistTrailerVolume = 1;
let wishlistTrailerVolumeChanged = false;

function wpt(key, fallback, vars) {
  return typeof sdpT === 'function' ? sdpT(key, undefined, vars) : fallback;
}

function restoreWishlistTrailerVolume(value) {
  wishlistTrailerVolume = Number.isFinite(value) && value >= 0 && value <= 1 ? value : 1;
}

function observeWishlistPreviewSetting(onReady) {
  const root = document.documentElement;
  function apply() {
    wishlistPreviewsEnabled = root.dataset.sdpWishlistPreviews === 'on';
    if (!wishlistPreviewsEnabled) {
      activeWishlistPreview?.close();
      for (const control of document.querySelectorAll('.sdp-preview-trigger, .sdp-preview-card-actions')) control.remove();
      for (const host of document.querySelectorAll('.sdp-preview-added-host')) host.classList.remove('sdp-preview-added-host');
    }
    onReady();
  }
  new MutationObserver(apply).observe(root, {attributes: true, attributeFilter: ['data-sdp-wishlist-previews']});
  document.addEventListener('sdp:ui-lang-change', () => {
    const label = wpt('widgetPreview', 'Preview');
    for (const btn of document.querySelectorAll('.sdp-preview-trigger')) btn.textContent = label;
  });
  apply();
  chrome.runtime.sendMessage({type: 'deal-panel:wishlist-trailer-volume'}).then(volume => {
    if (!wishlistTrailerVolumeChanged) restoreWishlistTrailerVolume(volume);
  }).catch(() => {});
}

function wishlistPricesVisible() {
  return document.documentElement.dataset.sdpWishlistPrices !== 'off';
}

function steamPreviewMedia(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port &&
        /(?:^|\.)(?:steamstatic\.com|steamcontent\.com|akamaihd\.net)$/.test(url.hostname)) return url.href;
  } catch { /* Skip invalid media. */ }
  return '';
}

const wishlistRemovePattern = /^(?:[×✕✖❌]\s*)?(?:remove(?: from (?:my |your )?wishlist)?|удалить|видалити|usuń|entfernen|supprimer|eliminar|remover|rimuovi)$/iu;
const wishlistAddedPattern = /^(?:added on|добавлено|додано|dodano|hinzugefügt|ajouté|añadido|adicionado|aggiunto|添加于|新增於|追加日|찜한\s*날짜)(?!\p{L})/iu;

function isIgnoredWishlistPreviewNode(node) {
  return Boolean(node.closest('a, button, [role="button"], .sdp-panel, .sdp-preview-trigger, .sdp-preview-card-actions, ._5obTMJByPr0-, .purchase_area'));
}

function wishlistOwnText(node) {
  let text = '';
  for (const child of node.childNodes) {
    if (child.nodeType === Node.TEXT_NODE) text += child.nodeValue;
  }
  return text.trim();
}

function findWishlistAddedHost(row) {
  const legacy = row.querySelector('.addedon');
  if (legacy && !isIgnoredWishlistPreviewNode(legacy)) return legacy;

  const candidates = [...row.querySelectorAll('div, span, p, time')].filter(node => {
    if (isIgnoredWishlistPreviewNode(node)) return false;
    const text = node.textContent.trim();
    if (text.length < 6 || text.length > 80) return false;
    const childElements = [...node.children].filter(child => !child.classList.contains('sdp-preview-trigger'));
    return !childElements.length || Boolean(wishlistOwnText(node));
  });

  let added = candidates.find(node => wishlistAddedPattern.test(node.textContent.trim()));
  if (added && !/\d/.test(added.textContent)) {
    const parent = added.parentElement;
    if (parent && parent !== row && !parent.matches('.PE-3oq-yIvg-, .P-zVPa2bdmQ-, .wishlist_row') &&
        !isIgnoredWishlistPreviewNode(parent) && !parent.querySelector('a, button, [role="button"]') &&
        /\d/.test(parent.textContent) && parent.textContent.trim().length <= 80) {
      added = parent;
    }
  }
  if (!added) {
    const card = row.querySelector(':scope > .PE-3oq-yIvg-') || row;
    const cardRect = card.getBoundingClientRect();
    if (cardRect.width > 0 && cardRect.height > 0) {
      const topRight = candidates.map(node => ({node, rect: node.getBoundingClientRect()})).filter(({node, rect}) =>
        rect.width > 0 && rect.height > 0 && /\d/.test(node.textContent) &&
        rect.top < cardRect.top + cardRect.height * 0.42 &&
        rect.left >= cardRect.left + cardRect.width * 0.5
      ).sort((a, b) => a.rect.top - b.rect.top || b.rect.right - a.rect.right);
      added = topRight[0]?.node;
    }
  }
  if (!added) return null;

  const parent = added.parentElement;
  if (parent && parent !== row && !parent.matches('.PE-3oq-yIvg-, .P-zVPa2bdmQ-, .wishlist_row') &&
      !isIgnoredWishlistPreviewNode(parent) && !wishlistOwnText(parent)) {
    const siblings = [...parent.children].filter(child => child !== added && !child.classList.contains('sdp-preview-trigger'));
    if (!siblings.length) return parent;
  }
  return added;
}

function clearWishlistPreviewHost(entry) {
  entry.previewHost?.classList.remove('sdp-preview-added-host');
  entry.previewHost = null;
}

function mountWishlistPreview(entry, coverLink, readPrice) {
  if (!wishlistPreviewsEnabled) return;
  const previewLabel = wpt('widgetPreview', 'Preview');
  let button = entry.previewButton;
  if (!button?.isConnected || entry.previewCover !== coverLink) {
    button?.remove();
    button = regionalElement('button', 'sdp-preview-trigger', previewLabel);
    button.type = 'button';
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-label', `${previewLabel} ${entry.title || 'game'}`);
    button.addEventListener('click', () => {
      const image = coverLink?.querySelector('img');
      openWishlistPreview(entry, button, readPrice, steamPreviewMedia(image?.currentSrc || image?.src));
    });
    entry.previewButton = button;
    entry.previewCover = coverLink;
  } else if (button.textContent !== previewLabel) {
    button.textContent = previewLabel;
    button.setAttribute('aria-label', `${previewLabel} ${entry.title || 'game'}`);
  }
  if (!entry.previewRemove?.isConnected && Date.now() >= (entry.previewNextRemoveCheck || 0)) {
    entry.previewNextRemoveCheck = Date.now() + 8_000;
    entry.previewRemove = [...entry.anchor.querySelectorAll('button, a, [role="button"], [title], [aria-label]')].find(control =>
      wishlistRemovePattern.test(
        (control.getAttribute('aria-label') || control.getAttribute('title') || control.textContent).trim()));
  }
  const remove = entry.previewRemove?.closest('button, a, [role="button"]') || entry.previewRemove;
  if (remove?.isConnected && !remove.parentElement.closest('button, a')) {
    clearWishlistPreviewHost(entry);
    entry.previewActions?.remove();
    if (button.nextElementSibling !== remove) remove.before(button);
    return;
  }
  if ((!entry.previewHost?.isConnected || !entry.anchor.contains(entry.previewHost)) &&
      Date.now() >= (entry.previewNextAddedCheck || 0)) {
    entry.previewNextAddedCheck = Date.now() + 500;
    clearWishlistPreviewHost(entry);
    entry.previewHost = findWishlistAddedHost(entry.anchor);
  }
  const addedHost = entry.previewHost;
  if (addedHost?.isConnected && entry.anchor.contains(addedHost) && !addedHost.closest('button, a')) {
    entry.previewActions?.remove();
    addedHost.classList.add('sdp-preview-added-host');
    if (button.parentElement !== addedHost || addedHost.lastElementChild !== button) addedHost.append(button);
    return;
  }
  clearWishlistPreviewHost(entry);
  const fallbackParent = entry.anchor.querySelector('.PE-3oq-yIvg- .P-zVPa2bdmQ-') || entry.anchor;
  if (!entry.previewActions?.isConnected || entry.previewActions.parentElement !== fallbackParent) {
    entry.previewActions?.remove();
    entry.previewActions = regionalElement('div', 'sdp-preview-card-actions');
    fallbackParent.append(entry.previewActions);
  }
  if (button.parentElement !== entry.previewActions) entry.previewActions.append(button);
}

function openWishlistPreview(entry, trigger, readPrice, coverUrl) {
  activeWishlistPreview?.close();
  const appid = entry.item.id;
  const request = new AbortController();
  const dialog = regionalElement('dialog', 'sdp-wishlist-preview');
  activeWishlistPreview = dialog;
  dialog.setAttribute('aria-labelledby', 'sdp-preview-heading');
  const title = regionalElement('h2', '', entry.title || 'Game preview');
  title.id = 'sdp-preview-heading';
  const close = regionalElement('button', 'sdp-preview-close');
  close.type = 'button';
  close.setAttribute('aria-label', wpt('widgetClosePreview', 'Close preview'));
  close.autofocus = true;
  const dismiss = () => {
    if (dialog.classList.contains('sdp-preview-closing')) return;
    const duration = sdpAnimationTime(dialog, '--sdp-exit-ms', 180);
    if (!duration) {
      dialog.close();
      return;
    }
    dialog.classList.add('sdp-preview-closing');
    request.abort();
    media.querySelector('video')?.pause();
    closeTimer = setTimeout(() => dialog.close(), duration);
  };
  let closeTimer;
  close.addEventListener('click', dismiss);
  const header = regionalElement('header', 'sdp-preview-header');
  const identity = regionalElement('div', 'sdp-preview-identity');
  if (coverUrl) {
    const cover = regionalElement('img', 'sdp-preview-cover');
    cover.src = coverUrl;
    cover.alt = '';
    identity.append(cover);
  }
  identity.append(title);
  header.append(identity, close);
  const body = regionalElement('div', 'sdp-preview-body');
  const main = regionalElement('div', 'sdp-preview-main');
  const media = regionalElement('div', 'sdp-preview-media sdp-preview-media-loading');
  media.append(regionalElement('span', 'sdp-loading-heading', wpt('widgetLoadingMedia', 'Loading trailer and screenshots…')));
  const overview = regionalElement('section', 'sdp-preview-overview');
  overview.hidden = true;
  const details = regionalElement('aside', 'sdp-preview-details');
  const priceBox = regionalElement('section', 'sdp-preview-summary sdp-preview-offer');
  const price = regionalElement('div', 'sdp-preview-price', wpt('widgetCheckingPrice', 'Checking price…'));
  priceBox.append(regionalElement('h3', '', wpt('widgetBestPrice', 'Best price')), price);
  const reviewsBox = regionalElement('section', 'sdp-preview-summary');
  const reviews = regionalElement('div', 'sdp-preview-status', wpt('widgetLoadingReviews', 'Loading reviews…'));
  reviewsBox.append(regionalElement('h3', '', wpt('widgetSteamReviews', 'Steam reviews')), reviews);
  for (const status of [price, reviews]) status.setAttribute('aria-live', 'polite');
  const store = regionalElement('a', 'sdp-preview-store', wpt('widgetViewOnSteam', 'View on Steam →'));
  store.href = `https://store.steampowered.com/app/${appid}/`;
  details.append(priceBox, reviewsBox, store);
  sendReviewMessage('review-settings').then(settings => {
    if (!settings || !dialog.open) return;
    main.append(createReviewExplorer(appid, settings, true, request.signal));
  });
  main.append(media, overview);
  body.append(main, details);
  const scroll = regionalElement('div', 'sdp-preview-scroll sdp-popup-scroll sdp-scrollbar');
  scroll.append(body);
  dialog.append(header, scroll);
  dialog.addEventListener('cancel', event => {
    event.preventDefault();
    dismiss();
  });
  dialog.addEventListener('click', event => {
    if (event.target === dialog) {
      const bounds = dialog.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right ||
          event.clientY < bounds.top || event.clientY > bounds.bottom) dismiss();
    }
  });
  dialog.addEventListener('close', () => {
    clearTimeout(closeTimer);
    request.abort();
    media.dispatchEvent(new Event('sdp:stop-trailer'));
    dialog.remove();
    if (activeWishlistPreview === dialog) {
      activeWishlistPreview = null;
      if (trigger.isConnected) trigger.focus({preventScroll: true});
    }
  }, {once: true});
  document.body.append(dialog);
  dialog.showModal();

  const signal = AbortSignal.any([request.signal, AbortSignal.timeout(9_000)]);
  const loadJson = async path => {
    const response = await fetch(path, {signal});
    if (!response.ok) throw new Error('Steam store unavailable');
    return response.json();
  };
  loadJson(`/api/appdetails?appids=${appid}&l=english`).then(payload => {
    if (!dialog.open || request.signal.aborted) return;
    const info = payload?.[appid]?.data;
    if (!info) throw new Error('Missing Steam media');
    const requirements = wishlistPreviewRequirements(info.pc_requirements);
    if (requirements) store.before(requirements);
    if (Number(info.required_age) > 0 || info.content_descriptors?.ids?.some(id => [3, 4].includes(id))) {
      media.textContent = 'Open the Steam store page to view this game’s media.';
      return;
    }
    renderWishlistPreviewMedia(media, info);
    renderWishlistPreviewOverview(overview, info);
  }).catch(() => {
    if (dialog.open && !request.signal.aborted) media.textContent = 'Steam media is unavailable.';
  }).finally(() => media.classList.remove('sdp-preview-media-loading'));
  chrome.runtime.sendMessage({type: 'deal-panel:wishlist-reviews', id: appid, country: steamPageCountry()}).then(summary => {
    if (!dialog.open || request.signal.aborted) return;
    if (!summary?.review_count || !Number.isFinite(summary.percent_positive)) {
      reviews.textContent = 'No Steam review summary available.';
      return;
    }
    renderWishlistReviews(reviews, summary);
  }).catch(() => { if (dialog.open && !request.signal.aborted) reviews.textContent = 'Steam reviews are unavailable.'; });
  let priceRevision = 0;
  async function updatePrice() {
    const revision = ++priceRevision;
    priceBox.hidden = !wishlistPricesVisible();
    if (priceBox.hidden) return;
    const result = await readPrice().catch(() => null);
    if (!dialog.open || request.signal.aborted || revision !== priceRevision) return;
    if (!result) {
      price.textContent = 'Best price unavailable.';
      return;
    }
    result.link.classList.add('sdp-preview-price-value');
    price.replaceChildren(result.link, regionalElement('span', '', result.seller));
  }
  entry.anchor.addEventListener('sdp:wishlist-price-change', updatePrice, {signal: request.signal});
  const priceSetting = new MutationObserver(updatePrice);
  priceSetting.observe(document.documentElement, {attributes: true, attributeFilter: ['data-sdp-wishlist-prices']});
  request.signal.addEventListener('abort', () => priceSetting.disconnect(), {once: true});
  updatePrice();
}

const wishlistPreviewModes = new Set([2, 1, 9, 24, 27, 28, 36, 37, 38, 39, 44, 47, 48, 49, 62]);

function wishlistPreviewMarkup(value) {
  if (typeof value !== 'string' || !value) return null;
  const template = document.createElement('template');
  template.innerHTML = value;
  for (const element of template.content.querySelectorAll('script, style')) element.remove();
  return template.content;
}

function wishlistPreviewText(value) {
  return wishlistPreviewMarkup(value)?.textContent.trim() || '';
}

function wishlistPreviewRequirements(requirements) {
  const groups = [];
  for (const [key, label] of [['minimum', wpt('widgetMinimum', 'Minimum')], ['recommended', wpt('widgetRecommended', 'Recommended')]]) {
    const markup = wishlistPreviewMarkup(requirements?.[key]);
    if (!markup?.textContent.trim()) continue;
    for (const line of markup.querySelectorAll('br')) line.replaceWith('\n');
    const items = [...markup.querySelectorAll('li')].map(item => item.textContent.trim());
    const specs = (items.length ? items : markup.textContent.split('\n'))
      .map(item => item.trim()).filter(item => item && !/^(?:minimum|recommended):?$/i.test(item));
    if (specs.length) groups.push([label, specs]);
  }
  if (!groups.length) return null;
  const section = regionalElement('section', 'sdp-preview-summary sdp-preview-requirements');
  section.append(regionalElement('h3', '', wpt('widgetWinRequirements', 'Windows system requirements')));
  for (const [label, specs] of groups) {
    const group = regionalElement('div');
    const list = regionalElement('ul');
    list.append(...specs.map(spec => regionalElement('li', '', spec)));
    group.append(regionalElement('h4', '', label), list);
    section.append(group);
  }
  return section;
}

function renderWishlistPreviewOverview(overview, info) {
  const description = wishlistPreviewText(info.short_description);
  const genres = (info.genres || []).map(genre => genre.description).filter(Boolean);
  const modes = (info.categories || []).filter(category => wishlistPreviewModes.has(Number(category.id)));
  const modeIds = new Set(modes.map(mode => Number(mode.id)));
  const features = modes.filter(({id}) => {
    if (Number(id) === 9) return ![38, 39, 48].some(specific => modeIds.has(specific));
    if (Number(id) === 24) return ![37, 39].some(specific => modeIds.has(specific));
    return Number(id) !== 1 || ![36, 37, 38, 39, 47, 48].some(specific => modeIds.has(specific));
  }).map(mode => mode.description).filter(Boolean);
  const platforms = Object.entries({windows: 'Windows', mac: 'macOS', linux: 'Linux'})
    .filter(([key]) => info.platforms?.[key] === true).map(([, label]) => label);
  const release = info.release_date;
  const languageSource = typeof info.supported_languages === 'string' ? info.supported_languages.split(/<br\s*\/?>/i)[0] : '';
  const languageLabels = wishlistPreviewText(languageSource).split(',').map(language => language.trim()).filter(Boolean);
  const languages = languageLabels.map(language => language.replace(/\s*\*+$/, '')).filter(Boolean);
  const voiced = languageLabels.filter(language => /\*$/.test(language)).map(language => language.replace(/\s*\*+$/, ''));
  const developers = info.developers?.filter(Boolean).join(', ');
  const publishers = info.publishers?.filter(Boolean).join(', ');
  const facts = [
    [release?.coming_soon ? 'Planned release' : 'Release date', release?.date],
    ['Developer', developers],
    ['Publisher', publishers !== developers ? publishers : null],
    ['Platforms', platforms.join(' · ')],
    ['Play modes and features', features.join(' · ')],
    ['Steam achievements', Number.isSafeInteger(info.achievements?.total) && info.achievements.total > 0 ? String(info.achievements.total) : null],
    ['DLC on Steam', Array.isArray(info.dlc) && info.dlc.length > 0 ? String(info.dlc.length) : null],
  ].filter(([, value]) => value);
  if (!description && !genres.length && !facts.length && !languages.length) return;

  overview.append(regionalElement('h3', '', wpt('widgetAboutGame', 'About the game')));
  if (genres.length) {
    const tags = regionalElement('ul', 'sdp-preview-genres');
    tags.setAttribute('aria-label', 'Genres');
    tags.append(...genres.map(genre => regionalElement('li', '', genre)));
    overview.append(tags);
  }
  if (description) overview.append(regionalElement('p', 'sdp-preview-description', description));
  if (facts.length) {
    const list = regionalElement('dl', 'sdp-preview-facts');
    for (const [label, value] of facts) {
      const fact = regionalElement('div');
      fact.append(regionalElement('dt', '', label), regionalElement('dd', '', value));
      list.append(fact);
    }
    overview.append(list);
  }
  if (languages.length) {
    const section = regionalElement('details', 'sdp-preview-languages');
    section.append(regionalElement('summary', '', wpt('widgetSupportedLanguages', `Supported languages (${languages.length})`, {count: languages.length})),
      regionalElement('p', '', languages.join(', ')));
    if (voiced.length) section.append(regionalElement('p', '', wpt('widgetFullAudio', `Full audio: ${voiced.join(', ')}`, {languages: voiced.join(', ')})));
    overview.append(section);
  }
  overview.hidden = false;
}

function renderWishlistReviews(reviews, summary) {
  const score = regionalElement('strong', 'sdp-preview-score', wpt('widgetPositivePct', `${summary.percent_positive}% positive`, {percent: summary.percent_positive}));
  const meter = regionalElement('div', 'sdp-preview-meter');
  meter.setAttribute('aria-hidden', 'true');
  const fill = regionalElement('span');
  fill.style.width = `${Math.min(100, Math.max(0, summary.percent_positive))}%`;
  meter.append(fill);
  const totals = regionalElement('span', 'sdp-preview-review-total', `${summary.review_count.toLocaleString('en-US')} total`);
  if (Number.isSafeInteger(summary.negative_count)) {
    totals.append(regionalElement('span', 'sdp-preview-negative', `${summary.negative_count.toLocaleString('en-US')} negative`));
  }
  reviews.replaceChildren(score, meter, totals);
  if (summary.review_score_label) reviews.append(regionalElement('span', 'sdp-preview-review-label', summary.review_score_label));
}

function renderWishlistPreviewMedia(media, info) {
  const screenshots = (info.screenshots || []).slice(0, 8).map(shot => ({
    full: steamPreviewMedia(shot.path_full), thumb: steamPreviewMedia(shot.path_thumbnail),
  })).filter(shot => shot.full);
  const movies = info.movies || [];
  const movie = movies.find(item => item.highlight && (item.hls_h264 || item.mp4 || item.webm)) ||
    movies.find(item => item.hls_h264 || item.mp4 || item.webm) || movies[0];
  const stream = steamPreviewMedia(movie?.hls_h264);
  const trailer = steamPreviewMedia(movie?.mp4?.max || movie?.mp4?.['480']) ||
    steamPreviewMedia(movie?.webm?.max || movie?.webm?.['480']);
  if (!movie && !screenshots.length) {
    media.textContent = 'No screenshots or trailers are available.';
    return;
  }
  const frame = regionalElement('div', 'sdp-preview-frame');
  const choices = regionalElement('div', 'sdp-preview-choices sdp-scrollbar');
  let stopPlayback = () => {};
  media.addEventListener('sdp:stop-trailer', () => stopPlayback(), {once: true});
  function addChoice(label, thumb, createMedia) {
    const button = regionalElement('button', 'sdp-preview-choice');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    if (thumb) {
      const image = regionalElement('img');
      image.src = thumb;
      image.alt = '';
      button.append(image);
    } else {
      button.textContent = label;
      button.classList.add('sdp-preview-trailer-choice');
    }
    button.addEventListener('click', () => {
      if (button.getAttribute('aria-pressed') === 'true') return;
      stopPlayback();
      choices.querySelector('[aria-pressed="true"]')?.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      const selected = createMedia();
      selected.classList.add('sdp-preview-current-media');
      frame.replaceChildren(selected);
    });
    button.setAttribute('aria-pressed', 'false');
    choices.append(button);
  }
  if (movie) {
    addChoice(wpt('widgetTrailer', 'Trailer'), '', () => {
      const playback = regionalElement('div', 'sdp-preview-playback');
      const video = regionalElement('video');
      const playWithSound = regionalElement('button', 'sdp-preview-manual-play', wishlistTrailerVolume > 0 ? 'Play with sound' : 'Play');
      playWithSound.type = 'button';
      const autoplay = document.documentElement.dataset.sdpTrailerAutoplay !== 'off';
      playWithSound.hidden = autoplay;
      playback.append(video, playWithSound);
      let player;
      video.controls = true;
      video.autoplay = autoplay;
      video.preload = autoplay ? 'auto' : 'metadata';
      video.playsInline = true;
      video.defaultMuted = false;
      video.muted = false;
      video.volume = wishlistTrailerVolume;
      let lastVolume = video.volume;
      const saveVolume = () => {
        if (video.volume === lastVolume) return;
        lastVolume = video.volume;
        wishlistTrailerVolumeChanged = true;
        wishlistTrailerVolume = lastVolume;
        chrome.runtime.sendMessage({type: 'deal-panel:wishlist-trailer-volume', volume: lastVolume}).catch(() => {});
      };
      video.addEventListener('volumechange', saveVolume);
      video.poster = steamPreviewMedia(movie.thumbnail);
      const play = () => {
        if (!frame.contains(playback)) return;
        video.play().catch(error => {
          if (error.name === 'NotAllowedError' && frame.contains(playback)) playWithSound.hidden = false;
        });
      };
      playWithSound.addEventListener('click', () => {
        video.muted = false;
        play();
      });
      video.addEventListener('playing', () => { playWithSound.hidden = true; });
      if (autoplay) {
        video.addEventListener('canplay', play, {once: true});
        queueMicrotask(play);
      }
      const errorMessage = () => regionalElement('p', 'sdp-preview-playback-error', 'Trailer is unavailable.');
      const fallback = () => {
        if (frame.contains(playback)) {
          stopPlayback();
          frame.replaceChildren(errorMessage());
        }
      };
      stopPlayback = () => {
        stopPlayback = () => {};
        saveVolume();
        player?.destroy();
        video.removeEventListener('canplay', play);
        video.removeEventListener('volumechange', saveVolume);
        video.onerror = null;
        video.pause();
        video.removeAttribute('src');
        video.load();
      };
      video.onerror = fallback;
      const direct = trailer || (stream && video.canPlayType('application/vnd.apple.mpegurl') ? stream : '');
      if (stream && globalThis.Hls?.isSupported()) {
        player = new globalThis.Hls({enableWorker: false, capLevelToPlayerSize: true});
        player.on(globalThis.Hls.Events.ERROR, (_, data) => {
          if (!data.fatal || !frame.contains(playback)) return;
          if (!direct) {
            fallback();
            return;
          }
          player.destroy();
          player = null;
          const resume = autoplay || !video.paused;
          video.src = direct;
          if (resume) play();
        });
        player.loadSource(stream);
        player.attachMedia(video);
      } else if (direct) {
        video.src = direct;
      } else {
        return errorMessage();
      }
      return playback;
    });
  }
  for (const [index, screenshot] of screenshots.entries()) {
    const label = `Screenshot ${index + 1}`;
    addChoice(label, screenshot.thumb || screenshot.full, () => {
      const image = regionalElement('img');
      image.alt = label;
      image.src = screenshot.full;
      return image;
    });
  }
  media.replaceChildren(frame, choices);
  const first = choices.querySelector('button');
  if (first) first.click();
}
