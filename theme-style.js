'use strict';

const customStyleDefaults = Object.freeze({
  background: '#151d2a', glow: '#658fb7', glow2: '#403870', surface: '#253246',
  header: '#2c3d54', raised: '#2d3d54', control: '#314560', hover: '#3f5a7b',
  border: '#4f6279', text: '#f3f7fb', muted: '#c4ced7', accent: '#94d4ff',
  positive: '#8ee6af', negative: '#ff9eae',
  glowStrength: 0, opacity: 100, borderOpacity: 100, blur: 0, saturate: 135,
  highlight: 0, shadow: 20, radius: 12, controlRadius: 8, duration: 260,
  font: 'sans', shadowStyle: 'soft', motionStyle: 'smooth', surfaceStyle: 'gradient',
});

const customStyleColors = Object.freeze([
  ['background', 'Page', 'styleColorBackground'],
  ['glow', 'Ambient light 1', 'styleColorGlow'],
  ['glow2', 'Ambient light 2', 'styleColorGlow2'],
  ['surface', 'Panels', 'styleColorSurface'],
  ['header', 'Headers', 'styleColorHeader'],
  ['raised', 'Cards & layers', 'styleColorRaised'],
  ['control', 'Buttons & inputs', 'styleColorControl'],
  ['hover', 'Hover highlight', 'styleColorHover'],
  ['border', 'Borders', 'styleColorBorder'],
  ['text', 'Text', 'styleColorText'],
  ['muted', 'Secondary text', 'styleColorMuted'],
  ['accent', 'Accent', 'styleColorAccent'],
  ['positive', 'Positive', 'styleColorPositive'],
  ['negative', 'Negative', 'styleColorNegative'],
]);

const customStyleEffects = Object.freeze([
  ['glowStrength', 'Ambient light', 0, 100, 1, '%', 'styleEffectGlowStrength'],
  ['opacity', 'Panel opacity', 45, 100, 1, '%', 'styleEffectOpacity'],
  ['borderOpacity', 'Border opacity', 15, 100, 1, '%', 'styleEffectBorderOpacity'],
  ['blur', 'Backdrop blur', 0, 28, 1, 'px', 'styleEffectBlur'],
  ['saturate', 'Backdrop saturation', 100, 200, 5, '%', 'styleEffectSaturate'],
  ['highlight', 'Edge light', 0, 80, 1, '%', 'styleEffectHighlight'],
  ['shadow', 'Shadow strength', 0, 100, 1, '%', 'styleEffectShadow'],
  ['radius', 'Panel radius', 0, 40, 1, 'px', 'styleEffectRadius'],
  ['controlRadius', 'Button radius', 0, 32, 1, 'px', 'styleEffectControlRadius'],
  ['duration', 'Motion duration', 0, 800, 10, 'ms', 'styleEffectDuration'],
]);

const customStyleChoices = Object.freeze([
  ['font', 'Font family', 'styleChoiceFont', [
    ['sans', 'Arial / Sans', 'styleOptFontSans'],
    ['system', 'System UI', 'styleOptFontSystem'],
    ['mono', 'Monospace (Retro)', 'styleOptFontMono'],
    ['serif', 'Serif', 'styleOptFontSerif'],
  ]],
  ['surfaceStyle', 'Surface finish', 'styleChoiceSurface', [
    ['solid', 'Flat / Solid', 'styleOptSurfaceSolid'],
    ['gradient', 'Gradient header', 'styleOptSurfaceGradient'],
    ['glass', 'Glossy glass', 'styleOptSurfaceGlass'],
  ]],
  ['shadowStyle', 'Shadow style', 'styleChoiceShadow', [
    ['soft', 'Soft drop shadow', 'styleOptShadowSoft'],
    ['compact', 'Compact (Steam)', 'styleOptShadowCompact'],
    ['sharp', 'Hard offset (Retro)', 'styleOptShadowSharp'],
    ['none', 'None (Minimal)', 'styleOptShadowNone'],
  ]],
  ['motionStyle', 'Motion curve', 'styleChoiceMotion', [
    ['smooth', 'Smooth', 'styleOptMotionSmooth'],
    ['snappy', 'Snappy', 'styleOptMotionSnappy'],
    ['glass', 'Springy (Glass)', 'styleOptMotionGlass'],
    ['stepped', 'Stepped (Retro)', 'styleOptMotionStepped'],
  ]],
]);

