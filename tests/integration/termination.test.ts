import * as fc from 'fast-check';
import { expect, test, vi } from 'vitest';
import { trace } from '@/content/diagnostics';
import { historyView, panelView } from '@/panel/view-model';
import type { Command } from '@/protocol';
import { version } from '../../package.json';
import { appBase, content, worker } from '../helpers/extension';
import { listSnapshot } from '../helpers/list';

async function setup(target = '') {
  const { app, url } = content();
  url.hash = '#/publicityPage/more/index?columnTwo=123';
  const env = worker();
  const owner = { id: 'test', frameId: 0, tab: { id: 11, windowId: 2 }, documentId: 'list', url: url.href };
  const child = {
    ...owner,
    tab: { ...owner.tab, id: 21 },
    documentId: 'detail',
    url: `${appBase + app.platform.DETAIL}index?articleId=9`,
  };
  const account = 'test-owner';
  const connect = { kind: 'connect', account };
  const page = listSnapshot([{ innerText: '模拟文章', isConnected: true }]);
  const read = () => {
    page.readFlags[0] = true;
    page.count = 1;
  };
  const events = { onScore: () => {}, loseEnd: false, loseReply: false };
  app.runtime.account = () => account;
  app.list.snapshot = () => page;
  app.list.getTarget = async () => child.url;
  const runner = app.createRunner({ render() {}, repaint() {} });
  let queries = 0;
  env.tabs.create.mockImplementation(async opts => ({ ...opts, id: child.tab.id }));
  env.tabs.get.mockResolvedValue({ ...child.tab, url: child.url, active: false });
  env.tabs.sendMessage.mockImplementation(async (_id, msg) => {
    if (msg.kind === 'authorize') return runner.authorize(msg.run, msg.score);
    if (msg.kind === 'confirm-close') return true;
    if (msg.kind === 'query-points') {
      const date = app.goals.today(Date.now());
      if (++queries > 1) events.onScore();
      return { date, range: { start: date, end: date }, total: queries === 1 ? 90 : 100 };
    }
  });
  vi.stubGlobal('chrome', {
    runtime: {
      sendMessage: async (msg: Command) => {
        if (msg.kind === 'end' && events.loseEnd) throw new Error('消息未送达');
        const result = await env.send(msg, owner);
        if (msg.kind === 'end' && events.loseReply) throw new Error('回执丢失');
        return result;
      },
    },
  });
  await app.runtime.request('connect', { account });
  await env.send(
    { kind: 'points-ready' },
    { ...owner, tab: { ...owner.tab, id: 20 }, documentId: 'points', url: appBase + app.platform.POINTS }
  );
  runner.control('idle', { target, kind: 'delta', multi: false });
  const task = runner.state().task!;
  const tick = async () => {
    runner.tick(page);
    await vi.waitFor(() => expect(!task.busy && !task.saving).toBe(true), { interval: 5 });
  };
  await tick();
  // 无目标时可能先尝试读取积分。所有停止场景都从已有一篇在途文章开始。
  if (!env.tabs.create.mock.calls.length) await tick();
  expect(env.tabs.create).toHaveBeenCalledTimes(1);
  expect(env.tabs.create).toHaveBeenCalledWith(expect.objectContaining({ url: child.url }));
  if (target) {
    expect(await env.send({ kind: 'claim', account }, child)).toBe(true);
    expect(await env.send({ kind: 'close', account, liked: true }, child)).toBe(true);
  }
  return {
    env,
    owner,
    runner,
    task,
    events,
    page,
    read,
    tick,
    view: () => panelView(page, runner.state(), { ready: true }),
    reload: () => env.send(connect, { ...owner, documentId: 'reload' }),
  };
}

test.each([
  [{ page: '2' }, '页码从第 1 页变为第 2 页'],
  [{ list: [], empty: true, signature: '[]' }, '本页文章从 1 篇变为 0 篇'],
  [{ signature: '不应记录的文章标题和链接' }, '本页文章的标题、链接或顺序有变化'],
  [{ column: '不应记录的页面原文' }, '页面顶部的栏目路径已变化'],
] as const)('后台检测到 %j 变化时保留具体原因，刷新后仍能查看', async (change, reason) => {
  const { env, runner, page, tick, reload, events } = await setup();
  vi.stubGlobal('document', { hidden: true });
  events.loseEnd = true;
  Object.assign(page, change);
  await tick();
  expect(runner.state().task).toBeNull();
  await reload();
  const entries = await env.db.history.toArray();
  expect(entries).toHaveLength(1);
  const { row } = entries[0]!;
  expect(row.status).toBe('已停止');
  expect(row.reason).toContain(reason);
  expect(row.diagnostic).toContain('列表在后台');
  expect(row.diagnostic).toMatch(/开始.*已派发.*停止/s);
  expect(JSON.stringify(row)).not.toMatch(/不应记录|模拟文章|test-owner|articleId|https:/);
});

