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
      registered: true,
      epoch: 0,
      timer: 0,
      busy: false,
    };
  }

  // 重新进入列表常回到第 1 页。先核对栏目，再尝试定位原页，内容匹配后才解除操作锁。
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
    const target = t.flippingTo || t.page;
    const fail = () => pause(t, `无法确认原栏目第 ${target} 页，请核对栏目、页码和文章后继续。`);
    const destination = t.movingTo?.key === s.selected ? t.movingTo : undefined;
    const ready = destination
      ? s.valid &&
        s.page === '1' &&
        (!t.column || s.column) &&
        list.matchesBreadcrumb(destination.section, destination.label)
      : !nav.incomplete(t, s) && !nav.changedColumn(t, s);
    if (!ready) {
      r.stable = 0;
      if (now - r.since >= 20000) fail();
      return;
    }
    const stamp = JSON.stringify([s.page, s.selected, s.column, s.signature]);
    if (!r.stable || r.stamp !== stamp) {
      r.stable = now;
      r.stamp = stamp;
      return;
    }
    if (now - r.stable < 600) return;
    const matches = (await platform.fingerprint(s.signature)) === t.signature;
    if (!current()) return;
    // 翻页指令发出后、下一次轮询前也可能被回收。先确认原页，再补上这次翻页。
    if (!destination && s.page !== target) {
      if (!r.jumped && (s.page !== t.page || matches) && s.bar && list.gotoPage(s.bar, target)) {
        r.jumped = true;
        r.stable = 0;
        r.since = now;
      } else if (now - r.since >= 15000) fail();
      return;
    }
    if (destination) {
      t.column = s.column;
      t.place = t.movingTo;
      t.selected = s.selected;
      t.visited.add(s.selected);
      nav.bindPage(t, s);
    } else if (s.page === t.flippingTo && !matches) {
      nav.bindPage(t, s);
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
