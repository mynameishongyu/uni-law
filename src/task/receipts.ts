import type { Reply, Stats } from '@/protocol';
import type { Outcomes, ProgressSnapshot } from '@/types/archive';
import { goals } from './goals';
import type { TaskData } from './state';

// 只有详情回执和原列表的已读标记都到达才计数，重复核对不会重复累计。
export function confirmReads(outcomes: Outcomes | undefined, flags?: boolean[]) {
  if (!outcomes?.pendingReads.length || !Array.isArray(flags)) return outcomes;
  const pendingReads = outcomes.pendingReads.filter(index => flags[index] !== true);
  const added = outcomes.pendingReads.length - pendingReads.length;
  return added ? { ...outcomes, pendingReads, reads: outcomes.reads + added } : outcomes;
}

export function skippedCount(task: Pick<ProgressSnapshot, 'skipped' | 'missingIds'>) {
  return (task.skipped ?? 0) + (task.missingIds?.length ?? 0);
}

export function unresolvedReads(outcomes?: Outcomes) {
  return (outcomes?.pendingReads.length ?? 0) + (outcomes?.deferred?.length ?? 0);
}

type ReceiptState = Pick<TaskData, 'seen' | 'goal' | 'stats' | 'lastProgress'> & {
  uncertain?: string;
  advanceRecovered?: boolean;
};

export function mergeReceipts(task: ReceiptState, stats: Reply<'status'>, now: number) {
  if (!stats || (task.uncertain && !stats.seen)) return null;
  const seen = stats.seen ? new Set(stats.seen) : task.seen;
  if (stats.pending + stats.confirmed + stats.missed !== seen.size) return null;
  const recovered = !!task.uncertain && seen.has(task.uncertain);
  const settled = stats.confirmed + stats.missed > task.stats.confirmed + task.stats.missed;
  let { goal } = task;
  if (goal && goal.check !== 'resume') {
    if (goals.hasTarget(goal) && recovered) goal = { ...goal, check: 'article' };
    if (goal.target === null && settled && goal.date === goals.today(now))
      goal = { ...goal, check: 'article', after: 0 };
  }
  return {
    settled,
    seen,
    stats,
    goal,
    uncertain: undefined,
    advanceRecovered: recovered || task.advanceRecovered,
    lastProgress: stats.pending === task.stats.pending ? task.lastProgress : now,
  };
}

const finalReadWaitMs = 3000;

export function goalAction(goal: TaskData['goal'], stats: Stats, now: number) {
  if (!goal?.checkedAt || goals.remaining(goal) !== 0) return 'continue';
  if (stats.outcomes?.pendingReads.length && now - goal.checkedAt < finalReadWaitMs) return 'wait';
  return 'finish';
}