const customStyleChoiceValues = Object.freeze(Object.fromEntries(
  customStyleChoices.map(([key, , , options]) => [key, new Set(options.map(([value]) => value))]),
));

const customStyleFontStacks = Object.freeze({
  sans: 'Arial, sans-serif',
  system: 'system-ui, -apple-system, "Segoe UI", sans-serif',
  mono: '"Courier New", Consolas, monospace',
  serif: 'Georgia, "Times New Roman", serif',
});

const customStyleMotionCurves = Object.freeze({
  smooth: 'cubic-bezier(.22,.61,.36,1)',
  snappy: 'ease-out',
  glass: 'cubic-bezier(.18,.78,.23,1)',
  stepped: 'steps(4, end)',
});

const customStyleTemplates = Object.freeze({
  better: {
    ...customStyleDefaults,
    background: '#10171f', glow: '#243b4f', glow2: '#10171f', surface: '#182432',
    header: '#1d3345', raised: '#223244', control: '#182635', hover: '#2c455b',
    border: '#34485a', text: '#eff5fa', muted: '#b1bfcd', accent: '#9ee0f4',
    positive: '#a8e6c8', negative: '#f4b0a7',
    glowStrength: 60, opacity: 100, borderOpacity: 100, blur: 0, saturate: 100,
    highlight: 0, shadow: 33, radius: 14, controlRadius: 9, duration: 260,
    font: 'system', shadowStyle: 'soft', motionStyle: 'smooth', surfaceStyle: 'gradient',
  },
  steam: {
    ...customStyleDefaults,
    background: '#171d25', glow: '#171d25', glow2: '#171d25', surface: '#1b2838',
    header: '#2b4a63', raised: '#253449', control: '#2a475e', hover: '#386080',
    border: '#35475a', text: '#dbe5ef', muted: '#a2b6c7', accent: '#66c0f4',
    positive: '#a4d007', negative: '#e49a96',
    glowStrength: 0, opacity: 100, borderOpacity: 100, blur: 0, saturate: 100,
    highlight: 0, shadow: 45, radius: 2, controlRadius: 2, duration: 170,
    font: 'sans', shadowStyle: 'compact', motionStyle: 'snappy', surfaceStyle: 'gradient',
  },
  glass: {
    ...customStyleDefaults,
    background: '#0b1422', glow: '#225276', glow2: '#403870', surface: '#172a40',
    header: '#2b5272', raised: '#21384c', control: '#29455d', hover: '#395c78',
    border: '#a1d2fb', text: '#f1f8ff', muted: '#bacde0', accent: '#9ceeff',
    positive: '#a8eccf', negative: '#ffb8c5',
    glowStrength: 62, opacity: 86, borderOpacity: 28, blur: 18, saturate: 145,
    highlight: 32, shadow: 50, radius: 18, controlRadius: 12, duration: 300,
    font: 'sans', shadowStyle: 'soft', motionStyle: 'glass', surfaceStyle: 'glass',
  },
  minimal: {
    ...customStyleDefaults,
    background: '#151618', glow: '#151618', glow2: '#151618', surface: '#191a1c',
    header: '#191a1c', raised: '#1e2023', control: '#242629', hover: '#34373b',
    border: '#393d42', text: '#e9e9eb', muted: '#aeb3b9', accent: '#dddfe2',
    positive: '#bae6cb', negative: '#f0b5bc',
    glowStrength: 0, opacity: 100, borderOpacity: 100, blur: 0, saturate: 100,
    highlight: 0, shadow: 0, radius: 4, controlRadius: 3, duration: 110,
    font: 'sans', shadowStyle: 'none', motionStyle: 'snappy', surfaceStyle: 'solid',
  },
  retro: {
    ...customStyleDefaults,
    background: '#1a2015', glow: '#1a2015', glow2: '#1a2015', surface: '#292f21',
    header: '#414c34', raised: '#384031', control: '#414936', hover: '#545f42',
    border: '#6a7652', text: '#e6ecd7', muted: '#bbc6a9', accent: '#d5df99',
    positive: '#c8e391', negative: '#f0ac88',
    glowStrength: 0, opacity: 100, borderOpacity: 100, blur: 0, saturate: 100,
    highlight: 22, shadow: 100, radius: 0, controlRadius: 0, duration: 150,
    font: 'mono', shadowStyle: 'sharp', motionStyle: 'stepped', surfaceStyle: 'gradient',
  },
});

