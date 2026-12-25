'use strict';

const reviewAiModels = Object.freeze({
  'openrouter:baidu/ernie-5.5-flash-preview:free': {name: 'ERNIE 5.5 Flash', tokens: 3, quality: 4, output: 1200},
  'openrouter:nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free': {name: 'Nemotron 3 Nano Omni', tokens: 3, quality: 3, output: 1300},
  'openrouter:nvidia/nemotron-3.5-super-vl:free': {name: 'Nemotron 3.5 Super VL', tokens: 4, quality: 4, output: 1400},
  'openrouter:nvidia/nemotron-3-ultra-550b-a55b:free': {name: 'Nemotron 3 Ultra', tokens: 5, quality: 5, output: 1800},
});
const dealThemes = Object.freeze({
  steam: 'Steam', better: 'Steam Better', glass: 'Steam Glass',
  minimal: 'Steam Minimalism Dark',
  retro: 'Steam Retro', custom: 'Custom',
});
function dealTheme(value) {
  if (value === 'oled' || value === 'minimal-light') return 'minimal';
  return typeof value === 'string' && Object.hasOwn(dealThemes, value) ? value : 'better';
}
const reviewAiLanguages = Object.freeze({
  english: 'English',
  russian: 'Russian',
  ukrainian: 'Ukrainian',
  polish: 'Polish',
  german: 'German',
  french: 'French',
  spanish: 'Spanish',
  portuguese: 'Portuguese',
  italian: 'Italian',
  turkish: 'Turkish',
  chinese: 'Simplified Chinese',
  japanese: 'Japanese',
  korean: 'Korean',
});
const maxReviewTokens = 10;
const reviewCloudProviders = Object.freeze({
  anymodel: {name: 'AnyModel', keysSetting: 'reviewAnyModelKeys', modelSetting: 'reviewAnyModelModel',
    model: 'am/free', keyUrl: 'https://anymodel.org/app/register', endpoint: 'https://anymodel.org/v1/chat/completions',
    note: 'AnyModel’s free router still requires a positive account balance.'},
  openrouter: {name: 'OpenRouter', keySetting: 'reviewOpenRouterKey', keysSetting: 'reviewOpenRouterKeys', modelSetting: 'reviewOpenRouterModel',
    model: 'openrouter/free', keyUrl: 'https://openrouter.ai/keys',
    endpoint: 'https://openrouter.ai/api/v1/chat/completions'},
  gemini: {name: 'Google Gemini', keySetting: 'reviewGeminiKey', keysSetting: 'reviewGeminiKeys', modelSetting: 'reviewGeminiModel',
    model: 'gemini-3.1-flash-lite', keyUrl: 'https://aistudio.google.com/app/apikey',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions'},
  groq: {name: 'Groq', keySetting: 'reviewGroqKey', keysSetting: 'reviewGroqKeys', modelSetting: 'reviewGroqModel',
    model: 'openai/gpt-oss-20b', keyUrl: 'https://console.groq.com/keys',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions'},
  deepseek: {name: 'DeepSeek', keysSetting: 'reviewDeepSeekKeys', modelSetting: 'reviewDeepSeekModel',
    model: 'deepseek-flash', keyUrl: 'https://platform.deepseek.com/api_keys',
    endpoint: 'https://api.deepseek.com/chat/completions'},
  mistral: {name: 'Mistral AI', keysSetting: 'reviewMistralKeys', modelSetting: 'reviewMistralModel',
    model: 'mistral-small-latest', keyUrl: 'https://console.mistral.ai/api-keys',
    endpoint: 'https://api.mistral.ai/openai/v1/chat/completions'},
  cerebras: {name: 'Cerebras', keysSetting: 'reviewCerebrasKeys', modelSetting: 'reviewCerebrasModel',
    model: 'qwen-3.8-27b', keyUrl: 'https://cloud.cerebras.ai',
    endpoint: 'https://api.cerebras.ai/v1/chat/completions'},
});
const searchPriceSteps = Object.freeze([10, 100, 500, 1000, 2000]);

const dealSettingsDefaults = Object.freeze({
  key: '',
  region: 'auto',
  showKeyshops: true,
  showHigherKeyshop: true,
  showHomeKeyPrices: true,
  showSearchKeyPrices: true,
  showCreatorKeyPrices: true,
  showWishlistKeyPrices: true,
  showWishlistSortBar: true,
  showCartKeyPrices: true,
  showRegionalPrices: true,
  showDiscountPercent: true,
  showSearchPriceRange: true,
  showReleaseReviewFilters: true,
  showSearchReviewPercent: true,
  showPlayerCount: true,
  showDrmWarnings: true,
  autoSkipAgeGate: true,
  showWishlistPreviews: true,
  autoplayWishlistTrailers: true,
  showReviewExplorer: true,
  showReviewAuthorInfo: true,
  enableReviewAi: true,
  autoReviewSummary: true,
  reviewAiTokens: [],
  reviewAiProvider: '',
  ...Object.fromEntries(Object.values(reviewCloudProviders).flatMap(provider =>
    [[provider.keysSetting, null], [provider.modelSetting, '']])),
  reviewAiModel: 'openrouter:baidu/ernie-5.5-flash-preview:free',
  reviewAiLanguage: 'english',
  uiLanguage: 'auto',
  theme: 'better',
  customStyles: {active: '', presets: []},
  themeAnimations: true,
  showLibraryRoulette: true,
  showWishlistRoulette: true,
  rouletteSound: true,
  rouletteSpeed: 'normal',
  showUpdateSizes: true,
  showDealCard: true,
  showRating: true,
  showCopyDeal: true,
  showTopOffers: false,
  showSellerPromoCodes: false,
  showCheckoutBreakdown: false,
  showRetailHistory: false,
  showKeyshopHistory: false,
  windowHelperCode: ''
});

function validWindowHelperCode(value) {
  return typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
}

function savedRouletteSpeed(value) {
  return ['super-fast', 'fast', 'normal', 'slow'].includes(value) ? value : dealSettingsDefaults.rouletteSpeed;
}

function validReviewModel(value) {
  return typeof value === 'string' && Object.hasOwn(reviewAiModels, value);
}

function savedReviewModel(value) {
  if (validReviewModel(value)) return value;
  const canonical = 'openrouter:' + value;
  if (validReviewModel(canonical)) return canonical;
  return dealSettingsDefaults.reviewAiModel;
}

function validReviewToken(value) {
  return typeof value === 'string' && /^[A-Za-z0-9._~+/=-]{12,2048}$/.test(value);
}

function reviewTokens(settings) {
  const saved = Array.isArray(settings.reviewAiTokens) ? settings.reviewAiTokens : [];
  return [...new Set([...saved, settings.reviewAiToken].filter(validReviewToken))].slice(0, maxReviewTokens);
}

function reviewCloudTokens(settings, provider) {
  const saved = settings[provider.keysSetting];
  const values = Array.isArray(saved) ? saved : provider.keySetting ? [settings[provider.keySetting]] : [];
  return [...new Set(values.filter(validReviewToken))].slice(0, maxReviewTokens);
}

function validReviewProvider(id) {
  return id === 'local' || id === 'puter' || Object.hasOwn(reviewCloudProviders, id);
}

function validReviewModelId(value) {
  return typeof value === 'string' && /^[A-Za-z0-9][A-Za-z0-9./_:-]{0,159}$/.test(value);
}

function reviewProviderConfig(settings) {
  const puterTokens = reviewTokens(settings);
  const id = validReviewProvider(settings.reviewAiProvider) ? settings.reviewAiProvider
    : puterTokens.length ? 'puter' : 'local';
  if (id === 'local') return {id, name: 'Local summary', tokens: []};
  if (id === 'puter') {
    const model = savedReviewModel(settings.reviewAiModel);
    return {id, name: 'Puter', model, modelName: reviewAiModels[model].name, tokens: puterTokens};
  }
  const provider = reviewCloudProviders[id];
  const model = settings[provider.modelSetting];
  return {id, name: provider.name, model: validReviewModelId(model) ? model : provider.model,
    tokens: reviewCloudTokens(settings, provider)};
}

async function readDealSettings() {
  const {dealSettings} = await chrome.storage.local.get('dealSettings');
  return {...dealSettingsDefaults, ...dealSettings};
}