test('运行中可以复制最近的步骤，重复等待不刷屏也不额外保存进度', async () => {
  const { runner, env, task, tick } = await setup();
  const write = vi.spyOn(env.db.progress, 'put');
  vi.stubGlobal('document', { hidden: true });
  await tick();
  await tick();
  task.hint = '页面提示含模拟文章和账号 test-owner';
  const log = runner.currentLog()!;
  expect(log).toContain(`uni-law v${version}`);
  expect(log).toMatch(/运行中.*列表在后台.*已派发.*等待详情回执/s);
  expect(log.match(/等待详情回执/g)).toHaveLength(1);
  expect(log).not.toMatch(/模拟文章|test-owner|articleId|https:/);
  expect(write).not.toHaveBeenCalled();
  expect(await env.db.history.count()).toBe(0);
  for (let i = 0; i < 15; i++) trace(task, i % 2 ? '翻页' : '列表就绪');
  expect(task.trace).toHaveLength(12);
  expect(runner.currentLog()).not.toContain('已派发');
});

test('未收到页面离开事件也能从最近一次进度保存找回中断前的步骤', async () => {
  const { reload, env } = await setup();
  await reload();
  const [entry] = await env.db.history.toArray();
  expect(entry?.row.status).toBe('中断');
  expect(entry?.row.diagnostic).toContain('已派发');
  expect(entry?.row.diagnostic).not.toMatch(/模拟文章|test-owner|articleId|https:/);
});

test('一篇后台超时只记未确认，忽略迟到回执且不擅自关页', async () => {
  const { env, runner, task, tick } = await setup();
  vi.stubGlobal('document', { hidden: true, querySelectorAll: () => [] });
  const clock = vi.spyOn(Date, 'now').mockReturnValue(task.lastTick! + 60_000);
  await tick();
  expect(task.stats.pending).toBe(1);
  expect(task.expirePending).toBeUndefined();
  for (let i = 0; i < 12; i++) {
    clock.mockReturnValue(Date.now() + 5000);
    await tick();
  }
  expect(task.mode).toBe('running');
  expect(task.stats).toMatchObject({ pending: 0, missed: 1, confirmed: 0 });
  expect(env.tabs.remove).not.toHaveBeenCalled();
  expect(env.tabs.create).toHaveBeenCalledTimes(1);
  runner.control('running');
  await task.saving;
  const entries = await env.db.history.toArray();
  expect(entries).toHaveLength(1);
  expect(entries[0]!.row).toMatchObject({ missed: 1, pauseKind: 'manual' });
});

test('暂停保存和停止回执乱序返回，旧回执不会覆盖已停止的任务', async () => {
  await fc.assert(
    fc.asyncProperty(fc.scheduler(), async scheduler => {
      const { env, owner, runner, task, reload } = await setup();
      // 保持后台写入顺序，只打乱到达内容脚本的回执。
      vi.stubGlobal('chrome', {
        runtime: { sendMessage: (msg: Command) => scheduler.schedule(env.send(msg, owner), msg.kind) },
      });
      runner.control('running');
      expect(task.saving).toBeTruthy();
      runner.stop('任务已停止。');
      await scheduler.waitIdle();
      expect(runner.state()).toMatchObject({ task: null, ending: false, notice: '任务已停止。' });
      expect((await reload()).saved).toBeUndefined();
      const entries = await env.db.history.toArray();
      expect(entries.map(entry => entry.row.status)).toEqual(['已停止']);
      expect(entries[0]!.row.events?.map(event => event.status)).toEqual(['手动暂停', '已停止']);
      expect(env.tabs.create).toHaveBeenCalledOnce();
    }),
    { numRuns: 12, seed: 20261223 }
  );
});

