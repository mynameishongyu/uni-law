'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { unpack, until, runBrowser } = require('./browser.cjs');

test('浏览器重启后保留暂停进度，定位原页，未收到回执的文章不重复打开', async t => {
  const directory = mkdtempSync(join(tmpdir(), 'uni-law-e2e-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const log = [];
  try {
    await unpack(directory);
    await runBrowser(directory, 'before-restart', log, async (page, panel, opened) => {
      await page.getByText('2', { exact: true }).click();
      await panel.press('开启自动化');
      await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
      await until('打开详情页', () => opened.length === 1);
      await panel.press('暂停自动化');
      await panel.expectText('已暂停');
      // 关闭整个浏览器前确认后台已将检查点写入本地存储。
      const worker = page.context().serviceWorkers().find(w => w.url().startsWith('chrome-extension://'));
      await until('保存第 2 页进度', () => worker.evaluate(async () => {
        const records = await chrome.storage.local.get(null);
        return Object.entries(records).some(([key, value]) => key.startsWith('progress:') &&
          value.mode === 'paused' && value.page === '2' && value.cursor === 1 && value.seen[0] === 'post-2');
      }));
    });

    await runBrowser(directory, 'after-restart', log, async (page, panel, opened) => {
      const current = page.locator('.ant-pagination-item-active');
      await panel.expectText('已暂停');
      assert.equal(await current.textContent(), '1');
      await panel.press('继续任务');
      await panel.expectText('待核对');
      await panel.expectText('累计确认 0 篇 · 未确认 1 篇');
      assert.equal(await current.textContent(), '2');
      assert.equal(opened.length, 0, '中断前已经派发的文章不能再次打开');
    });
  } catch (error) {
    mkdirSync('test-results', { recursive: true });
    writeFileSync('test-results/browser.log', [...log, error.stack].join('\n'));
    throw error;
  }
});
