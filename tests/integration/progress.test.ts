import { expect, test, vi } from 'vitest';
import { appBase as base, content, checkpoint as defaults, worker } from '../helpers/extension';
import { listSnapshot } from '../helpers/list';

function listFacts() {
  return {
    ...listSnapshot([1, 2]),
    page: state.page,
    signature: state.signature,
    column: state.column,
    selected: state.selected,
  };
}

const sender = {
  frameId: 0,
  id: 'test',
  tab: { id: 11, windowId: 2 },
  documentId: 'before',
  url: `${base}#/publicityPage/more/index?columnTwo=123`,
};
const reload = { ...sender, documentId: 'reload' };
const connect = { kind: 'connect', account: 'sample-user' };
const run = 'run1';
const state = {
  ...defaults,
  page: '35',
  paged: true,
  cursor: 1,
  size: 2,
  mode: 'running',
  signature: 'article-title',
  selected: 'column',
  column: '测试栏目',
  multi: true,
  visited: ['column'],
  includeRead: false,
  place: { key: 'column', label: '动态', section: '测试栏目' },
};
const request = <T extends object = Record<string, never>>(kind: string, args?: T) =>
  ({ kind, run, ...args }) as { kind: string; run: string } & T;
const open = request('open', {
  url: `${base}#/publicity/operationsManagement/review/index?articleId=9`,
  page: '35',
  title: '测试文章',
});

async function start(
  env: ReturnType<typeof worker>,
  account = connect.account,
  initial: typeof state = state
) {
  const { send, tabs } = env;
  tabs.sendMessage.mockResolvedValue('running');
  tabs.create.mockImplementation(async opts => ({ ...opts, id: 21 }));
  expect(await send({ ...connect, account }, sender)).toBeTruthy();
  expect(await send(request('start', { state: initial }), sender)).toBe(true);
}

test('回收后转交原任务和在途详情，拒绝旧文档写入，不重复派发', async () => {
  const env = worker();
  await start(env);
  const { send, listeners } = env;
  expect(await send(open, sender)).toBe(true);
  const data = await send({ ...connect, discarded: true }, reload);
  expect(data.stats.pending).toBe(1);
  expect(data.saved.cursor).toBe(1);
  expect([...data.saved.seen]).toStrictEqual(['9']);
  expect(await send(request('checkpoint', { state }), sender)).toBe(false);
  await send(request('end'), sender);
  listeners.active!({ tabId: 21 });
  const stats = await send(request('status'), reload);
  expect(stats.pending).toBe(0);
  expect(stats.missed).toBe(1);
  expect(await send(open, reload)).toBe(false);
  const stored = JSON.stringify([await env.db.progress.toArray(), await env.db.history.toArray()]);
  for (const text of ['article-title', 'sample-user', 'https://', '测试文章', 'documentId'])
    expect(stored).not.toContain(text);
  const log = await send(request('history'), reload);
  expect(log.rows[0].reason).toMatch(/回收/);
  expect(log.rows[0].page).toBe('35');
  expect(log.rows[0].at).toBeGreaterThan(0);
});

test('暂停跨浏览器会话保留，失联文章只记一次未确认，换账号和换列表均隔离', async () => {
  const env = worker();
  await start(env);
  await env.send(open, sender);
  const paused = { ...state, mode: 'paused', reason: '手动暂停' };
  await env.send(request('checkpoint', { state: paused }), sender);
  const { send } = worker(env);
  expect((await send({ ...connect, account: 'other' }, reload)).saved).toBeUndefined();
  expect((await send(request('history'), reload)).rows).toHaveLength(0);
  expect((await send(connect, { ...reload, url: `${sender.url}&filter=changed` })).saved).toBeUndefined();
  const data = await send(connect, reload);
  expect(data.saved.mode).toBe('paused');
  expect(data.saved.includeRead).toBe(false);
  expect(data.stats.missed).toBe(1);
  expect(data.stats.pending).toBe(0);
  expect((await worker(env).send(connect, reload)).stats.missed).toBe(1);
});

