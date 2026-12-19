'use strict';

globalThis.LawCheck.goals = (() => {
  // 按北京时间确定任务日期。积分计算不依赖页面结构或浏览器接口。
  const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const equalRange = (a, b) => a && b && a.start === b.start && a.end === b.end;

  // 同一任务的基线只取一次。核对结果和达标判断共用一个数值。
  function newGoal(input, kind) {
    const value = input.trim().replace(/，/g, ',');
    if (!value) return null;
    const target = Number(value.replaceAll(',', ''));
    if (!/^(?:[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(value) || !Number.isSafeInteger(target))
      return { error: '请填写正整数目标分数，或留空取消分数限制。' };
    return { kind, target, date: today(), base: null, total: null, check: 'initial', after: 0, checkedAt: 0 };
  }
  const progress = g => (g.kind === 'delta' ? g.total - g.base : g.total);
  const remaining = g => Math.max(0, g.target - progress(g));
  function updateGoal(g, score) {
    if (!score || score.error) return score?.error || '积分页未响应，请检查积分页后继续。';
    if (score.date !== g.date || today() !== g.date) return '日期已变化，请重新设置当日任务。';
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
    g.checkedAt = Date.now();
    // 分数可能延迟入账。无变化时再查一次，已读已赞的文章也可能没有新增。
    g.check = g.check === 'article' && unchanged ? 'retry' : '';
    g.after = g.check ? Date.now() + 2200 : 0;
    return '';
  }

  return { today, equalRange, newGoal, progress, remaining, updateGoal };
})();
