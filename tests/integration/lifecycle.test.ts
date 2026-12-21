import * as fc from 'fast-check';
import { expect, test } from 'vitest';
import { appBase, checkpoint, worker } from '../helpers/extension';

const event = fc.constantFrom(
  'a',
  'b',
  'c',
  'toggle',
  'activate',
  'close',
  'confirm',
  'wake',
  'reload',
  'restart',
  'clear'
);
const connect = { kind: 'connect', account: 'sample' };
const run = 'original';

test('任意组合的派发、接管、中断、旧文档回写和清空历史都保持任务归属及计数一致', async () => {
  await fc.assert(
    fc.asyncProperty(fc.array(event, { minLength: 6, maxLength: 20 }), async events => {
      let env = worker();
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
      expect(await env.send({ kind: 'start', run, state: checkpoint, goal: false }, list)).toBe(true);
      // 第一条必定有在途页。模型只根据输入事件更新，独立于后台返回的状态。
      const seen = new Set<string>();
      for (const [i, action] of ['a', ...events].entries()) {
        if (action === 'a' || action === 'b' || action === 'c') {
          const allowed = mode === 'running' && pending.size < 2 && !seen.has(action);
          const url = `${appBase + env.app.platform.DETAIL}index?articleId=${action}`;
          expect(await env.send({ kind: 'open', run, url, page: '1', title: action }, list)).toBe(allowed);
          if (allowed) {
            seen.add(action);
            pending.set(seen.size + 1, url);
          }
        } else if (action === 'toggle') {
          mode = mode === 'paused' ? 'running' : 'paused';
          expect(await env.send({ kind: 'checkpoint', run, state: { ...checkpoint, mode } }, list)).toBe(
            true
          );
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
                // 暂停时不执行关闭，用户自行关页。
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
    }),
    { numRuns: 36, seed: 20261221 }
  );
}, 15000);
