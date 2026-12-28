import type { Failure, Range, Score } from '@/protocol';
import type { Goal } from '@/types/storage';
import type { Retry } from './retry';

export type RunningGoal = Goal & {
  check: 'initial' | 'article' | 'column' | 'resume' | 'retry' | '';
  after: number;
  checkedAt: number;
  waitAt?: number;
  opening?: number;
  tabId?: number;
  triedOpen?: boolean;
  retry?: Retry;
  reloading?: boolean;
  fresh?: boolean;
};
const today = (now: number) => new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
const equalRange = (a: Range | null, b: Range | null) => !!a && !!b && a.start === b.start && a.end === b.end;

function snapshot({ kind, target, date, base, total, range, unavailable }: Goal): Goal {
  return { kind, target, date, base, total, range, unavailable };
}
function beginCheck(goal: Goal, check: 'initial' | 'resume'): RunningGoal {
  return { ...snapshot(goal), check, after: 0, checkedAt: 0 };
}

function parseTarget(input: string) {
  const value = input.trim().replace(/，/g, ',');
  const target = Number(value.replaceAll(',', ''));
  return /^(?:[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(value) && Number.isSafeInteger(target) ? target : null;
}
function newGoal(input: string, kind: Goal['kind'], now: number): RunningGoal | Failure {
  const target = parseTarget(input);
  if (input.trim() && !target) return { error: '请填写正整数目标分数，或留空取消分数限制。' };
  return beginCheck({ kind, target, date: today(now), base: null, total: null }, 'initial');
}
function hasTarget(g?: Goal | null): g is Goal & { target: number } {
  return g?.target != null;
}
function scoring(g?: Goal | null) {
  if (!g) return 'off';
  return hasTarget(g) ? 'target' : 'track';
}
const progress = (g: Goal) => (g.total ?? 0) - (g.kind === 'delta' ? (g.base ?? 0) : 0);
const gain = (g?: Goal | null) =>
  g && !g.unavailable && g.base !== null && g.total !== null ? g.total - g.base : null;
const remaining = (g: Goal) => (hasTarget(g) ? Math.max(0, g.target - progress(g)) : null);
function updateGoal(g: RunningGoal, score: Score, now: number) {
  if (score.date !== g.date || today(now) !== g.date) return '日期已变化，请重新设置当日任务。';
  if (!Number.isSafeInteger(score.total) || score.total < 0) return '未读到有效的区间积分。';
  if (
    score.range?.end !== g.date ||
    !score.range.start ||
    score.range.start > g.date ||
    (g.range && !equalRange(g.range, score.range))
  )
    return '积分查询日期不符，请核对。';
  if (g.total !== null && score.total < g.total) return '积分低于上次查询结果，请核对账号和筛选条件。';
  const unchanged = score.total === g.total;
  g.range ??= score.range;
  g.base ??= score.total;
  g.total = score.total;
  g.unavailable = undefined;
  g.checkedAt = now;
  g.check = g.check === 'article' && unchanged ? 'retry' : '';
  g.after = g.check ? now + 2200 : 0;
  return '';
}

export const goals = {
  today,
  equalRange,
  parseTarget,
  newGoal,
  hasTarget,
  scoring,
  snapshot,
  beginCheck,
  progress,
  gain,
  remaining,
  updateGoal,
};
