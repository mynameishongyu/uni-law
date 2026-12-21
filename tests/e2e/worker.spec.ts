import { expect } from '@playwright/test';
import type { Job } from '../../src/types/storage';
import { test } from './extension';
import { until } from './panel';

test('只终止扩展后台，关闭在途详情唤醒后台，同一任务只结算一次', async ({ extension }) => {
  const { page, panel, opened } = extension;
  await panel.press('开启自动化');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  const detail = await until('已打开详情页', () => opened[0]);
  await panel.press('暂停自动化');
  await panel.expectText('已暂停');

  const context = page.context();
  const activeWorker = () => context.serviceWorkers().find(w => w.url().startsWith('chrome-extension://'));
  const original = await until('发现扩展后台', activeWorker);
  async function snapshot() {
    const w = await until('扩展后台可用', activeWorker);
    return w.evaluate(async () => {
      const records = await chrome.storage.session.get(null);
      const keys = Object.keys(records);
      const job = records[keys.find(k => k.startsWith('job:'))!] as Job;
      return {
        run: job.run,
        confirmed: job.confirmed,
        missed: job.missed,
        pending: keys.filter(k => k.startsWith('child:')).length,
        marked: Reflect.has(globalThis, 'uniLawWorkerProbe'),
      };
    });
  }
  await original.evaluate(() => Reflect.set(globalThis, 'uniLawWorkerProbe', true));
  const before = await snapshot();
  expect(before).toMatchObject({
    run: expect.any(String),
    confirmed: 0,
    missed: 0,
    pending: 1,
    marked: true,
  });

  const cdp = await context.newCDPSession(page);
  try {
    const targets = async () => (await cdp.send('Target.getTargets')).targetInfos;
    const target = await until('找到原后台进程', async () =>
      (await targets()).find(t => t.type === 'service_worker' && t.url === original.url())
    );
    await cdp.send('Target.closeTarget', { targetId: target.targetId });
    await until('确认原后台已终止', async () => !(await targets()).some(t => t.targetId === target.targetId));
  } finally {
    await cdp.detach();
  }

  await detail.close();
  await expect.poll(snapshot).toEqual({ ...before, missed: 1, pending: 0, marked: false });
  await panel.press('继续任务');
  await panel.expectText('待核对');
  await panel.expectText('累计确认 0 篇 · 未确认 1 篇');
  expect(opened).toHaveLength(1);
});