test('清空必须确认且限定账号，保留进度，停止后只有历史不会再次恢复', async () => {
  const env = worker();
  await start(env);
  const { send } = env;
  await send(connect, reload);
  const history = () => send(request('history'), reload);
  const { scope } = await history();
  expect(await send(request('clear-history', { scope }), reload)).toBe(false);
  expect(await send(request('clear-history', { scope: 'other', confirmed: true }), reload)).toBe(false);
  expect(await send(request('clear-history', { scope, confirmed: true }), sender)).toBe(false);
  expect((await history()).rows).toHaveLength(1);
  expect(await send(request('clear-history', { scope, confirmed: true }), reload)).toBe(true);
  expect((await history()).rows).toHaveLength(0);
  expect(await send(request('status'), reload)).toBeTruthy();
  expect((await send(connect, sender)).saved.cursor).toBe(1);
  expect(await send(request('end', { reason: '手动停止' }), sender)).toBe(true);
  expect((await send(connect, reload)).saved).toBeUndefined();
  expect((await history()).rows[0].reason).toBe('手动停止');
  expect((await worker(env).send(connect, reload)).saved).toBeUndefined();
});

test('其他标签不能接管运行中任务；未识别账号的进度不共享或写入本地磁盘', async () => {
  const env = worker();
  await start(env);
  const second = { ...reload, tab: { id: 22, windowId: 4 } };
  const result = await env.send(connect, second);
  expect(result.blocked).toMatch(/其他标签/);
  expect(result.saved).toBeUndefined();
  const anonymous = worker();
  await start(anonymous, '');
  const msg = { ...connect, account: '' };
  expect((await anonymous.send(msg, second)).saved).toBeUndefined();
  expect((await anonymous.send(msg, reload)).saved.cursor).toBe(1);
  expect((await anonymous.send(request('history'), reload)).rows).toHaveLength(1);
  const restarted = worker(anonymous);
  expect((await restarted.send(msg, reload)).saved).toBeUndefined();
  expect((await restarted.send(request('history'), reload)).rows).toStrictEqual([]);
  expect(await anonymous.indexedDB.databases()).toStrictEqual([]);
});

test('切换栏目只更新原任务，重启后只能通过新的列表地址找回进度', async () => {
  const env = worker();
  await start(env);
  const moved = { ...sender, url: `${sender.url}&column=next` };
  const checkpoint = { ...state, page: '1', mode: 'paused', column: '新栏目' };
  expect(await env.send(request('checkpoint', { state: checkpoint }), moved)).toBe(true);
  expect(await env.db.progress.count()).toBe(1);
  const next = worker(env);
  expect((await next.send(connect, sender)).saved).toBeUndefined();
  expect((await next.send(connect, moved)).saved.column).toBe('新栏目');
});

test('暂停后清空历史再刷新，不新增中断记录，账号加载迟到也保留进度', async () => {
  const env = worker();
  await start(env);
  const { send } = env;
  await send(request('checkpoint', { state: { ...state, mode: 'paused', reason: '手动暂停' } }), sender);
  const { scope, rows } = await send(request('history'), sender);
  expect(rows).toHaveLength(1);
  expect(await send(request('clear-history', { scope, confirmed: true }), sender)).toBe(true);
  const waiting = await send({ ...connect, account: '' }, reload);
  expect(waiting.blocked).toMatch(/账号/);
  expect(waiting.saved).toBeUndefined();
  const data = await send(connect, reload);
  expect(data.saved.mode).toBe('paused');
  expect((await send(request('history'), reload)).rows).toHaveLength(0);
});

test('浏览器拒绝创建标签后可以重试，已打开后被接管的文章不会重试', async () => {
  const env = worker();
  await start(env);
  const { send, tabs } = env;
  tabs.create.mockImplementation(async () => {
    throw new Error('rejected');
  });
  expect(await send(open, sender)).toBe(false);
  tabs.create.mockImplementation(async opts => ({ ...opts, id: 74, active: true }));
  expect(await send(open, sender)).toBe(true);
  expect((await send(request('status'), sender)).missed).toBe(1);
  expect(await send(open, sender)).toBe(false);
  expect((await send(connect, reload)).stats.missed).toBe(1);
});

