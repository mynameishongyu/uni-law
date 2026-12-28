import { DETAIL_PAGE, LIST } from '@/platform';

// 两个脚本在不同的执行环境中运行，约定通过同一文章标题元素传递结果。
export const articleHeader = '.publicity-more-right-cart-list-header';
const attr = 'data-uni-law-destination';
const requestEvent = 'uni-law:resolve';
const responseEvent = 'uni-law:resolved';
const cancelEvent = 'uni-law:cancel';

export function resolveArticle(h: HTMLElement, signal?: AbortSignal) {
  if (signal?.aborted) return Promise.resolve(null);
  return new Promise<string | null>(resolve => {
    const done = () => finish(false);
    const cancel = () => finish(true);
    const timeout = setTimeout(cancel, 1400);
    function finish(cancelled: boolean) {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', cancel);
      h.removeEventListener(responseEvent, done);
      if (cancelled) h.dispatchEvent(new Event(cancelEvent));
      const url = cancelled ? null : h.getAttribute(attr);
      h.removeAttribute(attr);
      resolve(url);
    }
    h.removeAttribute(attr);
    signal?.addEventListener('abort', cancel, { once: true });
    h.addEventListener(responseEvent, done);
    h.dispatchEvent(new Event(requestEvent, { bubbles: true }));
  });
}

export function installCapture() {
  let busy = false;

  document.addEventListener(
    requestEvent,
    event => {
      if (busy || !location.hash.startsWith(LIST) || !(event.target instanceof HTMLElement)) return;
      const h = event.target,
        route = location.href;
      if (!h.matches(articleHeader)) return;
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
        h.removeEventListener(cancelEvent, finish);
        busy = false;
        if (count === 1 && result && route === location.href) h.setAttribute(attr, result);
        h.dispatchEvent(new Event(responseEvent));
      }
      function target(raw: unknown) {
        try {
          const u = new URL(String(raw), document.baseURI);
          if (u.origin === location.origin && u.pathname === '/web/' && u.hash.startsWith(DETAIL_PAGE))
            return u.href;
        } catch {}
        return '';
      }
      function take(url: string) {
        count++;
        result = url;
        queueMicrotask(finish);
      }
      function capture(...args: Parameters<typeof window.open>) {
        const url = target(args[0]);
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
      if (link instanceof HTMLAnchorElement && link.hash.startsWith(DETAIL_PAGE)) {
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
        h.addEventListener(cancelEvent, finish);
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
