'use strict';

(() => {
  const wishlist = location.hostname === 'store.steampowered.com';
  const surface = wishlist ? 'wishlist' : 'library';
  const attribute = 'data-sdp-' + surface + '-roulette';
  let settingsPort;
  document.addEventListener('sdp:roulette-speed', event => {
    try { settingsPort?.postMessage({speed: event.detail}); }
    catch { /* The settings connection is being reopened. */ }
  });

  if (!wishlist) {
    let pending = 0;
    let tickPending = false;
    document.addEventListener('sdp:roulette-request', async event => {
      if (typeof event.detail !== 'string' || event.detail.length > 550) return;
      let request;
      try { request = JSON.parse(event.detail); } catch { return; }
      if (!Number.isSafeInteger(request?.token)) return;
      const tick = request.tick === true;
      const search = typeof request.term === 'string' && request.term.trim().length > 0 && request.term.length <= 100;
      const ids = Array.isArray(request.ids) && request.ids.length >= 1 && request.ids.length <= 36 &&
        request.ids.every(id => Number.isInteger(id) && id > 0 && id <= 4294967295);
      if (tick ? tickPending : pending >= 3 || (!search && !ids)) return;
      if (tick) tickPending = true;
      else pending++;
      try {
        const result = await chrome.runtime.sendMessage(tick ? {type: 'deal-panel:roulette-tick'}
          : search ? {type: 'deal-panel:roulette-search', term: request.term}
          : {type: 'deal-panel:roulette-facts', ids: request.ids});
        document.dispatchEvent(new CustomEvent('sdp:roulette-result', {
          detail: JSON.stringify({token: request.token, data: tick ? (typeof result === 'string' ? result : '')
            : (Array.isArray(result) ? result : [])}),
        }));
      } catch { /* The caller times out if the extension is reloading. */ }
      finally {
        if (tick) tickPending = false;
        else pending--;
      }
    });
  }

  function connect() {
    if (!chrome.runtime?.id) {
      document.documentElement.removeAttribute(attribute);
      return;
    }
    try {
      const port = chrome.runtime.connect({name: 'deal-panel:' + surface + '-roulette'});
      settingsPort = port;
      port.onMessage.addListener(settings => {
        if (typeof settings?.enabled === 'boolean') {
          document.documentElement.setAttribute('data-sdp-roulette-sound', settings.sound === false ? 'off' : 'on');
          document.documentElement.setAttribute('data-sdp-roulette-speed', settings.speed || 'normal');
          document.documentElement.setAttribute(attribute, settings.enabled ? 'on' : 'off');
        }
      });
      port.onDisconnect.addListener(() => {
        settingsPort = undefined;
        // Reading lastError suppresses connection errors while an extension reloads.
        void chrome.runtime?.lastError;
        setTimeout(connect, 1500);
      });
    } catch {
      setTimeout(connect, 1500);
    }
  }

  connect();
})();
