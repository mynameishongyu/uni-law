import * as fc from 'fast-check';
import { expect, test, vi } from 'vitest';
import { skippedCount } from '@/task/receipts';
import { appBase, content, checkpoint as defaults, stubRequest, worker } from '../helpers/extension';
import { listSnapshot } from '../helpers/list';

const first = '#/publicityPage/more/index?columnTwo=1';
const second = '#/publicityPage/more/index?columnTwo=2';
const tab = (id: number, hash = first) => ({
  frameId: 0,
  id: 'test',
  tab: { id, windowId: 2 },
  url: appBase + hash,
  documentId: `doc-${id}`,
});
const connect = { kind: 'connect', account: 'sample' };
const state = {
  ...defaults,
  page: '1',
  cursor: 0,
  signature: 'article',
  visited: [],
  mode: 'running',
  column: '甲',
};
const start = { kind: 'start', state, run: 'first' };
const open = {
  kind: 'open',
  run: start.run,
  title: '模拟',
  url: `${appBase}#/publicity/operationsManagement/review/index?articleId=1`,
};
async function setup() {
  const env = worker();
  env.tabs.sendMessage.mockResolvedValue('running');
  env.tabs.create.mockImplementation(async opts => ({ ...opts, id: 3 }));
  await env.send(connect, tab(1));
  expect(await env.send(start, tab(1))).toBe(true);
  return env;
}

test('同文档从首页进入列表和积分页仅更新 hash，不能更换来源站点', async () => {
  const { send, tabs, session } = worker();
  const home = tab(1, '#/home');
  const message = { ...connect, pageHash: first };
  expect(await send(message, { ...home, url: 'https://invalid.example/web/' })).toBe(false);
  expect(await send({ ...connect, pageHash: `https://invalid.example/web/${first}` }, home)).toBe(false);
  expect(await send(message, home)).toBeTruthy();
  tabs.sendMessage.mockResolvedValue('running');
  expect(await send({ ...start, pageHash: first }, home)).toBe(true);
  expect(await send({ kind: 'points-ready', pageHash: '#/work/points' }, tab(2, '#/home'))).toBe(true);
  expect((await session.get('points:2'))['points:2']).toMatchObject({ id: 2 });
});

test('换栏后用实际列表恢复，其他列表的连接不能删除已保存进度', async () => {
  const { send, db } = await setup();
  const change = {
    kind: 'checkpoint',
    run: start.run,
    pageHash: second,
    state: { ...state, column: '乙', mode: 'paused' },
  };
  expect(await send(change, tab(1))).toBe(true);
  expect((await send(connect, tab(1))).saved).toBeUndefined();
  expect(await db.progress.count()).toBe(1);
  const restored = await send(connect, { ...tab(1, second), documentId: 'new' });
  expect(restored.saved).toMatchObject({ column: '乙', mode: 'paused' });
});

test('切栏撞上其他任务时保留各自进度，冲突解除前不能派发', async () => {
  const { send, tabs, db } = await setup();
  const other = tab(2, second);
  await send(connect, other);
  expect(await send({ ...start, run: 'other' }, other)).toBe(true);
  const change = { kind: 'checkpoint', run: start.run, pageHash: second, state: { ...state, column: '乙' } };
  expect((await send(change, tab(1))).blocked).toMatch(/其他标签页/);
  expect(await send({ ...open, pageHash: second }, tab(1))).toBe(false);
  expect(tabs.create).not.toHaveBeenCalled();
  const records = await db.progress.toArray();
  expect(new Set(records.map(p => p.state.route)).size).toBe(2);
  expect(records.find(p => p.state.run === start.run)!.state).toMatchObject({ mode: 'paused', column: '甲' });
  await send({ kind: 'end', run: 'other', reason: '手动停止' }, other);
  expect(await send(change, tab(1))).toBe(true);
  expect(await send({ ...open, pageHash: second }, tab(1))).toBe(true);
});

