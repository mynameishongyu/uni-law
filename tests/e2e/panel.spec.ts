import { expect } from '@playwright/test';
import { test } from './extension';
import { until } from './panel';

test('深色面板隔离网页样式，悬浮提示和弹窗保留在封闭容器内，关闭后恢复焦点', async ({ extension }) => {
  const { page, panel } = extension;
  await page.addStyleTag({
    content: `
    html { font-size: 9px; color-scheme: light; --primary: yellow; }
    button, input, [role="dialog"] { display: none !important; }
  `,
  });
  const region = await panel.measure('region', 'UniLaw · 法治学习助手');
  expect(region.mode).toBe('closed');
  expect(region.colorScheme).toBe('dark');
  expect(region.fontSize).toBe('14px');
  expect((await panel.measure('textbox')).border).toBe('1px');
  expect(await page.evaluate(() => getComputedStyle(document.body).colorScheme)).toBe('light');

  // 后台连通后提示消失，面板高度才稳定。
  await panel.measure('button', '开启自动化');
  const fold = await panel.measure('button', '收起');
  await page.mouse.move(fold.x, fold.y);
  expect((await panel.measure('tooltip', '收起')).mode).toBe('closed');
  await page.mouse.move(0, 0);

  const option = '已读文章也核对点赞';
  const before = await panel.measure('switch', option);
  await panel.press(option, 'switch');
  expect(await panel.checked(option)).toBe(false);
  await until(
    '开关滑块向左移动',
    async () => (await panel.measure('switch', option)).thumb < before.thumb - 5
  );

  await page.getByText('2', { exact: true }).click();
  await panel.press('开启自动化');
  await panel.expectText('自动化已完成');
  await panel.press('历史记录');
  expect((await panel.measure('dialog', '历史记录')).mode).toBe('closed');
  await panel.press('清空历史');
  expect((await panel.measure('alertdialog', '确认清空历史记录？')).mode).toBe('closed');
  await until('确认框默认聚焦取消', async () => (await panel.measure('button', '取消')).focused);
  await page.keyboard.press('Escape');
  await until('取消后焦点回到历史框', async () => (await panel.measure('button', '关闭历史记录')).focused);
  await page.keyboard.press('Escape');
  await until('焦点返回历史入口', async () => (await panel.measure('button', '历史记录')).focused);
});

test('面板校验输入、保留用户选择，跳过已读文章并二次确认清空历史', async ({ extension }) => {
  const { page, panel, opened } = extension;
  const multi = '到达末页后自动切换到下一栏目';
  const includeRead = '已读文章也核对点赞';
  await panel.press('收起');
  await panel.press('展开');
  await panel.setTarget('0');
  expect(await panel.checked(multi)).toBe(true);
  await panel.press('开启自动化');
  await panel.expectText('请填写正整数目标分数');
  await panel.press(multi, 'switch');
  await panel.setTarget('25');
  expect(await panel.checked(multi)).toBe(false);
  await panel.setTarget('');
  await panel.press(includeRead, 'switch');
  await page.getByText('2', { exact: true }).click();
  await panel.press('开启自动化');
  await panel.expectText('自动化已完成');
  expect(opened).toHaveLength(0);
  await panel.press('调整设置');
  expect(await panel.checked(includeRead)).toBe(false);
  await panel.press('历史记录');
  await until('历史框已就绪', async () => (await panel.measure('button', '关闭历史记录')).focused);
  await panel.press('清空历史');
  await until('确认框默认聚焦取消', async () => (await panel.measure('button', '取消')).focused);
  await panel.press('取消');
  await until('取消后焦点回到历史框', async () => (await panel.measure('button', '关闭历史记录')).focused);
  await panel.expectText('模拟栏目 · 第 2 页');
  await panel.press('清空历史');
  await until('重新打开确认框后默认聚焦取消', async () => (await panel.measure('button', '取消')).focused);
  await panel.press('确认清空');
  await panel.expectText('历史记录已清空');
  await panel.press('关闭历史记录');
  await panel.press('历史记录');
  await panel.expectText('暂无历史记录');
  await page.keyboard.press('Escape');
  await panel.press('历史记录');
  await panel.expectText('暂无历史记录');
});

test('手动翻页时停止原任务，即使平台阻止点击事件冒泡也保留已打开的详情页', async ({ extension }) => {
  const { page, panel, opened } = extension;
  const pagination = page.locator('.ant-pagination');
  await pagination.evaluate(el => el.addEventListener('click', event => event.stopPropagation()));
  await panel.press('开启自动化');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  await until('打开详情页', () => opened.length === 1);
  await page.getByText('2', { exact: true }).click();
  await panel.expectText('手动切换了页码，原任务已停止。');
  await expect(page.locator('.ant-pagination-item-active')).toHaveText('2');
  expect(opened).toHaveLength(1);
  expect(opened[0]!.isClosed()).toBe(false);
});
