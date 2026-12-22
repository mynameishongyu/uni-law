import type { Runtime } from '@/content/runtime';

type Detail = {
  url: string;
  phase: 'claiming' | 'waiting' | 'managed' | 'checking' | 'closing';
  closeAccount?: string;
  locked: boolean;
  clickedLike: boolean;
  observed: HTMLElement | null;
  stableAt: number;
  activeAt: number;
};

export function createDetail(
  runtime: Pick<Runtime, 'account' | 'text' | 'shown' | 'spinning' | 'disabled' | 'request'>
) {
  const { text, shown, spinning, disabled, request } = runtime;
  let detail: Detail | null = null;
  const active = (button: HTMLElement | null) =>
    Boolean(button?.classList.contains('review-content-bottom-item-active'));
  function control() {
    const items = shown('.review-content-bottom-item').filter(e => text(e).includes('点赞'));
    return items.length === 1 ? (items[0] ?? null) : null;
  }

  function enter() {
    if (!document.hidden) return;
    detail = {
      url: location.href,
      phase: 'claiming',
      locked: false,
      clickedLike: false,
      observed: null,
      stableAt: 0,
      activeAt: 0,
    };
    void claim(detail);
  }

  function leave() {
    if (!detail) return;
    detail = null;
    void request('release');
  }
  const current = (d: Detail) => document.hidden && d.url === location.href;

  async function claim(d: Detail) {
    d.phase = 'claiming';
    const result = await request('claim', { account: runtime.account() });
    if (detail !== d) return;
    if (!result) {
      detail = null;
      return;
    }
    if (!current(d)) return leave();
    d.activeAt = 0;
    d.phase = result === 'waiting' ? 'waiting' : 'managed';
  }

  function observe(d: Detail) {
    const button = control();
    const now = Date.now();
    if (button !== d.observed || !button || spinning()) {
      d.observed = button;
      d.stableAt = now;
      d.activeAt = 0;
    }
    if (active(button)) {
      d.locked = true;
      d.activeAt ||= now;
    } else d.activeAt = 0;
    return button;
  }

  async function checkDetail(d: Detail) {
    d.phase = 'checking';
    try {
      const account = runtime.account();
      const mode = await request('check', { account });
      if (detail !== d) return;
      if (!current(d)) return leave();
      d.phase = 'managed';
      if (mode === 'paused' || runtime.account() !== account) {
        d.activeAt = 0;
        return;
      }
      if (mode !== 'running') return leave();

      const button = observe(d);
      if (!button || spinning()) return;
      if (!active(button)) {
        if (d.locked || disabled(button) || text(button) !== '点赞' || Date.now() - d.stableAt < 1500) return;
        d.locked = true;
        button.click();
        d.clickedLike = true;
        return;
      }
      if (Date.now() - d.activeAt < 1500) return;
      d.phase = 'closing';
      d.closeAccount = account;
      const result = await request('close', { account, liked: d.clickedLike });
      if (detail !== d) return;
      if (result === 'paused') d.phase = 'managed';
      else if (!result) leave();
    } catch (error) {
      console.warn('[uni-law]', String(error));
      if (detail === d) leave();
    }
  }

  function tick() {
    const d = detail;
    if (!d) return;
    if (!current(d)) return leave();
    if (d.phase === 'waiting') void claim(d);
    observe(d);
    if (d.phase === 'managed' && !spinning()) void checkDetail(d);
  }
  function confirmClose(url: string) {
    return (
      detail?.phase === 'closing' &&
      detail.closeAccount === runtime.account() &&
      current(detail) &&
      detail.url === url &&
      !spinning() &&
      active(control())
    );
  }

  return { enter, tick, leave, confirmClose };
}