test('停止消息丢失后立即刷新，原任务只归档一次，不再恢复', async () => {
  const { env, events, runner, reload, task, view } = await setup();
  events.loseEnd = true;
  runner.stop('任务已停止。');
  expect(runner.authorize(task.run)).toBe('stopped');
  expect(view().disabled).toBe(true);
  expect(view().display.hint).not.toContain('已停止');
  expect((await reload()).saved).toBeUndefined();
  expect(await env.db.progress.count()).toBe(0);
  expect(await env.db.history.toArray()).toMatchObject([{ row: { status: '已停止' } }]);
});

test('停止时进度读取失败一次，成功回执后刷新和重启都不会恢复', async () => {
  const { env, runner, reload, owner } = await setup();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(env.db.progress, 'get').mockRejectedValueOnce(new Error('存储暂不可用'));
  runner.stop('任务已停止。');
  await vi.waitFor(() => expect(runner.state().notice).toBe('任务已停止。'));
  expect((await reload()).saved).toBeUndefined();
  expect((await worker(env).send({ kind: 'connect', account: 'test-owner' }, owner)).saved).toBeUndefined();
  expect(await env.db.history.count()).toBe(1);
});

test('停止后仅保存了结束标记，浏览器重启时补写历史并丢弃原进度', async () => {
  const { env, events, owner, runner, task } = await setup();
  events.loseEnd = true;
  runner.stop('任务已停止。');
  expect(await env.send({ kind: 'status', run: task.run }, owner)).toBe(false);
  const [row] = await env.db.progress.toArray();
  expect(row?.state.ending).toMatchObject({ reason: '任务已停止。' });
  const cold = worker(env);
  const current = { ...owner, documentId: 'restart' };
  const connect = { kind: 'connect', account: 'test-owner' };
  expect((await cold.send(connect, current)).saved).toBeUndefined();
  expect((await cold.send(connect, current)).saved).toBeUndefined();
  expect(await cold.db.progress.count()).toBe(0);
  expect(await cold.db.history.toArray()).toMatchObject([{ row: { status: '已停止', missed: 1 } }]);
});

test('旧文档与其他任务不能留下停止标记', async () => {
  const { env, owner, reload, task } = await setup();
  const { run } = task;
  const intent = { kind: 'prepare-end', run, reason: '已停止' };
  expect(await env.send(intent, { ...owner, documentId: 'old' })).toBe(false);
  expect(await env.send({ ...intent, run: 'other' }, owner)).toBe(false);
  expect(await env.send({ ...intent, finalTotal: -1 }, owner)).toBe(false);
  expect((await reload()).saved).toMatchObject({ run, mode: 'running' });
});

test('历史归档写入失败后重试，保留结束标记且只写一条历史', async () => {
  const { env, runner, tick, view, reload } = await setup();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  let fail = true;
  env.db.history.hook('creating', () => {
    if (fail) throw new Error('归档暂时失败');
  });
  runner.stop('任务已停止。');
  await vi.waitFor(() => expect(view().display.hint).toContain('重试'));
  expect((await env.db.progress.toArray())[0]?.state.ending).toBeDefined();
  fail = false;
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 6000);
  await tick();
  await vi.waitFor(() => expect(runner.state().notice).toBe('任务已停止。'));
  expect((await reload()).saved).toBeUndefined();
  expect(await env.db.history.count()).toBe(1);
});

test.each(['loseEnd', 'loseReply'] as const)(
  '停止结果不明时禁止重启并自动重试，历史只写一次 · %s',
  async key => {
    const { env, runner, events, tick, view } = await setup();
    events[key] = true;
    runner.stop('任务已停止。');
    await vi.waitFor(() => expect(view().display.hint).toContain('重试'));
    runner.control('idle', { target: '', kind: 'delta', multi: false });
    expect(runner.state().task).toBeNull();
    events[key] = false;
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 6000);
    await tick();
    await vi.waitFor(() => expect(runner.state().notice).toBe('任务已停止。'));
    expect(view().disabled).toBe(false);
    expect(await env.db.progress.count()).toBe(0);
    expect(await env.db.history.count()).toBe(1);
  }
);

