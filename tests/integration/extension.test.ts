import { expect, test, vi } from 'vitest';
import { panelView } from '@/panel/view-model';
import { appBase as base, content, checkpoint as defaults, worker } from '../helpers/extension';
import { listSnapshot } from '../helpers/list';

test('内容脚本和后台可独立启动，扩展失效时移除消息监听', () => {
  const { events, app } = content();
  expect(events.tick).toBeTypeOf('function');
  expect(events.message).toBeTypeOf('function');
  expect(app.points.queryScore).toBeTypeOf('function');
  expect(worker().listeners.request).toBeTypeOf('function');
  events.dispose!();
  expect(events.message).toBeUndefined();
});

test('后台连接尚未完成时重载扩展，卸载后的面板不会被旧请求重新创建', async () => {
  const calls: string[] = [];
  const { events } = content('#/publicityPage/more/index', () => {
    calls.push('mount');
    return { draw: () => calls.push('draw'), destroy: () => calls.push('destroy') };
  });
  vi.stubGlobal('chrome', {});
  events.dispose!();
  events.tick!();
  await new Promise(resolve => setImmediate(resolve));
  expect(calls).toStrictEqual(['mount', 'draw', 'destroy']);
});

test('只接受同站点、单一文章编号的详情地址', () => {
  const { platform } = content().app;
  const url = new URL(`${base + platform.DETAIL}index?articleId=a`);
  expect(platform.detailId(url)).toBe('a');
  expect(platform.detailId(new URL(`${url.href}&articleId=b`))).toBe('');
  url.hostname = 'invalid.example';
  expect(platform.detailId(url)).toBe('');
  expect(platform.detailId(new URL(`${base + platform.LIST}index?articleId=a`))).toBe('');
});

test('直接进入文章页或积分页不会创建列表面板', () => {
  const { DETAIL, POINTS } = content().app.platform;
  for (const hash of [`${DETAIL}index?articleId=42`, POINTS]) {
    const { events } = content(hash);
    expect(events.tick).not.toThrow();
    expect(events.visibilitychange).not.toThrow();
    expect(events.pagehide).not.toThrow();
  }
});

test('计时按实际用时跨小时，暂停不计时，重新开始归零，单纯走时不改变进度快照', () => {
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
  const { app } = content();
  const page = listSnapshot([1, 2]);
  app.list.snapshot = () => page;
  const runner = app.createRunner({ render() {}, repaint() {} });
  const clock = () => panelView(page, runner.state(), { ready: true }).display.elapsed;
  const start = () => runner.control('idle', { target: '', kind: 'delta', multi: false });
  start();
  expect(clock()).toBe('00:00:00');
  const first = app.recovery.pack(runner.state().task!);
  now.mockReturnValue(1000 + 3599800);
  expect(clock()).toBe('00:59:59');
  expect(app.recovery.pack(runner.state().task!)).toEqual(first);
  runner.control('running');
  now.mockReturnValue(7200000);
  expect(clock()).toBe('00:59:59');
  runner.control('paused');
  now.mockReturnValue(7200200);
  expect(clock()).toBe('01:00:00');
  runner.stop('停止');
  expect(clock()).toBe('');
  start();
  expect(clock()).toBe('00:00:00');
});

test('任务暂停后保留游标，过期按钮和消息不能启动另一轮', () => {
  const { app } = content();
  const page = { ...listSnapshot([1, 2]), page: '35', signature: 'a' };
  app.list.snapshot = () => page;
  const runner = app.createRunner({ render() {}, repaint() {} });
  runner.control('idle', { target: '', kind: 'delta', multi: false });
  const task = runner.state().task!;
  expect(runner.authorize(task.run)).toBe('running');
  task.cursor = 1;
  runner.control('running');
  expect(runner.authorize(task.run)).toBe('paused');
  runner.control('paused');
  expect(runner.state().task!.cursor).toBe(1);
  page.signature = 'b';
  expect(runner.authorize(task.run)).toBe('paused');
  runner.reset();
  runner.control('paused');
  expect(runner.state().task).toBeNull();
  expect(runner.authorize(task.run)).toBe('stopped');
});

test('后台拒绝外部消息和非顶层页面的任务请求', async () => {
  const { send } = worker();
  const msg = { kind: 'start', run: 'test' };
  const sender = { frameId: 0, id: 'test', tab: { id: 1 }, documentId: 'doc' };
  expect(await send(msg, { ...sender, id: 'other' })).toBe(false);
  expect(await send(msg, { ...sender, frameId: 1 })).toBe(false);
});

test('标签被接管后停止自动关闭，同一记录只结算一次', async () => {
  const { app, tabs, listeners, send, session } = worker();
  const { platform } = app;
  const sender = {
    frameId: 0,
    id: 'test',
    documentId: 'owner',
    tab: { id: 1, windowId: 8 },
    url: `${base + platform.LIST}index`,
  };
  const url = `${base + platform.DETAIL}index?articleId=a`;
  tabs.sendMessage.mockResolvedValue('running');
  tabs.create.mockImplementation(async opts => ({ ...opts, id: 2 }));
  const msg = { run: 'test' };
  expect(await send({ kind: 'connect', account: 'sample' }, sender)).toBeTruthy();
  expect(
    await send({ ...msg, kind: 'start', state: { ...defaults, signature: 'test', visited: [] } }, sender)
  ).toBe(true);
  const title = '文章标题'.repeat(24);
  expect(await send({ ...msg, kind: 'open', url, title }, sender)).toBe(true);
  listeners.active!({ tabId: 2 });
  listeners.removed!(2);
  const result = await send({ ...msg, kind: 'status' }, sender);
  expect(result.missed).toBe(1);
  expect(result.pending).toBe(0);
  expect(result.confirmed).toBe(0);
  expect(result.records).toEqual([{ title, url }]);
  expect((await session.get('child:2'))['child:2']).toBeUndefined();
});

test('页面拒绝不完整或格式错误的消息，不能触发积分查询或关闭确认', () => {
  const { app, events } = content();
  const query = vi.spyOn(app.points, 'queryScore');
  const close = vi.spyOn(app.detail, 'confirmClose');
  const reply = vi.fn();
  for (const msg of [
    null,
    { kind: 'authorize', run: 'task', score: 1 },
    { kind: 'points-presence', register: 'true' },
    { kind: 'confirm-close', url: 1 },
    { kind: 'query-points', scope: 'other' },
    { kind: 'query-points', scope: 'tab:1', range: { start: '2026-01-01' } },
  ]) {
    events.message!(msg, {}, reply);
  }
  expect(query).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  expect(reply).not.toHaveBeenCalled();
  events.message!({ kind: 'list-presence' }, {}, reply);
  expect(reply).toHaveBeenCalledWith(false);
});

test('积分页路由切换和 pagehide 时取消未完成的查询', () => {
  const { app, events, url } = content('#/work/points');
  const cancel = vi.spyOn(app.points, 'cancel');
  url.hash = '#/home';
  events.hashchange!();
  expect(cancel).toHaveBeenCalledOnce();
  url.hash = app.platform.POINTS;
  events.hashchange!();
  cancel.mockClear();
  events.pagehide!();
  expect(cancel).toHaveBeenCalledOnce();
});
