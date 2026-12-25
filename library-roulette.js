'use strict';

(() => {
  const rouletteStyles = `
  :host { color-scheme: var(--sdt-scheme, dark); font-family: var(--sdt-font, system-ui, sans-serif); }
  :host-context([data-sdp-theme]:not([data-sdp-theme="better"])) .srl-dialog {
    background: var(--sdt-surface);
    color: var(--sdt-text);
    border-color: var(--sdt-border);
    border-radius: var(--sdt-radius);
    box-shadow: var(--sdt-shadow);
    backdrop-filter: var(--sdt-blur, none);
  }
  :host-context([data-sdp-theme]:not([data-sdp-theme="better"])) .srl-header {
    background: var(--sdt-header); border-color: var(--sdt-border);
  }
  :host-context([data-sdp-theme]:not([data-sdp-theme="better"])) :is(.srl-stage, .srl-selection, .srl-winner-card, .srl-filters, .srl-pool-switch) {
    background: var(--sdt-raised); border-color: var(--sdt-border); border-radius: min(var(--sdt-radius), 10px);
  }
  :host-context([data-sdp-theme]:not([data-sdp-theme="better"])) :is(.srl-launch, .srl-close, select, input:not([type="checkbox"]), .srl-custom-actions button) {
    background: var(--sdt-control); color: var(--sdt-text);
    border-color: var(--sdt-border); border-radius: min(var(--sdt-radius), 8px);
  }
  :host-context([data-sdp-theme]:not([data-sdp-theme="better"])) :is(.srl-launch, .srl-close, button:not(.srl-spin)):hover:enabled,
  :host-context([data-sdp-theme]:not([data-sdp-theme="better"])) .srl-pool-switch button[aria-pressed="true"] {
    background: var(--sdt-hover); color: var(--sdt-text);
  }
  :host-context([data-sdp-theme]:not([data-sdp-theme="better"])) :is(.srl-header h2, .srl-selection strong, .srl-games h3,
    .srl-game-row, .srl-winner-card strong, .srl-filters legend, .srl-pool-switch button) { color: var(--sdt-text); }
  :host-context([data-sdp-theme]:not([data-sdp-theme="better"])) :is(.srl-filter, .srl-result, .srl-hint, .srl-elimination,
    .srl-budget-status, .srl-search-status, .srl-removed .srl-game-name) { color: var(--sdt-muted); }
  :host-context([data-sdp-theme]:not([data-sdp-theme="better"])) :is(.srl-winner-card p, .srl-wishlist-price) { color: var(--sdt-accent); }
  :host-context([data-sdp-theme]:not([data-sdp-theme="better"])) :is(.srl-games, .srl-release-filter) { border-color: var(--sdt-border); }
  :host-context([data-sdp-theme]:not([data-sdp-theme="better"])) .srl-filter select option { background: var(--sdt-input-menu, #202c3b); }
  :host-context([data-sdp-theme]:not([data-sdp-theme="better"])) input[type="checkbox"] { accent-color: var(--sdt-accent); }
  :host-context([data-sdp-theme="glass"]) .srl-dialog {
    background: var(--sdp-glass-dense);
  }
  :host-context([data-sdp-theme="glass"]) .srl-dialog[open]:not(.srl-leaving) {
    animation-name: srl-glass-arrive;
  }
  :host-context([data-sdp-theme="glass"]) .srl-dialog::backdrop { background: #101d3988; backdrop-filter: blur(8px); }
  :host-context([data-sdp-theme="glass"]) :is(.srl-launch, .srl-close) {
    box-shadow: var(--sdp-glass-button-up);
  }
  :host-context([data-sdp-theme="glass"]) .srl-spin {
    --sdp-glass-button-down: inset 0 1px 4px #14243b90;
    background: #283d5899;
    border-color: #8290a4;
    backdrop-filter: blur(6px) saturate(85%);
    box-shadow: 0 2px 6px #0c142480;
  }
  :host-context([data-sdp-theme="glass"]) .srl-spin:hover:enabled { background: #3c5270a8; }
  :host-context([data-sdp-theme="glass"]) .srl-spin:disabled { background: #27364e9c; }
  :host-context([data-sdp-theme="glass"]) :is(.srl-launch, .srl-close) { border-radius: 999px; }
  @media (prefers-reduced-motion: no-preference) {
    :host-context([data-sdp-theme="glass"]:not([data-sdp-motion="off"])) button:not(:disabled) {
      transition: scale 340ms var(--sdp-glass-release), filter 250ms ease-out, box-shadow 300ms ease-out;
    }
    :host-context([data-sdp-theme="glass"]:not([data-sdp-motion="off"])) button:not(:disabled):active {
      scale: .945;
      filter: brightness(1.17) saturate(1.12);
      box-shadow: var(--sdp-glass-button-down);
      transition-duration: 100ms, 125ms, 125ms;
      transition-timing-function: ease-out;
    }
  }
  :host([hidden]) { display: none; }
  button, select { font: inherit; }
  button { cursor: pointer; }
  button:disabled { cursor: default; }
  :focus-visible { outline: 2px solid var(--sdt-accent, #9bd1fa); outline-offset: 3px; }
  .srl-launch {
    position: fixed;
    right: 18px;
    bottom: 54px;
    z-index: 1000;
    padding: 9px 14px;
    border: 1px solid #3b5875;
    border-radius: 4px;
    color: #d8e9f5;
    background: linear-gradient(110deg, #304b65, #273b51);
    box-shadow: 0 5px 18px #0a1119a0;
    font-weight: 650;
  }
  .srl-launch:hover { background: #3f5e7c; color: #fff; }
  :host(.srl-library-host) .srl-launch { z-index: 2147483640; }
  .srl-launch.srl-wishlist-launch { bottom: max(12px, env(safe-area-inset-bottom)); }
  .srl-dialog {
    box-sizing: border-box;
    width: min(940px, calc(100vw - 32px));
    height: min(712px, calc(100dvh - 28px));
    max-width: none;
    max-height: none;
    padding: 0;
    overflow: hidden;
    border: 1px solid #405062;
    border-radius: 8px;
    background: #1b232f;
    color: #dbe2eb;
    box-shadow: 0 20px 65px #090f18bf;
  }
  .srl-dialog[open] {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    animation: srl-enter var(--sdp-enter-ms, 220ms) var(--sdp-motion-ease, ease-out);
  }
  .srl-dialog::backdrop { background: #0b121cd1; backdrop-filter: blur(3px); }
  .srl-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    padding: 10px 16px;
    border-bottom: 1px solid #384859;
    background: linear-gradient(105deg, #2e4056, #253345);
  }
  .srl-header h2 { margin: 0; color: #f2f6fc; font-size: 20px; font-weight: 650; }
  .srl-header-actions { display: flex; align-items: center; gap: 12px; }
  .srl-filter.srl-speed { display: flex; align-items: center; gap: 7px; color: #c5d5e4; font-size: 12px; white-space: nowrap; }
  .srl-speed select { margin: 0; min-width: 90px; }
  .srl-close {
    display: grid;
    flex: none;
    place-items: center;
    width: 32px;
    height: 32px;
    padding: 0;
    border: 0;
    border-radius: 4px;
    background: #16243366;
    color: #b9cce0;
  }
  .srl-close::before, .srl-close::after {
    content: '';
    grid-area: 1 / 1;
    width: 14px;
    height: 2px;
    border-radius: 1px;
    background: currentColor;
    rotate: 45deg;
  }
  .srl-close::after { rotate: -45deg; }
  .srl-close:hover { background: #465e76; color: #fff; }
  .srl-layout {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(172px, 238px);
    grid-template-rows: minmax(0, 1fr);
    gap: 14px;
    min-height: 0;
    padding: 14px;
    overflow: hidden;
  }
  .srl-stage {
    display: grid;
    place-items: center;
    min-width: 0;
    padding: 14px 28px 14px 14px;
    border: 1px solid #2d3d4f;
    border-radius: 6px;
    background: radial-gradient(ellipse at center, #28394d, #141d28 82%);
  }
  .srl-wheel {
    position: relative;
    width: 100%;
    max-width: min(570px, max(130px, calc(100dvh - 150px)));
    aspect-ratio: 1;
    border-radius: 50%;
    box-shadow: 0 0 0 1px #93a5b87a, 0 10px 28px #090f1a80;
  }
  .srl-wheel canvas {
    display: block;
    width: 100%;
    height: 100%;
    border-radius: 50%;
    touch-action: none;
    user-select: none;
  }
  .srl-stage.srl-ready canvas { cursor: grab; }
  .srl-stage.srl-dragging canvas { cursor: grabbing; }
  .srl-pointer {
    position: absolute;
    z-index: 1;
    top: 50%;
    right: -20px;
    width: 32px;
    height: 30px;
    translate: 0 -50%;
    transform-origin: 88% 50%;
    filter: drop-shadow(0 2px 2px #0d192583);
    pointer-events: none;
  }
  .srl-pointer::before {
    content: '';
    position: absolute;
    inset: 0;
    clip-path: polygon(0 50%, 80% 0, 100% 0, 100% 100%, 80% 100%);
    background: var(--srl-pointer-color, #5ea7db);
  }
  .srl-won .srl-wheel { animation: srl-glow var(--sdp-enter-ms, 330ms) ease-out 2 alternate; }
  .srl-spin {
    box-sizing: border-box;
    position: absolute;
    top: 50%;
    left: 50%;
    translate: -50% -50%;
    display: grid;
    place-items: center;
    width: clamp(40px, 11%, 60px);
    aspect-ratio: 1;
    padding: 0;
    border: 1px solid var(--sdt-accent, #728ca4);
    border-radius: 50%;
    color: var(--sdt-text, #f5faff);
    background: var(--sdt-control, #1d2d3d);
    box-shadow: 0 2px 8px #10253bb9;
    font-size: clamp(12px, 1.7vw, 16px);
    font-weight: 750;
  }
  .srl-spin svg { width: 53%; height: 53%; }
  .srl-spin:not(:disabled):hover { background: var(--sdt-hover, #4287b9); }
  .srl-spin:disabled { color: var(--sdt-muted, #adc0d0); background: var(--sdt-control, #2e4559); }
  .srl-sidebar {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
    min-height: 0;
  }
  .srl-filters { margin: 0; padding: 9px; border: 1px solid #35495d; border-radius: 5px; background: #202c3b; }
  .srl-filters legend { padding-inline: 4px; color: #c9d9e8; font-size: 12px; font-weight: 700; }
  .srl-filter-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
  .srl-filter-grid[hidden] { display: none; }
  .srl-pool-switch { display: grid; grid-template-columns: 1fr 1fr; gap: 3px; margin-bottom: 8px; padding: 3px; border-radius: 4px; background: #141e2a; }
  .srl-pool-switch button, .srl-custom-actions button {
    padding: 4px;
    border: 1px solid transparent;
    border-radius: 3px;
    background: transparent;
    color: #bdcede;
    font-size: 11px;
  }
  .srl-pool-switch button[aria-pressed="true"], .srl-custom-actions button:hover { border-color: #577998; background: #304d68; color: #fff; }
  .srl-filter { display: grid; gap: 3px; min-width: 0; color: #adbfce; font-size: 11px; font-weight: 650; }
  .srl-filter select {
    width: 100%;
    min-width: 0;
    padding: 5px 3px;
    border: 1px solid #3a5064;
    border-radius: 4px;
    background: #28394b;
    color: #e3edf5;
  }
  .srl-selection {
    display: grid;
    grid-template-rows: 16px 38px;
    gap: 4px;
    min-width: 0;
    padding: 10px;
    border: 1px solid #35495d;
    border-radius: 5px;
    background: #222f3e;
  }
  .srl-result { overflow: hidden; color: #a9bed2; font-size: 12px; line-height: 16px; text-overflow: ellipsis; white-space: nowrap; }
  .srl-selection strong {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    overflow-wrap: anywhere;
    color: #eef4fa;
    font-size: 15px;
    line-height: 19px;
  }
  .srl-hint { margin: 0; color: #9eb2c6; font-size: 12px; }
  .srl-hint:empty { display: none; }
  .srl-games { display: flex; flex-direction: column; flex: 1; min-height: 0; min-width: 0; color: #bdd0e2; font-size: 12px; border-block: 1px solid #364658; }
  .srl-games h3 { margin: 0; padding-block: 7px; color: #d9e7f3; font-size: 12px; font-weight: 680; }
  .srl-games ul { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; margin: 0; padding: 0 5px 2px 0; list-style: none; }
  .srl-games ul::-webkit-scrollbar { width: 10px; }
  .srl-games ul::-webkit-scrollbar-button { display: none; height: 0; }
  .srl-games ul::-webkit-scrollbar-thumb {
    background: var(--sdt-muted, #58718a); border: 2px solid transparent; border-radius: 999px; background-clip: padding-box;
  }
  .srl-games li { display: flex; align-items: center; min-width: 0; gap: 4px; }
  .srl-games li[hidden], .srl-custom-actions[hidden] { display: none; }
  .srl-game-row {
    display: flex;
    flex: 1;
    align-items: baseline;
    gap: 7px;
    min-width: 0;
    padding: 4px;
    border: 0;
    border-radius: 3px;
    background: transparent;
    color: inherit;
    text-align: start;
  }
  .srl-game-row:is(:hover, :focus-visible) { background: #2d4054; outline-offset: -2px; }
  .srl-game-name { min-width: 0; overflow-wrap: anywhere; }
  .srl-games li input { flex: none; margin: 0 3px 0 0; accent-color: #7ab7e7; cursor: pointer; }
  .srl-custom-actions { display: flex; flex-wrap: wrap; gap: 3px 8px; margin-bottom: 6px; }
  .srl-custom-actions input { flex: 0 0 100%; min-width: 0; box-sizing: border-box; padding: 4px; border: 1px solid #435970; border-radius: 4px; background: #14202e; color: #eef4fa; font: inherit; }
  .srl-custom-actions button { padding: 2px 4px; }
  .srl-elimination { display: flex; align-items: center; gap: 6px; margin-top: 9px; color: #c5d5e4; font-size: 12px; }
  .srl-elimination input { accent-color: #7ab7e7; }
  .srl-release-filter { margin-top: 0; padding: 7px 8px; border: 1px solid #35495d; border-radius: 4px; }
  .srl-budget { min-width: 0; padding-block: 6px 8px; }
  .srl-budget input {
    box-sizing: border-box;
    width: 100%;
    min-width: 0;
    padding: 5px 6px;
    border: 1px solid #405870;
    border-radius: 4px;
    background: #152231;
    color: #eef4fa;
    font: inherit;
  }
  .srl-budget input:disabled { opacity: .55; }
  .srl-budget input[aria-invalid="true"] { border-color: #da947d; }
  .srl-budget-status { margin: 5px 0 0; color: #b6c9d9; font-size: 11px; }
  .srl-budget-status:empty { display: none; }
  .srl-wishlist-price { flex: none; margin-inline-start: auto; color: #a8cbe5; white-space: nowrap; font-variant-numeric: tabular-nums; }
  .srl-search-status { color: #abc3d7; font-size: 11px; }
  .srl-search-status:empty { display: none; }
  .srl-removed .srl-game-name { color: #9dabba; text-decoration: line-through; }
  .srl-removed .srl-game-row::before { opacity: .45; }
  .srl-winner {
    position: absolute;
    inset: 0;
    z-index: 2;
    display: grid;
    place-items: center;
    padding: 42px 20px;
    background: #0a1322cc;
    backdrop-filter: blur(6px);
    animation: srl-fade var(--sdp-enter-ms, 260ms) ease both;
  }
  .srl-winner[hidden] { display: none; }
  .srl-winner-card {
    width: min(420px, 100%);
    max-height: 100%;
    overflow: hidden;
    border: 1px solid var(--srl-winner-color, #7ba6cb);
    border-radius: 10px;
    background: #202e3d;
    box-shadow: 0 14px 60px #040911b0;
    text-align: center;
    animation: srl-reveal var(--sdp-enter-ms, 340ms) var(--sdp-motion-ease, ease-out) both;
  }
  .srl-winner-card img { display: block; width: 100%; height: min(240px, 43dvh); object-fit: cover; background: #132131; }
  .srl-winner-card img[hidden] { display: none; }
  .srl-winner-card p { margin: 12px 10px 3px; color: #9ac8ee; font-size: 12px; }
  .srl-winner-card strong { display: block; overflow-wrap: anywhere; padding: 0 12px 15px; color: #f1f6ff; font-size: 20px; line-height: 1.2; }
  .srl-dialog.srl-leaving { animation: srl-leave var(--sdp-roulette-exit-ms, 280ms) ease-in both; }
  .srl-dialog.srl-leaving::backdrop { animation: srl-leave var(--sdp-roulette-exit-ms, 280ms) ease-in both; }
  @keyframes srl-fade { from { opacity: 0; } }
  @keyframes srl-reveal {
    from { opacity: 0; transform: translateY(var(--sdp-enter-offset, 12px)) scale(var(--sdp-enter-scale, .95)); }
  }
  @keyframes srl-leave { to { opacity: 0; } }
  .srl-game-row::before {
    content: '';
    flex: none;
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--srl-sector);
  }
  @keyframes srl-enter { from { opacity: 0; translate: 0 var(--sdp-enter-offset, 6px); } }
  @keyframes srl-glass-arrive {
    from { opacity: 0; transform: translateY(9px) scale(.956); }
    70% { opacity: 1; transform: translateY(-1px) scale(1.006); }
    to { opacity: 1; transform: none; }
  }
  @keyframes srl-glow { to { box-shadow: 0 0 0 3px #b7df7d, 0 0 24px #99cf694f; } }
  @media (max-width: 610px), (max-height: 475px) {
    .srl-layout { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto auto; align-content: start; padding: 10px; gap: 12px; overflow: auto; scrollbar-width: none; }
    .srl-wheel { max-width: min(360px, 72vw); }
    .srl-games ul { min-height: 100px; max-height: 235px; flex: initial; }
  }
  @media (prefers-reduced-motion: reduce) {
    .srl-dialog[open], .srl-won .srl-wheel, .srl-winner, .srl-winner-card, .srl-dialog.srl-leaving, .srl-dialog.srl-leaving::backdrop { animation: none; }
  }
  `;

  const turn = Math.PI * 2;

  function gameColors(games) {
    const colors = new Map();
    const used = new Set();
    for (const {id} of games) {
      if (colors.has(id)) continue;
      let hue = (id * 137.50776405) % 360;
      let hash = Math.imul(id ^ (id >>> 16), 0x9e3779b1) >>> 0;
      let color;
      do {
        const saturation = 0.29 + (hash & 31) / 160;
        const lightness = 0.64 + ((hash >>> 5) & 31) / 225;
        const chroma = saturation * Math.min(lightness, 1 - lightness);
        // Convert to sRGB before comparing so two sectors cannot share a quantized color.
        color = '#' + [0, 8, 4].map(channel => {
          const wave = (channel + hue / 30) % 12;
          const value = lightness - chroma * Math.max(-1, Math.min(wave - 3, 9 - wave, 1));
          return Math.round(value * 255).toString(16).padStart(2, '0');
        }).join('');
        hue = (hue + 13.73) % 360;
        hash = (hash + 0x9e3779b9) >>> 0;
      } while (used.has(color));
      colors.set(id, color);
      used.add(color);
    }
    return colors;
  }

  function libraryGames(apps) {
    return (Array.isArray(apps) ? apps : []).filter(app => app?.app_type === 1 &&
      app.visible_in_game_list !== false && app.subscribed_to !== false && app.BIsAppBlocked?.() !== true &&
      Number.isSafeInteger(app.appid) && app.appid > 0 && typeof app.display_name === 'string' && app.display_name.trim())
      .map(app => ({id: app.appid, name: app.display_name.trim(), installed: app.local_per_client_data?.installed === true}));
  }

  const genres = [
    ['19', 'Action'], ['21', 'Adventure'], ['1667', 'Horror'], ['492', 'Indie'],
    ['1625', 'Platformer'], ['1664', 'Puzzle'], ['699', 'Racing'], ['122', 'RPG'],
    ['1716,3959', 'Roguelike / Roguelite'], ['599', 'Simulation'], ['701', 'Sports'], ['9', 'Strategy'],
  ];

  function budgetCents(value) {
    const text = value.trim();
    if (!text) return null;
    if (!/^(?:\d{1,10}(?:[.,]\d{0,2})?|[.,]\d{1,2})$/.test(text)) return NaN;
    return Math.round(Number(text.replace(',', '.')) * 100);
  }

  function filteredGames(games, {installation, mode, genre}, facts) {
    const tags = genre ? genre.split(',').map(Number) : [];
    return games.filter(game => {
      if (installation && game.installed !== (installation === 'installed')) return false;
      const data = facts.get(game.id);
      if (mode && !data?.modes.includes(Number(mode))) return false;
      return !tags.length || tags.some(tag => data?.tags.includes(tag));
    });
  }

  async function loadGameFacts(ids, read, isCurrent) {
    const batches = [];
    for (let start = 0; start < ids.length; start += 36) batches.push(ids.slice(start, start + 36));
    const facts = new Map();
    async function next() {
      while (batches.length && isCurrent()) {
        const batch = batches.shift();
        let results;
        try { results = await read(batch); } catch { continue; }
        for (const item of Array.isArray(results) ? results : []) {
          if (!batch.includes(item?.id) || !Array.isArray(item.modes) || !Array.isArray(item.tags)) continue;
          facts.set(item.id, item);
        }
      }
    }
    await Promise.all([next(), next(), next()]);
    return facts;
  }

  function sliceAt(rotation, count) {
    // The first sector is centered at 3 o'clock, where the pointer sits.
    const offset = turn / (2 * count) - rotation;
    const wrapped = ((offset % turn) + turn) % turn;
    return Math.min(count - 1, Math.floor(wrapped / turn * count));
  }

  const friction = 0.64;
  const coastArea = 0.5 - friction / 6;
  const spinSpeeds = new Map([
    ['super-fast', {label: 'Super fast', rate: 3}],
    ['fast', {label: 'Fast', rate: 1.65}],
    ['normal', {label: 'Normal', rate: 1}],
    ['slow', {label: 'Slow', rate: .65}],
  ]);

  function spinMotion(releaseSpeed, random = Math.random) {
    if (releaseSpeed > 0) {
      const peak = Math.min(releaseSpeed, 24);
      return {acceleration: 0, coast: Math.min(8.4, 2.1 + peak / 3.8), peak};
    }
    const acceleration = 0.42;
    const coast = 7.7 + random() * 0.95;
    // A whole number of turns plus a uniform fractional turn gives each sector an equal chance.
    const distance = (5 + Math.floor(random() * 3) + random()) * turn;
    return {acceleration, coast, peak: distance / (acceleration / 2 + coast * coastArea)};
  }

  function spinDistance({acceleration, coast, peak}, seconds) {
    if (seconds < acceleration) {
      const t = seconds / acceleration;
      return peak * acceleration * (t ** 3 - 0.5 * t ** 4);
    }
    const t = Math.min(1, (seconds - acceleration) / coast);
    // Integrate angular velocity (1 - t)(1 - friction * t) so it reaches zero at the stop.
    return peak * (acceleration / 2 + coast * (t - (1 + friction) * t ** 2 / 2 + friction * t ** 3 / 3));
  }

  function spinSpeed({acceleration, coast, peak}, seconds) {
    if (seconds < acceleration) {
      const t = seconds / acceleration;
      return peak * t ** 2 * (3 - 2 * t);
    }
    const t = Math.min(1, (seconds - acceleration) / coast);
    return peak * (1 - t) * (1 - friction * t);
  }

  function planPointerStop(start, direction, motion, count) {
    const duration = motion.acceleration + motion.coast;
    const distance = spinDistance(motion, duration);
    const stop = start + direction * distance;
    const normal = {duration, stop};
    if (count < 2) return normal;

    const sector = turn / count;
    const signedStart = direction * start;
    // Only the last boundary approached under braking can catch the pointer.
    const boundary = (Math.floor((signedStart + distance) / sector - 0.5) + 0.5) * sector;
    if (boundary <= signedStart + 1e-7) return normal;
    const contact = Math.max(signedStart, boundary - Math.min(.035, sector * .12));
    let lo = 0;
    let hi = duration;
    for (let i = 0; i < 26; i++) {
      const middle = (lo + hi) / 2;
      if (spinDistance(motion, middle) < contact - signedStart) lo = middle;
      else hi = middle;
    }
    const impact = spinSpeed(motion, hi);
    const resistance = Math.min(.7, .44 * Math.sqrt(sector * motion.peak / motion.coast));
    if (impact >= resistance) return normal;

    const compression = Math.min((boundary - contact) * .68, .042 * impact);
    const recoil = Math.min(.047, sector * .19);
    const pressTime = Math.max(.06, Math.min(.14, 2 * compression / Math.max(.001, impact)));
    const settleTime = .31;
    const rest = direction * (contact - recoil);
    return {
      stop: rest,
      duration: hi + pressTime + settleTime,
      catchAt: hi,
      catchAngle: direction * contact,
      compression: direction * compression,
      pressTime,
      settleTime,
      impact,
    };
  }

  function pointerDeflection(speed) {
    return 4 + 34 * speed / (speed + 4.5);
  }

  function rouletteAudio(view, enabled, loadTick) {
    let previousPitch = 0;
    let context;
    let recording;
    let decoding;
    let sample;

    function preload() {
      if (!enabled() || typeof loadTick !== 'function') return;
      recording ??= Promise.resolve().then(loadTick).then(data => {
        if (typeof data !== 'string' || !data.length || data.length > 24_000) return null;
        return Uint8Array.from(view.atob(data), char => char.charCodeAt(0)).buffer;
      }).catch(() => null).then(bytes => {
        if (!bytes) recording = undefined;
        return bytes;
      });
      return recording;
    }

    function unlock() {
      if (!enabled() || !view.AudioContext) return;
      try {
        context ??= new view.AudioContext();
        if (context.state === 'suspended') context.resume().catch(() => {});
        if (!sample && decoding !== context) {
          const audio = context;
          decoding = audio;
          preload()?.then(async bytes => {
            if (!bytes || context !== audio) return;
            const buffer = await audio.decodeAudioData(bytes.slice(0));
            const channel = buffer.getChannelData(0);
            let peak = 0;
            let peakAt = 0;
            for (let i = 0; i < channel.length; i++) {
              const level = Math.abs(channel[i]);
              if (level <= peak) continue;
              peak = level;
              peakAt = i;
            }
            if (!peak) return;
            // Cue the main click so the sound follows the pointer with minimal delay.
            const offset = Math.max(0, peakAt / buffer.sampleRate - .008);
            sample = {buffer, offset, peak};
          }).catch(() => {}).finally(() => {
            if (decoding === audio) decoding = undefined;
          });
        }
      } catch { /* The wheel works without an audio device. */ }
    }
    function playTick(speed, blocked = false) {
      if (!sample || !enabled() || context?.state !== 'running') return;
      const pace = Math.min(speed, 20);
      const variation = blocked ? 0 : (previousPitch >= 0 ? -1 : 1) * (.008 + Math.random() * .018);
      if (!blocked) previousPitch = variation;
      const rate = blocked ? .76 : .88 + pace * .012 + variation;
      const length = Math.min(blocked ? .105 : .062, sample.buffer.duration - sample.offset);
      if (length < .006) return;
      const start = context.currentTime;
      const end = start + length / rate;
      const volume = Math.min(.65, (blocked ? .21 : (.095 + pace * .005) * (1 + (Math.random() - .5) * .1)) / sample.peak);
      const sound = context.createBufferSource();
      const gain = context.createGain();
      sound.buffer = sample.buffer;
      sound.playbackRate.value = rate;
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(volume, start + .001);
      gain.gain.setValueAtTime(volume, end - .004);
      gain.gain.linearRampToValueAtTime(0, end);
      sound.connect(gain).connect(context.destination);
      sound.start(start, sample.offset, length);
    }
    function tone(frequency, delay, length, volume, type = 'sine') {
      if (!enabled() || context?.state !== 'running') return;
      const start = context.currentTime + delay;
      const wave = context.createOscillator();
      const gain = context.createGain();
      wave.type = type;
      wave.frequency.setValueAtTime(frequency, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.001, start + length);
      wave.connect(gain).connect(context.destination);
      wave.start(start);
      wave.stop(start + length);
    }
    return {
      preload, unlock,
      tick: playTick,
      catchPointer: () => playTick(0, true),
      remove: () => { tone(280, 0, 0.08, 0.049); tone(185, 0.065, 0.12, 0.042); },
      win: () => [440, 554, 659, 880].forEach((note, index) => tone(note, index * 0.075, 0.21, 0.056)),
      close: () => {
        context?.close().catch(() => {});
        context = undefined;
      },
    };
  }

  const titleSegments = new Intl.Segmenter(undefined, {granularity: 'grapheme'});

  function fitTitle(ctx, title, width, multiline) {
    if (ctx.measureText(title).width <= width) return [title];
    if (multiline) {
      const words = title.split(/\s+/);
      let balanced;
      let bestWidth = Infinity;
      for (let split = 1; split < words.length; split++) {
        const first = words.slice(0, split).join(' ');
        const second = words.slice(split).join(' ');
        const lineWidth = Math.max(ctx.measureText(first).width, ctx.measureText(second).width);
        if (lineWidth <= width && lineWidth < bestWidth) {
          balanced = [first, second];
          bestWidth = lineWidth;
        }
      }
      if (balanced) return balanced;
    }
    const letters = Array.from(titleSegments.segment(title), part => part.segment);
    let start = 0;
    let end = letters.length;
    while (start < end) {
      const middle = Math.ceil((start + end) / 2);
      if (ctx.measureText(letters.slice(0, middle).join('') + '…').width <= width) start = middle;
      else end = middle - 1;
    }
    return [letters.slice(0, start).join('') + '…'];
  }

  function drawWheel(canvas, games, colors) {
    const center = canvas.width / 2;
    const radius = center;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const count = Math.max(1, games.length);
    const slice = turn / count;
    for (let index = 0; index < count; index++) {
      const start = (index - 0.5) * slice;
      ctx.beginPath();
      ctx.moveTo(center, center);
      // A subpixel overlap keeps the light background from showing between sectors.
      ctx.arc(center, center, radius, start, start + Math.min(turn, slice * 1.05, slice + 0.001));
      ctx.closePath();
      ctx.fillStyle = colors.get(games[index]?.id) || '#d6d8cb';
      ctx.fill();
    }

    const multiline = count <= 22;
    const inner = radius * (multiline ? 0.25 : count > 150 ? 0.71 : count > 48 ? 0.57 : 0.43);
    const outer = radius * 0.95;
    const maxFontSize = count <= 14 ? 43 : 34;
    const space = inner * Math.sin(Math.min(slice / 2, Math.PI / 2));
    const size = Math.min(maxFontSize, Math.floor(space * (multiline ? 0.85 : 1.85)));
    if (size < 6) return;
    ctx.font = `650 ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#1d2520';
    const distance = (inner + outer) / 2;
    for (const [index, game] of games.entries()) {
      const angle = index * slice;
      const lines = fitTitle(ctx, game.name, outer - inner, multiline);
      ctx.save();
      ctx.translate(center + Math.cos(angle) * distance, center + Math.sin(angle) * distance);
      ctx.rotate(angle);
      lines.forEach((line, lineIndex) => ctx.fillText(line, 0, (lineIndex - (lines.length - 1) / 2) * size * 1.12));
      ctx.restore();
    }
  }

  function mountRoulette(doc, {games, readFacts, searchCatalog, playSound, loadTick, navigate, title = 'Game roulette', wishlist = false}) {
    const view = doc.defaultView;
    const useMotion = () => doc.documentElement.dataset.sdpMotion !== 'off' &&
      !view.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const make = (tag, cls = '', text = '') => Object.assign(doc.createElement(tag), {className: cls, textContent: text});
    const host = make('div', 'srl-host');
    host.classList.toggle('srl-library-host', !wishlist);
    const root = host.attachShadow({mode: 'open'});
    const styles = make('style', '', rouletteStyles);
    const launcher = make('button', 'srl-launch', title);
    launcher.classList.toggle('srl-wishlist-launch', wishlist);
    launcher.type = 'button';
    launcher.setAttribute('aria-haspopup', 'dialog');
    const dialog = make('dialog', 'srl-dialog');
    dialog.setAttribute('aria-label', title);
    const header = make('header', 'srl-header');
    const headerActions = make('div', 'srl-header-actions');
    const speedLabel = make('label', 'srl-filter srl-speed', 'Spin speed');
    const speedSelect = make('select');
    for (const [value, {label}] of spinSpeeds) {
      speedSelect.append(Object.assign(make('option', '', label), {value}));
    }
    const settingsRoot = document.documentElement;
    function syncSpeed() {
      const speed = settingsRoot.dataset.sdpRouletteSpeed;
      speedSelect.value = spinSpeeds.has(speed) ? speed : 'normal';
    }
    const speedObserver = new MutationObserver(syncSpeed);
    speedObserver.observe(settingsRoot, {attributes: true, attributeFilter: ['data-sdp-roulette-speed']});
    syncSpeed();
    speedSelect.addEventListener('change', () => {
      settingsRoot.dataset.sdpRouletteSpeed = speedSelect.value;
      document.dispatchEvent(new CustomEvent('sdp:roulette-speed', {detail: speedSelect.value}));
    });
    speedLabel.append(speedSelect);
    const close = make('button', 'srl-close');
    close.type = 'button';
    close.setAttribute('aria-label', 'Close roulette');
    headerActions.append(speedLabel, close);
    header.append(make('h2', '', title), headerActions);
    const layout = make('div', 'srl-layout');
    const stage = make('div', 'srl-stage');
    const wheel = make('div', 'srl-wheel');
    const canvas = make('canvas');
    canvas.width = canvas.height = 1100;
    canvas.setAttribute('aria-hidden', 'true');
    const pointer = make('div', 'srl-pointer');
    pointer.setAttribute('aria-hidden', 'true');
    const spin = make('button', 'srl-spin');
    spin.type = 'button';
    spin.title = 'Spin';
    spin.setAttribute('aria-label', 'Spin');
    const icon = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    icon.setAttribute('fill', 'none');
    icon.setAttribute('stroke', 'currentColor');
    icon.setAttribute('stroke-width', '1.8');
    icon.setAttribute('stroke-linecap', 'round');
    icon.setAttribute('stroke-linejoin', 'round');
    const arc = doc.createElementNS(icon.namespaceURI, 'path');
    arc.setAttribute('d', 'M18.8 8.9a7.5 7.5 0 1 0 .4 5.7 M18.8 4.9v4h-4');
    icon.append(arc);
    spin.append(icon);
    wheel.append(canvas, pointer, spin);
    wheel.addEventListener('wheel', event => event.preventDefault(), {passive: false});
    stage.append(wheel);
    const sidebar = make('div', 'srl-sidebar');
    const filters = make('fieldset', 'srl-filters');
    const poolSwitch = make('div', 'srl-pool-switch');
    const allButton = make('button', '', 'Library');
    const customButton = make('button', '', 'Custom wheel');
    allButton.type = customButton.type = 'button';
    poolSwitch.append(allButton, customButton);
    const filterGrid = make('div', 'srl-filter-grid');
    function makeFilter(name, options) {
      const label = make('label', 'srl-filter', name);
      const select = make('select');
      for (const [value, text] of options) {
        const option = make('option', '', text);
        option.value = value;
        select.append(option);
      }
      label.append(select);
      filterGrid.append(label);
      return select;
    }
    const installation = wishlist ? null : makeFilter('Installation', [['', 'Any'], ['installed', 'Installed'], ['uninstalled', 'Not installed']]);
    const mode = makeFilter('Play mode', [
      ['', 'Any'], ['2', 'Single-player'], ['9', 'Any co-op'], ['39', 'Local co-op'], ['38', 'Online co-op'],
    ]);
    const genre = makeFilter('Genre', [['', 'Any'], ...genres]);
    const eliminateLabel = make('label', 'srl-elimination');
    const eliminate = make('input');
    eliminate.type = 'checkbox';
    eliminateLabel.append(eliminate, make('span', '', 'Elimination mode'));
    filters.append(make('legend', '', 'Wheel filters'), poolSwitch, filterGrid, eliminateLabel);
    const releaseFilter = make('label', 'srl-elimination srl-release-filter');
    const hideUnreleased = make('input');
    hideUnreleased.type = 'checkbox';
    releaseFilter.append(hideUnreleased, make('span', '', 'Hide unreleased games'));
    const budget = make('fieldset', 'srl-filters srl-budget');
    const budgetLegend = make('legend', '', 'Steam price');
    const moneyFields = make('div', 'srl-filter-grid');
    function priceBound(name, placeholder) {
      const label = make('label', 'srl-filter', name);
      const input = make('input');
      input.type = 'text';
      input.inputMode = 'decimal';
      input.placeholder = placeholder;
      input.maxLength = 13;
      input.setAttribute('aria-describedby', 'srl-budget-status');
      label.append(input);
      moneyFields.append(label);
      return input;
    }
    const minInput = priceBound('Min price', 'No minimum');
    const maxInput = priceBound('Max price', 'No maximum');
    const budgetStatus = make('p', 'srl-budget-status');
    budgetStatus.id = 'srl-budget-status';
    budgetStatus.setAttribute('aria-live', 'polite');
    budget.append(budgetLegend, moneyFields, budgetStatus);
    const selection = make('div', 'srl-selection');
    const result = make('div', 'srl-result');
    result.setAttribute('role', 'status');
    const current = make('strong', '', '');
    selection.append(result, current);
    const gestureHint = make('p', 'srl-hint');
    const gameDetails = make('section', 'srl-games');
    const gameSummary = make('h3');
    gameSummary.id = 'srl-game-count';
    const customActions = make('div', 'srl-custom-actions');
    const search = make('input');
    search.type = 'search';
    search.placeholder = 'Steam title, link or AppID';
    search.maxLength = 100;
    search.setAttribute('aria-label', 'Find a game for the custom wheel');
    const clear = make('button', '', 'Clear selection');
    clear.type = 'button';
    const searchStatus = make('span', 'srl-search-status');
    searchStatus.setAttribute('role', 'status');
    customActions.append(search, clear, searchStatus);
    const gameList = make('ul');
    gameList.tabIndex = 0;
    gameList.setAttribute('aria-labelledby', gameSummary.id);
    gameDetails.append(gameSummary, customActions, gameList);
    if (wishlist) sidebar.append(releaseFilter, budget);
    else sidebar.append(filters);
    sidebar.append(selection, gestureHint, gameDetails);
    layout.append(stage, sidebar);
    const winner = make('div', 'srl-winner');
    winner.hidden = true;
    winner.setAttribute('role', 'status');
    const winnerCard = make('div', 'srl-winner-card');
    const winnerImage = make('img');
    winnerImage.alt = '';
    winnerImage.referrerPolicy = 'no-referrer';
    const winnerLabel = make('p');
    const winnerName = make('strong');
    winnerCard.append(winnerImage, winnerLabel, winnerName);
    winner.append(winnerCard);
    dialog.append(header, layout, winner);
    root.append(styles, launcher, dialog);
    (wishlist ? doc.body : doc.fullscreenElement || doc.documentElement).append(host);

    let entries = [];
    let rotation = 0;
    let frame = 0;
    let timer = 0;
    let active = false;
    let generation = 0;
    let allGames = [];
    let colors = new Map();
    let facts = new Map();
    let factsLoaded = false;
    let sourcePending = false;
    let sourceWarning = '';
    let priceCurrency = '';
    const priceFormat = new Intl.NumberFormat('en', {maximumFractionDigits: 2});
    let factsTask;
    let custom = false;
    let picks = new Map();
    let searchResults = [];
    let searchTimer = 0;
    let searchVersion = 0;
    const eliminated = new Set();
    const skipped = new Set();
    let pool = [];
    const customKey = 'sdp:roulette:custom:library';
    const releaseKey = 'sdp:roulette:wishlist:hide-unreleased';
    let drag;
    let pointedIndex;
    let pointerFlick;
    let lastFlick = -Infinity;
    let lastTick = -Infinity;
    let revealedId;
    const sound = rouletteAudio(view, playSound || (() => true), loadTick);
    const images = new Map();

    function updatePosition(nextRotation, speed = 0, animatePointer = true) {
      const direction = Math.sign(nextRotation - rotation);
      rotation = nextRotation;
      canvas.style.transform = `rotate(${rotation}rad)`;
      const index = sliceAt(rotation, entries.length);
      if (index === pointedIndex) return;
      pointedIndex = index;
      current.textContent = entries[index].name;
      current.title = entries[index].name;
      pointer.style.setProperty('--srl-pointer-color', colors.get(entries[index].id));
      const now = view.performance.now();
      const crossingsPerSecond = speed * entries.length / (2 * Math.PI);
      const tickInterval = Math.min(75, 44 + crossingsPerSecond * .28);
      if (direction && animatePointer && now - lastTick >= tickInterval) {
        sound.tick(speed);
        lastTick = now;
      }
      if (!direction || !animatePointer || !useMotion() || now - lastFlick < 54) return;
      lastFlick = now;
      const bend = pointerDeflection(speed) * -direction;
      pointerFlick?.cancel();
      pointerFlick = pointer.animate([
        {transform: `rotate(${bend}deg)`},
        {transform: `rotate(${-bend * .22}deg)`, offset: 0.62},
        {transform: 'rotate(0deg)'}
      ], {duration: 106 + Math.min(85, speed * 3), easing: 'ease-out'});
    }

    function releaseDrag() {
      if (!drag) return;
      const {id} = drag;
      drag = undefined;
      if (canvas.hasPointerCapture(id)) canvas.releasePointerCapture(id);
      stage.classList.remove('srl-dragging');
    }

    function reset() {
      view.cancelAnimationFrame(frame);
      view.clearTimeout(timer);
      releaseDrag();
      active = false;
      pointerFlick?.cancel();
      lastFlick = -Infinity;
      lastTick = -Infinity;
      stage.classList.remove('srl-won');
      winner.hidden = true;
      revealedId = undefined;
      dialog.classList.remove('srl-leaving');
      filters.disabled = false;
      hideUnreleased.disabled = false;
      customActions.inert = gameList.inert = false;
    }

    function saveCustom() {
      try { view.localStorage.setItem(customKey, JSON.stringify([...picks.values()])); } catch { /* Optional in private contexts. */ }
    }

    function searchForGames() {
      view.clearTimeout(searchTimer);
      const version = ++searchVersion;
      const term = search.value.trim();
      searchResults = [];
      searchStatus.textContent = term ? 'Searching Steam…' : '';
      refresh();
      if (!term) return;
      searchTimer = view.setTimeout(async () => {
        const found = await searchCatalog(term).catch(() => []);
        if (version !== searchVersion || !dialog.open) return;
        searchResults = Array.isArray(found) ? found.filter(game => Number.isInteger(game?.id) &&
          game.id > 0 && typeof game.name === 'string' && game.name) : [];
        searchStatus.textContent = searchResults.length ? '' : 'No Steam games found.';
        refresh();
      }, 330);
    }

    function isExcluded(id) {
      return skipped.has(id) || eliminated.has(id);
    }

    function renderWheel(list, message) {
      const candidates = custom ? list.filter(game => picks.has(game.id)) : list;
      entries = candidates.filter(game => !isExcluded(game.id));
      rotation = 0;
      pointedIndex = -1;
      canvas.style.transform = '';
      drawWheel(canvas, entries, colors);
      gameSummary.textContent = `Games in the wheel (${entries.length.toLocaleString()})`;
      result.textContent = message || (entries.length ? 'At the pointer' : candidates.length ? 'All games are crossed out'
        : custom ? 'Search for games to add' : wishlist && hideUnreleased.checked ? 'No released games in this wishlist' : 'No matching games');
      result.title = result.textContent;
      current.textContent = current.title = '';
      if (entries.length) updatePosition(0, 0, false);
      else pointer.style.removeProperty('--srl-pointer-color');
      spin.disabled = !entries.length;
      gestureHint.textContent = sourceWarning || (!custom && factsLoaded && (mode.value || genre.value) && facts.size < allGames.length
        ? 'Some games have no Steam filter data.' : '');
      stage.classList.toggle('srl-ready', !!entries.length);
    }

    function filterByBudget(games) {
      const min = budgetCents(minInput.value);
      const max = budgetCents(maxInput.value);
      const reversed = min !== null && max !== null && min > max;
      minInput.setAttribute('aria-invalid', String(Number.isNaN(min) || reversed));
      maxInput.setAttribute('aria-invalid', String(Number.isNaN(max) || reversed));
      if (sourcePending) return {games, status: ''};
      if (!priceCurrency) return {games, status: 'Steam currency unavailable.'};
      if (Number.isNaN(min) || Number.isNaN(max)) return {games: [], status: 'Enter a valid price.', message: 'Invalid price filter'};
      if (reversed) return {games: [], status: 'Min price must be at most max price.', message: 'Invalid price range'};
      if (min === null && max === null) return {games, status: ''};
      const matches = games.filter(game =>
        Number.isSafeInteger(game.priceCents) && (min === null || game.priceCents >= min) && (max === null || game.priceCents <= max));
      const unknown = games.some(game => !Number.isSafeInteger(game.priceCents));
      return {games: matches, status: unknown ? 'Games without a Steam price are excluded.' : '',
        message: matches.length ? '' : 'No games in this price range'};
    }

    function refresh() {
      if (active || drag) return;
      allButton.setAttribute('aria-pressed', String(!custom));
      customButton.setAttribute('aria-pressed', String(custom));
      customActions.hidden = !custom;
      filterGrid.hidden = custom;
      const needsFacts = !custom && !wishlist && (mode.value || genre.value);
      if (!sourcePending && needsFacts && !factsLoaded && !factsTask) {
        const run = generation;
        factsTask = loadGameFacts(allGames.map(game => game.id), readFacts, () => run === generation && dialog.open).then(items => {
          if (run !== generation || !dialog.open) return;
          facts = items;
          factsLoaded = true;
          factsTask = undefined;
          refresh();
        });
      }
      const pending = sourcePending || (needsFacts && !factsLoaded);
      let wheelMessage = pending ? (sourcePending ? 'Loading games…' : 'Loading Steam filters…') : '';
      const merged = new Map(allGames.map(game => [game.id, game]));
      for (const game of [...picks.values(), ...searchResults]) if (!merged.has(game.id)) merged.set(game.id, game);
      colors = gameColors([...merged.values()]);
      pool = pending ? [] : custom ? [...new Set([...picks.keys(), ...searchResults.map(game => game.id)])].map(id => merged.get(id))
        : filteredGames(allGames, {installation: installation?.value, mode: mode.value, genre: genre.value}, facts);
      if (wishlist && hideUnreleased.checked) pool = pool.filter(game => game.unreleased !== true);
      if (wishlist) {
        budget.disabled = sourcePending || !priceCurrency;
        const priced = filterByBudget(pool);
        pool = priced.games;
        budgetStatus.textContent = priced.status;
        wheelMessage ||= priced.message || '';
      }
      gameList.replaceChildren(...pool.map(game => {
        const item = make('li');
        item.style.setProperty('--srl-sector', colors.get(game.id));
        const button = make('button', 'srl-game-row');
        button.type = 'button';
        button.append(make('span', 'srl-game-name', game.name));
        item.append(button);

        function updateRow() {
          const crossedOut = isExcluded(game.id);
          const included = !crossedOut && (!custom || picks.has(game.id));
          item.classList.toggle('srl-removed', crossedOut);
          button.setAttribute('aria-pressed', String(included));
          button.title = included ? 'Exclude from the wheel' : 'Include in the wheel';
        }

        function setCustomPick(picked) {
          if (picked) picks.set(game.id, game);
          else picks.delete(game.id);
          skipped.delete(game.id);
          eliminated.clear();
          saveCustom();
          refresh();
        }

        button.addEventListener('click', () => {
          if (active || drag) return;
          if (custom && !picks.has(game.id)) {
            setCustomPick(true);
            return;
          }
          if (isExcluded(game.id)) {
            skipped.delete(game.id);
            eliminated.delete(game.id);
          } else {
            skipped.add(game.id);
          }
          updateRow();
          renderWheel(pool);
        });

        if (custom) {
          const check = make('input');
          check.type = 'checkbox';
          check.checked = picks.has(game.id);
          check.title = 'Save in custom wheel';
          check.setAttribute('aria-label', 'Save ' + game.name + ' in custom wheel');
          check.addEventListener('change', () => setCustomPick(check.checked));
          item.append(check);
        } else if (wishlist && priceCurrency && Number.isSafeInteger(game.priceCents)) {
          const price = game.priceCents === 0 ? 'Free' : priceFormat.format(game.priceCents / 100) + ' ' + priceCurrency;
          button.append(make('span', 'srl-wishlist-price', price));
        }
        updateRow();
        return item;
      }));
      renderWheel(pool, wheelMessage);
    }

    function prepareImage(game) {
      if (!images.has(game.id)) {
        const fallback = `https://shared.akamai.steamstatic.com/store_item_assets/steam/apps/${game.id}/header.jpg`;
        const image = new view.Image();
        image.referrerPolicy = 'no-referrer';
        const load = address => {
          if (address && address !== image.src) image.src = address;
        };
        image.onerror = () => {
          if (image.src !== fallback) load(fallback);
        };
        images.set(game.id, {image, fallback});
        const known = game.image || facts.get(game.id)?.image;
        load(known || fallback);
        if (!known) readFacts([game.id]).then(items => {
          load(items?.find(item => item.id === game.id)?.image);
          if (revealedId === game.id) winnerImage.src = image.src;
        }).catch(() => {});
      }
      return images.get(game.id);
    }

    function reveal(game, removed = false) {
      const {image, fallback} = prepareImage(game);
      revealedId = game.id;
      winnerLabel.textContent = removed ? 'Eliminated' : 'Winner';
      winnerName.textContent = game.name;
      winner.style.setProperty('--srl-winner-color', colors.get(game.id));
      winnerImage.hidden = false;
      winnerImage.onload = () => { winnerImage.hidden = false; };
      winnerImage.onerror = () => {
        if (winnerImage.src !== fallback) winnerImage.src = fallback;
        else winnerImage.hidden = true;
      };
      winnerImage.src = image.src;
      winner.hidden = false;
    }

    function revealWinner(game) {
      reveal(game);
      sound.win();
      timer = view.setTimeout(() => {
        dialog.classList.add('srl-leaving');
        const exit = parseFloat(view.getComputedStyle(dialog).getPropertyValue('--sdp-roulette-exit-ms'));
        timer = view.setTimeout(() => {
          reset();
          dialog.close();
          navigate(game);
        }, useMotion() ? (Number.isFinite(exit) ? exit : 280) : 0);
      }, 1150);
    }

    function finish(game) {
      stage.classList.add('srl-won');
      result.textContent = 'Selected game';
      current.textContent = current.title = game.name;
      if (!eliminate.checked || entries.length <= 1) {
        revealWinner(game);
        return;
      }
      reveal(game, true);
      sound.remove();
      const survivors = entries.filter(item => item.id !== game.id);
      eliminated.add(game.id);
      timer = view.setTimeout(() => {
        reset();
        refresh();
        if (survivors.length === 1) {
          active = filters.disabled = spin.disabled = true;
          customActions.inert = gameList.inert = true;
          revealWinner(survivors[0]);
        }
      }, 790);
    }

    function startSpin(direction = 1, speed = 0) {
      if (active || drag || !entries.length) return;
      active = filters.disabled = spin.disabled = true;
      hideUnreleased.disabled = true;
      budget.disabled = true;
      customActions.inert = gameList.inert = true;
      const reduced = view.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const rate = spinSpeeds.get(speedSelect.value)?.rate ?? 1;
      const motion = reduced ? {acceleration: .16, coast: 1.15, peak: (1 + Math.random()) * turn / (.08 + 1.15 * coastArea)}
        : spinMotion(speed);
      const start = rotation;
      const plan = planPointerStop(start, direction, motion, entries.length);
      const {duration, stop} = plan;
      const index = sliceAt(stop, entries.length);
      prepareImage(entries[index]);
      if (eliminate.checked && entries.length === 2) prepareImage(entries[1 - index]);
      const time = view.performance.now();
      stage.classList.remove('srl-ready');
      result.textContent = 'Spinning…';
      let caught = false;
      function draw(now) {
        const elapsed = Math.max(0, (now - time) * rate / 1000);
        const finished = elapsed >= duration;
        if (finished) {
          updatePosition(stop, 0, !reduced);
        } else if (plan.catchAt !== undefined && elapsed >= plan.catchAt) {
          const since = elapsed - plan.catchAt;
          if (!caught) {
            caught = true;
            sound.catchPointer();
            if (!reduced && useMotion() && pointer.animate) {
              const bend = -direction * (10 + pointerDeflection(plan.impact));
              pointerFlick?.cancel();
              pointerFlick = pointer.animate([
                {transform: 'rotate(0deg)'},
                {transform: `rotate(${bend}deg)`, offset: plan.pressTime / (plan.pressTime + plan.settleTime)},
                {transform: `rotate(${-bend * .15}deg)`, offset: .75},
                {transform: 'rotate(0deg)'},
              ], {duration: (plan.pressTime + plan.settleTime) * 1000 / rate, easing: 'ease-out'});
              pointerFlick.currentTime = since * 1000 / rate;
            }
          }
          if (since <= plan.pressTime) {
            const t = since / plan.pressTime;
            updatePosition(plan.catchAngle + plan.compression * (1 - (1 - t) ** 2), 0, false);
          } else {
            const t = Math.min(1, (since - plan.pressTime) / plan.settleTime);
            const pressed = plan.catchAngle + plan.compression;
            updatePosition(pressed + (stop - pressed) * t ** 2 * (3 - 2 * t), 0, false);
          }
        } else {
          updatePosition(start + direction * spinDistance(motion, elapsed), spinSpeed(motion, elapsed) * rate);
        }
        if (!finished) frame = view.requestAnimationFrame(draw);
        else {
          rotation %= turn;
          canvas.style.transform = `rotate(${rotation}rad)`;
          finish(entries[index]);
        }
      }
      frame = view.requestAnimationFrame(draw);
    }

    function moveDrag(event) {
      if (!drag || event.pointerId !== drag.id) return;
      const x = event.clientX - drag.x;
      const y = event.clientY - drag.y;
      if (Math.hypot(x, y) < drag.deadZone) {
        drag.angle = undefined;
        return;
      }
      const angle = Math.atan2(y, x);
      const delta = angle - (drag.angle ?? angle);
      drag.angle = angle;
      // Take the shortest angular step across the -π / +π seam.
      const step = Math.atan2(Math.sin(delta), Math.cos(delta));
      const now = view.performance.now();
      const sampleTime = now - drag.samples.at(-1).now;
      const speed = Math.abs(step) / Math.max(.012, sampleTime / 1000);
      updatePosition(rotation + step, speed, drag.animatePointer);
      if (Math.abs(step) > 0.002) drag.lastMotion = now;
      drag.samples.push({now, rotation});
      while (drag.samples.length > 2 && now - drag.samples[1].now > 95) drag.samples.shift();
    }

    spin.addEventListener('click', () => {
      sound.unlock();
      startSpin();
    });
    canvas.addEventListener('pointerdown', event => {
      if (active || drag || !entries.length || !event.isPrimary || event.button !== 0) return;
      const {left, top, width, height} = wheel.getBoundingClientRect();
      const x = left + width / 2;
      const y = top + height / 2;
      const radius = width / 2;
      const distance = Math.hypot(event.clientX - x, event.clientY - y);
      if (distance < radius * 0.26 || distance > radius) return;
      event.preventDefault();
      sound.unlock();
      canvas.setPointerCapture(event.pointerId);
      drag = {
        id: event.pointerId, x, y, deadZone: radius * 0.17,
        angle: Math.atan2(event.clientY - y, event.clientX - x),
        start: rotation, lastMotion: -Infinity, samples: [{now: view.performance.now(), rotation}],
        animatePointer: !view.matchMedia('(prefers-reduced-motion: reduce)').matches
      };
      stage.classList.add('srl-dragging');
    });
    canvas.addEventListener('pointermove', moveDrag);
    canvas.addEventListener('pointerup', event => {
      if (!drag || event.pointerId !== drag.id) return;
      moveDrag(event);
      const now = view.performance.now();
      const [oldest, next] = drag.samples;
      // Interpolate the angle 95 ms before release to keep a steady sampling window.
      const referenceTime = Math.max(oldest.now, now - 95);
      const blend = next && next.now > oldest.now ? Math.min(1, (referenceTime - oldest.now) / (next.now - oldest.now)) : 0;
      const referenceAngle = oldest.rotation + (next ? (next.rotation - oldest.rotation) * blend : 0);
      const velocity = (rotation - referenceAngle) / Math.max(0.016, (now - referenceTime) / 1000);
      const flicked = drag.angle !== undefined && Math.abs(rotation - drag.start) >= 0.16 &&
        now - drag.lastMotion < 95 && Math.abs(velocity) >= 1.2;
      releaseDrag();
      if (flicked) startSpin(Math.sign(velocity), Math.abs(velocity));
    });
    for (const eventName of ['pointercancel', 'lostpointercapture']) {
      canvas.addEventListener(eventName, event => {
        if (drag?.id === event.pointerId) releaseDrag();
      });
    }

    function resetRound() {
      eliminated.clear();
      refresh();
    }
    filterGrid.addEventListener('change', resetRound);
    eliminate.addEventListener('change', resetRound);
    hideUnreleased.addEventListener('change', () => {
      try { view.localStorage.setItem(releaseKey, String(hideUnreleased.checked)); } catch { /* Keep the current choice in memory. */ }
      refresh();
    });
    moneyFields.addEventListener('input', () => {
      if (!priceCurrency) return;
      const min = budgetCents(minInput.value);
      const max = budgetCents(maxInput.value);
      if (!Number.isNaN(min) && !Number.isNaN(max) && !(min !== null && max !== null && min > max)) {
        try {
          view.localStorage.setItem('sdp:roulette:wishlist:budget:' + priceCurrency, JSON.stringify([minInput.value, maxInput.value]));
        } catch { /* Keep the entries usable if storage is not available. */ }
      }
      refresh();
    });
    allButton.addEventListener('click', () => { custom = false; resetRound(); });
    customButton.addEventListener('click', () => { custom = true; resetRound(); search.focus(); });
    search.addEventListener('input', searchForGames);
    clear.addEventListener('click', () => {
      picks.clear();
      saveCustom();
      resetRound();
    });
    async function open() {
      if (dialog.open) return;
      reset();
      sound.preload();
      const run = ++generation;
      eliminated.clear();
      let legacyIds = [];
      try {
        if (wishlist) hideUnreleased.checked = view.localStorage.getItem(releaseKey) === 'true';
        const saved = wishlist ? null : JSON.parse(view.localStorage.getItem(customKey));
        if (Array.isArray(saved)) {
          legacyIds = saved.filter(Number.isInteger);
          picks = new Map(saved.filter(game => Number.isInteger(game?.id) && game.id > 0 &&
            typeof game.name === 'string').map(game => [game.id, {id: game.id, name: game.name}]));
        }
      } catch { /* Use the in-memory selection if storage is unavailable. */ }
      allGames = [];
      facts = new Map();
      factsLoaded = false;
      factsTask = undefined;
      searchResults = [];
      search.value = searchStatus.textContent = '';
      sourceWarning = '';
      priceCurrency = '';
      budgetLegend.textContent = 'Steam price';
      minInput.value = maxInput.value = '';
      sourcePending = true;
      dialog.showModal();
      refresh();
      try {
        const data = await games(() => run === generation && dialog.open);
        if (run !== generation || !dialog.open) return;
        allGames = Array.isArray(data) ? data : data.games;
        for (const game of allGames) if (legacyIds.includes(game.id)) picks.set(game.id, game);
        if (legacyIds.length && picks.size) saveCustom();
        sourceWarning = data.warning || '';
        if (wishlist && typeof data.currency === 'string' && /^[A-Z]{3}$/.test(data.currency)) {
          priceCurrency = data.currency;
          budgetLegend.textContent = 'Steam price (' + priceCurrency + ')';
          try {
            const saved = JSON.parse(view.localStorage.getItem('sdp:roulette:wishlist:budget:' + priceCurrency));
            if (Array.isArray(saved)) {
              if (typeof saved[0] === 'string') minInput.value = saved[0];
              if (typeof saved[1] === 'string') maxInput.value = saved[1];
            }
          } catch { /* Use empty bounds with unavailable or invalid storage. */ }
        }
        if (data.facts) {
          facts = data.facts;
          factsLoaded = true;
        }
      } catch {
        if (run !== generation || !dialog.open) return;
        sourceWarning = 'Could not load games. Reopen the wheel to retry.';
      }
      sourcePending = false;
      refresh();
    }
    launcher.addEventListener('click', open);
    close.addEventListener('click', () => { reset(); dialog.close(); });
    dialog.addEventListener('cancel', reset);
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      generation++;
      searchVersion++;
      view.clearTimeout(searchTimer);
      sound.close();
      reset();
    });
    function hide() {
      host.hidden = true;
      reset();
      if (dialog.open) dialog.close();
    }
    return {host, dispose() {
      speedObserver.disconnect();
      generation++;
      searchVersion++;
      view.clearTimeout(searchTimer);
      sound.close();
      launcher.removeEventListener('click', open);
      hide();
      host.remove();
    }};
  }

  if (location.hostname === 'store.steampowered.com') {
    globalThis.mountDealPanelRoulette = mountRoulette;
    globalThis.loadDealPanelRouletteFacts = loadGameFacts;
    return;
  }

  let requestToken = 0;
  function requestFromExtension(request) {
    const token = ++requestToken;
    return new Promise(resolve => {
      function finish(data) {
        clearTimeout(timeout);
        document.removeEventListener('sdp:roulette-result', receive);
        resolve(data);
      }
      function receive(event) {
        let reply;
        try { reply = JSON.parse(event.detail); } catch { return; }
        if (reply?.token !== token) return;
        if (request.tick ? typeof reply.data === 'string' : Array.isArray(reply.data)) finish(reply.data);
      }
      const timeout = setTimeout(() => finish(request.tick ? '' : []), request.tick ? 3000 : request.term ? 13500 : 9500);
      document.addEventListener('sdp:roulette-result', receive);
      document.dispatchEvent(new CustomEvent('sdp:roulette-request', {detail: JSON.stringify({token, ...request})}));
    });
  }

  const setting = 'data-sdp-library-roulette';
  const markers = '.libraryhome_LibraryHome, .libraryhome_Container, .appdetails_AppDetailsRoot, ' +
    '.uht8-6ZJUF0-, ._4jbG0oe2QO4-, .shMQ9aPAAXY-, ' +
    '.library_LeftListSizableContainer, ._298_NBin_2wV9a3P1Smj5i, ._3Sb2o_mQ30IDRh0C72QUUu, ._3fp5y6tdU77MdrCQZt_aS9';
  const libraryPath = /^\/(?:routes\/)?library(?:\/|$)/;
  const shellPaths = new Set(['/', '/index.html', '/routes', '/routes/']);
  let mounted;
  let currentDocument;
  let timer;

  function unmount() {
    mounted?.dispose();
    mounted = undefined;
  }

  function libraryDocument() {
    const store = window.SteamUIStore?.WindowStore;
    const candidates = new Map([[window, []]]);
    function add(view, paths) {
      if (view) candidates.set(view, [...(candidates.get(view) ?? []), ...paths]);
    }
    for (const instance of [store?.MainWindowInstance, ...(store?.SteamUIWindows ?? [])]) {
      const nav = instance?.Navigator;
      const paths = [nav?.history?.location?.pathname, instance?.History?.location?.pathname];
      add(instance?.BrowserWindow, paths);
      add(nav?.ownerWindow, paths);
    }
    const nav = window.tempNavStore?.GetNavigator?.();
    add(nav?.ownerWindow || window, [nav?.history?.location?.pathname]);
    for (const popup of window.g_PopupManager?.GetPopups?.() ?? []) add(popup.window, []);

    // Maximize can leave the old Steam window registered while a different one displays the library.
    let best;
    let bestScore = -1;
    for (const [view, paths] of candidates) {
      try {
        const doc = view.document;
        if (view.closed || !doc?.body || doc.hidden || (view !== window &&
            doc.location.origin !== location.origin && doc.location.href !== 'about:blank')) continue;
        const visibleLibrary = [...doc.querySelectorAll(markers)].some(node => node.getClientRects().length &&
          node.checkVisibility?.({visibilityProperty: true}) !== false);
        const route = [doc.location.pathname, ...paths].filter(path => path && !shellPaths.has(path));
        if (!visibleLibrary && !route.some(path => libraryPath.test(path))) continue;
        const score = (doc.hasFocus() ? 4 : 0) + (visibleLibrary ? 2 : 0) +
          (route.some(path => libraryPath.test(path)) ? 1 : 0);
        if (score > bestScore || (score === bestScore && doc === currentDocument)) {
          best = doc;
          bestScore = score;
        }
      } catch {
        // A Steam popup can close or move to a web origin during the scan.
      }
    }
    return best;
  }

  function sync() {
    const doc = libraryDocument();
    if (doc !== currentDocument || (mounted && !mounted.host.isConnected)) unmount();
    currentDocument = doc;
    if (!doc) return;
    const container = doc.fullscreenElement || doc.documentElement;
    if (mounted) {
      if (mounted.host.parentNode !== container) {
        if (container.moveBefore) container.moveBefore(mounted.host, null);
        else container.append(mounted.host);
      }
      return;
    }
    if (doc.querySelector('.srl-library-host')) return;
    mounted = mountRoulette(doc, {
      games: () => libraryGames((doc.defaultView?.appStore ?? window.appStore)?.allApps),
      readFacts: ids => requestFromExtension({ids}),
      searchCatalog: term => requestFromExtension({term}),
      playSound: () => document.documentElement.getAttribute('data-sdp-roulette-sound') !== 'off',
      loadTick: () => requestFromExtension({tick: true}),
      navigate: game => {
        const {id} = game;
        if (!(doc.defaultView?.appStore ?? window.appStore)?.allApps?.some(item => item.appid === id)) {
          const path = `https://store.steampowered.com/app/${id}/`;
          if (typeof window.SteamClient?.URL?.ExecuteSteamURL === 'function') {
            window.SteamClient.URL.ExecuteSteamURL('steam://store/' + id);
          } else {
            doc.defaultView.open(path, '_blank', 'noopener');
          }
          return;
        }
        const active = window.SteamUIStore?.WindowStore?.MainWindowInstance;
        const nav = active?.Navigator || window.tempNavStore?.GetNavigator?.();
        if (typeof nav?.App === 'function') nav.App(id);
        else if (typeof active?.Navigate === 'function') active.Navigate(`/library/app/${id}`);
        else if (typeof nav?.navigate === 'function') nav.navigate(`/library/app/${id}`);
        else doc.defaultView.location.assign(`steam://nav/games/details/${id}`);
      },
    });
  }

  function applySetting() {
    const enabled = document.documentElement.getAttribute(setting) === 'on';
    if (enabled && !timer) {
      timer = setInterval(sync, 500);
      sync();
      window.addEventListener('resize', sync);
      window.addEventListener('focus', sync);
      document.addEventListener('fullscreenchange', sync);
    } else if (!enabled && timer) {
      clearInterval(timer);
      timer = undefined;
      window.removeEventListener('resize', sync);
      window.removeEventListener('focus', sync);
      document.removeEventListener('fullscreenchange', sync);
      unmount();
    }
  }

  new MutationObserver(applySetting).observe(document.documentElement, {attributes: true, attributeFilter: [setting]});
  applySetting();

})();
