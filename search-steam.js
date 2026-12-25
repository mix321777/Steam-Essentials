'use strict';

document.addEventListener('sdp:decorate-year-results', event => {
  const list = event.target;
  if (!(list instanceof HTMLElement) || !list.matches('#search_results > .sdp-year-results > .sdp-year-results-list')) return;
  if (typeof window.$J === 'function' && typeof window.GDynamicStore?.DecorateDynamicItems === 'function') {
    window.GDynamicStore.DecorateDynamicItems(window.$J(list));
  }
});
