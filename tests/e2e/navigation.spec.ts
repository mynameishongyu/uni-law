import { join } from 'node:path';
import { expect, type Page } from '@playwright/test';
import { test } from './extension';
import { createPanel } from './panel';

const route = '#/publicityPage/more/index?columnTwo=';
const conflict = '此列表在其他标签页有任务';

async function openColumns(original: Page, hash: string) {
  const page = await original.context().newPage();
  const url = original.url().split('#')[0]!;
  await page.route(url, handler =>
    handler.fulfill({
      path: join(import.meta.dirname, '../fixtures/columns.html'),
      contentType: 'text/html; charset=utf-8',
    })
  );
  await page.goto(url + hash);
  return { page, panel: await createPanel(page, []) };
}

async function startMulti(panel: Awaited<ReturnType<typeof createPanel>>) {
  await panel.press('自动切换栏目', 'switch');
  await panel.press('已读文章补赞', 'switch');
  await panel.press('开始');
}

test('从首页进入列表，自动切换到乙栏目后暂停，刷新仍在乙栏目', async ({ extension }) => {
  const { page, panel } = await openColumns(extension.page, '#/home');
  await page.getByRole('button', { name: '栏目甲' }).click();
  await startMulti(panel);
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  expect(page.url()).toContain(`${route}B`);
  await panel.press('暂停');
  await panel.expectText('手动暂停，已保留');
  await page.reload();
  await panel.expectText('已暂停');
  await panel.measure('button', '继续任务');
  await panel.expectText('栏目乙');
});

test('目标栏目已有任务时不重复派发，原任务停止后可以继续切栏', async ({ extension }) => {
  const original = await openColumns(extension.page, `${route}B`);
  await original.panel.press('开始');
  await original.panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  await original.panel.press('暂停');
  await original.panel.expectText('手动暂停，已保留');
  const { panel } = await openColumns(extension.page, `${route}A`);
  const count = extension.opened.length;
  await startMulti(panel);
  await panel.expectText(conflict);
  expect(extension.opened).toHaveLength(count);
  await original.panel.press('停止');
  await panel.press('继续任务');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  await expect.poll(() => extension.opened.length).toBe(count + 1);
});

test('整个文档离开列表后释放占用，重新打开原列表可接管暂停进度', async ({ extension }) => {
  const original = await openColumns(extension.page, `${route}B`);
  await original.panel.press('开始');
  await original.panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  await original.panel.press('暂停');
  await original.panel.expectText('手动暂停，已保留');
  await original.page.goto('about:blank');
  const next = await openColumns(extension.page, `${route}B`);
  await next.panel.expectText('已暂停');
  await next.panel.measure('button', '继续任务');
});

test('积分任务首次注册被拒绝，解除冲突后可以继续启动', async ({ extension }) => {
  await extension.points.close();
  const other = await openColumns(extension.page, `${route}B`);
  await extension.panel.setTarget('25');
  await extension.panel.press('开始');
  await extension.panel.expectText('等待“我的积分”页面就绪');
  await other.panel.setTarget('15');
  await other.panel.press('开始');
  await other.panel.expectText('此窗口已有分数任务');
  await extension.panel.press('停止');
  await other.panel.press('继续任务');
  await other.panel.expectText('等待“我的积分”页面就绪');
});

test('自动翻页会触发分页器，列表更新后才结束任务', async ({ extension }) => {
  const { page, panel, opened } = extension;
  const next = page.locator('.ant-pagination-next');
  await next.evaluate(arrow => {
    arrow.setAttribute('aria-disabled', 'false');
    arrow.addEventListener(
      'click',
      () => {
        arrow.setAttribute('aria-disabled', 'true');
        document.querySelectorAll<HTMLElement>('.ant-pagination-item')[1]?.click();
      },
      { once: true }
    );
  });
  await panel.press('已读文章补赞', 'switch');
  await panel.press('开始');
  await expect(page.locator('.ant-pagination-item-active')).toHaveText('2');
  await panel.expectText('自动化已完成');
  expect(opened).toHaveLength(0);
});

test('真实点击会立即取消待解析的详情地址并归还 window.open', async ({ extension: { page } }) => {
  const row = page.locator('.publicity-more-right-cart-list-header');
  await row.evaluate(header => {
    header.textContent = '没有链接的文章';
    const original = window.open;
    // 在同一次手势中启动解析，检查点击到达页面时是否已经清理。
    document.addEventListener(
      'pointerdown',
      () => {
        header.dispatchEvent(new Event('uni-law:resolve', { bubbles: true }));
        header.dataset.capturing = String(window.open !== original);
      },
      { once: true }
    );
    document.addEventListener('click', e => {
      if (e.isTrusted) header.dataset.restored = String(window.open === original);
    });
  });
  await page.getByRole('heading', { name: '模拟栏目' }).click();
  await expect(row).toHaveAttribute('data-capturing', 'true');
  await expect(row).toHaveAttribute('data-restored', 'true');
  await expect(row).not.toHaveAttribute('data-uni-law-destination');
});
