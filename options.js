'use strict';

const form = document.querySelector('#settings');
const keyInput = document.querySelector('#api-key');
const regionInput = document.querySelector('#region');
const keyshopsInput = document.querySelector('#show-keyshops');
const higherKeyshopInput = document.querySelector('#show-higher-keyshop');
const regionalPricesInput = document.querySelector('#show-regional-prices');
const wishlistPreviewsInput = document.querySelector('#show-wishlist-previews');
const libraryRouletteInput = document.querySelector('#show-library-roulette');
const wishlistRouletteInput = document.querySelector('#show-wishlist-roulette');
const rouletteSoundInput = document.querySelector('#roulette-sound');
const rouletteSpeedInput = document.querySelector('#roulette-speed');
const ratingInput = document.querySelector('#show-rating');
const topOffersInput = document.querySelector('#show-top-offers');
const sellerPromoCodesInput = document.querySelector('#show-seller-promo-codes');
const checkoutBreakdownInput = document.querySelector('#show-checkout-breakdown');
const retailHistoryInput = document.querySelector('#retail-history');
const keyshopHistoryInput = document.querySelector('#keyshop-history');
const windowHelperInput = document.querySelector('#window-helper-code');
const reviewExplorerInput = document.querySelector('#show-review-explorer');
const reviewAiInput = document.querySelector('#enable-review-ai');
const reviewProviderInput = document.querySelector('#review-provider');
const reviewProviderHelp = document.querySelector('#review-provider-help');
const puterSettings = document.querySelector('#review-puter-settings');
const autoReviewSummaryInput = document.querySelector('#auto-review-summary');
const reviewModelInput = document.querySelector('#review-model');
const reviewLanguageInput = document.querySelector('#review-language');
const uiLanguageInput = document.querySelector('#ui-language');
const resetSettingsButton = document.querySelector('#reset-settings');
const resetSettingsConfirm = document.querySelector('#reset-settings-confirm');
const confirmResetButton = document.querySelector('#confirm-reset-settings');
const cancelResetButton = document.querySelector('#cancel-reset-settings');
const reviewTokenInput = document.querySelector('#review-token');
const backupTokens = document.querySelector('#review-backup-tokens');
const addToken = document.querySelector('#add-review-token');
const themeEditor = createThemeEditor(form);
const reviewCheck = document.querySelector('#check-review-ai');
const reviewCheckAll = document.querySelector('#check-review-models');
const reviewAiStatus = document.querySelector('#review-ai-status');
const modelTestResults = document.querySelector('#model-test-results');
const status = document.querySelector('#status');
const cloudFields = new Map();
const reviewFieldsBySetting = new Map();
const puterKeyGroup = {key: reviewTokenInput, backups: backupTokens, add: addToken, label: 'Puter token', backupLabel: 'Backup token'};
const reviewKeyGroups = new Map([['reviewAiTokens', puterKeyGroup]]);
for (const [id, provider] of Object.entries(reviewCloudProviders)) {
  reviewProviderInput.add(new Option(provider.name, id));
  const section = document.querySelector('#review-cloud-fields').content.firstElementChild.cloneNode(true);
  const [key, model] = section.querySelectorAll('input');
  const [keyLabel, modelLabel] = section.querySelectorAll('label');
  for (const [field, label, setting] of [[key, keyLabel, provider.keysSetting], [model, modelLabel, provider.modelSetting]]) {
    field.id = setting;
    field.dataset.setting = setting;
    label.htmlFor = setting;
  }
  reviewFieldsBySetting.set(provider.modelSetting, model);
  keyLabel.textContent = provider.name + ' API key';
  model.placeholder = provider.model;
  section.querySelector('a').href = provider.keyUrl;
  document.querySelector('#review-cloud-settings').append(section);
  const group = {key, model, section, backups: section.querySelector('.review-backup-tokens'),
    add: section.querySelector('.integration-check button'), label: provider.name + ' API key', backupLabel: 'Backup key'};
  addKeyEye(key, group.label);
  cloudFields.set(id, group);
  reviewKeyGroups.set(provider.keysSetting, group);
}
const switchFields = {
  showKeyshops: keyshopsInput, showHigherKeyshop: higherKeyshopInput, showRegionalPrices: regionalPricesInput,
  showHomeKeyPrices: document.querySelector('#show-home-key-prices'),
  showSearchKeyPrices: document.querySelector('#show-search-key-prices'),
  showCreatorKeyPrices: document.querySelector('#show-creator-key-prices'),
  showWishlistKeyPrices: document.querySelector('#show-wishlist-key-prices'),
  showWishlistSortBar: document.querySelector('#show-wishlist-sort-bar'),
  showCartKeyPrices: document.querySelector('#show-cart-key-prices'),
  showWishlistPreviews: wishlistPreviewsInput, showReviewExplorer: reviewExplorerInput, enableReviewAi: reviewAiInput,
  showReviewAuthorInfo: document.querySelector('#show-review-author-info'),
  autoReviewSummary: autoReviewSummaryInput, showLibraryRoulette: libraryRouletteInput,
  showWishlistRoulette: wishlistRouletteInput, rouletteSound: rouletteSoundInput,
  showDealCard: document.querySelector('#show-deal-card'),
  showRating: ratingInput,
  showCopyDeal: document.querySelector('#show-copy-deal'),
  showTopOffers: topOffersInput, showSellerPromoCodes: sellerPromoCodesInput, showCheckoutBreakdown: checkoutBreakdownInput,
  showRetailHistory: retailHistoryInput, showKeyshopHistory: keyshopHistoryInput,
  showSearchPriceRange: document.querySelector('#search-price-range'),
  showReleaseReviewFilters: document.querySelector('#release-review-filters'),
  showSearchReviewPercent: document.querySelector('#show-search-review-percent'),
  showPlayerCount: document.querySelector('#show-player-count'),
  showDrmWarnings: document.querySelector('#show-drm-warnings'),
  autoSkipAgeGate: document.querySelector('#auto-skip-age-gate'),
  showDiscountPercent: document.querySelector('#show-discount-percent'),
  themeAnimations: document.querySelector('#theme-animations'),
  autoplayWishlistTrailers: document.querySelector('#wishlist-trailer-autoplay'),
  showUpdateSizes: document.querySelector('#show-update-sizes'),
};
for (const [key, field] of Object.entries(switchFields)) field.dataset.setting = key;
for (const [key, field] of Object.entries({key: keyInput, region: regionInput, reviewAiModel: reviewModelInput,
  reviewAiLanguage: reviewLanguageInput, uiLanguage: uiLanguageInput, reviewAiTokens: reviewTokenInput, windowHelperCode: windowHelperInput,
  rouletteSpeed: rouletteSpeedInput, reviewAiProvider: reviewProviderInput})) {
  field.dataset.setting = key;
}
let ready = false;
let checkingModels = false;
const pendingText = new Map();
const revisions = new Map();
const issues = new Map();
const modelsByTokenUse = Object.entries(reviewAiModels).sort(([, left], [, right]) =>
  left.tokens - right.tokens || left.name.localeCompare(right.name, 'en'));