test.each(['查分前', '查分期间', '查分后'])(
  '达标前最后一篇在%s变为已读，面板和历史均只计一次',
  async when => {
    const { env, task, tick, read, events, view } = await setup('10');
    if (when === '查分前') read();
    if (when === '查分期间') events.onScore = read;
    await tick();
    if (when === '查分后') read();
    await tick();
    expect(task.mode).toBe('done');
    expect(view().outcomes).toEqual({ reads: '1', likes: '1', points: '+10' });
    await vi.waitFor(async () => expect(await env.db.history.count()).toBe(1));
    expect(await env.db.history.toArray()).toMatchObject([
      { row: { status: '已达标', outcomes: { reads: 1, likes: 1, points: 10 } } },
    ]);
    expect(env.tabs.create).toHaveBeenCalledTimes(1);
  }
);

test.each(['未更新', '列表加载', '正在输入'])(
  '达标后有限等待并提示待核对，不推算阅读数 · %s',
  async scenario => {
    const { env, task, page, tick, view } = await setup('10');
    await tick();
    if (scenario === '列表加载') page.valid = false;
    if (scenario === '正在输入') vi.stubGlobal('document', { activeElement: { matches: () => true } });
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 6000);
    await tick();
    expect(task.mode).toBe('done');
    expect(view().outcomes?.reads).toBe('0');
    await vi.waitFor(() => expect(view().display.hint).toContain('阅读待核对'));
    await vi.waitFor(async () => expect(await env.db.history.count()).toBe(1));
    const [entry] = await env.db.history.toArray();
    expect(historyView(entry!.row, new Date()).note).toContain('阅读待核对');
    expect(entry!.row.missed).toBe(0);
  }
);

test('查分时换成长度相同的其他文章列表，不把新列表的已读记入原任务', async () => {
  const { env, events, tick, read, page } = await setup('10');
  events.onScore = () => {
    page.signature = 'other-articles';
    read();
  };
  await tick();
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 6000);
  await tick();
  await vi.waitFor(async () => expect(await env.db.history.count()).toBe(1));
  const [entry] = await env.db.history.toArray();
  expect(entry!.row.outcomes?.reads).toBe(0);
  expect(env.tabs.create).toHaveBeenCalledTimes(1);
});

test.each(['暂停', '停止'])('%s时核对原列表最后一篇阅读，历史与回执一致', async action => {
  const { env, runner, read, task, view } = await setup('10');
  read();
  if (action === '暂停') runner.control('running');
  else runner.stop('任务已停止。');
  await vi.waitFor(() => expect(!runner.state().ending && !task.saving).toBe(true));
  const [entry] = await env.db.history.toArray();
  expect(entry!.row.outcomes).toMatchObject({ reads: 1, likes: 1 });
  expect(entry!.row.unverifiedReads).toBeUndefined();
  if (action === '暂停') {
    expect(entry!.row.pauseKind).toBe('manual');
    expect(view().outcomes).toMatchObject({ reads: '1', likes: '1' });
    expect(task.stats).toMatchObject({ confirmed: 1, pending: 0 });
  }
});

test.each(['未更新', '换页', '更换正文', '加载中', '已销毁'])(
  '停止时列表%s，保留待核对提示且不推算阅读',
  async scenario => {
    const { env, runner, page, read } = await setup('10');
    if (scenario !== '未更新') read();
    if (scenario === '换页') page.page = '2';
    if (scenario === '更换正文') page.signature = 'other';
    if (scenario === '加载中') page.valid = false;
    if (scenario === '已销毁')
      Object.defineProperty(page, 'valid', {
        get() {
          throw new Error('页面已销毁');
        },
      });
    runner.stop('任务已停止。');
    await vi.waitFor(() => expect(runner.state().ending).toBe(false));
    const [entry] = await env.db.history.toArray();
    expect(entry!.row.outcomes).toMatchObject({ reads: 0, likes: 1 });
    expect(historyView(entry!.row, new Date()).note).toContain('1 篇阅读待核对');
  }
);

test('最后一次阅读核对随停止标记持久化，浏览器重启后只归档一次', async () => {
  const { env, runner, read, task, owner, events } = await setup('10');
  events.loseEnd = true;
  read();
  runner.stop('任务已停止。');
  expect(await env.send({ kind: 'status', run: task.run }, owner)).toBe(false);
  const cold = worker(env);
  const connect = { kind: 'connect', account: 'test-owner' };
  for (let i = 0; i < 2; i++) expect((await cold.send(connect, owner)).saved).toBeUndefined();
  expect(await cold.db.history.toArray()).toMatchObject([
    { row: { status: '已停止', outcomes: { reads: 1, likes: 1 } } },
  ]);
});
