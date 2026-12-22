import { expect, test, vi } from 'vitest';
import { appBase, content, worker } from '../helpers/extension';
import { listSnapshot } from '../helpers/list';

test.each(['正常', '回执丢失', '预登记后中断'])('开页后核对同一任务的派发结果 · %s', async scenario => {
  const { url, app } = content();
  url.hash = '#/publicityPage/more/index?columnTwo=123';
  const env = worker();
  const sender = { id: 'test', frameId: 0, tab: { id: 11, windowId: 2 }, documentId: 'doc', url: url.href };
  const account = 'test-owner';
  app.runtime.account = () => account;
  const snapshot = listSnapshot([{ innerText: '模拟文章', isConnected: true }]);
  app.list.snapshot = () => snapshot;
  app.list.getTarget = async () => {
    // 平台可能在解析详情地址时就更新列表，起始状态应取自操作之前。
    if (scenario !== '预登记后中断') {
      snapshot.readFlags[0] = true;
      snapshot.count = 1;
    }
    return `${appBase + app.platform.DETAIL}index?articleId=9`;
  };
  const runner = app.createRunner({ render() {}, repaint() {} });
  env.tabs.sendMessage.mockImplementation(async (_id, msg) => runner.authorize(msg.run, msg.score));
  env.tabs.create.mockImplementation(async opts => ({ ...opts, id: 21 }));
  vi.stubGlobal('chrome', {
    runtime: {
      sendMessage: async (msg: import('@/protocol').Command) => {
        if (msg.kind === 'score') return { error: '积分暂不可用' };
        const result = await env.send(msg, sender);
        if (scenario !== '正常' && msg.kind === 'open' && result === true) {
          if (scenario === '预登记后中断') await env.session.remove('child:21');
          throw new Error('响应通道已断开');
        }
        return result;
      },
    },
  });
  await app.runtime.request('connect', { account });
  runner.control('idle', { target: '', kind: 'delta', multi: false, includeRead: true });
  const task = runner.state().task!;
  const drain = () => vi.waitFor(() => expect(!task.busy && !task.saving).toBe(true));
  runner.tick(snapshot);
  await drain();
  expect(task.goal?.unavailable).toBe(true);
  runner.tick(snapshot);
  await drain();
  if (scenario !== '正常') {
    expect(task.mode).toBe('paused');
    expect(task.seen.size).toBe(0);
    runner.control('paused');
    await drain();
  }
  runner.tick(snapshot);
  await drain();
  expect(task.mode).toBe('running');
  expect(task.seen).toEqual(new Set(['9']));
  expect(task.cursor).toBe(1);
  expect(task.stats.missed).toBe(scenario === '预登记后中断' ? 1 : 0);
  expect(task.stats.confirmed).toBe(0);
  expect(task.stats.outcomes).toEqual({ reads: 0, likes: 0, pendingReads: [] });
  if (scenario !== '预登记后中断')
    expect((await env.session.get('child:21'))['child:21']).toMatchObject({ unreadIndex: 0 });
  expect(env.tabs.create).toHaveBeenCalledTimes(1);
  const reply = await env.send({ kind: 'status', run: task.run, known: 1 }, sender);
  expect(reply.seen).toBeUndefined();
  expect(await env.send({ kind: 'status', run: task.run, known: 0 }, { ...sender, documentId: 'old' })).toBe(
    false
  );
});

test('开页超时有别于明确拒绝', async () => {
  const { app } = content();
  vi.useFakeTimers();
  vi.stubGlobal('chrome', { runtime: { sendMessage: () => new Promise(() => {}) } });
  const result = app.runtime.request('open', { run: '1', url: '', title: '' });
  await vi.advanceTimersByTimeAsync(8000);
  expect(await result).toBeNull();
});

test('扩展失效时立即结束消息等待并阻止新的派发', async () => {
  const { app, events } = content();
  const send = vi.fn(() => new Promise(() => {}));
  vi.spyOn(chrome.runtime, 'sendMessage').mockImplementation(send);
  const article = { run: '1', url: appBase, title: '测试' };
  const opening = app.runtime.request('open', article);
  const history = app.runtime.request('history');
  events.dispose!();
  await expect(opening).resolves.toBeNull();
  await expect(history).resolves.toBe(false);
  await expect(app.runtime.request('open', article)).resolves.toBeNull();
  expect(send).toHaveBeenCalledTimes(2);
});