document.querySelector('#version').textContent = `Version ${chrome.runtime.getManifest().version}`;
const codes = 'AU BE BR CA CH DE DK ES EU FI FR GB IE IT NL NO PL SE US'.split(' ');
const regionNames = new Intl.DisplayNames(['en'], {type: 'region'});

const regions = codes.map(code => [code.toLowerCase(), regionNames.of(code)]);
regions.sort((left, right) => left[1].localeCompare(right[1], 'en'));
for (const [code, label] of regions) regionInput.add(new Option(label, code));
for (const [id, model] of modelsByTokenUse) {
  const option = new Option(`${model.name}  ${'⚡'.repeat(model.tokens)}  ${'🧠'.repeat(model.quality)}`, id);
  option.setAttribute('aria-label', `${model.name}, estimated token use ${model.tokens} of 5, summary quality ${model.quality} of 5`);
  reviewModelInput.add(option);
}
reviewModelInput.value = dealSettingsDefaults.reviewAiModel;
const pages = [...form.querySelectorAll('[data-settings-page]')];
const pageLinks = [...document.querySelectorAll('.settings-nav a')];
function openSettingsPage() {
  const target = document.getElementById(location.hash.slice(1))?.closest('[data-settings-page]') ?? pages[0];
  for (const page of pages) page.hidden = page !== target;
  for (const link of pageLinks) {
    if (document.getElementById(link.hash.slice(1))?.closest('[data-settings-page]') === target) {
      link.setAttribute('aria-current', 'page');
    } else link.removeAttribute('aria-current');
  }
}
addEventListener('hashchange', () => {
  openSettingsPage();
  scrollTo(0, 0);
});
openSettingsPage();

