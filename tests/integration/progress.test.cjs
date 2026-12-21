'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appBase: base, worker, content } = require('../helpers/extension.cjs');

const sender = {
  frameId: 0,
  id: 'test',
  tab: { id: 11, windowId: 2 },
  documentId: 'before',
  url: base + '#/publicityPage/more/index?columnTwo=123',
};
const reload = { ...sender, documentId: 'reload' };
const connect = { kind: 'connect', account: 'sample-user' };
const run = 'run1';
const state = {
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
const request = (kind, args) => ({ kind, run, ...args });
const open = request('open', {
  url: base + '#/publicity/operationsManagement/review/index?articleId=9',
  page: '35',
  title: '测试文章',
});

async function start(env, account = connect.account, initial = state) {
  const { send, tabs } = env;
  tabs.sendMessage = async () => 'running';
  tabs.create = async opts => ({ ...opts, id: 21 });
  assert.ok(await send({ ...connect, account }, sender));
  assert.equal(await send(request('start', { goal: !!initial.goal, state: initial }), sender), true);
}

test('回收后转交原任务和在途详情，拒绝旧文档写入，不重复派发', async () => {
  const env = worker();
  await start(env);
  const { send, listeners, local } = env;
  assert.equal(await send(open, sender), true);
  const data = await send({ ...connect, discarded: true }, reload);
  assert.equal(data.stats.pending, 1);
  assert.equal(data.saved.cursor, 1);
  assert.deepEqual([...data.saved.seen], ['9']);
  assert.equal(await send(request('checkpoint', { state }), sender), false);
  await send(request('end'), sender);
  listeners.active({ tabId: 21 });
  const stats = await send(request('status'), reload);
  assert.equal(stats.pending, 0);
  assert.equal(stats.missed, 1);
  assert.equal(await send(open, reload), false);
  assert.deepEqual(await local.get(null), {});
  const stored = JSON.stringify([await env.db.progress.toArray(), await env.db.history.toArray()]);
  for (const text of ['article-title', 'sample-user', 'https://', '测试文章', 'documentId'])
    assert(!stored.includes(text));
  const log = await send(request('history'), reload);
  assert.match(log.rows[0].reason, /回收/);
  assert.equal(log.rows[0].page, '35');
  assert.ok(log.rows[0].at > 0);
});

test('暂停跨浏览器会话保留，失联文章只记一次未确认，换账号和换列表均隔离', async () => {
  const env = worker();
  await start(env);
  await env.send(open, sender);
  const paused = { ...state, mode: 'paused', reason: '手动暂停' };
  await env.send(request('checkpoint', { state: paused }), sender);
  const { send } = worker(env);
  assert.equal((await send({ ...connect, account: 'other' }, reload)).saved, undefined);
  assert.equal((await send(request('history'), reload)).rows.length, 0);
  assert.equal((await send(connect, { ...reload, url: sender.url + '&filter=changed' })).saved, undefined);
  const data = await send(connect, reload);
  assert.equal(data.saved.mode, 'paused');
  assert.equal(data.saved.includeRead, false);
  assert.equal(data.stats.missed, 1);
  assert.equal(data.stats.pending, 0);
  assert.equal((await worker(env).send(connect, reload)).stats.missed, 1);
});

test('清空必须确认且限定账号，保留进度，停止后只有历史不会再次恢复', async () => {
  const env = worker();
  await start(env);
  const { send } = env;
  await send(connect, reload);
  const history = () => send(request('history'), reload);
  const { scope } = await history();
  assert.equal(await send(request('clear-history', { scope }), reload), false);
  assert.equal(await send(request('clear-history', { scope: 'other', confirmed: true }), reload), false);
  assert.equal(await send(request('clear-history', { scope, confirmed: true }), sender), false);
  assert.equal((await history()).rows.length, 1);
  assert.equal(await send(request('clear-history', { scope, confirmed: true }), reload), true);
  assert.equal((await history()).rows.length, 0);
  assert.ok(await send(request('status'), reload));
  assert.equal((await send(connect, sender)).saved.cursor, 1);
  assert.equal(await send(request('end', { reason: '手动停止' }), sender), true);
  assert.equal((await send(connect, reload)).saved, undefined);
  assert.equal((await history()).rows[0].reason, '手动停止');
  assert.equal((await worker(env).send(connect, reload)).saved, undefined);
});

test('其他标签不能接管运行中任务；未识别账号的进度不共享或写入本地磁盘', async () => {
  const env = worker();
  await start(env);
  const second = { ...reload, tab: { id: 22, windowId: 4 } };
  const result = await env.send(connect, second);
  assert.match(result.blocked, /其他标签/);
  assert.equal(result.saved, undefined);
  const anonymous = worker();
  await start(anonymous, '');
  const msg = { ...connect, account: '' };
  assert.equal((await anonymous.send(msg, second)).saved, undefined);
  assert.equal((await anonymous.send(msg, reload)).saved.cursor, 1);
  assert.equal((await anonymous.send(request('history'), reload)).rows.length, 1);
  const restarted = worker(anonymous);
  assert.equal((await restarted.send(msg, reload)).saved, undefined);
  assert.deepEqual((await restarted.send(request('history'), reload)).rows, []);
  assert.deepEqual(await anonymous.local.get(null), {});
  assert.deepEqual(await anonymous.indexedDB.databases(), []);
});

test('切换栏目只更新原任务，重启后只能通过新的列表地址找回进度', async () => {
  const env = worker();
  await start(env);
  const moved = { ...sender, url: sender.url + '&column=next' };
  const checkpoint = { ...state, page: '1', mode: 'paused', column: '新栏目' };
  assert.equal(await env.send(request('checkpoint', { state: checkpoint }), moved), true);
  assert.equal(await env.db.progress.count(), 1);
  const next = worker(env);
  assert.equal((await next.send(connect, sender)).saved, undefined);
  assert.equal((await next.send(connect, moved)).saved.column, '新栏目');
});

test('暂停后清空历史再刷新，不新增中断记录，账号加载迟到也保留进度', async () => {
  const env = worker();
  await start(env);
  const { send } = env;
  await send(request('checkpoint', { state: { ...state, mode: 'paused', reason: '手动暂停' } }), sender);
  const { scope, rows } = await send(request('history'), sender);
  assert.equal(rows.length, 1);
  assert.equal(await send(request('clear-history', { scope, confirmed: true }), sender), true);
  const waiting = await send({ ...connect, account: '' }, reload);
  assert.match(waiting.blocked, /账号/);
  assert.equal(waiting.saved, undefined);
  const data = await send(connect, reload);
  assert.equal(data.saved.mode, 'paused');
  assert.equal((await send(request('history'), reload)).rows.length, 0);
});

test('浏览器拒绝创建标签后可以重试，已打开后被接管的文章不会重试', async () => {
  const env = worker();
  await start(env);
  const { send, tabs } = env;
  tabs.create = async () => {
    throw new Error('rejected');
  };
  assert.equal(await send(open, sender), false);
  tabs.create = async opts => ({ ...opts, id: 74, active: true });
  assert.equal(await send(open, sender), true);
  assert.equal((await send(request('status'), sender)).missed, 1);
  assert.equal(await send(open, sender), false);
  assert.equal((await send(connect, reload)).stats.missed, 1);
});

test('翻页指令已发出但尚未确认时回收，重载到原页后只补翻一次', async () => {
  const { app } = content();
  const env = worker();
  await start(env, connect.account, { ...state, day: app.goals.today(), cursor: 2, flippingTo: '36' });
  const data = await env.send({ ...connect, discarded: true }, reload);
  const t = app.recovery.restore(data, connect.account);
  const nav = app.createNavigation({});
  const clicks = [];
  app.list.gotoPage = (_, page) => {
    clicks.push(page);
    return true;
  };
  const old = { ...state, bar: {}, valid: true, list: [1, 2] };
  const locate = async s => {
    await app.recovery.locate(t, s, nav, () => true, assert.fail);
    if (t.restoring) t.restoring.stable = Date.now() - 700;
  };
  for (let i = 0; i < 4; ++i) await locate(old);
  assert.deepEqual(clicks, ['36']);
  assert.ok(t.restoring);
  const next = { ...old, page: '36', signature: 'new articles' };
  await locate(next);
  await locate(next);
  assert.equal(t.restoring, null);
  assert.equal(t.page, '36');
  assert.equal(t.cursor, 0);
});

test('历史保留最近 100 条，按账号清空后另一个账号仍可查看原记录', async () => {
  const env = worker();
  const { send } = env;
  await start(env);
  await send(request('end', { reason: '甲的任务' }), sender);
  for (let i = 0; i < 101; i++) {
    await start(env, 'second');
    await send(request('end', { reason: '乙的任务 ' + i }), sender);
  }
  const { rows, scope } = await send(request('history'), sender);
  assert.equal(rows.length, 100);
  assert.equal(rows[0].reason, '乙的任务 100');
  assert.equal(rows.at(-1).reason, '乙的任务 1');
  assert.equal(await send(request('clear-history', { scope, confirmed: true }), sender), true);
  await send(connect, reload);
  const first = await send(request('history'), reload);
  assert.equal(first.rows.length, 1);
  assert.equal(first.rows[0].reason, '甲的任务');
});

test('回收时间取自后台事件，恢复后仍可见原时间和页码', async () => {
  const env = worker();
  await start(env);
  const { send, listeners, db } = env;
  listeners.updated(sender.tab.id, { discarded: true });
  await send(request('status'), sender);
  const [{ state: row }] = await db.progress.toArray();
  assert.ok(row.interruptedAt > 0);
  const data = await send({ ...connect, discarded: true }, reload);
  assert.equal(data.saved.interruptedAt, undefined);
  const latest = (await send(request('history'), reload)).rows[0];
  assert.equal(latest.at, row.interruptedAt);
  assert.equal(latest.page, state.page);
  assert.match(latest.reason, /浏览器回收/);
});

test('同一窗口的积分页被回收时仅重载一次，重新核验原区间', async () => {
  const env = worker(),
    { send, tabs, app } = env;
  await start(env, 'sample-user', { ...state, goal: { base: 90, target: 25 } });
  const points = { ...sender, tab: { id: 31, windowId: 2 }, url: base + app.platform.POINTS };
  await send({ kind: 'points-ready' }, points);
  let discarded = true,
    reloads = 0;
  tabs.get = async () => ({ windowId: 2, discarded });
  tabs.reload = async id => {
    assert.equal(id, 31);
    reloads++;
  };
  tabs.create = async () => assert.fail('不应另开积分页');
  const score = request('score', { tabId: 31, range: { start: '2026-12-01', end: '2026-12-21' } });
  const first = await send(score, sender);
  assert.equal(first.reloading, true);
  assert.equal((await send({ ...score, ...first }, sender)).waiting, true);
  assert.equal(reloads, 1);
  discarded = false;
  await send({ kind: 'points-ready' }, { ...points, documentId: 'points2' });
  tabs.sendMessage = async (id, msg, opts) => {
    if (id !== 31) return 'running';
    assert.equal(opts.documentId, 'points2');
    assert.equal(msg.range.start, score.range.start);
    return { total: 120, range: msg.range, date: msg.range.end };
  };
  assert.equal((await send({ ...score, ...first }, sender)).total, 120);
});

test('恢复后校验账号、页面内容和积分基线，跨日期保持暂停', async () => {
  const { app } = content();
  const day = app.goals.today();
  const range = { start: day, end: day };
  const goal = { date: day, range, kind: 'delta', target: 25, total: 100, base: 90 };
  const env = worker();
  await start(env, 'sample-user', { ...state, day, goal });
  const data = await env.send(connect, reload);
  const t = app.recovery.restore(data, 'sample-user');
  const s = { ...state, valid: true, bar: {}, list: [1, 2] };
  const nav = app.createNavigation({});
  t.restoring = { since: Date.now() - 25000 };
  const attempt = async snapshot => {
    await app.recovery.locate(
      t,
      snapshot,
      nav,
      () => true,
      () => {}
    );
    if (t.restoring) t.restoring.stable = Date.now() - 700;
    await app.recovery.locate(
      t,
      snapshot,
      nav,
      () => true,
      () => {}
    );
  };
  await attempt({ ...s, signature: 'a different page' });
  assert.ok(t.restoring);
  await attempt(s);
  assert.equal(t.restoring, null);
  assert.equal(t.cursor, 1);
  assert.equal(t.goal.check, 'resume');
  assert.equal(t.goal.base, 90);
  assert.equal(app.goals.updateGoal(t.goal, { date: day, range, total: 120 }), '');
  assert.equal(app.goals.progress(t.goal), 30);
  assert.equal(app.goals.remaining(t.goal), 0);
  data.saved.day = '2020-01-01';
  assert.equal(app.recovery.restore(data, 'sample-user').mode, 'paused');
});

test('后台休眠后重新加载脚本，原详情页仍能认领并且只结算一次', async () => {
  const env = worker();
  await start(env);
  assert.equal(await env.send(open, sender), true);
  // 同一浏览器会话保留 IndexedDB 和会话存储，丢弃 worker 的全部内存和监听器。
  const { send, tabs, listeners } = worker(env, env.session);
  const detail = { ...sender, tab: { id: 21, windowId: 2 }, documentId: 'detail', url: open.url };
  const closed = [];
  tabs.get = async () => ({ ...detail.tab, url: open.url, active: false });
  tabs.sendMessage = async (id, msg) => id === sender.tab.id ? 'running' : msg.kind === 'confirm-close';
  tabs.remove = async id => { closed.push(id); };

  assert.equal((await send(request('status'), sender)).pending, 1);
  assert.equal(await send({ kind: 'claim' }, detail), true);
  assert.equal(await send({ kind: 'check' }, detail), 'running');
  assert.equal(await send({ kind: 'close' }, detail), true);
  listeners.removed(21);
  const stats = await send(request('status'), sender);
  assert.deepEqual(closed, [21]);
  assert.equal(stats.pending, 0);
  assert.equal(stats.confirmed, 1);
  assert.equal(stats.missed, 0);
  assert.equal((await worker(env).send(connect, reload)).stats.confirmed, 1);
});
