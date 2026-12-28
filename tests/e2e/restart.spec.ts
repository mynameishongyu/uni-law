import { expect } from '@playwright/test';
import { type Extension, extensionWorker, openList, test } from './extension';
import { createPanel, until } from './panel';

async function restartAfterStop(extension: Extension) {
  const { page, panel, opened } = extension;
  await page.reload();
  await panel.measure('button', '开始');
  expect(opened).toHaveLength(1);
  const restored = await extension.restart();
  await restored.panel.measure('button', '开始');
  expect(restored.opened).toHaveLength(0);
  return restored;
}

test('首次登记失败自动重连，停止确认后刷新和重启均无任务', async ({ extension }) => {
  const { page, panel } = extension;
  await panel.measure('button', '开始');
  const worker = await extensionWorker(page);
  await worker.evaluate(() => {
    const area = chrome.storage.session;
    const set = area.set.bind(area);
    Object.assign(area, {
      set: async (values: Record<string, unknown>) => {
        if (!Object.keys(values).some(k => k.startsWith('job:'))) return set(values);
        Object.assign(area, { set });
        Reflect.set(globalThis, 'failedWrite', true);
        throw new Error('模拟会话登记失败');
      },
    });
  });
  await panel.press('开始');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  expect(await worker.evaluate(() => Reflect.get(globalThis, 'failedWrite'))).toBe(true);
  await panel.press('停止');
  await panel.expectText('任务已停止');
  await restartAfterStop(extension);
});

test('关闭列表时读取进度失败一次，新标签页可接手暂停任务', async ({ extension }) => {
  const { page, panel } = extension;
  const url = new URL('.', page.url()).href;
  const context = page.context();
  await panel.press('开始');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  await panel.press('暂停');
  await panel.expectText('手动暂停，已保留');
  const worker = await extensionWorker(page);
  await worker.evaluate(() => {
    let removed = false;
    chrome.tabs.onRemoved.addListener(() => {
      removed = true;
    });
    const { get } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.get = function (...args) {
      if (!removed || this.name !== 'progress') return get.apply(this, args);
      IDBObjectStore.prototype.get = get;
      Reflect.set(globalThis, 'failedRead', true);
      throw new DOMException('模拟关页时进度读取失败', 'UnknownError');
    };
  });
  await page.close();
  await until('关页时触发读取失败', () => worker.evaluate(() => Reflect.get(globalThis, 'failedRead')));
  const next = await context.newPage();
  await openList(next, url);
  const restored = await createPanel(next, []);
  await restored.measure('button', '继续任务');
  await restored.expectText('累计确认 0 篇 · 未确认 1 篇');
});

test('停止时读取进度失败一次，停止确认后刷新和重启均不重新派发', async ({ extension }) => {
  const { page, panel, opened } = extension;
  await panel.press('开始');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  await until('停止前已打开详情页', () => opened.length === 1);
  const worker = await extensionWorker(page);
  await worker.evaluate(() => {
    const { get } = IDBObjectStore.prototype;
    IDBObjectStore.prototype.get = function (...args) {
      if (this.name === 'progress') {
        IDBObjectStore.prototype.get = get;
        Reflect.set(globalThis, 'failedRead', true);
        throw new DOMException('模拟一次进度读取失败', 'UnknownError');
      }
      return get.apply(this, args);
    };
  });
  await panel.press('停止');
  await panel.expectText('任务已停止');
  expect(await worker.evaluate(() => Reflect.get(globalThis, 'failedRead'))).toBe(true);
  const restored = await restartAfterStop(extension);
  await restored.panel.press('历史记录');
  const history = await until('停止记录已载入', async () => {
    const { text } = await restored.panel.measure('dialog', '历史记录');
    return text.includes('已停止') && text;
  });
  expect(history).not.toContain('中断');
  expect(restored.opened).toHaveLength(0);
});

test('浏览器重启后保留暂停进度，定位原页，未收到回执的文章不重复打开', async ({ extension }) => {
  const { page, panel, opened } = extension;
  await page.getByText('2', { exact: true }).click();
  await panel.press('开始');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  await until('打开详情页', () => opened.length === 1);
  await panel.press('暂停');
  await panel.expectText('已暂停');
  const worker = await extensionWorker(page);
  await until('Dexie 保存第 2 页进度和暂停历史', () =>
    worker.evaluate(async () => {
      function read<T>(request: IDBRequest<T>): Promise<T> {
        return new Promise((resolve, reject) => {
          request.onsuccess = () => resolve(request.result);
          request.onerror = () => reject(request.error);
        });
      }
      const db = await read(indexedDB.open('uni-law'));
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

  const restored = await extension.restart();
  const current = restored.page.locator('.ant-pagination-item-active');
  await restored.panel.expectText('已暂停');
  await restored.panel.expectText('第 2 页 · 本页已核对 0 / 1 篇');
  await expect(current).toHaveText('1');
  await restored.points.locator('.warning').evaluate(box => {
    box.textContent = box.textContent.replace('90 分', '121 分');
  });
  await restored.panel.press('继续任务');
  await restored.panel.expectText('待核对');
  await restored.panel.expectText('+31');
  await restored.panel.expectText('累计确认 0 篇 · 未确认 1 篇');
  await expect(current).toHaveText('2');
  expect(restored.opened, '中断前已经派发的文章不能再次打开').toHaveLength(0);
});

test('暂停写入全部失败会提示并重试，仅历史不可写时仍能保留暂停进度', async ({ extension }) => {
  const { page, panel } = extension;
  await panel.press('开始');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  const worker = await extensionWorker(page);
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
  await panel.press('暂停');
  await panel.expectText('暂停状态保存失败，刷新或重启可能自动继续');
  await worker.evaluate(() => Reflect.get(globalThis, 'restoreProgress')());
  await panel.expectText('暂停进度已保存，但未能写入历史记录');
  const restored = await extension.restart();
  await restored.panel.expectText('已暂停');
  await restored.panel.measure('button', '继续任务');
  expect(restored.opened).toHaveLength(0);
});
