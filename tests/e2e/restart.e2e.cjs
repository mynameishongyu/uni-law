'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { until, withExtension } = require('./browser.cjs');

test('浏览器重启后保留暂停进度，定位原页，未收到回执的文章不重复打开', async t => {
  await withExtension(t, async runBrowser => {
    await runBrowser('before-restart', async (page, panel, opened) => {
      await page.getByText('2', { exact: true }).click();
      await panel.press('开启自动化');
      await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
      await until('打开详情页', () => opened.length === 1);
      await panel.press('暂停自动化');
      await panel.expectText('已暂停');
      // 直接从扩展的 IndexedDB 读取已提交的进度，避免只验证面板内存。
      const worker = page.context().serviceWorkers().find(w => w.url().startsWith('chrome-extension://'));
      await until('Dexie 保存第 2 页进度和暂停历史', () => worker.evaluate(async () => {
        function read(request) {
          return new Promise((resolve, reject) => {
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
          });
        }
        const db = await read(indexedDB.open('UniLaw'));
        try {
          const tx = db.transaction(['progress', 'history']);
          const [tasks, history] = await Promise.all([
            read(tx.objectStore('progress').getAll()), read(tx.objectStore('history').getAll()),
          ]);
          const state = tasks[0]?.state;
          return state?.mode === 'paused' && state.page === '2' && state.cursor === 1 &&
            state.seen[0] === 'post-2' && history[0]?.row.status === '已暂停';
        } finally {
          db.close();
        }
      }));
      assert.deepEqual(await worker.evaluate(() => chrome.storage.local.get(null)), {});
    });

    await runBrowser('after-restart', async (page, panel, opened) => {
      const current = page.locator('.ant-pagination-item-active');
      await panel.expectText('已暂停');
      assert.equal(await current.textContent(), '1');
      await panel.press('继续任务');
      await panel.expectText('待核对');
      await panel.expectText('累计确认 0 篇 · 未确认 1 篇');
      assert.equal(await current.textContent(), '2');
      assert.equal(opened.length, 0, '中断前已经派发的文章不能再次打开');
    });
  });
});