const settingsFind = document.querySelector('#settings-find');
const settingsFindResults = document.querySelector('#settings-find-results');
const settingsFindStatus = document.querySelector('#settings-find-status');
const settingsFindMatches = document.querySelector('#settings-find-matches');
const searchableFields = [...Object.values(switchFields), uiLanguageInput, keyInput, regionInput, reviewTokenInput,
  reviewModelInput, reviewProviderInput, reviewLanguageInput, windowHelperInput, rouletteSpeedInput];

function getSearchableSettings() {
  return searchableFields.map(field => {
    const label = field.labels[0]?.textContent.trim();
    const page = field.closest('[data-settings-page]');
    const link = pageLinks.find(item => document.getElementById(item.hash.slice(1))?.closest('[data-settings-page]') === page);
    const heading = field.closest('.settings-card')?.querySelector('h2')?.textContent.trim();
    return {field, label, link, terms: `${label} ${heading} ${link?.textContent}`.toLowerCase()};
  }).filter(item => item.label && item.link);
}

function renderSettingsMatches() {
  const words = settingsFind.value.toLowerCase().trim().split(/\s+/).filter(Boolean);
  settingsFindResults.hidden = !words.length;
  if (!words.length) {
    settingsFindMatches.replaceChildren();
    return;
  }
  const matches = getSearchableSettings().filter(item => words.every(word => item.terms.includes(word)));
  settingsFindStatus.textContent = matches.length ? sdpT('settingsFound', uiLanguageInput.value, {count: matches.length}) :
    sdpT('settingsNotFound', uiLanguageInput.value);
  settingsFindMatches.replaceChildren(...matches.map(({field, label, link}) => {
    const row = document.createElement('li');
    const button = document.createElement('button');
    button.type = 'button';
    const section = document.createElement('small');
    section.textContent = link.textContent;
    button.append(label, section);
    button.addEventListener('click', () => {
      settingsFind.value = '';
      renderSettingsMatches();
      if (location.hash !== link.hash) history.pushState(null, '', link.hash);
      openSettingsPage();
      const target = field.disabled ? field.labels[0] : field;
      target.scrollIntoView({block: 'center'});
      if (!field.disabled) field.focus({preventScroll: true});
    });
    row.append(button);
    return row;
  }));
}

settingsFind.addEventListener('input', renderSettingsMatches);
settingsFind.addEventListener('keydown', event => {
  const first = settingsFindMatches.querySelector('button');
  if (event.key === 'Escape') {
    settingsFind.value = '';
    renderSettingsMatches();
  } else if (first && (event.key === 'Enter' || event.key === 'ArrowDown')) {
    event.preventDefault();
    if (event.key === 'Enter') first.click();
    else first.focus();
  }
});