function isStyleColor(value) {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

function mixStyleColors(first, second, firstWeight) {
  const blend = [1, 3, 5].map(offset => {
    const channel = color => parseInt(color.slice(offset, offset + 2), 16);
    return Math.round(channel(first) * firstWeight + channel(second) * (1 - firstWeight)).toString(16).padStart(2, '0');
  });
  return '#' + blend.join('');
}

function styleContrast(first, second) {
  const luminance = color => {
    const rgb = [1, 3, 5].map(offset => parseInt(color.slice(offset, offset + 2), 16) / 255)
      .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
    return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
  };
  const a = luminance(first) + .05;
  const b = luminance(second) + .05;
  return Math.max(a, b) / Math.min(a, b);
}

function normalizeCustomStyle(style) {
  const normalized = {};
  for (const [key] of customStyleColors) {
    const value = style?.[key];
    normalized[key] = isStyleColor(value) ? value.toLowerCase() : customStyleDefaults[key];
  }
  // Backwards-compatible derivation when importing older presets without extended color keys.
  if (!isStyleColor(style?.muted)) normalized.muted = mixStyleColors(normalized.text, normalized.surface, .79);
  if (!isStyleColor(style?.glow2)) normalized.glow2 = normalized.glow;
  if (!isStyleColor(style?.raised)) normalized.raised = mixStyleColors(normalized.accent, normalized.surface, .11);
  if (!isStyleColor(style?.control)) normalized.control = mixStyleColors(normalized.accent, normalized.surface, .18);
  if (!isStyleColor(style?.hover)) normalized.hover = mixStyleColors(normalized.accent, normalized.surface, .28);
  if (!isStyleColor(style?.border)) normalized.border = mixStyleColors(normalized.text, normalized.surface, .27);
  if (!isStyleColor(style?.header)) normalized.header = normalized.raised;

  for (const [key, , min, max] of customStyleEffects) {
    const value = style?.[key];
    normalized[key] = Number.isInteger(value) && value >= min && value <= max ? value : customStyleDefaults[key];
  }
  if (!Number.isInteger(style?.controlRadius)) {
    normalized.controlRadius = Math.min(32, Math.max(0, Math.round(normalized.radius * .65)));
  }
  for (const [key] of customStyleChoices) {
    const value = style?.[key];
    normalized[key] = typeof value === 'string' && customStyleChoiceValues[key].has(value) ? value : customStyleDefaults[key];
  }
  return normalized;
}

function validCustomStyleId(id) {
  return typeof id === 'string' && /^[a-z0-9][a-z0-9_-]{0,63}$/i.test(id);
}

function normalizeCustomStyles(styles) {
  const presets = new Map();
  for (const style of Array.isArray(styles?.presets) ? styles.presets : []) {
    if (!validCustomStyleId(style?.id)) continue;
    const name = typeof style.name === 'string' ? style.name.trim().slice(0, 45) : '';
    presets.set(style.id, {id: style.id, name: name || 'Untitled style', ...normalizeCustomStyle(style)});
  }
  return {active: presets.has(styles?.active) ? styles.active : presets.keys().next().value || '', presets: [...presets.values()]};
}

function selectedCustomStyle(styles) {
  return styles?.presets?.find(preset => preset.id === styles.active);
}

function applyCustomStyle(root, style) {
  const normalized = normalizeCustomStyle(style);
  const serialized = JSON.stringify(normalized);
  if (root.dataset.sdpCustomStyle === serialized) return;
  root.dataset.sdpCustomStyle = serialized;
  root.dataset.sdpCustomSurface = normalized.surfaceStyle;
  for (const [key] of customStyleColors) root.style.setProperty('--sdp-custom-' + key, normalized[key]);
  for (const [key, , , , , unit] of customStyleEffects) root.style.setProperty('--sdp-custom-' + key, normalized[key] + unit);

  root.style.setProperty('--sdp-custom-backdrop', normalized.blur ? `blur(${normalized.blur}px) saturate(${normalized.saturate}%)` : 'none');
  root.style.setProperty('--sdp-custom-font', customStyleFontStacks[normalized.font] || customStyleFontStacks.sans);
  root.style.setProperty('--sdp-custom-motion-ease', customStyleMotionCurves[normalized.motionStyle] || customStyleMotionCurves.smooth);

  const shadowValue = normalized.shadowStyle === 'none' || !normalized.shadow ? '0 0 transparent'
    : normalized.shadowStyle === 'sharp' ? `2px 3px 0 rgb(0 0 0 / ${normalized.shadow}%)`
    : normalized.shadowStyle === 'compact' ? `0 2px 8px rgb(0 0 0 / ${normalized.shadow}%)`
    : `0 12px 32px rgb(0 0 0 / ${normalized.shadow}%)`;
  root.style.setProperty('--sdp-custom-shadow-css', shadowValue);

  const solidSurface = `color-mix(in srgb, ${normalized.surface} ${normalized.opacity}%, transparent)`;
  const surfaceBg = normalized.surfaceStyle === 'glass'
    ? `linear-gradient(145deg, color-mix(in srgb, ${normalized.accent} 10%, transparent), transparent 44%, color-mix(in srgb, ${normalized.glow2} 8%, transparent)), linear-gradient(165deg, color-mix(in srgb, ${normalized.raised} ${normalized.opacity}%, transparent), ${solidSurface} 82%)`
    : solidSurface;
  root.style.setProperty('--sdp-custom-surface-bg', surfaceBg);

  const headerBg = normalized.surfaceStyle === 'solid'
    ? normalized.header
    : normalized.surfaceStyle === 'glass'
      ? `linear-gradient(108deg, color-mix(in srgb, ${normalized.header} ${Math.min(100, normalized.opacity + 8)}%, transparent), color-mix(in srgb, ${normalized.surface} ${Math.min(100, normalized.opacity + 6)}%, transparent) 60%, color-mix(in srgb, ${normalized.glow2} 45%, ${normalized.header}))`
      : `linear-gradient(120deg, ${normalized.header}, ${normalized.surface})`;
  root.style.setProperty('--sdp-custom-header-bg', headerBg);

  const pageBg = normalized.glowStrength > 0
    ? `radial-gradient(ellipse at 12% 0%, color-mix(in srgb, ${normalized.glow} ${normalized.glowStrength}%, transparent), transparent 50%), radial-gradient(ellipse at 92% 14%, color-mix(in srgb, ${normalized.glow2} ${Math.round(normalized.glowStrength * .8)}%, transparent), transparent 48%), ${normalized.background}`
    : normalized.background;
  root.style.setProperty('--sdp-custom-page-bg', pageBg);

  const borderCss = normalized.borderOpacity < 100
    ? `color-mix(in srgb, ${normalized.border} ${normalized.borderOpacity}%, transparent)`
    : normalized.border;
  root.style.setProperty('--sdp-custom-border-css', borderCss);

  root.style.setProperty('--sdp-custom-control-bg', normalized.surfaceStyle === 'glass'
    ? `linear-gradient(170deg, #ffffff28, transparent 50%, #c1d7ff1c), ${normalized.control}`
    : normalized.control);
  root.style.setProperty('--sdp-custom-button-shadow', normalized.surfaceStyle === 'glass'
    ? 'inset 0 1px #d1efff55, inset 0 -1px #071b2f75, 0 3px 10px #080f2448'
    : normalized.shadowStyle === 'sharp' && normalized.highlight > 0
      ? `inset 1px 1px color-mix(in srgb, ${normalized.text} ${normalized.highlight}%, transparent), inset -1px -1px rgb(0 0 0 / 35%)`
      : 'none');

  root.style.setProperty('--sdp-custom-on-accent', styleContrast(normalized.accent, '#ffffff') >=
    styleContrast(normalized.accent, '#0a1018') ? '#ffffff' : '#0a1018');
  root.style.setProperty('--sdp-custom-scheme', styleContrast(normalized.surface, '#ffffff') >=
    styleContrast(normalized.surface, '#0a1018') ? 'dark' : 'light');
}

function applySteamTheme(root, {theme, motion, custom}) {
  delete root.dataset.sdpSteamInterface;
  const attributes = {
    sdpTheme: theme,
    sdpMotion: motion ? 'on' : 'off',
  };
  if (theme === 'custom') applyCustomStyle(root, custom);
  for (const [name, value] of Object.entries(attributes)) {
    if (root.dataset[name] !== value) root.dataset[name] = value;
  }
}