test('加载或回收时保留原归属，确认离开后允许在新标签恢复', async () => {
  const { send, listeners, tabs } = await setup();
  listeners.updated!(1, { status: 'loading' });
  tabs.get.mockResolvedValue({ status: 'loading' });
  tabs.sendMessage.mockRejectedValue(
    new Error('Could not establish connection. Receiving end does not exist.')
  );
  expect((await send(connect, tab(2))).blocked).toBeTruthy();
  tabs.get.mockResolvedValue({ status: 'complete', discarded: true });
  expect((await send(connect, tab(2))).blocked).toBeTruthy();
  tabs.get.mockResolvedValue({ status: 'complete', discarded: false });
  tabs.sendMessage.mockResolvedValueOnce(true);
  expect((await send(connect, tab(2))).blocked).toBeTruthy();
  const restored = await send(connect, tab(2));
  expect(restored.saved.run).toBe(start.run);
  expect(await send({ kind: 'status', run: start.run }, tab(1))).toBe(false);
});

test.each(['claim', 'check', 'close'])('详情页在 %s 时发现账号不同，保留页面并仅结算一次', async kind => {
  const { send, tabs } = await setup();
  await send(open, tab(1));
  const detail = { ...tab(3), url: open.url };
  tabs.get.mockResolvedValue({ ...detail.tab, active: false, url: open.url });
  if (kind !== 'claim') {
    expect(await send({ kind: 'claim', account: '' }, detail)).toBe('waiting');
    expect(await send({ kind: 'claim', account: connect.account }, detail)).toBe(true);
  }
  expect(await send({ kind, account: 'other' }, detail)).toBe(false);
  expect(await send({ kind: 'release' }, detail)).toBe(false);
  expect(tabs.remove).not.toHaveBeenCalled();
  expect(await send({ kind: 'status', run: start.run }, tab(1))).toMatchObject({ pending: 0, missed: 1 });
});

test('只有历史写入失败时仍保存暂停状态，重启后等待用户继续', async () => {
  const env = await setup();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  env.db.history.hook('creating', () => {
    throw new Error('无法归档');
  });
  const result = await env.send(
    { kind: 'checkpoint', run: start.run, state: { ...state, mode: 'paused', reason: '手动暂停' } },
    tab(1)
  );
  expect(result).toEqual({ historyFailed: true });
  const loaded = await worker(env).send(connect, tab(2));
  expect(loaded.saved.mode).toBe('paused');
});

test.each(['无法解析', '创建失败'])('%s 时面板显示标题，进度与历史均不包含标题片段', async failure => {
  const { app } = content();
  const env = worker();
  env.tabs.sendMessage.mockResolvedValue('running');
  env.tabs.create.mockRejectedValue(new Error('模拟创建失败'));
  await env.send(connect, tab(1));
  const article = { textContent: '关于「案例」的模拟内部标题\n下一行', isConnected: true };
  const snapshot = listSnapshot([article]);
  app.list.snapshot = () => snapshot;
  app.list.getTarget = async () => (failure === '无法解析' ? '' : open.url);
  app.runtime.request = stubRequest((kind, data) => env.send({ kind, ...data }, tab(1)));
  const runner = app.createRunner({ render() {}, repaint() {} });
  runner.control('idle', { target: '', kind: 'delta', multi: false });
  const task = runner.state().task!;
  const now = vi.spyOn(Date, 'now');
  for (let i = 0; i < 5; i++) {
    runner.tick(snapshot);
    await vi.waitFor(() => expect(task.busy || !!task.saving).toBe(false), { interval: 5 });
    if (i === 1) expect(task.hint).toContain(article.textContent);
    now.mockReturnValue(Date.now() + 5000);
  }
  expect(skippedCount(task)).toBe(1);
  if (failure === '创建失败') expect(task.missingIds).toEqual([app.platform.detailId(new URL(open.url))]);
  expect(task.mode).toBe('running');
  runner.control('running');
  await task.saving;
  const { rows } = await env.send({ kind: 'history' }, tab(1));
  expect(rows[0].missed).toBe(1);
  const serialized = JSON.stringify([await env.db.progress.toArray(), rows]);
  expect(serialized).not.toMatch(/案例|模拟内部标题|下一行/);
});