test('翻页指令已发出但尚未确认时回收，重载到原页后只补翻一次', async () => {
  const { app } = content();
  const env = worker();
  await start(env, connect.account, {
    ...state,
    day: app.goals.today(Date.now()),
    cursor: 2,
    destination: '36',
  });
  const data = await env.send({ ...connect, discarded: true }, reload);
  const t = app.recovery.restore(data, connect.account);
  const nav = app.createNavigation({});
  const clicks: string[] = [];
  app.list.gotoPage = (_, page) => {
    clicks.push(page);
    return true;
  };
  const old = { ...state, ...listFacts(), bar: {} as HTMLElement };
  const locate = async (s: typeof old) => {
    await app.recovery.locate(t, s, nav, () => true, expect.fail);
    if (t.position.kind === 'locate') t.position.stable = Date.now() - 700;
  };
  for (let i = 0; i < 4; ++i) await locate(old);
  expect(clicks).toStrictEqual(['36']);
  expect(t.position.kind).toBe('locate');
  const next = { ...old, page: '36', signature: 'new articles' };
  await locate(next);
  await locate(next);
  expect(t.position.kind).toBe('ready');
  expect(t.page).toBe('36');
  expect(t.cursor).toBe(0);
});

test('切栏途中刷新，确认目标栏目后从第一页开始并清除恢复目标', async () => {
  const { app } = content();
  const env = worker();
  const column = { section: '新分组', label: '动态', key: 'new' };
  await start(env, connect.account, { ...state, day: app.goals.today(Date.now()), destination: column });
  const task = app.recovery.restore(await env.send(connect, reload), connect.account);
  const nav = app.createNavigation({});
  const page = {
    ...listSnapshot([{}]),
    bar: {} as HTMLElement,
    selected: column.key,
    column: column.section,
  };
  const locate = () => app.recovery.locate(task, page, nav, () => true, expect.fail);
  app.list.matchesBreadcrumb = () => false;
  await locate();
  expect(task.position.kind).toBe('locate');
  expect(app.recovery.pack(task).destination).toEqual(column);
  expect(task.cursor).toBe(state.cursor);
  app.list.matchesBreadcrumb = () => true;
  await locate();
  if (task.position.kind === 'locate') task.position.stable = Date.now() - 700;
  await locate();
  expect(task).toMatchObject({ place: column, page: '1', cursor: 0, position: { kind: 'ready' } });
  expect(task.visited.has(column.key)).toBe(true);
  expect(app.recovery.pack(task).destination).toBeUndefined();
});

test('历史保留最近 100 条，按账号清空后另一个账号仍可查看原记录', async () => {
  const env = worker();
  const { send } = env;
  await start(env);
  // 时间戳相同也按写入顺序倒排。
  vi.spyOn(Date, 'now').mockReturnValue(1);
  await send(request('end', { reason: '甲的任务' }), sender);
  for (let i = 0; i < 101; i++) {
    await start(env, 'second');
    await send(request('end', { reason: `乙的任务 ${i}` }), sender);
  }
  const { rows, scope } = await send(request('history'), sender);
  expect(rows).toHaveLength(100);
  expect(rows[0].reason).toBe('乙的任务 100');
  expect(rows.at(-1).reason).toBe('乙的任务 1');
  expect(await send(request('clear-history', { scope, confirmed: true }), sender)).toBe(true);
  await send(connect, reload);
  const first = await send(request('history'), reload);
  expect(first.rows).toHaveLength(1);
  expect(first.rows[0].reason).toBe('甲的任务');
});

test('回收时间取自后台事件，恢复后仍可见原时间和页码', async () => {
  const env = worker();
  await start(env);
  const { send, listeners, db } = env;
  listeners.updated!(sender.tab.id, { discarded: true });
  await send(request('status'), sender);
  const row = (await db.progress.toArray())[0]!.state;
  expect(row.interruptedAt).toBeGreaterThan(0);
  const data = await send({ ...connect, discarded: true }, reload);
  expect(data.saved.interruptedAt).toBeUndefined();
  const latest = (await send(request('history'), reload)).rows[0];
  expect(latest.at).toBe(row.interruptedAt);
  expect(latest.page).toBe(state.page);
  expect(latest.reason).toMatch(/浏览器回收/);
});

