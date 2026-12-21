'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { until, withExtension } = require('./browser.cjs');

test('面板校验输入、保留用户选择，跳过已读文章并二次确认清空历史', async t => {
  await withExtension(t, async runBrowser => {
    await runBrowser('panel', async (page, panel, opened) => {
      const multi = '到达末页后自动切换到下一栏目';
      const includeRead = '已读文章也核对点赞';
      await panel.press('收起');
      await panel.press('展开');
      await panel.setTarget('0');
      assert.equal(await panel.checked(multi), true);
      await panel.press('开启自动化');
      await panel.expectText('请填写正整数目标分数');
      await panel.press(multi, 'switch');
      await panel.setTarget('25');
      assert.equal(await panel.checked(multi), false);
      await panel.setTarget('');
      await panel.press(includeRead, 'switch');
      await page.getByText('2', { exact: true }).click();
      await panel.press('开启自动化');
      await panel.expectText('自动化已完成');
      assert.equal(opened.length, 0);
      await panel.press('调整设置');
      assert.equal(await panel.checked(includeRead), false);
      await panel.press('历史记录');
      await panel.press('清空历史');
      await panel.press('取消');
      await panel.press('清空历史');
      await panel.press('确认清空');
      await panel.expectText('历史记录已清空');
      await panel.press('关闭历史记录');
      await panel.press('历史记录');
      await panel.expectText('暂无历史记录');
      await page.keyboard.press('Escape');
      await panel.press('历史记录');
      await panel.expectText('暂无历史记录');
    });
  });
});

test('手动翻页时停止原任务，即使平台阻止点击事件冒泡也保留已打开的详情页', async t => {
  await withExtension(t, async runBrowser => {
    await runBrowser('manual-page', async (page, panel, opened) => {
      const pagination = page.locator('.ant-pagination');
      await pagination.evaluate(el => el.addEventListener('click', event => event.stopPropagation()));
      await panel.press('开启自动化');
      await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
      await until('打开详情页', () => opened.length === 1);
      await page.getByText('2', { exact: true }).click();
      await panel.expectText('手动切换了页码，原任务已停止。');
      assert.equal(await page.locator('.ant-pagination-item-active').textContent(), '2');
      assert.equal(opened.length, 1);
      assert.equal(opened[0].isClosed(), false);
    });
  });
});