function followSettingsDestination(destination) {
  if (!['reviews', 'connection', 'helper'].includes(destination?.section) || destination.expires <= Date.now()) return;
  location.hash = destination.section;
  chrome.storage.local.remove('dealSettingsDestination').catch(() => {});
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local') followSettingsDestination(changes.dealSettingsDestination?.newValue);
});
if (!location.hash) {
  chrome.storage.local.get('dealSettingsDestination').then(({dealSettingsDestination}) => {
    if (!location.hash) followSettingsDestination(dealSettingsDestination);
  }).catch(() => {});
}

function tokenFields(group) {
  return [group.key, ...group.backups.querySelectorAll('input')];
}

function renumberTokens(group) {
  for (const [index, field] of [...group.backups.children].entries()) {
    field.querySelector('label').textContent = group.backupLabel + ' ' + (index + 2);
  }
  syncReviewOptions();
}

function addKeyEye(input, label) {
  const eye = document.querySelector('.key-toggle[aria-controls="review-token"]').cloneNode(true);
  eye.setAttribute('aria-controls', input.id);
  eye.setAttribute('aria-label', 'Show ' + label);
  eye.setAttribute('aria-pressed', 'false');
  eye.title = 'Show ' + label;
  input.after(eye);
  togglePassword(input, label, eye);
}

let tokenSerial = 0;
function appendBackupToken(group, value = '') {
  if (tokenFields(group).length >= maxReviewTokens) return;
  const field = document.createElement('div');
  field.className = 'field review-backup-token';
  const title = document.createElement('label');
  const input = group.key.cloneNode();
  input.id = group.key.id + '-extra-' + ++tokenSerial;
  input.type = 'password';
  input.value = value;
  title.htmlFor = input.id;
  const row = document.createElement('div');
  row.className = 'key-field';
  row.append(input);
  addKeyEye(input, group.label);
  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'secondary-button';
  remove.dataset.i18n = 'removeBtn';
  remove.textContent = sdpT('removeBtn', uiLanguageInput.value);
  remove.addEventListener('click', () => {
    field.remove();
    renumberTokens(group);
    saveSetting(group.key.dataset.setting);
  });
  field.append(title, row, remove);
  group.backups.append(field);
  renumberTokens(group);
  return input;
}
for (const group of reviewKeyGroups.values()) {
  group.add.addEventListener('click', () => appendBackupToken(group)?.focus());
}

function loadReviewKeys(group, tokens) {
  group.backups.replaceChildren();
  group.key.value = tokens[0] || '';
  for (const token of tokens.slice(1)) appendBackupToken(group, token);
}

keyshopsInput.addEventListener('change', () => { higherKeyshopInput.disabled = !keyshopsInput.checked; });

function syncReviewOptions() {
  reviewAiInput.disabled = !reviewExplorerInput.checked;
  const editable = reviewExplorerInput.checked && reviewAiInput.checked;
  const provider = reviewProviderInput.value;
  const puter = provider === 'puter';
  const providerName = puter ? 'Puter' : reviewCloudProviders[provider]?.name;
  reviewProviderInput.disabled = !editable || checkingModels;
  puterSettings.hidden = !puter;
  for (const [id, {section, model}] of cloudFields) {
    section.hidden = id !== provider;
    model.disabled = !editable || section.hidden || checkingModels;
  }
  for (const group of reviewKeyGroups.values()) {
    const disabled = !editable || checkingModels || (group.section?.hidden ?? !puter);
    for (const input of tokenFields(group)) input.disabled = disabled;
    for (const button of group.backups.querySelectorAll('button')) button.disabled = disabled;
    group.key.parentElement.querySelector('.key-toggle').disabled = disabled;
    group.add.disabled = disabled || tokenFields(group).length >= maxReviewTokens;
  }
  reviewProviderHelp.textContent = provider === 'local'
    ? sdpT('localProviderHelp', uiLanguageInput.value)
    : [sdpT('cloudProviderHelp', uiLanguageInput.value, {provider: providerName}),
      reviewCloudProviders[provider]?.note].filter(Boolean).join(' ');
  reviewModelInput.disabled = reviewLanguageInput.disabled = autoReviewSummaryInput.disabled = !editable;
  reviewCheck.disabled = reviewCheckAll.disabled = !editable || checkingModels;
  reviewCheckAll.hidden = !puter;
}

