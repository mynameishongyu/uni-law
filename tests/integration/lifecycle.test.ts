import * as fc from 'fast-check';
import { expect, test, vi } from 'vitest';
import { appBase, checkpoint, worker } from '../helpers/extension';

const articles = ['a', 'b', 'c', 'd', 'e'];
const event = fc.constantFrom(
  ...articles,
  'toggle',
  'activate',
  'close',
  'confirm',
  'wake',
  'reload',
  'restart',
  'close-list',
  'stop',
  'clear'
);
const connect = { kind: 'connect', account: 'sample' };

test.each([
  { target: null, limit: 4 },
  { target: 10, limit: 1 },
])('目标 $target 时只在原窗口后台打开 $limit 篇，空出一个位置后才补开', async ({ target, limit }) => {
  const { app, tabs, send, listeners } = worker();
  const list = {
    id: 'test',
    frameId: 0,
    documentId: 'list',
    tab: { id: 1, windowId: 2 },
    url: `${appBase + app.platform.LIST}index?columnTwo=1`,
  };
  const run = 'capacity';
  const goal = { kind: 'delta', target, date: checkpoint.day, base: null, total: null };
  const state = { ...checkpoint, size: articles.length, goal };
  const open = (id: number) => {
    const url = `${appBase + app.platform.DETAIL}index?articleId=${id}`;
    return send({ kind: 'open', run, title: String(id), url }, list);
  };
  let tabId = 1;
  tabs.sendMessage.mockResolvedValue('running');
  tabs.create.mockImplementation(async opts => ({ ...opts, id: ++tabId }));
  await send(connect, list);
  expect(await send({ kind: 'start', run, state }, list)).toBe(true);
  for (let id = 1; id <= limit; id++) expect(await open(id)).toBe(true);
  expect(await open(limit + 1)).toBe(false);
  expect(tabs.create).toHaveBeenCalledTimes(limit);
  listeners.removed!(2);
  expect(await open(limit + 1)).toBe(true);
  expect(tabs.create).toHaveBeenCalledTimes(limit + 1);
  for (const [options] of tabs.create.mock.calls)
    expect(options).toMatchObject({ windowId: 2, active: false });
});

