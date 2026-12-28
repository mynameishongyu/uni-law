import type { Restored } from '@/protocol';
import type { ProgressSnapshot } from '@/types/storage';
import { goals } from './goals';
import type { TaskData } from './state';

export function pack(t: TaskData): ProgressSnapshot {
  const { position } = t;
  return {
    day: t.day,
    mode: t.mode === 'paused' ? 'paused' : 'running',
    elapsedMs: t.elapsedMs,
    runningSince: t.runningSince,
    interruptedAt: t.interruptedAt,
    reason: t.mode === 'paused' ? t.pauseReason || '任务已暂停。' : '',
    diagnostic: t.diagnostic,
    pauseKind: t.mode === 'paused' ? t.pauseKind : undefined,
    page: t.page,
    paged: t.paged,
    signature: t.signature,
    restoring: position.kind === 'locate',
    destination: 'target' in position ? position.target : undefined,
    size: t.size,
    cursor: t.cursor,
    pageIds: t.pageIds,
    readAtStart: t.readAtStart,
    missingIds: t.missingIds,
    skipped: t.skipped,
    skippedColumns: t.skippedColumns,
    bypassed: t.bypassed,
    reloadTried: t.reloadTried,
    pageChecks: t.pageChecks,
    includeRead: t.includeRead,
    multi: t.multi,
    column: t.column,
    columnLabel: t.columnLabel,
    selected: t.selected,
    place: t.place,
    visited: [...t.visited],
    goal: t.goal && goals.snapshot(t.goal),
  };
}

export function restoredState({ saved: { destination, ...saved }, stats }: Restored, now: number): TaskData {
  const expired = saved.day !== goals.today(now);
  const paused = saved.mode === 'paused' || expired;
  const goal = saved.goal && goals.beginCheck(saved.goal, 'resume');
  const page = `第 ${typeof destination === 'string' ? destination : saved.page} 页`;
  let hint = `正在恢复${page}`;
  if (paused) hint = saved.reason || `进度保留在${page}。点击继续任务以核对列表。`;
  if (expired)
    hint = goals.hasTarget(goal)
      ? '已跨日，请停止任务并重新核对积分日期。'
      : `已跨日，确认后可从${page}继续。`;
  return {
    ...saved,
    diagnostic: paused ? saved.diagnostic : undefined,
    runningSince: paused ? undefined : now,
    ready: 0,
    waitRead: 0,
    nextQuery: 0,
    position: { kind: 'locate', target: destination, since: now, retry: !paused && !destination },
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