reviewExplorerInput.addEventListener('change', syncReviewOptions);
reviewAiInput.addEventListener('change', syncReviewOptions);
reviewProviderInput.addEventListener('change', () => {
  reviewAiStatus.textContent = '';
  modelTestResults.hidden = true;
  syncReviewOptions();
});
const reviewResultLabels = {
  ready: 'Summary generated',
  'invalid-key': 'API key rejected',
  'access-denied': 'Access denied by the provider',
  'verify-email': 'Puter email confirmation required',
  quota: 'Provider allowance exhausted',
  limited: 'Provider rate limit reached',
  timeout: 'Model timed out',
  unavailable: 'Model unavailable',
  format: 'Incomplete summary returned',
  request: 'Request rejected by model',
  error: 'Could not generate a summary',
};

async function testReviewModels(all) {
  if (checkingModels) return;
  const provider = reviewProviderInput.value;
  const cloud = cloudFields.get(provider);
  const group = provider === 'puter' ? puterKeyGroup : cloud;
  const tokens = group ? [...new Set(tokenFields(group).map(input => input.value.trim()).filter(validReviewToken))] : [];
  if (provider !== 'local' && !tokens.length) {
    reviewAiStatus.textContent = 'Enter a valid API key for the selected provider.';
    return;
  }
  const selectedModel = cloud ? cloud.model.value.trim() || reviewCloudProviders[provider].model
    : provider === 'puter' ? reviewModelInput.value : '';
  if (cloud && !validReviewModelId(selectedModel)) {
    reviewAiStatus.textContent = 'Enter a valid model ID.';
    return;
  }
  const language = reviewLanguageInput.value;
  const models = all ? modelsByTokenUse.map(([id]) => id) : [selectedModel];
  checkingModels = true;
  syncReviewOptions();
  reviewAiStatus.textContent = 'Generating sample summaries…';
  modelTestResults.replaceChildren();
  modelTestResults.hidden = false;
  const keepAlive = setInterval(() => chrome.runtime.sendMessage({type: 'deal-panel:review-ai-keepalive'}).catch(() => {}), 15_000);
  try {
    let passed = 0;
    let blocked = '';
    for (const model of models) {
      if (blocked) break;
      const row = document.createElement('li');
      const name = document.createElement('strong');
      name.textContent = provider === 'local' ? 'Local summary' : reviewAiModels[model]?.name || model;
      const detail = document.createElement('span');
      detail.textContent = 'Testing…';
      row.append(name, detail);
      modelTestResults.append(row);
      const request = provider === 'local' ? {provider, language} : {provider, tokens, model, language};
      const result = await chrome.runtime.sendMessage({type: 'deal-panel:review-ai-health', ...request}).catch(() => null);
      const resultCode = result?.status || 'error';
      if (resultCode === 'ready') passed++;
      row.dataset.result = resultCode;
      detail.textContent = (reviewResultLabels[resultCode] || reviewResultLabels.error) +
        (result?.tokens ? ` · ${result.tokens.toLocaleString()} tokens in this test` : '');
      if (['invalid-key', 'verify-email', 'quota'].includes(resultCode)) blocked = detail.textContent;
    }
    reviewAiStatus.textContent = blocked || `${passed} of ${models.length} passed.`;
  } finally {
    clearInterval(keepAlive);
    checkingModels = false;
    syncReviewOptions();
  }
}
reviewCheck.addEventListener('click', () => testReviewModels(false));
reviewCheckAll.addEventListener('click', () => testReviewModels(true));

