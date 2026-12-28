import { expect, test, vi } from 'vitest';
import { content, stubRequest } from '../helpers/extension';
import { listSnapshot } from '../helpers/list';

function scenario(count = 1) {
  const { app, events } = content();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-23T09:00:00+08:00'));
  const page = listSnapshot(Array.from({ length: count }, () => ({ innerText: '文章', isConnected: true })));
  const date = app.goals.today(Date.now());
  const range = { start: date, end: date };
  const status = { pending: 0, confirmed: 0, missed: 0 };
  const scores: unknown[] = [{ tabId: 20, range, date, total: 90 }];
  const calls: object[] = [];
  const failures = { status: 0, checkpoint: 0 };
  const openings = vi.fn();
  app.list.snapshot = () => page;
  app.list.getTarget = async () => null;
  app.runtime.request = stubRequest(async (kind, body) => {
    if (kind === 'status') return failures.status-- > 0 ? false : status;
    if (kind === 'checkpoint') return failures.checkpoint-- <= 0;
    if (kind === 'score') {
      calls.push(body!);
      return scores.shift();
    }
    if (kind === 'open') openings();
    return true;
  });
  const runner = app.createRunner({ render() {}, repaint() {} });
  runner.control('idle', { target: '25', kind: 'delta', multi: false });
  const task = runner.state().task!;
  const tick = async (ms = 0) => {
    clock.mockReturnValue(Date.now() + ms);
    runner.tick(page);
    await new Promise<void>(resolve => setImmediate(resolve));
  };
  return { task, runner, page, events, calls, openings, failures, scores, range, date, tick };
}

test('积分页关闭后自动重建，核对区间并沿用原始分数', async () => {
  const { tick, task, calls, openings, scores, date, range } = scenario();
  await tick();
  task.goal!.check = 'article';
  scores.push(
    { error: '已关闭', retry: 'reopen' },
    { waiting: true, opening: 31 },
    { range, date, total: 120, tabId: 31 }
  );
  await tick();
  expect(task.mode).toBe('running');
  await tick(2000);
  expect(calls.at(-1)).toMatchObject({ allowOpen: true, tabId: undefined, range });
  await tick(1000);
  expect(calls.at(-1)).toMatchObject({ allowOpen: false, opening: 31 });
  expect(task.goal).toMatchObject({ total: 120, base: 90 });
  expect(task.reached).toBe(true);
  expect(openings).not.toHaveBeenCalled();
});
test('积分重试三次后暂停，拒绝以过期结果推进', async () => {
  const { tick, task, calls, openings, scores } = scenario();
  scores.splice(0, 1, ...Array(6).fill({ error: '积分查询超时', retry: 'query' }));
  for (let i = 0; i < 5; i++) await tick(9000);
  expect(task.mode).toBe('paused');
  expect(calls).toHaveLength(4);
  expect(openings).not.toHaveBeenCalled();
});
test('任务状态通信和写入短暂失败后自动恢复，不覆盖手动暂停', async () => {
  const { tick, task, calls, failures, runner } = scenario();
  failures.status = 1;
  failures.checkpoint = 1;
  await tick();
  expect(task.mode).toBe('running');
  await tick(250);
  expect(calls).toHaveLength(0);
  await tick(5000);
  await tick(5000);
  expect(task.mode).toBe('running');
  expect(task.goal?.base).toBe(90);
  expect(task.saveMessage).toBeFalsy();
  runner.control('running');
  await tick(60000);
  expect(task.mode).toBe('paused');
});

test('断网时不派发，联网后继续核对，不覆盖断网期间的手动暂停', async () => {
  const { task, runner, calls, events, tick } = scenario();
  events.offline!();
  await tick();
  await tick(90000);
  expect(calls).toHaveLength(0);
  expect(task.hint).toContain('联网后自动继续');
  events.online!();
  await tick();
  expect(calls).toHaveLength(1);
  expect(task.goal?.base).toBe(90);
  events.offline!();
  runner.control('running');
  events.online!();
  await tick(90000);
  expect(task.mode).toBe('paused');
  expect(calls).toHaveLength(1);
});

test('模拟每分钟一次检查持续三小时，翻页不会因定时检查延迟而超时或重复', async () => {
  const { task, page, tick } = scenario();
  task.includeRead = false;
  task.goal = null;
  page.readFlags = [true];
  page.count = 1;
  page.bar = {} as HTMLElement;
  vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }));
  const click = vi.fn(() => {
    page.page = String(Number(page.page) + 1);
    page.signature = `page-${page.page}`;
  });
  page.arrow = {
    matches: () => page.page === '60',
    getAttribute: () => (page.page === '60' ? 'true' : 'false'),
    getClientRects: () => [{}],
    click,
  } as unknown as HTMLElement;
  for (let i = 0; i < 180; i++) await tick(60000);
  expect(task.page).toBe('60');
  expect(task.mode).toBe('done');
  expect(click).toHaveBeenCalledTimes(59);
});

test('连续五篇都无法解析才暂停，不派发第六篇，继续后重置连续失败数', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { task, runner, openings, tick } = scenario(6);
  task.goal = null;
  for (let i = 0; i < 20; i++) {
    await tick(5000);
    await vi.advanceTimersByTimeAsync(800);
    expect(task.mode).toBe('running');
  }
  await tick(1000);
  expect(task.mode).toBe('paused');
  expect(task.skipped).toBe(5);
  expect(task.cursor).toBe(5);
  expect(openings).not.toHaveBeenCalled();
  runner.control('paused');
  expect(task.failedInRow).toBe(0);
});

test('进度写入失败时先等待，保存成功才重载，原页始终未恢复也不循环重载', async () => {
  const { task, page, failures, tick } = scenario();
  const reload = vi.fn();
  Object.assign(location, { reload });
  await tick();
  page.valid = false;
  failures.checkpoint = 1;
  await tick(1000);
  await tick(10000);
  await tick(10000);
  expect(task.saveMessage).toContain('重试');
  expect(reload).not.toHaveBeenCalled();
  await tick(2000);
  expect(task.reloadTried).toBe(true);
  expect(reload).toHaveBeenCalledTimes(1);
  await tick(2000);
  expect(task.mode).toBe('paused');
  expect(reload).toHaveBeenCalledTimes(1);
});

test('进度持续无法保存时自动暂停，保存恢复后仍须手动继续', async () => {
  const { task, failures, tick, openings } = scenario();
  failures.checkpoint = 4;
  await tick();
  for (const ms of [2000, 3000, 5000, 10000]) await tick(ms);
  expect(task.mode).toBe('paused');
  expect(task.pauseReason).toContain('保存进度连续失败');
  expect(task.saveMessage).toBe('');
  expect(openings).not.toHaveBeenCalled();
});
