import { goals } from '@/task/goals';
import { goalAction } from '@/task/receipts';
import { maxRetries, nextRetry } from '@/task/retry';
import { trace } from './diagnostics';
import type { Hooks, Render, Services, Task } from './types';

export function createScoreCheck(
  { runtime: { request } }: Services,
  { pause, finish, repaint }: Pick<Hooks, 'pause' | 'finish'> & Pick<Render, 'repaint'>
) {
  return async function checkGoal(t: Task, current: () => boolean) {
    const g = t.goal;
    if (!g) return;
    const failed = (reason: string, retry?: 'query' | 'reopen') => {
      trace(t, '积分查询失败');
      const next = retry && nextRetry(g.retry);
      if (next && (goals.hasTarget(g) || retry === 'reopen')) {
        if (retry === 'reopen') {
          g.tabId = g.opening = g.reloading = undefined;
          g.triedOpen = false;
          g.check = 'resume';
        }
        g.retry = next;
        g.waitAt = undefined;
        trace(t, '重连积分页');
        t.hint = `正在恢复积分查询（${next.attempt}/${maxRetries}）`;
        return;
      }
      if (goals.hasTarget(g)) return pause(t, reason);
      g.unavailable = true;
      g.check = '';
      g.waitAt = g.opening = g.reloading = undefined;
      t.hint = '积分未获取，继续核对文章。';
    };
    if ((g.retry?.at ?? g.after) > Date.now()) {
      if (!g.retry) t.hint = '等待积分入账后复查';
      return;
    }
    t.hint = g.base === null ? '正在查询起始分数' : '正在核对区间积分';
    repaint();
    const allowOpen = !g.triedOpen && (g.base === null || g.check === 'resume');
    g.triedOpen = true;
    trace(t, '查询积分');
    const score = await request('score', {
      run: t.run,
      tabId: g.tabId,
      reloading: g.reloading,
      range: g.range,
      opening: g.opening,
      allowOpen,
    });
    if (!current()) return;
    if (!score) return failed('积分页未响应，请检查积分页后继续。', 'query');
    if ('error' in score) return failed(score.error, score.retry);
    if ('waiting' in score) {
      g.waitAt ||= Date.now();
      g.opening ||= score.opening;
      g.reloading ||= score.reloading;
      t.hint = '等待“我的积分”页面就绪';
      if (Date.now() - g.waitAt > (goals.hasTarget(g) ? 20000 : 5000))
        failed(score.reason || '无法连接“我的积分”，请刷新同一窗口的积分页后继续。', 'query');
      return;
    }
    g.waitAt = g.opening = g.reloading = undefined;
    const error = goals.updateGoal(g, score, Date.now());
    if (error) return failed(error);
    g.retry = undefined;
    g.tabId = score.tabId;
    const next = goalAction(g, t.stats, Date.now());
    if (next !== 'continue') {
      // 查分期间原列表可能刚变为已读。下一轮用新快照核对，达标后不再派发。
      if (next === 'wait') t.hint = '积分已达标，正在核对阅读记录。';
      else finish(t);
      return;
    }
    if (t.stats.pending && goals.hasTarget(g)) g.check = 'article';
    g.fresh = true;
    t.hint = g.check ? '等待积分入账后复查' : '已核对积分，继续本次任务';
  };
}
