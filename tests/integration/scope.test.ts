import { expect, onTestFinished, test } from 'vitest';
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
    if (kind === 'status') return { pending: 0, confirmed: opened.length, missed: 0 };
    if (kind === 'open') opened.push((data as { title: string }).title);
    return true;
  });
  const runner = app.createRunner({ render() {}, repaint() {} });
  onTestFinished(() => runner.reset());
  runner.control('idle', { target: '', kind: 'delta', multi: false, includeRead });
  const tick = async () => {
    runner.tick(app.list.snapshot());
    await new Promise<void>(resolve => setImmediate(resolve));
  };
  return { runner, task: runner.state().task!, resolved, opened, tick };
}

test('默认逐篇核对，包括已有已读标记的文章', async () => {
  const { opened, tick } = start([true, false]);
  await tick();
  expect(opened).toStrictEqual(['文章0']);
});

test('仅未读模式跳过整页已读，不触发标题点击或计入确认数', async () => {
  const { task, resolved, opened, tick } = start([true, true], false);
  await tick();
  expect(task.mode).toBe('done');
  expect(resolved).toStrictEqual([]);
  expect(opened).toStrictEqual([]);
  expect(task.seen.size).toBe(0);
  expect(task.stats.confirmed).toBe(0);
});

test('仅未读模式按列表顺序处理，暂停后沿用选择并重新检查已读标记', async () => {
  const flags = [true, false, true, false, false];
  const { task, runner, resolved, opened, tick } = start(flags, false);
  await tick();
  expect(resolved).toStrictEqual([1]);
  runner.control('running');
  flags[1] = flags[3] = true;
  runner.control('paused', { target: '', kind: 'delta', multi: false, includeRead: true });
  await tick();
  expect(resolved).toStrictEqual([1, 4]);
  expect(opened).toStrictEqual(['文章1', '文章4']);
  flags[4] = true;
  await tick();
  expect(task.mode).toBe('done');
  expect(task.stats.confirmed).toBe(2);
});
