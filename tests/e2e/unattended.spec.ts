import { expect } from '@playwright/test';
import type { Child, Job } from '../../src/types/storage';
import { extensionWorker, openList, test } from './extension';
import { until } from './panel';

test('关闭积分页后自动补开一页，继续使用首次查分结果', async ({ extension }) => {
  const { page, points, panel, opened } = extension;
  const html = (await points.content()).replace('90 分', '120 分');
  await panel.setTarget('25');
  await panel.press('自动切换栏目', 'switch');
  await panel.press('开始');
  const detail = await until('打开第一篇文章', () => opened[0]);
  await page
    .context()
    .route(new URL('.', page.url()).href, route =>
      route.fulfill({ body: html, contentType: 'text/html; charset=utf-8' })
    );
  const worker = await extensionWorker(page);
  await worker.evaluate(() => {
    const create = chrome.tabs.create.bind(chrome.tabs);
    Object.assign(chrome.tabs, {
      create: (options: chrome.tabs.CreateProperties) => {
        Reflect.set(globalThis, 'requestedUrl', options.url);
        return create(options);
      },
    });
  });
  await points.close();
  await detail.close();
  const replacement = await until('插件只补开一个积分标签', () => opened[1]);
  const expected = `${new URL('.', page.url()).href}#/work/points`;
  expect(await worker.evaluate(() => Reflect.get(globalThis, 'requestedUrl'))).toBe(expected);
  // 扩展创建标签时 Chromium 的首个导航可早于 Playwright 挂接，离线环境用原地址提供模拟响应。
  if (!(await replacement.locator('.work-points-content').count())) await replacement.goto(expected);
  await panel.expectText('已达标');
  await panel.expectText('+30');
  expect(opened).toHaveLength(2);
  expect(opened[1]!.url()).toContain('#/work/points');
  await panel.press('历史记录');
  await panel.expectHistory('新增积分 +30');
});

test('第一篇链接失效后继续打开下一篇，跳过的文章不计成果', async ({ extension }) => {
  const { page, panel, opened } = extension;
  await page.locator('main').evaluate(main => {
    const row = main.firstElementChild!.cloneNode(true) as HTMLElement;
    row.querySelector('a')!.removeAttribute('href');
    row.querySelector('a')!.textContent = '失效的链接';
    main.prepend(row);
  });
  await panel.press('开始');
  await expect.poll(() => opened.length, { timeout: 30000 }).toBe(1);
  await opened[0]!.close();
  await panel.expectText('待核对');
  await panel.press('历史记录');
  await panel.expectHistory('有 2 篇文章待核对');
  await panel.expectHistory('新增阅读 0 篇');
  await panel.expectHistory('新增点赞 0 次');
});

test('多页后台运行跨越定时检查，翻页首次无效后自动重试，输入框保持焦点', async ({ extension }) => {
  test.setTimeout(270000);
  const { page, panel, points, opened } = extension;
  const last = 24;
  await page.evaluate(last => {
    const field = document.createElement('input');
    field.id = 'idle';
    document.body.append(field);
    const arrow = document.querySelector<HTMLElement>('.ant-pagination-next')!;
    const current = document.querySelector<HTMLElement>('.ant-pagination-item-active')!;
    arrow.setAttribute('aria-disabled', 'false');
    let n = 1;
    let clicks = 0;
    arrow.addEventListener('click', () => {
      arrow.dataset.clicks = String(++clicks);
      if (clicks === 1) return;
      n++;
      current.textContent = String(n);
      const anchor = document.querySelector<HTMLAnchorElement>('main a')!;
      anchor.href = `${anchor.href.split('articleId=')[0]}articleId=post-${n}`;
      anchor.textContent = `测试文章 ${n}`;
      if (n === last) arrow.setAttribute('aria-disabled', 'true');
    });
  }, last);
  await panel.press('已读文章补赞', 'switch');
  await panel.press('开始');
  await page.locator('#idle').fill('保持焦点');
  await points.bringToFront();
  const worker = await extensionWorker(page);
  await expect
    .poll(() => worker.evaluate(async () => Boolean(await chrome.alarms.get('uni-law-watch'))))
    .toBe(true);
  await expect(page.locator('.ant-pagination-item-active')).toHaveText(String(last), { timeout: 240000 });
  await panel.expectText('自动化已完成');
  await expect(page.locator('.ant-pagination-next')).toHaveAttribute('data-clicks', String(last));
  expect(opened).toHaveLength(0);
  await panel.press('历史记录');
  await panel.expectHistory('已完成');
  expect((await panel.measure('dialog', '历史记录')).text).not.toContain('自动暂停');
});

test('浏览器回收运行中的列表后，定时检查重新加载原页且不重复派发', async ({ extension }) => {
  const { page, points, panel, opened } = extension;
  await panel.press('开始');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  const worker = await extensionWorker(page);
  await points.bringToFront();
  const url = new URL('.', page.url()).href;
  const { id, run, child } = await worker.evaluate(async () => {
    const values = await chrome.storage.session.get(null);
    const key = Object.keys(values).find(k => k.startsWith('job:'));
    const child = Object.keys(values).find(k => k.startsWith('child:'));
    if (!key || !child) throw new Error('没有运行中的列表或详情');
    const owner = Number(key.slice(4));
    const tab = await chrome.tabs.discard(owner);
    if (!tab?.discarded) throw new Error('未回收列表');
    return { id: tab.id!, run: (values[key] as Job).run, child };
  });
  const watch = await extensionWorker(points);
  await watch.evaluate(async () => {
    await chrome.alarms.create('uni-law-watch', { delayInMinutes: 0.05, periodInMinutes: 1 });
  });
  await expect
    .poll(() => watch.evaluate(async owner => (await chrome.tabs.get(owner)).discarded, id), {
      timeout: 15000,
    })
    .toBe(false);
  // 回收可替换整个 WebContents。确认是插件触发重新加载后，在同一标签接上离线列表。
  const restored = await until('原列表自动重新加载', () => opened[1] ?? (page.isClosed() ? undefined : page));
  if (restored.url().startsWith('chrome-error:')) await openList(restored, url);
  await expect
    .poll(() =>
      watch.evaluate(
        async ({ id, child }) => {
          const values = await chrome.storage.session.get(null);
          const job = values[`job:${id}`] as Job | undefined;
          return {
            run: job?.run,
            loading: Boolean(job?.navigating || job?.reloading),
            owner: (values[child] as Child | undefined)?.owner,
            articles: Object.keys(values).filter(k => k.startsWith('child:')),
          };
        },
        { id, child }
      )
    )
    .toEqual({ run, loading: false, owner: id, articles: [child] });
});
