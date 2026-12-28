import { expect, onTestFinished, test, vi } from 'vitest';
import { panelView } from '@/panel/view-model';
import { content, stubRequest } from '../helpers/extension';
import { listSnapshot } from '../helpers/list';

function start(readFlags: boolean[], includeRead?: boolean) {
  const { app, url } = content();
  const resolved: number[] = [],
    opened: string[] = [];
  const list = readFlags.map((_, index) => ({ innerText: `文章${index}`, isConnected: true }));
  app.list.snapshot = () => ({
    ...listSnapshot(list),
    page: '35',
    readFlags: [...readFlags],
    count: readFlags.filter(Boolean).length,
  });
  app.list.getTarget = async h => {
    const id = (list as unknown[]).indexOf(h);
    resolved.push(id);
    return new URL(`${app.platform.DETAIL}index?articleId=${id}`, url).href;
  };
  app.runtime.request = stubRequest(async (kind, data) => {
    if (kind === 'score') return { error: '积分暂不可用' };
    if (kind === 'status') return { pending: 0, confirmed: opened.length, missed: 0 };
    if (kind === 'open') opened.push((data as { title: string }).title);
    return true;
  });
  const runner = app.createRunner({ render() {}, repaint() {} });
  onTestFinished(() => runner.reset());
  runner.control('idle', { target: '', kind: 'delta', multi: false, includeRead });
  const drive = async () => {
    runner.tick(app.list.snapshot());
    await new Promise<void>(resolve => setImmediate(resolve));
  };
  const tick = async () => {
    if (runner.state().task?.goal?.check === 'initial') await drive();
    await drive();
  };
  const display = () => panelView(app.list.snapshot(), runner.state(), { ready: true }).display;
  return { app, runner, task: runner.state().task!, resolved, opened, tick, display };
}

test('整页已读时补赞从零开始，打开文章不计进度，回执到达才点亮一格', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const { display, tick, opened } = start(Array(10).fill(true));
  expect(display()).toMatchObject({ value: 0, done: 0, total: 10, unit: '/ 10 篇已核对' });
  await tick();
  expect(opened).toHaveLength(1);
  expect(display().done).toBe(0);
  await vi.advanceTimersByTimeAsync(800);
  await tick();
  expect(opened).toHaveLength(2);
  expect(display()).toMatchObject({ value: 1, done: 1, total: 10 });
});

test('默认逐篇核对，包括已有已读标记的文章', async () => {
  const { opened, tick } = start([true, false]);
  await tick();
  expect(opened).toStrictEqual(['文章0']);
});

test('仅未读模式跳过整页已读，不触发标题点击或计入确认数', async () => {
  const { task, resolved, opened, tick, display } = start([true, true], false);
  expect(display()).toMatchObject({ value: '本页无需核对', total: 0 });
  await tick();
  expect(task.mode).toBe('done');
  expect(resolved).toStrictEqual([]);
  expect(opened).toStrictEqual([]);
  expect(task.seen.size).toBe(0);
  expect(task.stats.confirmed).toBe(0);
});

test('仅未读模式按列表顺序处理，暂停后沿用选择并重新检查已读标记', async () => {
  const flags = [true, false, true, false, false];
  const { task, runner, resolved, opened, tick, display } = start(flags, false);
  expect(display()).toMatchObject({ done: 0, total: 3 });
  await tick();
  expect(resolved).toStrictEqual([1]);
  runner.control('running');
  flags[1] = flags[3] = true;
  expect(display()).toMatchObject({ done: 0, total: 3 });
  runner.control('paused', { target: '', kind: 'delta', multi: false, includeRead: true });
  await tick();
  expect(resolved).toStrictEqual([1, 4]);
  expect(opened).toStrictEqual(['文章1', '文章4']);
  expect(display()).toMatchObject({ done: 1, total: 2 });
  flags[4] = true;
  await tick();
  expect(task.mode).toBe('done');
  expect(task.stats.confirmed).toBe(2);
});

test('文章地址重试耗尽后跳过该篇并处理下一篇', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  const { app, opened, task, tick } = start([false, false]);
  const original = app.list.getTarget;
  app.list.getTarget = vi.fn(async el => (el === app.list.snapshot().list[0] ? null : original(el)));
  for (let i = 0; i < 6; i++) {
    await tick();
    await vi.advanceTimersByTimeAsync(9000);
  }
  expect(task.skipped).toBe(1);
  expect(opened).toEqual(['文章1']);
  expect(app.list.getTarget).toHaveBeenCalledTimes(5);
});
