import { expect, test, vi } from 'vitest';
import { appBase, worker } from '../helpers/extension';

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
  expect(task.saved.mode).toBe('paused');
  expect(task.saved.seen).toStrictEqual(['42']);
  expect(task.saved.cursor).toBe(2);
  expect(await env.send(history, sender)).toStrictEqual({ scope, rows });
  expect(await env.local.get(null)).toStrictEqual({ unrelated: 'keep' });
  expect(await env.db.progress.count()).toBe(1);
  const next = worker(env);
  expect((await next.send(connect, sender)).saved.page).toBe('3');
  expect(await next.send(history, sender)).toStrictEqual({ scope, rows });
});

test('迁移事务失败时保留旧数据，下次启动可完整重试', async () => {
  const { env, rows } = await legacyProfile();
  const original = await env.local.get(null);
  env.db.history.hook('creating', () => { throw new Error('模拟历史写入失败'); });
  await expect(env.db.open()).rejects.toThrow(/模拟历史写入失败/);
  expect(await env.local.get(null)).toStrictEqual(original);
  const next = worker(env);
  expect((await next.send(connect, sender)).saved.cursor).toBe(2);
  expect((await next.send(history, sender)).rows).toStrictEqual(rows);
  expect(await next.local.get(null)).toStrictEqual({ unrelated: 'keep' });
});

test('迁移提交后清理旧键失败，重启不会重新导入已停止的任务或已清空的历史', async () => {
  const { env, scope } = await legacyProfile();
  const cleanup = vi.spyOn(env.local, 'remove').mockImplementation(async () => { throw new Error('模拟旧存储不可用'); });
  const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {});
  await env.send(connect, sender);
  expect(cleanup).toHaveBeenCalledOnce();
  expect(warnings).toHaveBeenCalledOnce();
  expect((await env.local.get(null))[`progress:${scope}:${run}`]).toBeTruthy();
  expect(await env.send({ kind: 'end', run }, sender)).toBe(true);
  expect(await env.send({ kind: 'clear-history', scope, confirmed: true }, sender)).toBe(true);
  cleanup.mockRestore();
  const next = worker(env);
  expect((await next.send(connect, sender)).saved).toBeUndefined();
  expect((await next.send(history, sender)).rows).toStrictEqual([]);
  expect(await next.local.get(null)).toStrictEqual({ unrelated: 'keep' });
});

test('历史写入失败时仍保存暂停进度，主动停止后不能恢复原任务', async () => {
  const env = worker();
  env.tabs.sendMessage.mockResolvedValue('running');
  await env.send(connect, sender);
  const state = { mode: 'running', signature: 'list', page: '1', visited: [], cursor: 0 };
  expect(await env.send({ kind: 'start', state, run }, sender)).toBe(true);
  env.db.history.hook('creating', () => { throw new Error('模拟归档失败'); });
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  expect(await env.send({ kind: 'checkpoint', run, state: { ...state, mode: 'paused' } }, sender))
    .toEqual({ historyFailed: true });
  const [task] = await env.db.progress.toArray();
  expect(task.state.mode).toBe('paused');
  expect(await env.db.history.count()).toBe(0);
  expect(await env.send({ kind: 'end', run }, sender)).toBe(false);
  expect(await env.db.progress.count()).toBe(0);
  expect((await worker(env).send(connect, sender)).saved).toBeUndefined();
});
