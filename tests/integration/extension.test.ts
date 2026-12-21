import {checkpoint as defaults} from '../helpers/extension';
import { expect, test, vi } from 'vitest';
import { appBase as base, content, worker } from '../helpers/extension';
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
  const calls:string[] = [];
  const { events } = content('#/publicityPage/more/index', () => {
    calls.push('mount');
    return { draw: () => calls.push('draw'), destroy: () => calls.push('destroy') };
  });
  // 旧脚本的 Chrome API 随扩展重载一起失效。
  vi.stubGlobal('chrome', {});
  events.dispose!();
  events.tick!();
  await new Promise(resolve => setImmediate(resolve));
  expect(calls).toStrictEqual(['mount', 'draw', 'destroy']);
});

test('只接受同站点、单一文章编号的详情地址', () => {
  const { platform } = content().app;
  const url = new URL(base + platform.DETAIL + 'index?articleId=a');
  expect(platform.detailId(url)).toBe('a');
  expect(platform.detailId(new URL(url.href + '&articleId=b'))).toBe('');
  url.hostname = 'invalid.example';
  expect(platform.detailId(url)).toBe('');
  expect(platform.detailId(new URL(base + platform.LIST + 'index?articleId=a'))).toBe('');
});

test('直接进入文章页或积分页不会创建列表面板', () => {
  const { DETAIL, POINTS } = content().app.platform;
  for (const hash of [DETAIL + 'index?articleId=42', POINTS]) {
    const { events } = content(hash);
    expect(events.tick).not.toThrow();
    expect(events.visibilitychange).not.toThrow();
    expect(events.pagehide).not.toThrow();
  }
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
    url: base + platform.LIST + 'index',
  };
  const url = base + platform.DETAIL + 'index?articleId=a';
  tabs.sendMessage.mockResolvedValue('running');
  tabs.create.mockImplementation(async opts => ({ ...opts, id: 2 }));
  const msg = { run: 'test', goal: false };
  expect(await send({ kind: 'connect', account: 'sample' }, sender)).toBeTruthy();
  expect(await send({ ...msg, kind: 'start', state: { ...defaults, signature: 'test', visited: [] } }, sender)).toBe(true);
  expect(await send({ ...msg, kind: 'open', url, title: '文章', page: '35' }, sender)).toBe(true);
  listeners.active!({ tabId: 2 });
  listeners.removed!(2);
  const result = await send({ ...msg, kind: 'status' }, sender);
  expect(result.missed).toBe(1);
  expect(result.pending).toBe(0);
  expect(result.confirmed).toBe(0);
  expect(result.records).toHaveLength(1);
  expect((await session.get('child:2'))['child:2']).toBeUndefined();
});
