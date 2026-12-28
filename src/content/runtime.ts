import pTimeout from 'p-timeout';
import type { Reply, RequestBackground, ToBackground } from '@/protocol';
export function createRuntime(signal?: AbortSignal) {
  const text = (e: Element | null | undefined) =>
    // biome-ignore lint/performance/useDomNodeTextContent: 必须忽略隐藏的文章文本，避免误判已读和按钮状态。
    ((e as HTMLElement | null)?.innerText ?? e?.textContent ?? '').trim();
  const visible = (e: Element | null | undefined): e is HTMLElement =>
    !!e?.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const shown = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].filter(visible);
  const disabled = (e: Element) => e.matches('[disabled],[aria-disabled="true"],.ant-pagination-disabled');
  let editingUntil = 0;
  function onInput(event: Event) {
    if (event.isTrusted && event.target === document.activeElement) editingUntil = Date.now() + 3000;
  }
  const typing = () =>
    !document.hidden &&
    Date.now() < editingUntil &&
    !!document.activeElement?.matches('input,textarea,[contenteditable="true"]');
  const spinning = () => shown('.ant-spin-spinning').length > 0;
  const compact = (el: Element | undefined) => text(el).replace(/\s+/g, '');

  function account() {
    const clean = (value: unknown) =>
      (typeof value === 'string' || typeof value === 'number') &&
      !/^(null|undefined|anonymous|guest|0)$/i.test(String(value).trim()) &&
      /^[\w.@+-]{1,100}$/.test(String(value).trim())
        ? String(value).trim()
        : '';
    const node = document.querySelector?.('[data-current-user-id],header [data-user-id],#app[data-user-id]');
    const current = clean(node?.getAttribute('data-current-user-id') || node?.getAttribute('data-user-id'));
    if (current) return current;
    for (const area of ['localStorage', 'sessionStorage'] as const) {
      try {
        const storage = window[area];
        const direct = clean(storage?.getItem('userId'));
        if (direct) return direct;
        for (const key of ['userInfo', 'currentUser', 'loginUser']) {
          const raw = storage?.getItem(key);
          if (!raw?.startsWith('{')) continue;
          const profile = JSON.parse(raw);
          const id = clean(profile.userId || profile.staffId || profile.id || profile.loginName);
          if (id) return id;
        }
      } catch {}
    }
    return '';
  }

  const request: RequestBackground = async <K extends keyof ToBackground>(
    kind: K,
    ...args: ToBackground[K][0] extends undefined ? [] : [ToBackground[K][0]]
  ): Promise<Reply<K>> => {
    const data = args[0];
    const lost = (kind === 'open' ? null : false) as Reply<K>;
    // 内容脚本失效时仍需尽力保存进度并交还详情页。
    if (signal?.aborted && kind !== 'checkpoint' && kind !== 'release') return lost;
    try {
      const pageHash = kind === 'list-entry' ? location.hash.split('?')[0] : location.hash;
      const message = chrome.runtime.sendMessage({ kind, ...data, pageHash });
      const value: Reply<K> | undefined = await pTimeout(message, {
        milliseconds: kind === 'score' ? 17_500 : 8_000,
        signal,
      });
      return value ?? lost;
    } catch {
      return lost;
    }
  };

  return {
    offline: false,
    text,
    visible,
    shown,
    disabled,
    onInput,
    typing,
    spinning,
    compact,
    request,
    account,
    signal,
  };
}

export type Runtime = ReturnType<typeof createRuntime>;