test.each(['close', 'release'])('%s 计数写入后后台中断，重新唤醒不能再结算同一个详情页', async kind => {
  const env = await setup();
  expect(await env.send(open, tab(1))).toBe(true);
  const detail = { ...tab(3), url: open.url };
  env.tabs.get.mockResolvedValue({ ...detail.tab, active: false, url: open.url });
  expect(await env.send({ kind: 'claim', account: connect.account }, detail)).toBe(true);
  env.tabs.sendMessage.mockResolvedValueOnce('running').mockResolvedValueOnce(true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(env.session, 'remove').mockRejectedValueOnce(new Error('后台已终止'));
  await env.send({ kind, account: connect.account }, detail);
  const next = worker(env, env.session);
  next.listeners.removed!(3);
  const expected = { confirmed: kind === 'close' ? 1 : 0, missed: kind === 'release' ? 1 : 0 };
  expect(await next.send({ kind: 'status', run: start.run, known: 1 }, tab(1))).toMatchObject({
    ...expected,
    pending: 0,
  });
  expect((await next.send(connect, tab(1))).saved).toMatchObject({ ...expected, seen: ['1'] });
});

test.each(['会话', '进度'])('首次登记写入%s失败，停止后刷新和重启都不能恢复', async field => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const env = worker();
  env.tabs.sendMessage.mockResolvedValue('running');
  const sender = tab(1);
  await env.send(connect, sender);
  if (field === '会话') vi.spyOn(env.session, 'set').mockRejectedValueOnce(new Error(field));
  else vi.spyOn(env.db.progress, 'put').mockRejectedValueOnce(new Error(field));
  expect(await env.send(start, sender)).toBe(false);
  const end = { kind: 'end', run: start.run, reason: '任务已停止。' };
  await env.send({ ...end, kind: 'prepare-end' }, sender);
  expect(await env.send(end, sender)).toBe(true);
  expect(await env.send(end, sender)).toBe(true);
  expect(await env.db.progress.count()).toBe(0);
  expect((await env.session.get('job:1'))['job:1']).toBeUndefined();
  expect((await env.send(connect, { ...sender, documentId: 'reload' })).saved).toBeUndefined();
  expect((await worker(env).send(connect, tab(4))).saved).toBeUndefined();
});

test.each(['running', 'paused'])('原标签页关闭时读取进度失败，允许接手并保留 %s 状态', async mode => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  const env = await setup();
  expect(await env.send(open, tab(1))).toBe(true);
  if (mode === 'paused')
    expect(await env.send({ kind: 'checkpoint', run: start.run, state: { ...state, mode } }, tab(1))).toBe(
      true
    );
  vi.spyOn(env.db.progress, 'get').mockRejectedValueOnce(new Error('读取失败'));
  env.listeners.removed!(1);
  for (let i = 0; i < 2; i++) {
    const result = await env.send(connect, tab(2));
    expect(result.saved).toMatchObject({ run: start.run, mode, missed: 1 });
    expect(result.stats.pending).toBe(0);
  }
  const keys = Object.keys(await env.session.get(null));
  expect(keys).not.toContain('job:1');
  expect(keys).not.toContain('client:1');
  expect(keys).not.toContain('child:3');
});

test('只在确认原标签页不存在时回收遗留占用，暂时无法查询不能抢占', async () => {
  const { tabs, send } = await setup();
  tabs.get.mockRejectedValueOnce(new Error('暂时不可用'));
  expect((await send(connect, tab(2))).blocked).toMatch(/其他标签页/);
  tabs.get.mockRejectedValueOnce(new Error('No tab with id: 1.'));
  expect((await send(connect, tab(2))).saved.run).toBe(start.run);
});

