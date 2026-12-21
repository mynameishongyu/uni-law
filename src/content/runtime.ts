import type { Reply, RequestBackground, ToBackground } from '@/protocol';
export function createRuntime() {
  const text = (e: Element | null | undefined) =>
    // biome-ignore lint/performance/useDomNodeTextContent: 必须忽略隐藏的文章文本，避免误判已读和按钮状态。
    ((e as HTMLElement | null)?.innerText ?? e?.textContent ?? '').trim();
  const visible = (e: Element | null | undefined): e is HTMLElement =>
    !!e?.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const shown = (selector: string) => [...document.querySelectorAll<HTMLElement>(selector)].filter(visible);
  const disabled = (e: Element) => e.matches('[disabled],[aria-disabled="true"],.ant-pagination-disabled');
  const typing = () => document.activeElement?.matches('input,textarea,[contenteditable="true"]');
  const spinning = () => shown('.ant-spin-spinning').length > 0;
  const compact = (el: Element | undefined) => text(el).replace(/\s+/g, '');

  // 只取当前用户的明确标识，不使用昵称、登录凭据或文章作者。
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
      } catch {
        /* 存储不可用或尚未加载 */
      }
    }
    return '';
  }

  const request: RequestBackground = async <K extends keyof ToBackground>(
    kind: K,
    ...args: ToBackground[K][0] extends undefined ? [] : [ToBackground[K][0]]
  ): Promise<Reply<K>> => {
    const data = args[0];
    const lost = (kind === 'open' ? null : false) as Reply<K>;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      return await Promise.race([
        // 单页应用切栏不会更换文档，sender.url 可能仍是文档首次加载的地址。
        chrome.runtime
          .sendMessage({ kind, ...data, pageHash: location.hash })
          .then((value: Reply<K> | undefined) => value ?? lost),
        new Promise<Reply<K>>(resolve => {
          timer = setTimeout(() => resolve(lost), kind === 'score' ? 17500 : 8000);
        }),
      ]);
    } catch {
      return lost;
    } finally {
      clearTimeout(timer);
    }
  };

  return { text, visible, shown, disabled, typing, spinning, compact, request, account };
}

export type Runtime = ReturnType<typeof createRuntime>;
