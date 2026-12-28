import { Dexie } from 'dexie';
import { IDBFactory, IDBKeyRange } from 'fake-indexeddb';
import { expect, test, vi } from 'vitest';
import { platform } from '@/platform';
import { appBase, checkpoint as defaults, worker } from '../helpers/extension';

const sender = {
  id: 'test',
  frameId: 0,
  documentId: 'list',
  tab: { id: 1, windowId: 10 },
  url: `${appBase}#/publicityPage/more/index?columnTwo=1`,
};
const connect = { kind: 'connect', account: 'example' };
const run = 'one';

async function start(state: object = defaults) {
  const env = worker();
  env.tabs.sendMessage.mockResolvedValue('running');
  await env.send(connect, sender);
  expect(await env.send({ kind: 'start', state, run }, sender)).toBe(true);
  return env;
}

test('历史写入失败时仍保存暂停进度，主动停止后不能恢复原任务', async () => {
  const env = await start();
  env.db.history.hook('creating', () => {
    throw new Error('模拟归档失败');
  });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(await env.send({ kind: 'checkpoint', run, state: { ...defaults, mode: 'paused' } }, sender)).toEqual(
    {
      historyFailed: true,
    }
  );
  const [task] = await env.db.progress.toArray();
  expect(task!.state.mode).toBe('paused');
  expect(await env.db.history.count()).toBe(0);
  expect(await env.send({ kind: 'end', run, reason: '手动停止' }, sender)).toBe(false);
  expect(await env.db.progress.count()).toBe(0);
  expect((await worker(env).send(connect, sender)).saved).toBeUndefined();
});

test('快照白名单丢弃文章和账号字段，无效进度或中途切换任务类型不能覆盖原记录', async () => {
  const state = {
    ...defaults,
    title: '不应持久化的标题',
    account: '隐私字段',
    url: 'https://example.org/',
    seen: ['fake'],
    outcomes: { reads: 99, likes: 99, pendingReads: [] },
  };
  const env = await start(state);
  const before = await env.db.progress.toArray();
  expect(before[0]?.state.seen).toEqual([]);
  expect(before[0]?.state.outcomes).toEqual({ reads: 0, likes: 0, pendingReads: [] });
  expect(JSON.stringify(before)).not.toMatch(/不应持久化|隐私字段|example\.org/);
  for (const patch of [
    { cursor: -1 },
    { cursor: 5 },
    { goal: { target: 10 } },
    { goal: { kind: 'total', date: defaults.day, target: 10, total: null, base: null } },
    { visited: 'x' },
    { mode: 'done' },
    { destination: '0' },
    { destination: { section: 'b', label: 'b' } },
  ]) {
    expect(await env.send({ kind: 'checkpoint', run, state: { ...state, ...patch } }, sender)).toBe(false);
  }
  expect(await env.db.progress.toArray()).toEqual(before);
});

test.each(['range', 'total'])('旧版有起始分的 %s 目标保留查询日期和积分', async kind => {
  const range = { start: kind === 'range' ? '2025-12-01' : defaults.day, end: defaults.day };
  const goal = { kind: 'total', target: 120, date: defaults.day, base: 90, total: 100, range };
  const env = await start({ ...defaults, goal });
  const [stored] = await env.db.progress.toArray();
  Reflect.deleteProperty(stored!.state, 'version');
  delete stored!.state.outcomes;
  Object.assign(stored!.state.goal!, { kind });
  await env.db.progress.put(stored!);
  const result = await worker(env).send(connect, sender);
  expect(result.saved.goal).toEqual(goal);
});

test('旧进度缺少新增统计时允许继续，保留原确认数', async () => {
  const env = await start();
  const [stored] = await env.db.progress.toArray();
  delete stored!.state.outcomes;
  Object.assign(stored!.state, { confirmed: 1, seen: ['42'] });
  await env.db.progress.put(stored!);
  const result = await worker(env).send(connect, sender);
  expect(result.stats.confirmed).toBe(1);
  expect(result.stats.outcomes).toBeUndefined();
});

