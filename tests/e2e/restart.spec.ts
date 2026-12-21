import { expect } from '@playwright/test';
import { test } from './extension';
import { until } from './panel';

test('浏览器重启后保留暂停进度，定位原页，未收到回执的文章不重复打开', async ({ extension }) => {
  const { page, panel, opened } = extension;
  await page.getByText('2', { exact: true }).click();
  await panel.press('开启自动化');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  await until('打开详情页', () => opened.length === 1);
  await panel.press('暂停自动化');
  await panel.expectText('已暂停');
  // 直接从扩展的 IndexedDB 读取已提交的进度，避免只验证面板内存。
  const worker = await until('扩展后台已启动', () =>
    page
      .context()
      .serviceWorkers()
      .find(w => w.url().startsWith('chrome-extension://'))
  );
  await until('Dexie 保存第 2 页进度和暂停历史', () =>
    worker.evaluate(async () => {
      function read<T>(request: IDBRequest<T>): Promise<T> {
        return new Promise((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      }
      const db = await read(indexedDB.open('UniLaw'));
      try {
        const tx = db.transaction(['progress', 'history']);
        const [tasks, history] = await Promise.all([
          read(tx.objectStore('progress').getAll()),
          read(tx.objectStore('history').getAll()),
        ]);
        const state = tasks[0]?.state;
        return (
          state?.mode === 'paused' &&
          state.page === '2' &&
          state.cursor === 1 &&
          state.seen[0] === 'post-2' &&
          history[0]?.row.status === '已暂停'
        );
      } finally {
        db.close();
      }
    })
  );
  expect(await worker.evaluate(() => chrome.storage.local.get(null))).toEqual({});

  const restored = await extension.restart();
  const current = restored.page.locator('.ant-pagination-item-active');
  await restored.panel.expectText('已暂停');
  await expect(current).toHaveText('1');
  await restored.panel.press('继续任务');
  await restored.panel.expectText('待核对');
  await restored.panel.expectText('累计确认 0 篇 · 未确认 1 篇');
  await expect(current).toHaveText('2');
  expect(restored.opened, '中断前已经派发的文章不能再次打开').toHaveLength(0);
});

test('暂停写入全部失败会提示并重试，仅历史不可写时仍能保留暂停进度', async ({ extension }) => {
  const { page, panel } = extension;
  await panel.press('开启自动化');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  const worker = await until('扩展后台已启动', () =>
    page
      .context()
      .serviceWorkers()
      .find(w => w.url().startsWith('chrome-extension://'))
  );
  // 在此用例的临时浏览器里先禁止写入进度与历史，再单独恢复进度表。
  await worker.evaluate(() => {
    const { add, put } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.add = function (...args) {
      if (this.name === 'history') throw new DOMException('模拟归档失败', 'QuotaExceededError');
      return add.apply(this, args);
    };
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name === 'progress') throw new DOMException('模拟进度写入失败', 'QuotaExceededError');
      return put.apply(this, args);
    };
    Object.assign(globalThis, {
      restoreProgress: () => {
        IDBObjectStore.prototype.put = put;
      },
    });
  });
  await panel.press('暂停自动化');
  await panel.expectText('暂停状态保存失败，刷新或重启可能自动继续');
  await worker.evaluate(() => Reflect.get(globalThis, 'restoreProgress')());
  await panel.expectText('暂停进度已保存，但未能写入历史记录');
  const restored = await extension.restart();
  await restored.panel.expectText('已暂停');
  await restored.panel.measure('button', '继续任务');
  expect(restored.opened).toHaveLength(0);
});
