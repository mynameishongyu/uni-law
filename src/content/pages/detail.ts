import type { Runtime } from '@/content/runtime';

type Detail = {
  url: string;
  managed: boolean;
  released: boolean;
  claiming: boolean;
  waiting: boolean;
  owned: boolean;
  locked: boolean;
  checking: boolean;
  closing: boolean;
  observed: HTMLElement | null;
  stableAt: number;
  activeAt: number;
  closeAccount?: string;
};
export function createDetail(
  runtime: Pick<Runtime, 'account' | 'text' | 'shown' | 'spinning' | 'disabled' | 'request'>
) {
  const { text, shown, spinning, disabled, request } = runtime;
  let detail: Detail | null = null;
  const button = '.review-content-bottom-item';
  const active = (b: HTMLElement | null) =>
    Boolean(b?.classList.contains('review-content-bottom-item-active'));
  const eligible = (b: HTMLElement | null) => b && !active(b) && text(b) === '点赞' && !disabled(b);
  function control() {
    const items = shown(button).filter(e => text(e).includes('点赞'));
    return items.length === 1 ? (items[0] ?? null) : null;
  }

  // 详情只接受后台登记的文档。用户接管、切换文章或操作结果不明时不再自动点击。
  function release(d: Detail | null) {
    if (!d || d.released) return;
    d.released = true;
    d.managed = false;
    if (d.claiming || d.waiting || d.owned) void request('release');
  }
  function enter() {
    detail = {
      url: location.href,
      managed: false,
      released: false,
      claiming: false,
      waiting: false,
      owned: false,
      locked: false,
      checking: false,
      closing: false,
      observed: null,
      stableAt: 0,
      activeAt: 0,
    };
    if (document.hidden) void claim(detail);
  }
  async function claim(d: Detail) {
    d.claiming = true;
    d.waiting = false;
    const ok = await request('claim', { account: runtime.account() });
    d.claiming = false;
    d.activeAt = 0;
    d.waiting = ok === 'waiting';
    d.owned = ok === true;
    if (d.released || d !== detail || d.url !== location.href || !document.hidden) release(d);
    else d.managed = d.owned;
  }
  function observe(d: Detail) {
    const b = control();
    if (b !== d.observed || !b || spinning()) {
      d.observed = b;
      d.stableAt = Date.now();
      d.activeAt = 0;
    }
    if (active(b)) {
      d.locked = true;
      if (!d.activeAt) d.activeAt = Date.now();
    } else d.activeAt = 0;
    return b;
  }
  function doLike(d: Detail, b: HTMLElement) {
    if (
      !d.managed ||
      !document.hidden ||
      d.locked ||
      !eligible(b) ||
      b !== d.observed ||
      spinning() ||
      Date.now() - d.stableAt < 1500
    )
      return;
    d.locked = true;
    b.click();
  }
  async function checkDetail(d: Detail) {
    if (d.checking || !d.managed || d.closing || !document.hidden || spinning()) return;
    d.checking = true;
    try {
      const account = runtime.account();
      const mode = await request('check', { account });
      if (detail !== d || !d.managed || !document.hidden || d.url !== location.href) return;
      if (mode === 'paused' || runtime.account() !== account) {
        d.activeAt = 0;
        return;
      }
      if (mode !== 'running') {
        release(d);
        return;
      }
      const b = observe(d);
      if (!b || spinning()) return;
      if (!active(b)) {
        doLike(d, b);
        return;
      }
      if (Date.now() - d.activeAt < 1500) return;
      d.closing = true;
      d.closeAccount = account;
      const result = await request('close', { account });
      if (result === 'paused') d.closing = false;
      else if (result !== true) release(d);
    } catch (error) {
      console.warn('[UniLaw]', String(error));
      release(d);
    } finally {
      d.checking = false;
    }
  }

  function tick() {
    if (!detail || detail.released) return;
    if (detail.waiting && document.hidden) void claim(detail);
    if (!(detail.claiming || detail.managed)) return;
    observe(detail);
    if (detail.managed) void checkDetail(detail);
  }
  function confirmClose(url: string) {
    return Boolean(
      detail?.managed &&
        detail.closing &&
        detail.closeAccount === runtime.account() &&
        document.hidden &&
        !spinning() &&
        detail.url === location.href &&
        location.href === url &&
        active(control())
    );
  }
  function leave() {
    release(detail);
    detail = null;
  }

  return { enter, tick, leave, confirmClose };
}
