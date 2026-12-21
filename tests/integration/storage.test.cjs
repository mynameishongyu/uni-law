'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { appBase, worker } = require('../helpers/extension.cjs');

const sender = {
  id: 'test', frameId: 0, documentId: 'list', tab: { id: 1, windowId: 10 },
  url: appBase + '#/publicityPage/more/index?columnTwo=old',
};
const connect = { kind: 'connect', account: 'example' };
const run = 'one';
const history = { kind: 'history' };

async function legacyProfile() {
  const env = worker();
  const { fingerprint } = env.app.platform;
  const scope = 'account:' + await fingerprint(connect.account);
  const state = {
    schema: 1, run, mode: 'paused', page: '3', cursor: 2,
    route: await fingerprint(sender.url), signature: await fingerprint('list'),
    seen: ['42'], visited: ['column'], confirmed: 1, missed: 0,
  };
  const rows = ['最近', '较早'].map(reason => ({
    at: 123, page: '3', column: '模拟栏目', status: '已暂停', reason, confirmed: 1, missed: 0,
  }));
  await env.local.set({
    [`progress:${scope}:${run}`]: state,
    [`progress:${scope}:ended`]: null,
    [`history:${scope}`]: rows,
    unrelated: 'keep',
  });
  return { env, scope, rows };
}

test('旧版进度和历史一次性转入 Dexie，保留同一时间的记录顺序和其他存储键', async () => {
  const { env, scope, rows } = await legacyProfile();
  const task = await env.send(connect, sender);
  assert.equal(task.saved.mode, 'paused');
  assert.deepEqual(task.saved.seen, ['42']);
  assert.equal(task.saved.cursor, 2);
  assert.deepEqual(await env.send(history, sender), { scope, rows });
  assert.deepEqual(await env.local.get(null), { unrelated: 'keep' });
  assert.equal(await env.db.progress.count(), 1);
  const next = worker(env);
  assert.equal((await next.send(connect, sender)).saved.page, '3');
  assert.deepEqual(await next.send(history, sender), { scope, rows });
});

test('迁移事务失败时保留旧数据，下次启动可完整重试', async () => {
  const { env, rows } = await legacyProfile();
  const original = await env.local.get(null);
  env.db.history.hook('creating', () => { throw new Error('模拟历史写入失败'); });
  await assert.rejects(env.db.open(), /模拟历史写入失败/);
  assert.deepEqual(await env.local.get(null), original);
  const next = worker(env);
  assert.equal((await next.send(connect, sender)).saved.cursor, 2);
  assert.deepEqual((await next.send(history, sender)).rows, rows);
  assert.deepEqual(await next.local.get(null), { unrelated: 'keep' });
});

test('迁移提交后清理旧键失败，重启不会重新导入已停止的任务或已清空的历史', async t => {
  const { env, scope } = await legacyProfile();
  const cleanup = t.mock.method(env.local, 'remove', async () => { throw new Error('模拟旧存储不可用'); });
  const warnings = t.mock.method(console, 'warn', () => {});
  await env.send(connect, sender);
  assert.equal(cleanup.mock.callCount(), 1);
  assert.equal(warnings.mock.callCount(), 1);
  assert.ok((await env.local.get(null))[`progress:${scope}:${run}`]);
  assert.equal(await env.send({ kind: 'end', run }, sender), true);
  assert.equal(await env.send({ kind: 'clear-history', scope, confirmed: true }, sender), true);
  cleanup.mock.restore();
  const next = worker(env);
  assert.equal((await next.send(connect, sender)).saved, undefined);
  assert.deepEqual((await next.send(history, sender)).rows, []);
  assert.deepEqual(await next.local.get(null), { unrelated: 'keep' });
});

test('历史写入失败时回滚暂停进度，但主动停止后不能恢复原任务', async t => {
  const env = worker();
  env.tabs.sendMessage = async () => 'running';
  await env.send(connect, sender);
  const state = { mode: 'running', signature: 'list', page: '1', visited: [], cursor: 0 };
  assert.equal(await env.send({ kind: 'start', state, run }, sender), true);
  env.db.history.hook('creating', () => { throw new Error('模拟归档失败'); });
  t.mock.method(console, 'warn', () => {});
  assert.equal(await env.send({ kind: 'checkpoint', run, state: { ...state, mode: 'paused' } }, sender), false);
  const [task] = await env.db.progress.toArray();
  assert.equal(task.state.mode, 'running');
  assert.equal(await env.db.history.count(), 0);
  assert.equal(await env.send({ kind: 'end', run }, sender), false);
  assert.equal(await env.db.progress.count(), 0);
  assert.equal((await worker(env).send(connect, sender)).saved, undefined);
});