test('同一窗口的积分页被回收时仅重载一次，重新核验原区间', async () => {
  const env = worker(),
    { send, tabs, app } = env;
  await start(env, 'sample-user', {
    ...state,
    goal: {
      kind: 'delta',
      date: state.day,
      base: 90,
      total: 90,
      target: 25,
      range: { start: state.day, end: state.day },
    },
  });
  const points = { ...sender, tab: { id: 31, windowId: 2 }, url: base + app.platform.POINTS };
  await send({ kind: 'points-ready' }, points);
  let discarded = true,
    reloads = 0;
  tabs.get.mockImplementation(async () => ({ windowId: 2, discarded }));
  tabs.reload.mockImplementation(async id => {
    expect(id).toBe(31);
    reloads++;
  });
  tabs.create.mockImplementation(async () => expect.fail('不应另开积分页'));
  const score = request('score', { tabId: 31, range: { start: '2026-12-01', end: '2026-12-21' } });
  const first = await send(score, sender);
  expect(first.reloading).toBe(true);
  expect((await send({ ...score, ...first }, sender)).waiting).toBe(true);
  expect(reloads).toBe(1);
  discarded = false;
  await send({ kind: 'points-ready' }, { ...points, documentId: 'points2' });
  tabs.sendMessage.mockImplementation(async (id, msg, opts) => {
    if (id !== 31) return 'running';
    expect(opts.documentId).toBe('points2');
    expect(msg.range.start).toBe(score.range.start);
    return { total: 120, range: msg.range, date: msg.range.end };
  });
  expect((await send({ ...score, ...first }, sender)).total).toBe(120);
});

test('恢复后校验账号、页面内容和积分基线，跨日期保持暂停', async () => {
  const { app } = content();
  const day = app.goals.today(Date.now());
  const range = { start: day, end: day };
  const goal = { date: day, range, kind: 'delta' as const, target: 25, total: 100, base: 90 };
  const env = worker();
  await start(env, 'sample-user', { ...state, day, goal });
  const data = await env.send(connect, reload);
  const t = app.recovery.restore(data, 'sample-user');
  const s = { ...state, ...listFacts(), bar: {} as HTMLElement };
  const nav = app.createNavigation({});
  t.position = { kind: 'locate', since: Date.now() - 25000 };
  const attempt = async (snapshot: typeof s) => {
    await app.recovery.locate(
      t,
      snapshot,
      nav,
      () => true,
      () => {}
    );
    if (t.position.kind === 'locate') t.position.stable = Date.now() - 700;
    await app.recovery.locate(
      t,
      snapshot,
      nav,
      () => true,
      () => {}
    );
  };
  await attempt({ ...s, signature: 'a different page' });
  expect(t.position.kind).toBe('locate');
  await attempt(s);
  expect(t.position.kind).toBe('ready');
  expect(t.cursor).toBe(1);
  expect(t.goal!.check).toBe('resume');
  expect(t.goal!.base).toBe(90);
  expect(app.goals.updateGoal(t.goal!, { date: day, range, total: 120 }, Date.now())).toBe('');
  expect(app.goals.progress(t.goal!)).toBe(30);
  expect(app.goals.remaining(t.goal!)).toBe(0);
  data.saved.day = '2020-01-01';
  expect(app.recovery.restore(data, 'sample-user').mode).toBe('paused');
});

test('后台休眠后重新加载脚本，原详情页仍能认领并且只结算一次', async () => {
  const env = worker();
  await start(env);
  expect(await env.send(open, sender)).toBe(true);
  // 同一浏览器会话保留 IndexedDB 和会话存储，丢弃 worker 的全部内存和监听器。
  const { send, tabs, listeners } = worker(env, env.session);
  const detail = { ...sender, tab: { id: 21, windowId: 2 }, documentId: 'detail', url: open.url };
  const closed: number[] = [];
  tabs.get.mockImplementation(async () => ({ ...detail.tab, url: open.url, active: false }));
  tabs.sendMessage.mockImplementation(async (id, msg) =>
    id === sender.tab.id ? 'running' : msg.kind === 'confirm-close'
  );
  tabs.remove.mockImplementation(async id => {
    closed.push(id);
  });

  expect((await send(request('status'), sender)).pending).toBe(1);
  const account = connect.account;
  expect(await send({ kind: 'claim', account }, detail)).toBe(true);
  expect(await send({ kind: 'check', account }, detail)).toBe('running');
  expect(await send({ kind: 'close', account }, detail)).toBe(true);
  listeners.removed!(21);
  const stats = await send(request('status'), sender);
  expect(closed).toStrictEqual([21]);
  expect(stats.pending).toBe(0);
  expect(stats.confirmed).toBe(1);
  expect(stats.missed).toBe(0);
  expect((await worker(env).send(connect, reload)).stats.confirmed).toBe(1);
});
