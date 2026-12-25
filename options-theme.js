'use strict';

function createThemeEditor(form) {
  const query = selector => form.querySelector(selector);
  const picker = query('#theme-picker');
  const editor = query('#custom-styles');
  const editorControls = [...editor.querySelectorAll('.custom-style-tools button, #custom-style-import')];
  picker.disabled = true;
  editor.inert = true;
  editor.hidden = true;
  const fields = query('#custom-style-fields');
  const presetSelect = query('#custom-style-preset');
  const templateSelect = query('#custom-style-template');
  const nameInput = query('#custom-style-name');
  const remove = query('#custom-style-remove');
  const duplicate = query('#custom-style-duplicate');
  const save = query('#custom-style-save');
  const revert = query('#custom-style-revert');
  const confirmDelete = query('#custom-style-delete');
  const deletePreset = query('#custom-style-confirm-delete');
  const exportPreset = query('#custom-style-export');
  const fileInput = query('#custom-style-file');
  const status = query('#custom-style-status');
  const contrast = query('#theme-contrast');
  const palette = query('[data-style-panel-content="palette"]');
  const effects = query('[data-style-panel-content="effects"]');
  const colors = new Map();
  const ranges = new Map();
  const selects = new Map();
  let styles;
  let theme = 'better';
  let draft;
  let original;
  let busy = false;
  let draftRevision = 0;
  let previewMotion;

  const t = (key, fallback, vars) => (typeof sdpT === 'function' ? sdpT(key, undefined, vars) : fallback);

  for (const [value, name] of Object.entries(dealThemes)) {
    const label = document.createElement('label');
    label.className = 'theme-choice';
    label.dataset.preview = value;
    const input = document.createElement('input');
    Object.assign(input, {type: 'radio', name: 'theme', value});
    const swatch = document.createElement('span');
    swatch.className = 'theme-swatch';
    swatch.setAttribute('aria-hidden', 'true');
    const title = document.createElement('strong');
    title.textContent = name;
    if (value === 'custom') title.dataset.i18n = 'themeCustomName';
    label.append(input, swatch, title);
    picker.append(label);
    if (value !== 'custom') templateSelect.add(new Option(name, value));
  }
  const blankOption = new Option(t('styleBlankPalette', 'Blank palette'), 'custom');
  blankOption.dataset.i18n = 'styleBlankPalette';
  templateSelect.add(blankOption);
  const customChoice = picker.querySelector('[data-preview="custom"]');
  const customSwatch = customChoice.querySelector('.theme-swatch');

  function syncEditorVisibility() {
    editor.hidden = theme !== 'custom';
  }

  function report(message = '', error = false) {
    status.textContent = message;
    status.toggleAttribute('data-error', error);
  }

  function hasInvalidColor() {
    return [...colors.values()].some(({hex}) => hex.hasAttribute('aria-invalid'));
  }

  function renderButtonState() {
    const invalidColor = hasInvalidColor();
    save.disabled = busy || invalidColor;
    revert.disabled = busy || JSON.stringify(draft) === JSON.stringify(original) && !invalidColor;
    remove.disabled = busy || !draft?.id;
    duplicate.disabled = busy || invalidColor;
    for (const button of editorControls) {
      if (button !== remove && button !== duplicate) button.disabled = busy;
    }
    picker.disabled = busy;
    templateSelect.disabled = busy;
    presetSelect.disabled = busy;
    fields.disabled = busy;
    exportPreset.disabled = busy || invalidColor;
    deletePreset.disabled = busy;
  }

  function renderContrast() {
    if (!draft) return;
    const lit = mixStyleColors(draft.glow, draft.background, draft.glowStrength / 100);
    const backgrounds = [draft.background, lit].map(background => mixStyleColors(draft.surface, background, draft.opacity / 100));
    const ratios = [draft.text, draft.muted, draft.accent]
      .map(color => Math.min(...backgrounds.map(background => styleContrast(color, background))));
    const labels = [
      t('styleColorText', 'Text'),
      t('styleColorMuted', 'Secondary text'),
      t('styleColorAccent', 'Accent'),
    ];
    const low = labels.filter((_, index) => ratios[index] < 4.5);
    contrast.textContent = ratios.map((ratio, index) => `${labels[index]} ${ratio.toFixed(1)}:1`).join(' · ') +
      (low.length ? ` · ${t('styleLowContrast', 'Low contrast for {items}', {items: low.join(', ').toLowerCase()})}` : '');
    contrast.toggleAttribute('data-warning', low.length > 0);
  }

  function renderPreview() {
    applyCustomStyle(customChoice, theme === 'custom' && draft ? draft : selectedCustomStyle(styles));
    if (theme === 'custom') renderContrast();
  }

  function refreshAppliedStyle() {
    const active = selectedCustomStyle(styles);
    applyCustomStyle(document.documentElement, active);
    form.elements.theme.value = theme;
    document.documentElement.dataset.sdpTheme = theme;
    syncEditorVisibility();
  }

  function playPreviewMotion() {
    previewMotion?.cancel();
    if (document.documentElement.dataset.sdpMotion === 'off' ||
        matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const duration = draft.duration;
    if (!duration) return;
    const easing = customStyleMotionCurves[draft.motionStyle] || customStyleMotionCurves.smooth;
    previewMotion = customSwatch.animate(
      [{opacity: .55, transform: 'translateY(7px)'}, {opacity: 1, transform: 'none'}],
      {duration, easing},
    );
  }

  function changeDraft() {
    draftRevision++;
    if (hasInvalidColor()) report(t('styleInvalidHex', 'Enter a six-digit hex color.'), true);
    else report();
    renderButtonState();
    renderPreview();
  }

  function setDraft(style, name = style?.name || '', id = style?.id || '') {
    draft = {id, name, ...normalizeCustomStyle(style)};
    original = {...draft};
    const unsavedOption = new Option(t('styleUnsaved', 'Unsaved style'), '');
    unsavedOption.dataset.i18n = 'styleUnsaved';
    presetSelect.replaceChildren(unsavedOption, ...styles.presets.map(preset => new Option(preset.name, preset.id)));
    presetSelect.value = id;
    nameInput.value = name;
    for (const [key, {swatch, hex}] of colors) {
      swatch.value = hex.value = draft[key];
      hex.removeAttribute('aria-invalid');
    }
    for (const [key, {input, output, unit}] of ranges) {
      input.value = draft[key];
      output.value = draft[key] + unit;
    }
    for (const [key, {select}] of selects) {
      select.value = draft[key];
    }
    confirmDelete.hidden = true;
    changeDraft();
  }

  for (const [key, title, i18nKey] of customStyleColors) {
    const row = document.createElement('div');
    const label = document.createElement('label');
    label.htmlFor = 'custom-color-' + key;
    label.textContent = title;
    label.dataset.i18n = i18nKey;
    const swatch = document.createElement('input');
    Object.assign(swatch, {type: 'color', id: label.htmlFor});
    const hex = document.createElement('input');
    Object.assign(hex, {type: 'text', maxLength: 7, spellcheck: false, autocomplete: 'off'});
    hex.setAttribute('aria-label', title + ' hex color');
    colors.set(key, {swatch, hex});
    row.append(label, swatch, hex);
    palette.append(row);
    swatch.addEventListener('input', () => {
      hex.value = draft[key] = swatch.value;
      hex.removeAttribute('aria-invalid');
      changeDraft();
    });
    hex.addEventListener('input', () => {
      const value = '#' + hex.value.trim().replace(/^#/, '').toLowerCase();
      const valid = isStyleColor(value);
      if (valid) {
        hex.removeAttribute('aria-invalid');
        swatch.value = draft[key] = value;
        changeDraft();
      } else {
        hex.setAttribute('aria-invalid', 'true');
        changeDraft();
      }
    });
    hex.addEventListener('change', () => {
      if (!hex.hasAttribute('aria-invalid')) hex.value = draft[key];
    });
  }

  for (const [key, title, min, max, step, unit, i18nKey] of customStyleEffects) {
    const row = document.createElement('div');
    const label = document.createElement('label');
    label.textContent = title;
    label.dataset.i18n = i18nKey;
    label.htmlFor = 'custom-effect-' + key;
    const input = document.createElement('input');
    Object.assign(input, {type: 'range', id: label.htmlFor, min, max, step});
    const output = document.createElement('output');
    output.htmlFor.add(input.id);
    ranges.set(key, {input, output, unit});
    row.append(label, output, input);
    effects.append(row);
    input.addEventListener('input', () => {
      draft[key] = input.valueAsNumber;
      output.value = draft[key] + unit;
      changeDraft();
    });
    if (key === 'duration') input.addEventListener('change', playPreviewMotion);
  }

  const choicesBox = document.createElement('div');
  choicesBox.className = 'custom-style-choices';
  for (const [key, title, i18nKey, options] of customStyleChoices) {
    const row = document.createElement('div');
    const label = document.createElement('label');
    label.textContent = title;
    label.dataset.i18n = i18nKey;
    label.htmlFor = 'custom-choice-' + key;
    const select = document.createElement('select');
    select.id = label.htmlFor;
    for (const [val, optLabel, optI18n] of options) {
      const option = new Option(optLabel, val);
      option.dataset.i18n = optI18n;
      select.add(option);
    }
    selects.set(key, {select});
    row.append(label, select);
    choicesBox.append(row);
    select.addEventListener('change', () => {
      draft[key] = select.value;
      changeDraft();
      if (key === 'motionStyle') playPreviewMotion();
    });
  }
  effects.append(choicesBox);

  function setupSegments(selector, dataKey, select) {
    const group = query(selector);
    const buttons = [...group.querySelectorAll('button')];
    group.addEventListener('click', event => {
      const selected = event.target.closest('button');
      if (!buttons.includes(selected)) return;
      for (const button of buttons) button.setAttribute('aria-pressed', String(button === selected));
      select(selected.dataset[dataKey]);
    });
  }
  setupSegments('#custom-style-section', 'stylePanel', value => {
    for (const panel of [palette, effects]) panel.hidden = value !== panel.dataset.stylePanelContent;
  });

  async function writePreset(message) {
    if (busy) return null;
    busy = true;
    renderButtonState();
    report(t('styleSaving', 'Saving…'));
    try {
      const result = await chrome.runtime.sendMessage({type: 'deal-panel:custom-style-preset', ...message});
      if (!result?.styles) throw new Error('Settings unavailable');
      styles = normalizeCustomStyles(result.styles);
      theme = dealTheme(result.theme);
      refreshAppliedStyle();
      return result;
    } catch {
      report(t('styleSaveError', 'Could not save your presets. Try again.'), true);
      return null;
    } finally {
      busy = false;
      renderButtonState();
    }
  }

  nameInput.addEventListener('input', () => {
    draft.name = nameInput.value;
    changeDraft();
  });
  presetSelect.addEventListener('change', () => {
    setDraft(styles.presets.find(preset => preset.id === presetSelect.value));
  });
  query('#custom-style-add').addEventListener('click', () => {
    const base = templateSelect.value;
    setDraft(customStyleTemplates[base], base === 'custom' ? '' : dealThemes[base] + ' custom');
    nameInput.focus();
    nameInput.select();
  });
  duplicate.addEventListener('click', () => {
    setDraft(draft, (draft.name.trim().slice(0, 40) || 'Untitled') + ' copy', '');
    nameInput.focus();
    nameInput.select();
  });
  revert.addEventListener('click', () => setDraft(original));
  remove.addEventListener('click', () => {
    confirmDelete.hidden = false;
    query('#custom-style-cancel-delete').focus();
  });
  query('#custom-style-cancel-delete').addEventListener('click', () => {
    confirmDelete.hidden = true;
    remove.focus();
  });
  deletePreset.addEventListener('click', async () => {
    if (!draft.id || !await writePreset({action: 'delete', id: draft.id})) return;
    setDraft(selectedCustomStyle(styles));
    report(t('styleDeleted', 'Preset deleted.'));
    presetSelect.focus();
  });
  save.addEventListener('click', async () => {
    const name = draft.name.trim() || t('styleNamePlaceholder', 'Untitled style');
    const preset = {id: draft.id || crypto.randomUUID(), name, ...normalizeCustomStyle(draft)};
    if (!await writePreset({action: 'save', preset})) return;
    setDraft(selectedCustomStyle(styles));
    report(t('styleSaved', 'Style saved and applied.'));
  });
  query('#custom-style-import').addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files[0];
    fileInput.value = '';
    if (!file || busy) return;
    const revision = ++draftRevision;
    try {
      if (file.size > 64_000) throw new Error('File is too large');
      const {format, version, style} = JSON.parse(await file.text());
      if (format !== 'steam-essentials-theme' || version !== 1 ||
          !['background', 'surface', 'text', 'accent'].every(key => isStyleColor(style?.[key]))) {
        throw new Error('Unsupported style');
      }
      if (busy || revision !== draftRevision) return;
      setDraft(style, typeof style.name === 'string' ? style.name.slice(0, 45) : '', '');
      report(t('styleImported', 'Style imported into the preview.'));
    } catch {
      if (!busy && revision === draftRevision) report(t('styleImportError', 'Choose a Steam Essentials theme JSON file.'), true);
    }
  });
  exportPreset.addEventListener('click', () => {
    const name = draft.name.trim() || 'Custom style';
    const data = {format: 'steam-essentials-theme', version: 1, style: {name, ...normalizeCustomStyle(draft)}};
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type: 'application/json'}));
    const link = document.createElement('a');
    Object.assign(link, {href: url, download: (name.replace(/[^\p{L}\p{N}_ -]/gu, '').trim() || 'steam-theme') + '.json'});
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  return {
    load(settings) {
      styles = normalizeCustomStyles(settings.customStyles);
      theme = dealTheme(settings.theme);
      templateSelect.value = theme === 'custom' ? 'better' : theme;
      refreshAppliedStyle();
      setDraft(selectedCustomStyle(styles), selectedCustomStyle(styles)?.name ?? '');
      editor.inert = false;
      renderPreview();
    },
    selectTheme(value) {
      theme = value;
      refreshAppliedStyle();
      renderPreview();
    },
    localize() {
      if (theme === 'custom' && draft) renderContrast();
    },
  };
}
