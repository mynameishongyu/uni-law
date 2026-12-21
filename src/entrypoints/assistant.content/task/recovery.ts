import type {Column,ProgressSnapshot} from '@/types/storage';
import type {Restored} from '@/protocol';
import type {Task,Hooks} from './types';
import type {List,Snapshot} from '../pages/list';
import type {RunningGoal} from './goals';
import type {createNavigation} from './navigation';
import { platform } from '../../../utils/platform.ts';
import { goals } from './goals';

export function createRecovery(list:List) {

  // 只传输可重建进度的字段。派发和回执由后台记账，页面无权把它们回滚。
  const place = (value?:Column|null) => value && { section: value.section, label: value.label, key: value.key };
  function pack(t:Task):ProgressSnapshot {
    const g = t.goal;
    return {
      day: t.day,
      mode: t.mode === 'paused' ? 'paused' : 'running',
      interruptedAt: t.interruptedAt,
      // 面板提示可能含文章标题，不能从提示文本反推落盘内容。
      reason: t.mode === 'paused' ? t.pauseReason || '任务已暂停。' : '',
      page: t.page,
      paged: t.paged,
      signature: t.signature,
      restoring: t.position.kind === 'locate',
      size: t.size,
      cursor: t.cursor,
      includeRead: t.includeRead,
      multi: t.multi,
      column: t.column,
      columnLabel: t.columnLabel,
      selected: t.selected,
      place: place(t.place),
      visited: [...t.visited],
      movingTo: t.position.kind === 'locate' ? t.movingTo : t.position.kind === 'switch' ? place(t.position.target) : undefined,
      flippingTo: t.position.kind === 'locate' ? t.flippingTo : t.position.kind === 'flip' ? t.position.target : undefined,
      goal: g && { kind: g.kind, target: g.target, base: g.base, total: g.total, date: g.date, range: g.range },
    };
  }

  function restore({ saved, stats }:Restored, account:string):Task {
    const expired = saved.day !== goals.today();
    const paused = saved.mode === 'paused' || expired;
    const goal:RunningGoal|null = saved.goal && { ...saved.goal, check: 'resume', after: 0, checkedAt: 0 };
    const page = '第 ' + (saved.flippingTo || saved.page) + ' 页';
    let hint = '正在恢复' + page;
    if (paused) hint = saved.reason || '进度保留在' + page + '。点击继续任务以核对列表。';
    if (expired)
      hint = goal ? '已跨日，请停止任务并重新核对积分日期。' : '已跨日，确认后可从' + page + '继续。';
    return {
      ...saved,ready:0,waitRead:0,nextQuery:0,
      url: location.href,
      account,
      registered: true,
      epoch: 0,
      timer: 0,
      busy: false,
      position: { kind:'locate', since: Date.now() },
      lastProgress: Date.now(),
      invalidAt: 0,
      goal,
      stats,
      seen: new Set(saved.seen),
      visited: new Set(saved.visited),
      mode: paused ? 'paused' : 'running',
      pauseReason: paused ? hint : '',
      hint,
    };
  }

  // 重新进入列表常回到第 1 页。先核对栏目，再尝试定位原页，内容匹配后才解除操作锁。
  async function locate(t:Task, s:Snapshot, nav:ReturnType<typeof createNavigation>, current:()=>boolean, pause:Hooks['pause']) {
    const r = t.position,
      now = Date.now();
    if(r.kind!=='locate') return;
    const target = t.flippingTo || t.page;
    const fail = () => pause(t, '无法确认原栏目第 ' + target + ' 页，请核对栏目、页码和文章后继续。');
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
    t.position = { kind:'ready' };
    t.lastProgress = now;
    t.hint = '已恢复第 ' + t.page + ' 页，继续核对';
  }

  return { pack, restore, locate };
}
