'use strict';

(() => {
  // Steam's desktop library uses CSS modules and native app/download stores.
  const actionSelector = '._2zxzStp5qY5M1evOm8keES, .appdetailsplaysection_ActionSection';
  const libraryApp = /^\/(?:routes\/)?library\/app\/(\d+)(?:\/|$)/;
  const updateStatuses = new Set([6, 18, 19, 20, 21, 39]);
  const downloadStage = 2;
  const sizeFormat = new Intl.NumberFormat(undefined, {maximumFractionDigits: 1});
  let updateBadge;

  function downloadSize(bytes) {
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let unit = 0;
    while (bytes >= 1024 && unit < units.length - 1) {
      bytes /= 1024;
      unit++;
    }
    return sizeFormat.format(bytes) + '\u00a0' + units[unit];
  }

  function updateBytes(store, id) {
    const item = store?.GetDownloadItem?.(id, '0');
    if (item && !item.completed && Array.isArray(item.update_type_info)) {
      const total = item.update_type_info.reduce((sum, type) =>
        sum + (Number(type.progress?.[downloadStage]?.bytes_total) || 0), 0);
      if (total > 0) return total;
    }
    const local = store?.LocalDownloadOverview;
    return Number(local?.update_appid) === id ? Number(local.progress?.[downloadStage]?.bytes_total) || 0 : 0;
  }

  function html(doc, tag, className, text = '') {
    return Object.assign(doc.createElement(tag), {className, textContent: text});
  }

  function installStyle(doc) {
    if (doc.getElementById('sdp-library-insights-style')) return;
    const style = html(doc, 'style', '', `
      .sdp-pending-update-size{display:flex;align-items:center}
      .sdp-update-size{display:inline-flex;align-items:center;padding:5px 9px;margin-inline-start:9px;border-radius:3px;
        background:#1b2633;color:#b7d7f0;font:600 13px Arial,sans-serif;white-space:nowrap}
    `);
    style.id = 'sdp-library-insights-style';
    doc.head?.append(style);
  }

  function removeUpdateBadge() {
    updateBadge?.parentElement?.classList.remove('sdp-pending-update-size');
    updateBadge?.remove();
  }

  function visibleControl(doc, selector) {
    const controls = [...doc.querySelectorAll(selector)].filter(node => node.getClientRects().length > 0);
    return controls.find(node => node.closest('._1U7LKpx70kEsz3jJwAFOi-')) || controls[0];
  }

  function sync() {
    const ui = window.SteamUIStore;
    const appStore = window.appStore;
    if (!ui || !appStore) return;
    const main = ui.WindowStore?.MainWindowInstance;
    const navigator = main?.Navigator || window.tempNavStore?.GetNavigator?.();
    const doc = main?.BrowserWindow?.document || navigator?.ownerWindow?.document;
    const path = main?.History?.location?.pathname || navigator?.history?.location?.pathname;
    const id = libraryApp.exec(path || '')?.[1];
    const app = id && appStore.GetAppOverviewByAppID?.(Number(id));
    if (!doc?.body || !app) {
      removeUpdateBadge();
      return;
    }
    const preferences = document.documentElement.dataset;
    const action = preferences.sdpUpdateSizes !== 'off' && visibleControl(doc, actionSelector);
    const status = app.local_per_client_data?.display_status;
    const size = action && updateStatuses.has(status) && app.BIsSelectedClientLocal?.() !== false
      ? updateBytes(window.downloadsStore, Number(id)) : 0;
    if (size > 0) {
      installStyle(doc);
      if (updateBadge?.parentElement !== action) {
        removeUpdateBadge();
        updateBadge = html(doc, 'span', 'sdp-update-size');
        updateBadge.title = 'Total update download size';
        action.classList.add('sdp-pending-update-size');
        action.append(updateBadge);
      }
      const label = downloadSize(size);
      if (updateBadge.textContent !== label) updateBadge.textContent = label;
    } else {
      removeUpdateBadge();
    }
  }

  sync();
  new MutationObserver(sync).observe(document.documentElement, {
    attributes: true, attributeFilter: ['data-sdp-update-sizes'],
  });
  setInterval(sync, 1_000);
})();
