import type { Restored } from '@/protocol';
import type { ProgressSnapshot } from '@/types/storage';
import { goals, type RunningGoal } from './goals';
import type { TaskData } from './state';

// 只传输可重建进度的字段。派发和回执由后台记账，页面无权把它们回滚。
export function pack(t: TaskData): ProgressSnapshot {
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
    place: t.place,
    visited: [...t.visited],
    movingTo:
      t.position.kind === 'locate'
        ? t.movingTo
        : t.position.kind === 'switch'
          ? t.position.target
          : undefined,
    flippingTo:
      t.position.kind === 'locate'
        ? t.flippingTo
        : t.position.kind === 'flip'
          ? t.position.target
          : undefined,
    goal: g && { kind: g.kind, target: g.target, base: g.base, total: g.total, date: g.date, range: g.range },
  };
}

export function restoredState({ saved, stats }: Restored, now: number): TaskData {
  const expired = saved.day !== goals.today(now);
  const paused = saved.mode === 'paused' || expired;
  const goal: RunningGoal | null = saved.goal && { ...saved.goal, check: 'resume', after: 0, checkedAt: 0 };
  const page = `第 ${saved.flippingTo || saved.page} 页`;
  let hint = `正在恢复${page}`;
  if (paused) hint = saved.reason || `进度保留在${page}。点击继续任务以核对列表。`;
  if (expired) hint = goal ? '已跨日，请停止任务并重新核对积分日期。' : `已跨日，确认后可从${page}继续。`;
  return {
    ...saved,
    ready: 0,
    waitRead: 0,
    nextQuery: 0,
    position: { kind: 'locate', since: now },
    lastProgress: now,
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