test('任意组合的派发、接管、中断、旧文档回写和清空历史都保持任务归属及计数一致', async () => {
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  await fc.assert(
    fc.asyncProperty(
      fc.boolean(),
      fc.array(event, { minLength: 6, maxLength: 20 }),
      async (failStart, events) => {
        let env = worker();
        let run = 'original';
        let list = {
          id: 'test',
          frameId: 0,
          documentId: 'initial',
          tab: { id: 1, windowId: 2 },
          url: `${appBase}#/publicityPage/more/index?columnTwo=1`,
        };
        let mode: 'paused' | 'running' = 'running';
        const created: string[] = [];
        const pending = new Map<number, string>();
        let confirmed = 0;
        function attachTabs() {
          env.tabs.sendMessage.mockImplementation(async (_id, msg) =>
            msg.kind === 'confirm-close' ? true : mode
          );
          env.tabs.create.mockImplementation(async opts => {
            created.push(env.app.platform.detailId(new URL(opts.url)));
            return { ...opts, id: created.length + 1 };
          });
          env.tabs.get.mockResolvedValue({ windowId: 2 });
        }
        attachTabs();
        await env.send(connect, list);
        if (failStart) {
          vi.spyOn(env.session, 'set').mockRejectedValueOnce(new Error('会话登记失败'));
          expect(await env.send({ kind: 'start', run, state: checkpoint }, list)).toBe(false);
          expect((await env.send(connect, list)).saved).toBeUndefined();
        }
        expect(await env.send({ kind: 'start', run, state: checkpoint }, list)).toBe(true);
        const seen = new Set<string>();
        for (const [i, action] of ['a', ...events].entries()) {
          if (articles.includes(action)) {
            const allowed = mode === 'running' && pending.size < 4 && !seen.has(action);
            const url = `${appBase + env.app.platform.DETAIL}index?articleId=${action}`;
            expect(await env.send({ kind: 'open', run, url, title: action }, list)).toBe(allowed);
            if (allowed) {
              seen.add(action);
              pending.set(seen.size + 1, url);
            }
          } else if (action === 'toggle') {
            mode = mode === 'paused' ? 'running' : 'paused';
            expect(await env.send({ kind: 'checkpoint', run, state: { ...checkpoint, mode } }, list)).toBe(
              true
            );
          } else if (action === 'stop') {
            const end = { run, reason: '主动停止' };
            expect(await env.send({ ...end, kind: 'prepare-end' }, list)).toBe(true);
            expect(await env.send({ ...end, kind: 'end' }, list)).toBe(true);
            const count = await env.db.history.count();
            expect(await env.send({ ...end, kind: 'end' }, list)).toBe(true);
            expect(await env.db.history.count()).toBe(count);
            expect((await env.send(connect, list)).saved).toBeUndefined();
            pending.clear();
            seen.clear();
            created.length = confirmed = 0;
            mode = 'running';
            run = `next-${i}`;
            expect(await env.send({ kind: 'start', run, state: checkpoint }, list)).toBe(true);
            expect(await env.send({ ...end, kind: 'end' }, list)).toBe(false);
          } else if (action === 'close-list') {
            vi.spyOn(env.db.progress, 'get').mockRejectedValueOnce(new Error('关页读取失败'));
            env.listeners.removed!(list.tab.id);
            pending.clear();
            list = { ...list, tab: { ...list.tab, id: 100 + i }, documentId: `new-${i}` };
            expect((await env.send(connect, list)).saved).toMatchObject({ run, mode });
          } else if (action === 'clear') {
            const { scope } = await env.send({ kind: 'history' }, list);
            expect(await env.send({ kind: 'clear-history', scope, confirmed: true }, list)).toBe(true);
            expect(await env.db.history.count()).toBe(0);
          } else if (action === 'wake' || action === 'restart' || action === 'reload') {
            if (action !== 'reload') {
              env.db.close();
              env = worker(env, action === 'wake' ? env.session : undefined);
              attachTabs();
            }
            if (action !== 'wake') {
              if (action === 'restart') pending.clear();
              const previous = list;
              list = { ...previous, documentId: `doc-${i}` };
              const { saved } = await env.send(connect, list);
              expect(saved).toMatchObject({ run, mode, seen: [...seen] });
              expect(
                await env.send({ kind: 'checkpoint', run, state: { ...checkpoint, page: '9' } }, previous)
              ).toBe(false);
              await env.send({ kind: 'end', run, reason: '旧文档已离开' }, previous);
            }
          } else {
            const first = pending.entries().next().value;
            if (first) {
              const [id, url] = first;
              if (action === 'confirm') {
                const detail = { ...list, tab: { ...list.tab, id }, documentId: `detail-${id}`, url };
                expect(await env.send({ kind: 'claim', account: connect.account }, detail)).toBe(true);
                if (mode === 'running') {
                  expect(await env.send({ kind: 'close', account: connect.account }, detail)).toBe(true);
                  confirmed++;
                } else {
                  expect(await env.send({ kind: 'close', account: connect.account }, detail)).toBe('paused');
                }
              } else if (action === 'activate') env.listeners.active!({ tabId: id });
              env.listeners.removed!(id);
              pending.delete(id);
            }
          }
          const stats = await env.send({ kind: 'status', run, known: seen.size }, list);
          const missed = seen.size - pending.size - confirmed;
          expect(stats).toMatchObject({ pending: pending.size, confirmed, missed });
          expect(created).toEqual([...seen]);
          const saved = await env.db.progress.toArray();
          expect(saved).toMatchObject([
            { state: { run, mode, page: '1', seen: [...seen], confirmed, missed } },
          ]);
        }
        env.db.close();
      }
    ),
    { numRuns: 36, seed: 20261221 }
  );
}, 15000);
