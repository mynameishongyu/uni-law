import type { List, Snapshot } from '@/content/pages/list';
import { platform } from '@/platform';
import type { Restored } from '@/protocol';
import { pack, restoredState } from '@/task/recovery';
import { trace } from './diagnostics';
import { bindPage, changedColumn, incomplete, sameColumn } from './list-state';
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
    nav.describe(t, s);
    const fail = () => {
      r.stamp = undefined;
      const label = t.place?.label || t.columnLabel;
      pause(t, `无法确认${label ? `「${label}」` : '原栏目'}第 ${target} 页，请核对栏目、筛选和排序后继续。`);
    };
    const destination = typeof r.target === 'object' && r.target.key === s.selected ? r.target : undefined;
    const ready = destination
      ? s.valid &&
        s.page === '1' &&
        (!t.column || s.column) &&
        list.matchesBreadcrumb(destination.section, destination.label)
      : !incomplete(t, s) && !changedColumn(t, s);
    const expired = now - r.since >= 20_000;
    // 筛选结果为空或只有一页时，查询控件可用但分页器会消失。
    // 仅在恢复中的原栏目允许重查，不能据此确认已恢复。
    const missingPager = r.retry && !r.target && t.paged && !s.bar && s.valid && sameColumn(t, s);
    if (!ready && !missingPager) {
      r.stable = 0;
      // 平台切栏时不一定改变地址，刷新后可能回到初始栏目。仅选择一次完全匹配的栏目。
      if (
        s.valid &&
        s.selected &&
        t.selected &&
        t.selected !== s.selected &&
        !r.selectedOnce &&
        typeof r.target !== 'object' &&
        current()
      ) {
        const entry = list.menu().entries?.find(item => item.key === t.selected);
        if (entry) {
          r.selectedOnce = true;
          r.since = now;
          r.stamp = undefined;
          trace(t, '恢复栏目');
          entry.el.click();
          return;
        }
      }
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
    let matches = (await platform.fingerprint(s.signature)) === t.signature;
    if (!matches) {
      const legacy = s.legacySignature();
      matches = legacy !== s.signature && (await platform.fingerprint(legacy)) === t.signature;
    }
    if (!current()) return;
    nav.describe(t, s, matches);
    if (missingPager || (r.retry && s.page === target && !matches)) return nav.query(t, now);
    if (!destination && s.page !== target) {
      if (!r.jumped && (s.page !== t.page || matches) && s.bar && list.gotoPage(s.bar, target)) {
        r.jumped = true;
        trace(t, '恢复页码');
        r.stable = 0;
        r.stamp = undefined;
        r.since = now;
      } else if (now - r.since >= 15000) fail();
      return;
    }
    if (destination || (s.page === page && !matches)) {
      bindPage(t, s, destination);
    } else if (!matches && !destination && nav.reconcile(t, s, now)) {
      return;
    } else if (matches && s.page === t.page && s.list.length === t.size) {
      t.signature = s.signature;
    } else {
      if (now - r.since >= 15000) fail();
      return;
    }
    t.position = { kind: 'ready' };
    trace(t, '确认原列表');
    t.lastProgress = now;
    t.hint = `已恢复第 ${t.page} 页，继续核对`;
  }

  return { pack, restore, locate };
}
