// 仅解析本次标题点击。优先读取真实链接，事件型标题兼容异步 window.open。
export function installCapture() {
  const list = '#/publicityPage/more/';
  const detail = '#/publicity/operationsManagement/review/index?';
  const attr = 'data-uni-law-destination';
  let busy = false;

  document.addEventListener(
    'uni-law:resolve',
    event => {
      if (busy || !location.hash.startsWith(list) || !(event.target instanceof HTMLElement)) return;
      const h = event.target,
        route = location.href;
      if (!h.matches('.publicity-more-right-cart-list-header')) return;
      busy = true;
      const original = window.open;
      let result = '',
        count = 0,
        ended = false,
        clicking = false;
      let timer: number;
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
      function target(raw: unknown) {
        try {
          const u = new URL(String(raw), document.baseURI);
          if (u.origin === location.origin && u.pathname === '/web/' && u.hash.startsWith(detail))
            return u.href;
        } catch {
          /* 无效链接交由列表暂停并提示 */
        }
        return '';
      }
      function take(url: string) {
        count++;
        result = url;
        queueMicrotask(finish);
      }
      function capture(...args: Parameters<typeof window.open>) {
        const url = target(args[0]);
        // 异步等待期间，无关窗口仍按页面原有逻辑打开。
        if (ended || (!clicking && !url)) return original.apply(window, args);
        take(url);
        return null;
      }
      function userClick(e: MouseEvent) {
        if (e.isTrusted) finish();
      }
      function intercept(e: MouseEvent) {
        if (!(e.target instanceof Element) || !h.contains(e.target)) return;
        const a = e.target.closest<HTMLAnchorElement>('a[href]');
        if (a) {
          e.preventDefault();
          take(target(a.href));
        }
      }
      const link = h.closest('a[href]') || h.querySelector('a[href]');
      if (link instanceof HTMLAnchorElement && link.hash.startsWith(detail)) {
        take(target(link.href));
        return;
      }
      try {
        window.open = capture;
        if (window.open !== capture) {
          finish();
          return;
        }
        document.addEventListener('click', intercept, true);
        window.addEventListener('click', userClick, true);
        window.addEventListener('pagehide', finish);
        h.addEventListener('uni-law:cancel', finish);
        timer = window.setTimeout(finish, 800);
        clicking = true;
        (h.querySelector('span') || h).click();
        clicking = false;
      } catch {
        finish();
      }
    },
    true
  );
}