test('轮询在途文章时不读取其他标签的临时进度和历史', async () => {
  const env = await setup();
  expect(await env.send(open, tab(1))).toBe(true);
  await env.session.set({
    'history:tab:42': Array.from({ length: 100 }, (_, at) => ({ at, reason: '任务已暂停。', page: '1' })),
    'progress:tab:42:other': { ...state, seen: Array.from({ length: 200 }, (_, i) => String(i)) },
  });
  const get = vi.spyOn(env.session, 'get');
  for (let i = 0; i < 10; i++) {
    expect(await env.send({ kind: 'status', run: start.run, known: 1 }, tab(1))).toMatchObject({
      pending: 1,
    });
  }
  const reads = await Promise.all(get.mock.results.map(r => r.value));
  expect(reads.flatMap(item => Object.keys(item))).not.toContain('history:tab:42');
  expect(get).not.toHaveBeenCalledWith(null);
});

test('会话登记丢失时仅原文档可以结束同一列表的持久任务，重复请求不重复归档', async () => {
  const env = await setup();
  await env.session.remove('job:1');
  const end = { kind: 'end', run: start.run, reason: '任务已停止。' };
  expect(await env.send(end, { ...tab(1), documentId: 'old' })).toBe(false);
  expect(await env.send(end, tab(1, second))).toBe(false);
  expect(await env.db.progress.count()).toBe(1);
  expect(await env.send({ ...end, kind: 'prepare-end' }, tab(1))).toBe(true);
  expect(await env.send(end, tab(1))).toBe(true);
  expect(await env.send(end, tab(1))).toBe(true);
  expect(await env.db.history.count()).toBe(1);
  expect((await worker(env).send(connect, tab(1))).saved).toBeUndefined();
});

test('会话缺失的旧标签页不能停止已经被其他标签接手的任务', async () => {
  const env = await setup();
  await env.session.remove('job:1');
  expect((await env.send(connect, tab(2))).saved.run).toBe(start.run);
  expect(await env.send({ kind: 'end', run: start.run, reason: '旧标签页停止' }, tab(1))).toBe(false);
  expect((await env.send(connect, tab(2))).saved.run).toBe(start.run);
});

test('回收失联标签页时若已补写停止历史，接手方不能再恢复旧快照', async () => {
  const env = await setup();
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(env.db.progress, 'get').mockRejectedValueOnce(new Error('进度读取失败'));
  const intent = { kind: 'prepare-end', run: start.run, reason: '任务已停止。' };
  expect(await env.send(intent, tab(1))).toBe(false);
  env.tabs.get.mockRejectedValueOnce(new Error('No tab with id: 1.'));
  expect((await env.send(connect, tab(2))).saved).toBeUndefined();
  expect(await env.db.progress.count()).toBe(0);
  expect(await env.db.history.toArray()).toMatchObject([{ row: { status: '已停止' } }]);
});

test('缺少 getKeys 时仍能查询和释放原任务的详情页', async () => {
  const env = await setup();
  Reflect.deleteProperty(env.session, 'getKeys');
  expect(await env.send(open, tab(1))).toBe(true);
  const status = { kind: 'status', run: start.run, known: 1 };
  expect(await env.send(status, tab(1))).toMatchObject({ pending: 1 });
  env.listeners.removed!(1);
  expect((await env.send(connect, tab(2))).stats).toMatchObject({ pending: 0, missed: 1 });
  expect((await env.session.get('child:3'))['child:3']).toBeUndefined();
});

