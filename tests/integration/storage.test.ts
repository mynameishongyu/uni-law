import { expect, test, vi } from 'vitest';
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
  expect(await env.send({ kind: 'end', run }, sender)).toBe(false);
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
  };
  const env = await start(state);
  const before = await env.db.progress.toArray();
  expect(before[0]?.state.seen).toEqual([]);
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

test.each([{ cursor: -1 }, { size: undefined }, { seen: ['42', '42'] }, { missed: 1 }])(
  '进度损坏时阻止恢复并保留原记录 %j',
  async patch => {
    const env = await start();
    const [previous] = await env.db.progress.toArray();
    Object.assign(previous!.state, patch);
    await env.db.progress.put(previous!);
    const result = await worker(env).send(connect, sender);
    expect(result.blocked).toContain('格式异常');
    expect(await env.db.progress.toArray()).toEqual([previous]);
  }
);