test.each([
  { cursor: -1 },
  {
    version: undefined,
    outcomes: undefined,
    goal: { kind: 'total', target: 10, date: defaults.day, base: 1, total: 2 },
  },
  { size: undefined },
  { seen: ['42', '42'] },
  { missed: 1 },
  { outcomes: { reads: 0, likes: 1, pendingReads: [] } },
  { confirmed: 1, seen: ['42'], outcomes: { reads: 1, likes: 0, pendingReads: [0] } },
  { confirmed: 1, seen: ['42'], outcomes: { reads: 0, likes: 0, pendingReads: [defaults.size] } },
])('进度损坏时阻止恢复并保留原记录 %j', async patch => {
  const env = await start();
  const [previous] = await env.db.progress.toArray();
  Object.assign(previous!.state, patch);
  await env.db.progress.put(previous!);
  const result = await worker(env).send(connect, sender);
  expect(result.blocked).toContain('格式异常');
  expect(await env.db.progress.toArray()).toEqual([previous]);
});

test.each(['total', 'range'])('旧版无起始分的 %s 目标保留原计分口径', async kind => {
  const goal = { kind: 'total', target: 50, date: defaults.day, base: null, total: null };
  const env = await start({ ...defaults, goal });
  const [item] = await env.db.progress.toArray();
  for (const field of ['version', 'outcomes', 'pageChecks', 'elapsedMs'])
    Reflect.deleteProperty(item!.state, field);
  Object.assign(item!.state.goal!, { kind });
  await env.db.progress.put(item!);
  const { saved } = await worker(env).send(connect, sender);
  const day = defaults.day;
  expect(saved.goal.kind).toBe('total');
  expect(saved.goal.range).toEqual(kind === 'total' ? { start: day, end: day } : undefined);
  expect(saved.version).toBe(2);
});

test('新版总分首次恢复不限制为当天，未知快照版本不能自动运行', async () => {
  const goal = { kind: 'total', target: 50, date: defaults.day, base: null, total: null };
  const env = await start({ ...defaults, goal });
  expect((await worker(env).send(connect, sender)).saved.goal.range).toBeUndefined();
  const [item] = await env.db.progress.toArray();
  Object.assign(item!.state, { version: 99 });
  await env.db.progress.put(item!);
  expect((await worker(env).send(connect, sender)).blocked).toContain('格式异常');
});

test('升级旧数据库保留无任务编号的同名历史，按任务合并新记录并限制诊断长度', async () => {
  const indexedDB = new IDBFactory();
  const previous = new Dexie('uni-law', { indexedDB, IDBKeyRange });
  previous.version(1).stores({ progress: '[scope+state.run], [scope+state.route]', history: '++id, scope' });
  const scope = `account:${await platform.fingerprint(connect.account)}`;
  const row = {
    page: '1',
    column: '相同栏目',
    at: 1,
    status: '已暂停',
    confirmed: 0,
    missed: 0,
    reason: '旧记录',
  };
  await previous.table('history').bulkAdd([
    { scope, row },
    { scope, row },
  ]);
  previous.close();
  const { send, tabs } = worker({ indexedDB });
  tabs.sendMessage.mockResolvedValue('running');
  await send(connect, sender);
  expect(await send({ kind: 'start', run, state: { ...defaults, column: '相同栏目' } }, sender)).toBe(true);
  for (let i = 0; i < 34; i++) {
    const mode = i % 2 === 0 ? 'paused' : 'running';
    const state = { ...defaults, column: '相同栏目', mode, reason: `暂停 ${i}` };
    expect(await send({ kind: 'checkpoint', run, state }, sender)).toBeTruthy();
  }
  const { rows } = await send({ kind: 'history' }, sender);
  expect(rows).toHaveLength(3);
  expect(rows.slice(1)).toEqual([row, row]);
  expect(rows[0].events).toHaveLength(32);
  expect(rows[0].events[0].reason).toBe('暂停 2');
  expect(await send({ kind: 'clear-history', scope, confirmed: true }, sender)).toBe(true);
  expect((await send({ kind: 'history' }, sender)).rows).toHaveLength(0);
  expect(await send({ kind: 'end', run, reason: '清空之后停止' }, sender)).toBe(true);
  const after = await send({ kind: 'history' }, sender);
  expect(after.rows[0].events).toEqual([
    expect.objectContaining({ status: '已停止', reason: '清空之后停止' }),
  ]);
});
