import type { List, Snapshot } from '@/content/pages/list';
import { platform } from '@/platform';
import type { Restored } from '@/protocol';
import { pack, restoredState } from '@/task/recovery';
import type { createNavigation } from './navigation';
import type { Hooks, Task } from './types';

export function createRecovery(list: List) {
  function restore(data: Restored, account: string): Task {
    return {
      ...restoredState(data, Date.now()),
      url: location.href,
      account,
      registration: 'active',
      epoch: 0,
      timer: 0,
      busy: false,
    };
  }

  async function locate(
    t: Task,
    s: Snapshot,
    nav: ReturnType<typeof createNavigation>,
    current: () => boolean,
    pause: Hooks['pause']
  ) {
    const r = t.position,
      now = Date.now();
    if (r.kind !== 'locate') return;
    const page = typeof r.target === 'string' ? r.target : undefined;
    const target = page ?? t.page;
    const fail = () => {
      r.stamp = undefined;
      pause(t, `无法确认原栏目第 ${target} 页，请核对栏目、页码和文章后继续。`);
    };
    const destination = typeof r.target === 'object' && r.target.key === s.selected ? r.target : undefined;
    const ready = destination
      ? s.valid &&
        s.page === '1' &&
        (!t.column || s.column) &&
        list.matchesBreadcrumb(destination.section, destination.label)
      : !nav.incomplete(t, s) && !nav.changedColumn(t, s);
    const expired = now - r.since >= 20_000;
    if (!ready) {
      r.stable = 0;
      if (expired) fail();
      return;
    }
    const stamp = JSON.stringify([s.page, s.selected, s.column, s.signature]);
    if (!r.stable || r.stamp !== stamp) {
      if (expired && r.stamp !== undefined) return fail();
      r.stable = now;
      r.stamp = stamp;
      return;
    }
    if (now - r.stable < 600) return;
    const matches = (await platform.fingerprint(s.signature)) === t.signature;
    if (!current()) return;
    if (!destination && s.page !== target) {
      if (!r.jumped && (s.page !== t.page || matches) && s.bar && list.gotoPage(s.bar, target)) {
        r.jumped = true;
        r.stable = 0;
        r.stamp = undefined;
        r.since = now;
      } else if (now - r.since >= 15000) fail();
      return;
    }
    if (destination || (s.page === page && !matches)) {
      nav.bindPage(t, s, destination);
    } else if (matches && s.page === t.page && s.list.length === t.size) {
      t.signature = s.signature;
    } else {
      if (now - r.since >= 15000) fail();
      return;
    }
    t.position = { kind: 'ready' };
    t.lastProgress = now;
    t.hint = `已恢复第 ${t.page} 页，继续核对`;
  }

  return { pack, restore, locate };
}