test('非法消息不会打开文章、覆盖进度或提前归档任务', async () => {
  const { send, db, tabs } = await setup();
  const before = await db.progress.toArray();
  const { run } = start;
  const invalid: object[] = [
    { ...open, unreadIndex: -1 },
    { ...open, title: '  ' },
    { ...open, url: '无效地址' },
    { kind: 'status', run, known: -1 },
    { kind: 'checkpoint', run, state, readFlags: ['false'] },
    { kind: 'score', run, allowOpen: 'true' },
    { kind: 'unknown', run },
  ];
  for (const kind of ['prepare-end', 'end']) {
    invalid.push(
      { kind, run },
      { kind, run, reason: '停止', finalTotal: -1 },
      { kind, run, reason: '停止', status: '运行中' },
      { kind, run, reason: '停止', readFlags: [1] }
    );
  }
  for (const message of invalid) expect(await send(message, tab(1))).toBe(false);
  expect(await db.progress.toArray()).toEqual(before);
  expect(await db.history.count()).toBe(0);
  expect(tabs.create).not.toHaveBeenCalled();
  expect(await send(open, tab(1))).toBe(true);
});

test('一个窗口的授权超时后，另一个窗口可继续读取历史，迟到的许可不能打开文章', async () => {
  const { send, tabs } = await setup();
  const other = { ...tab(2, second), tab: { id: 2, windowId: 3 } };
  await send({ ...connect, account: 'other' }, other);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const asked = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<string>();
  tabs.sendMessage.mockImplementationOnce(() => {
    asked.resolve();
    return answer.promise;
  });
  const opening = send(open, tab(1));
  await asked.promise;
  const history = send({ kind: 'history' }, other);
  await vi.advanceTimersByTimeAsync(2500);
  await expect(opening).resolves.toBe(false);
  await expect(history).resolves.toMatchObject({ rows: [] });
  answer.resolve('running');
  expect(await send({ kind: 'status', run: start.run }, tab(1))).toMatchObject({ pending: 0, seen: [] });
  expect(tabs.create).not.toHaveBeenCalled();
});

test('派发、保存和停止并发到达时只归档一次，旧进度不会重新激活任务', async () => {
  await fc.assert(
    fc.asyncProperty(fc.scheduler(), async scheduler => {
      const { send, tabs, db } = await setup();
      const { run } = start;
      const end = { kind: 'end', run, reason: '手动停止' };
      const messages = [
        open,
        open,
        { kind: 'checkpoint', run, state },
        { ...end, kind: 'prepare-end' },
        end,
        end,
      ];
      const replies = messages.map(message =>
        scheduler.schedule(Promise.resolve(message), message.kind).then(msg => send(msg, tab(1)))
      );
      await scheduler.waitIdle();
      await Promise.all(replies);
      const opened = tabs.create.mock.calls.length;
      expect(opened).toBeLessThanOrEqual(1);
      expect(await db.progress.count()).toBe(0);
      expect((await send({ kind: 'history' }, tab(1))).rows).toMatchObject([
        { status: '已停止', reason: end.reason, missed: opened },
      ]);
      expect(await send(open, tab(1))).toBe(false);
    }),
    { numRuns: 24, seed: 20261222 }
  );
});

test('详情页的关闭确认超时后保留标签页，迟到的确认不会修改成果', async () => {
  const { send, tabs } = await setup();
  tabs.get.mockResolvedValue({ windowId: 2 });
  expect(await send(open, tab(1))).toBe(true);
  const detail = { ...tab(3), url: open.url };
  const { account } = connect;
  expect(await send({ kind: 'claim', account }, detail)).toBe(true);
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  const asked = Promise.withResolvers<void>();
  const answer = Promise.withResolvers<boolean>();
  tabs.sendMessage.mockResolvedValueOnce('running').mockImplementationOnce(() => {
    asked.resolve();
    return answer.promise;
  });
  const closing = send({ kind: 'close', account, liked: true }, detail);
  await asked.promise;
  await vi.advanceTimersByTimeAsync(2500);
  await expect(closing).resolves.toBe(false);
  answer.resolve(true);
  expect(await send({ kind: 'status', run: start.run }, tab(1))).toMatchObject({
    pending: 0,
    confirmed: 0,
    missed: 1,
    outcomes: { likes: 0 },
  });
  expect(tabs.remove).not.toHaveBeenCalled();
});
