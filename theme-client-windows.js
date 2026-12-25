'use strict';

(() => {
  const root = document.documentElement;
  const styled = new Set();
  const pendingPopups = new Set();
  let popupManager;
  let queued = false;
  let timer;

  function styleWindow(steamWindow, sheets, settings) {
    try {
      if (!steamWindow || steamWindow.closed) return;
      const doc = steamWindow?.document;
      if (!doc?.head || doc === document || doc.documentElement.hasAttribute('data-sdp-theme-ready')) return;
      const origin = doc.location.origin;
      if (origin !== location.origin && doc.location.href !== 'about:blank') return;
      const target = doc.documentElement;
      applySteamTheme(target, settings);
      doc.getElementById('sdp-window-interface')?.remove();
      for (const [id, href] of sheets) {
        const current = doc.getElementById(id);
        if (current?.href === href) continue;
        if (current) current.remove();
        if (doc.querySelector(`link[rel="stylesheet"][href="${href}"]`)) continue;
        const link = doc.createElement('link');
        Object.assign(link, {id, rel: 'stylesheet', href});
        doc.head.append(link);
      }
      styled.add(doc);
    } catch {
      // Some windows navigate out of the Steam client origin or close during discovery.
    }
  }

  function sync() {
    queued = false;
    const sheet = root.dataset.sdpThemeSheet;
    if (!/^chrome-extension:\/\/[a-p]{32}\/themes\.css$/.test(sheet || '') || !root.hasAttribute('data-sdp-theme-ready')) return;
    const sheets = [['sdp-window-themes', sheet]];
    const settings = {theme: root.dataset.sdpTheme, motion: root.dataset.sdpMotion === 'on'};
    if (settings.theme === 'custom') {
      try { settings.custom = JSON.parse(root.dataset.sdpCustomStyle); } catch {}
    }
    const windowStore = window.SteamUIStore?.WindowStore;
    const manager = window.g_PopupManager;
    if (manager && manager !== popupManager) {
      popupManager = manager;
      manager.AddPopupCreatedCallback?.(popup => {
        if (popup?.window) pendingPopups.add(popup.window);
        schedule();
      });
    }
    const windows = new Set(pendingPopups);
    pendingPopups.clear();
    const instances = [windowStore?.MainWindowInstance, ...(windowStore?.SteamUIWindows ?? [])];
    for (const instance of instances) {
      windows.add(instance?.BrowserWindow);
      windows.add(instance?.Navigator?.ownerWindow);
    }
    for (const popup of manager?.GetPopups?.() ?? []) windows.add(popup.window);
    // Keep an already themed popup synced while it is being moved between Steam window stores.
    for (const doc of styled) {
      try {
        if (doc.defaultView?.document === doc && !doc.defaultView.closed) windows.add(doc.defaultView);
        else styled.delete(doc);
      } catch {
        styled.delete(doc);
      }
    }
    for (const steamWindow of windows) styleWindow(steamWindow, sheets, settings);
  }

  function schedule() {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      sync();
      if (root.dataset.sdpTheme && root.dataset.sdpTheme !== 'better') {
        timer ??= setInterval(sync, 1200);
      } else {
        clearInterval(timer);
        timer = undefined;
      }
    });
  }
  new MutationObserver(schedule).observe(root, {attributes: true, attributeFilter: [
    'data-sdp-theme', 'data-sdp-motion', 'data-sdp-custom-style', 'data-sdp-theme-sheet',
    'data-sdp-theme-ready',
  ]});
  schedule();
})();
