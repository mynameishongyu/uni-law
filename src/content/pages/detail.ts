import type { Runtime } from '@/content/runtime';
import { nextRetry, type Retry } from '@/task/retry';

type Detail = {
  url: string;
  phase: 'claiming' | 'waiting' | 'managed' | 'checking' | 'closing';
  closeAccount?: string;
  locked: boolean;
  likeCheck?: Retry;
  observed: HTMLElement | null;
  stableAt: number;
  activeAt: number;
};

export function createDetail(
  runtime: Pick<Runtime, 'account' | 'text' | 'shown' | 'spinning' | 'disabled' | 'request'>
) {
  const { text, shown, spinning, disabled, request } = runtime;
  let detail: Detail | null = null;
  let awaitingAccount: { url: string; until: number } | undefined;
  const active = (button: HTMLElement | null) =>
    Boolean(button?.classList.contains('review-content-bottom-item-active'));
  function control() {
    const items = shown('.review-content-bottom-item').filter(e => text(e).includes('点赞'));
    return items.length === 1 ? (items[0] ?? null) : null;
  }

  function enter() {
    awaitingAccount = undefined;
    if (!document.hidden) {
      const account = runtime.account();
      if (!account) awaitAccount();
      void request('manual-detail', { account });
      return;
    }
    detail = {
      url: location.href,
      phase: 'claiming',
      locked: false,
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

  function awaitAccount() {
    awaitingAccount = { url: location.href, until: Date.now() + 20_000 };
  }

  async function claim(d: Detail) {
    d.phase = 'claiming';
    const account = runtime.account();
    const result = await request('claim', { account });
    if (detail !== d) return;
    if (!result) {
      detail = null;
      if (!account && d.url === location.href) awaitAccount();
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
      if (spinning()) return;
      // 点赞按钮也是取消入口。点击后只复查状态，未确认就交还详情页。
      if (d.likeCheck && !active(button)) {
        if (Date.now() < d.likeCheck.at) return;
        d.likeCheck = nextRetry(d.likeCheck);
        if (!d.likeCheck) leave();
        return;
      }
      if (!button) return;
      if (!active(button)) {
        if (d.locked || disabled(button) || text(button) !== '点赞' || Date.now() - d.stableAt < 1500) return;
        d.locked = true;
        button.click();
        d.likeCheck = nextRetry();
        return;
      }
      if (Date.now() - d.activeAt < 1500) return;
      d.phase = 'closing';
      d.closeAccount = account;
      const result = await request('close', { account, liked: !!d.likeCheck });
      if (detail !== d) return;
      if (result === 'paused') d.phase = 'managed';
      else if (!result) leave();
    } catch (error) {
      console.warn('[uni-law]', String(error));
      if (detail === d) leave();
    }
  }

  function tick() {
    // 手动重开时账号可能晚于正文加载。只补一次匹配通知，始终不接管该页。
    if (awaitingAccount) {
      if (awaitingAccount.url !== location.href || Date.now() >= awaitingAccount.until) {
        awaitingAccount = undefined;
        return;
      }
      const account = runtime.account();
      if (!account) return;
      awaitingAccount = undefined;
      void request('manual-detail', { account });
      return;
    }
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
