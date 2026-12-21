import type { Failure, Range, Score } from '@/protocol';
import type { Goal } from '@/types/storage';
export type RunningGoal = Goal & {
  check: 'initial' | 'article' | 'column' | 'resume' | 'retry' | '';
  after: number;
  checkedAt: number;
  waitAt?: number;
  opening?: number;
  tabId?: number;
  triedOpen?: boolean;
  reloading?: boolean;
  fresh?: boolean;
};
// 按北京时间确定任务日期。积分计算不依赖页面结构或浏览器接口。
const today = (now: number) => new Date(now + 8 * 3600 * 1000).toISOString().slice(0, 10);
const equalRange = (a: Range | null, b: Range | null) => !!a && !!b && a.start === b.start && a.end === b.end;

// 持久化和手动继续只沿用积分基线与筛选条件，重新查询时不复用标签页及轮询状态。
function snapshot({ kind, target, date, base, total, range }: Goal): Goal {
  return { kind, target, date, base, total, range };
}
function beginCheck(goal: Goal, check: 'initial' | 'resume'): RunningGoal {
  return { ...snapshot(goal), check, after: 0, checkedAt: 0 };
}

// 同一任务的基线只取一次。核对结果和达标判断共用一个数值。
function newGoal(input: string, kind: Goal['kind'], now: number): RunningGoal | Failure | null {
  const value = input.trim().replace(/，/g, ',');
  if (!value) return null;
  const target = Number(value.replaceAll(',', ''));
  if (!/^(?:[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(value) || !Number.isSafeInteger(target))
    return { error: '请填写正整数目标分数，或留空取消分数限制。' };
  return beginCheck({ kind, target, date: today(now), base: null, total: null }, 'initial');
}
const progress = (g: Goal) => (g.total ?? 0) - (g.kind === 'delta' ? (g.base ?? 0) : 0);
const remaining = (g: Goal) => Math.max(0, g.target - progress(g));
function updateGoal(g: RunningGoal, score: Score, now: number) {
  if (score.date !== g.date || today(now) !== g.date) return '日期已变化，请重新设置当日任务。';
  if (!Number.isSafeInteger(score.total) || score.total < 0) return '未读到有效的区间积分。';
  if (
    score.range?.end !== g.date ||
    !score.range.start ||
    (g.range && !equalRange(g.range, score.range)) ||
    (g.kind === 'total' && score.range.start !== g.date)
  )
    return '积分查询日期不符，请核对。';
  if (g.total !== null && score.total < g.total) return '积分低于上次查询结果，请核对账号和筛选条件。';
  const unchanged = score.total === g.total;
  g.range ??= score.range;
  g.base ??= score.total;
  g.total = score.total;
  g.checkedAt = now;
  // 分数可能延迟入账。无变化时再查一次，已读已赞的文章也可能没有新增。
  g.check = g.check === 'article' && unchanged ? 'retry' : '';
  g.after = g.check ? now + 2200 : 0;
  return '';
}

export const goals = { today, equalRange, newGoal, snapshot, beginCheck, progress, remaining, updateGoal };