function togglePassword(input, name, toggle = document.querySelector(`.key-toggle[aria-controls="${input.id}"]`)) {
  toggle.addEventListener('click', () => {
    const visible = input.type === 'password';
    const label = `${visible ? 'Hide' : 'Show'} ${name}`;
    input.type = visible ? 'text' : 'password';
    toggle.title = label;
    toggle.setAttribute('aria-label', label);
    toggle.setAttribute('aria-pressed', String(visible));
  });
}
for (const [input, name] of [[keyInput, 'API key'], [windowHelperInput, 'pairing code'], [reviewTokenInput, 'Puter token']]) {
  togglePassword(input, name);
}

function applyAllLocalization(preference) {
  applyOptionsLocalization(preference);
  themeEditor.localize();
  syncReviewOptions();
  if (settingsFind.value.trim()) renderSettingsMatches();
}

function populateSettingsForm(dealSettings) {
  keyInput.value = dealSettings.key || '';
  regionInput.value = dealSettings.region || 'auto';
  if (!regionInput.value) regionInput.value = 'auto';
  for (const [key, field] of Object.entries(switchFields)) field.checked = Boolean(dealSettings[key]);
  higherKeyshopInput.disabled = !keyshopsInput.checked;
  windowHelperInput.value = validWindowHelperCode(dealSettings.windowHelperCode) ? dealSettings.windowHelperCode : '';
  loadReviewKeys(puterKeyGroup, reviewTokens(dealSettings));
  for (const [id, group] of cloudFields) loadReviewKeys(group, reviewCloudTokens(dealSettings, reviewCloudProviders[id]));
  reviewModelInput.value = savedReviewModel(dealSettings.reviewAiModel);
  reviewProviderInput.value = reviewProviderConfig(dealSettings).id;
  for (const [setting, field] of reviewFieldsBySetting) field.value = dealSettings[setting] || '';
  rouletteSpeedInput.value = savedRouletteSpeed(dealSettings.rouletteSpeed);
  uiLanguageInput.value = validUiLanguage(dealSettings.uiLanguage) ? dealSettings.uiLanguage : 'auto';
  themeEditor.load(dealSettings);
  document.documentElement.dataset.sdpMotion = switchFields.themeAnimations.checked ? 'on' : 'off';
  reviewLanguageInput.value = dealSettings.reviewAiLanguage;
  if (!reviewLanguageInput.value) reviewLanguageInput.value = dealSettingsDefaults.reviewAiLanguage;
  applyAllLocalization(uiLanguageInput.value);
}

Promise.all([
  readDealSettings(),
  chrome.storage.local.get('steamDetectedLanguage').catch(() => ({})),
]).then(([dealSettings, {steamDetectedLanguage}]) => {
  if (steamDetectedLanguage) document.documentElement.dataset.sdpSteamLang = steamDetectedLanguage;
  populateSettingsForm(dealSettings);
  ready = true;
}).catch(() => {
  status.textContent = 'Could not open extension settings.';
  status.dataset.error = '';
});

resetSettingsButton.addEventListener('click', () => {
  resetSettingsConfirm.hidden = false;
  cancelResetButton.focus();
});
cancelResetButton.addEventListener('click', () => {
  resetSettingsConfirm.hidden = true;
  resetSettingsButton.focus();
});
confirmResetButton.addEventListener('click', async () => {
  confirmResetButton.disabled = true;
  try {
    const ok = await chrome.runtime.sendMessage({type: 'deal-panel:reset-settings'}).catch(() => false);
    if (!ok) throw new Error('Reset failed');
    const fresh = await readDealSettings();
    issues.clear();
    populateSettingsForm(fresh);
    resetSettingsConfirm.hidden = true;
    status.toggleAttribute('data-error', false);
    status.textContent = sdpT('resetDoneStatus', uiLanguageInput.value);
  } catch {
    status.toggleAttribute('data-error', true);
    status.textContent = sdpT('resetFailedStatus', uiLanguageInput.value);
  } finally {
    confirmResetButton.disabled = false;
  }
});

