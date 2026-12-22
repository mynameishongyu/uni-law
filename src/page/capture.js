(() => {
  'use strict';
  const list = '#/publicityPage/more/';
  const detail = '#/publicity/operationsManagement/review/index?';
  const attr = 'data-uni-law-destination';
  let busy = false;

  document.addEventListener('uni-law:resolve', event => {
    const h = event.target, route = location.href;
    if (busy || !location.hash.startsWith(list) || !(h instanceof HTMLElement) ||
        !h.matches('.publicity-more-right-cart-list-header')) return;
    busy = true;
    const original = window.open;
    let result = '', count = 0, ended = false, clicking = false, timer;
    function finish() {
      if (ended) return;
      ended = true;
      clearTimeout(timer);
      if (window.open === capture) window.open = original;
      document.removeEventListener('click', intercept, true);
      window.removeEventListener('click', userClick, true);
      window.removeEventListener('pagehide', finish);
      h.removeEventListener('uni-law:cancel', finish);
      busy = false;
      if (count === 1 && result && route === location.href) h.setAttribute(attr, result);
      h.dispatchEvent(new Event('uni-law:resolved'));
    }
    function target(raw) {
      try {
        const u = new URL(String(raw), document.baseURI);
        if (u.origin === location.origin && u.pathname === '/web/' && u.hash.startsWith(detail))
          return u.href;
      } catch {}
      return '';
    }
    function take(url) {
      count++;
      result = url;
      queueMicrotask(finish);
    }
    function capture(...args) {
      const url = target(args[0]);
      if (ended || (!clicking && !url)) return original.apply(window, args);
      take(url);
      return null;
    }
    function userClick(e) {
      if (e.isTrusted) finish();
    }
    function intercept(e) {
      if (!h.contains(e.target)) return;
      const a = e.target.closest?.('a[href]');
      if (a) { e.preventDefault(); take(target(a.href)); }
    }
    const link = h.closest('a[href]') || h.querySelector('a[href]');
    if (link?.hash.startsWith(detail)) { take(target(link.href)); return; }
    try {
      window.open = capture;
      if (window.open !== capture) { finish(); return; }
      document.addEventListener('click', intercept, true);
      window.addEventListener('click', userClick, true);
      window.addEventListener('pagehide', finish);
      h.addEventListener('uni-law:cancel', finish);
      timer = setTimeout(finish, 800);
      clicking = true;
      (h.querySelector('span') || h).click();
      clicking = false;
    } catch { finish(); }
  }, true);
})();