function settingValue(key) {
  if (Object.hasOwn(switchFields, key)) return switchFields[key].checked;
  const keyGroup = reviewKeyGroups.get(key);
  if (keyGroup) {
    const tokens = [...new Set(tokenFields(keyGroup).map(input => input.value.trim()).filter(Boolean))];
    if (tokens.every(validReviewToken)) return tokens;
    throw new Error('Check the API keys.');
  }
  const cloudField = reviewFieldsBySetting.get(key);
  if (cloudField) {
    const value = cloudField.value.trim();
    if (!value || validReviewModelId(value)) return value;
    throw new Error('Check the model ID.');
  }
  switch (key) {
    case 'key': return keyInput.value.trim();
    case 'region': return regionInput.value;
    case 'theme': return dealTheme(form.elements.theme.value);
    case 'reviewAiModel': return savedReviewModel(reviewModelInput.value);
    case 'reviewAiProvider': return reviewProviderInput.value;
    case 'reviewAiLanguage': return reviewLanguageInput.value;
    case 'uiLanguage': return validUiLanguage(uiLanguageInput.value) ? uiLanguageInput.value : 'auto';
    case 'rouletteSpeed': return savedRouletteSpeed(rouletteSpeedInput.value);
    case 'windowHelperCode': {
      const code = windowHelperInput.value.trim().toLowerCase();
      if (!code || validWindowHelperCode(code)) return code;
      throw new Error('The pairing code must have 32 hexadecimal characters.');
    }
  }
}

function showSaveStatus() {
  const issue = issues.values().next().value;
  status.toggleAttribute('data-error', Boolean(issue));
  status.textContent = issue || '';
}

function queueTextSetting(key) {
  issues.delete(key);
  clearTimeout(pendingText.get(key));
  pendingText.set(key, setTimeout(() => saveSetting(key), 300));
  showSaveStatus();
}

async function saveSetting(key) {
  clearTimeout(pendingText.get(key));
  pendingText.delete(key);
  const revision = (revisions.get(key) || 0) + 1;
  revisions.set(key, revision);
  let value;
  try {
    value = settingValue(key);
  } catch (error) {
    issues.set(key, error.message);
    showSaveStatus();
    return;
  }
  issues.delete(key);
  if (key === 'theme') themeEditor.selectTheme(value);
  if (key === 'themeAnimations') document.documentElement.dataset.sdpMotion = value ? 'on' : 'off';
  if (key === 'uiLanguage') applyAllLocalization(value);
  showSaveStatus();
  const saved = await chrome.runtime.sendMessage({type: 'deal-panel:save-setting', key, value}).catch(() => false);
  if (!saved && revisions.get(key) === revision) {
    if (['theme', 'themeAnimations'].includes(key)) {
      const current = await readDealSettings().catch(() => null);
      if (revisions.get(key) !== revision) return;
      if (current) {
        if (key === 'theme') themeEditor.selectTheme(dealTheme(current.theme));
        else switchFields[key].checked = Boolean(current[key]);
        if (key === 'themeAnimations') document.documentElement.dataset.sdpMotion = current[key] ? 'on' : 'off';
      }
    }
    issues.set(key, 'Could not save. Edit the setting to try again.');
  }
  showSaveStatus();
}

form.addEventListener('input', event => {
  if (!ready) return;
  const field = event.target;
  const key = field.dataset.setting || (field.name === 'theme' ? 'theme' : '');
  if (!key) return;
  if (key === 'reviewAiModel' || reviewKeyGroups.has(key) || reviewFieldsBySetting.has(key)) reviewAiStatus.textContent = '';
  if (field.matches('input[type="password"], input[type="text"]')) {
    queueTextSetting(key);
  } else saveSetting(key);
});
form.addEventListener('change', event => {
  const key = event.target.dataset.setting;
  if (pendingText.has(key)) saveSetting(key);
});
function flushPendingSettings() {
  for (const key of pendingText.keys()) saveSetting(key);
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) flushPendingSettings();
});
form.addEventListener('submit', event => {
  event.preventDefault();
  flushPendingSettings();
});
