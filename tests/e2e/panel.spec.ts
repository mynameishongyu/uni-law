import { expect } from '@playwright/test';
import { extensionWorker, test } from './extension';
import { until } from './panel';

test('本页已读只计可见标记，翻页加载中不沿用旧列表的数字', async ({ extension }) => {
  const { page, panel } = extension;
  await panel.expectText('第 1 页 · 当前页 1 篇 · 已读 1 篇');
  await page.locator('main').evaluate(list => {
    list.insertAdjacentHTML('afterend', '<div class="ant-spin-spinning">加载中</div>');
  });
  await page.getByText('2', { exact: true }).click();
  await panel.expectText('第 2 页 · 正在读取列表');
  await page.locator('main i').evaluate(mark => mark.setAttribute('hidden', ''));
  await page.locator('.ant-spin-spinning').evaluate(spinner => spinner.remove());
  await panel.expectText('第 2 页 · 当前页 1 篇 · 已读 0 篇');
  await page.locator('main i').evaluate(mark => mark.removeAttribute('hidden'));
  await panel.expectText('第 2 页 · 当前页 1 篇 · 已读 1 篇');
});

test('深色面板隔离网页样式，悬浮提示和弹窗保留在封闭容器内，关闭后恢复焦点', async ({ extension }) => {
  const { page, panel } = extension;
  await page.addStyleTag({
    content: `
    html { font-size: 9px; color-scheme: light; --primary: yellow; }
    button, input, [role="dialog"] { display: none !important; }
  `,
  });
  const region = await panel.measure('region', 'uni-law | 法治学习助手');
  expect(region.mode).toBe('closed');
  expect(region.colorScheme).toBe('dark');
  expect(region.fontSize).toBe('14px');
  expect((await panel.measure('textbox')).border).toBe('1px');
  expect(await page.evaluate(() => getComputedStyle(document.body).colorScheme)).toBe('light');

  const info = await panel.measure('button', '版本信息');
  expect(info.x).toBeLessThan((await panel.measure('button', '历史记录')).x);
  await panel.press('版本信息');
  const dialog = await panel.measure('dialog', '版本信息');
  const worker = await extensionWorker(page);
  const version = await worker.evaluate(() => chrome.runtime.getManifest().version);
  expect(dialog.mode).toBe('closed');
  expect(dialog.text).toContain(`v${version}`);
  await until('版本弹窗聚焦关闭按钮', async () => (await panel.measure('button', '关闭版本信息')).focused);
  await page.keyboard.press('Escape');
  await until('关闭版本信息后焦点回到图标', async () => (await panel.measure('button', '版本信息')).focused);

  await panel.measure('button', '开始');
  const fold = await panel.measure('button', '收起');
  await page.mouse.move(fold.x, fold.y);
  expect((await panel.measure('tooltip', '收起')).mode).toBe('closed');
  await page.mouse.move(0, 0);

  const option = '已读文章补赞';
  const before = await panel.measure('switch', option);
  await panel.press(option, 'switch');
  expect(await panel.checked(option)).toBe(false);
  await until(
    '开关滑块向左移动',
    async () => (await panel.measure('switch', option)).thumb < before.thumb - 5
  );

  await page.getByText('2', { exact: true }).click();
  await panel.press('开始');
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

test('收起面板仍显示运行计时，暂停并刷新后继续计时，减少动态效果时绿点保持静止', async ({ extension }) => {
  const { page, panel } = extension;
  const running = () => panel.measure('timer', '运行中，已用时间');
  const paused = () => panel.measure('timer', '已暂停，已用时间');
  await page.setViewportSize({ width: 320, height: 650 });
  await panel.press('开始');
  expect((await running()).pulse).toBe('2s');
  await panel.press('收起');
  await until('收起时计时继续增长', async () => (await running()).text > '00:00:00');
  await panel.press('暂停');
  const frozen = await paused();
  expect(frozen.pulse).toBeNull();
  await panel.press('展开');
  await panel.expectText('手动暂停，已保留');
  await page.reload();
  expect((await paused()).text).toBe(frozen.text);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await panel.press('继续任务');
  expect((await running()).pulse).toBe('0s');
  await until('计时从暂停处继续增长', async () => (await running()).text > frozen.text);
});

test('未确认文章单行省略，悬停看完整标题，点击在新标签页打开原文', async ({ extension }) => {
  const { page, panel, opened } = extension;
  const title = '法治宣传教育活动'.repeat(12);
  const listUrl = page.url();
  const url = await page.locator('main a').evaluate((link: HTMLAnchorElement, text) => {
    link.textContent = text;
    link.setAttribute('aria-label', '原列表中的文章');
    return link.href;
  }, title);
  await page
    .context()
    .route(new URL('.', listUrl).href, route => route.fulfill({ body: '<main>文章</main>' }));
  await panel.press('开始');
  const detail = await until('已打开详情页', () => opened[0]);
  await detail.close();
  await panel.expectText('待核对');
  await panel.press('查看未确认记录（1）');
  const link = await until('未确认记录展开后可点击', async () => {
    const row = await panel.measure('link', title);
    return row.expanded && row;
  });
  expect(link.truncated).toBe(true);
  await page.mouse.move(link.x, link.y);
  expect((await panel.measure('tooltip', title)).mode).toBe('closed');
  const manual = page.context().waitForEvent('page');
  await page.mouse.click(link.x, link.y);
  await expect(await manual).toHaveURL(url);
  await expect(page).toHaveURL(listUrl);
  await panel.expectText('累计确认 0 篇 · 未确认 1 篇');
});

test('面板校验输入、保留用户选择，跳过已读文章并二次确认清空历史', async ({ extension }) => {
  const { page, panel, opened } = extension;
  const multi = '自动切换栏目';
  const includeRead = '已读文章补赞';
  await panel.press('收起');
  await panel.press('展开');
  await panel.setTarget('0');
  expect(await panel.checked(multi)).toBe(true);
  await panel.press('开始');
  await panel.expectText('请填写正整数目标分数');
  await panel.press(multi, 'switch');
  await panel.setTarget('25');
  expect(await panel.checked(multi)).toBe(false);
  await panel.setTarget('');
  await panel.press(includeRead, 'switch');
  await page.getByText('2', { exact: true }).click();
  await panel.press('开始');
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
  expect((await panel.measure('dialog', '历史记录')).text).toContain('模拟栏目 · 第 2 页');
  await panel.expectHistory('新增阅读');
  await panel.expectHistory('新增点赞');
  await panel.expectHistory('新增积分');
  await panel.press('清空历史');
  await until('重新打开确认框后默认聚焦取消', async () => (await panel.measure('button', '取消')).focused);
  await panel.press('确认清空');
  await panel.expectHistory('历史记录已清空');
  await panel.press('关闭历史记录');
  await panel.press('历史记录');
  await panel.expectHistory('暂无历史记录');
  await page.keyboard.press('Escape');
  await panel.press('历史记录');
  await panel.expectHistory('暂无历史记录');
});

test('仅新增模式显示预计用时，切换到总分不查询积分或打开新页面', async ({ extension }) => {
  const { points, panel, opened } = extension;
  await panel.setTarget('115');
  await panel.expectText('预计 2 分钟');
  await panel.selectGoalMode('总分');
  const startText = async () => (await panel.measure('button', '开始')).text;
  await expect.poll(startText).toBe('开始');
  expect(opened).toHaveLength(0);
  await panel.setTarget('25');
  expect(await startText()).toBe('开始');
  await panel.selectGoalMode('新增');
  await panel.expectText('预计 30 秒');
  await expect(points.locator('#btn1')).toHaveAttribute('data-queries', '0');
  expect(opened).toHaveLength(0);
});

for (const mode of ['新增', '总分'] as const) {
  test(`${mode}模式留空目标，按篇数显示进度并在面板和历史中显示实际积分差`, async ({ extension }) => {
    const { points, panel, opened } = extension;
    await panel.selectGoalMode(mode);
    await panel.press('开始');
    const detail = await until('取到起始分后打开详情页', () => opened[0]);
    const result = async () => (await panel.measure('region', 'uni-law | 法治学习助手')).text;
    await panel.expectText('本页已核对 0 / 1 篇');
    expect(await result()).toContain('新增积分0');
    await points.locator('#btn1').evaluate(button => {
      (button as HTMLButtonElement).onclick = () => {
        const box = document.querySelector('.warning')!;
        box.textContent = box.textContent.replace('90 分', '107 分');
      };
    });
    await detail.close();
    await panel.expectText('待核对');
    expect(await result()).toContain('新增积分+17');
    await panel.press('历史记录');
    await panel.expectHistory('有 1 篇文章待核对。');
    expect((await panel.measure('dialog', '历史记录')).text).toContain('新增积分 +17');
  });
}

test('积分页更新浏览器历史后仍复用原页，只查一次起始分', async ({ extension }) => {
  const { page, points, panel, opened } = extension;
  const worker = await extensionWorker(page);
  await until('积分页已连接', () =>
    worker.evaluate(async () =>
      Object.keys(await chrome.storage.session.get(null)).some(k => k.startsWith('points:'))
    )
  );
  await points.evaluate(() => history.replaceState({}, '', location.href));
  await panel.setTarget('90');
  await panel.selectGoalMode('总分');
  await panel.press('开始');
  await expect(points.locator('#btn1')).toHaveAttribute('data-queries', '1', { timeout: 6000 });
  await panel.expectText('已达标');
  expect(opened).toHaveLength(0);
});

test('等待起始分时离开积分页，取消查询并保留暂停进度', async ({ extension }) => {
  const { points, panel, opened } = extension;
  const button = points.locator('#btn1');
  await button.evaluate(el => {
    el.onclick = () => {
      el.dataset.queries = '1';
    };
  });
  await panel.setTarget('90');
  await panel.selectGoalMode('总分');
  await panel.press('开始');
  await expect(button).toHaveAttribute('data-queries', '1');
  await points.evaluate(() => {
    location.hash = '#/home';
  });
  await panel.expectText('积分查询已取消');
  await panel.expectText('已暂停');
  await panel.press('历史记录');
  await panel.expectHistory('自动暂停');
  expect(opened).toHaveLength(0);
});

test('等待起始分时连接记录丢失，原积分页重新登记且不重复查询', async ({ extension }) => {
  const { points, page, panel, opened } = extension;
  const type = points.locator('.ant-select-selection-item');
  await type.evaluate(el => {
    el.textContent = '';
  });
  await panel.setTarget('90');
  await panel.selectGoalMode('总分');
  await panel.press('开始');
  await panel.expectText('等待“我的积分”页面就绪');
  const worker = await extensionWorker(page);
  const [key] = await worker.evaluate(async () =>
    Object.keys(await chrome.storage.session.get(null)).filter(k => k.startsWith('points:'))
  );
  if (!key) throw new Error('未找到已登记的积分页');
  await worker.evaluate(key => chrome.storage.session.remove(key), key);
  await type.evaluate(el => {
    el.textContent = '全部积分';
  });
  await panel.expectText('已达标');
  expect(await worker.evaluate(async key => !!(await chrome.storage.session.get(key))[key], key)).toBe(true);
  await expect(points.locator('#btn1')).toHaveAttribute('data-queries', '1');
  expect(opened).toHaveLength(0);
});

test('积分表单延迟填充时等待，其他区域加载不阻塞起始查分', async ({ extension }) => {
  const { points, panel, opened } = extension;
  const date = points.locator('.ant-picker-range input').last();
  const today = await date.inputValue();
  await date.evaluate(input => {
    (input as HTMLInputElement).value = '';
  });
  await panel.setTarget('90');
  await panel.selectGoalMode('总分');
  await panel.press('开始');
  await panel.expectText('等待“我的积分”页面就绪');
  await expect(points.locator('#btn1')).toHaveAttribute('data-queries', '0');
  await date.evaluate((input, value) => {
    document.body.insertAdjacentHTML('beforeend', '<aside class="ant-spin-spinning">加载中</aside>');
    (input as HTMLInputElement).value = value;
  }, today);
  await panel.expectText('已达标');
  await expect(points.locator('#btn1')).toHaveAttribute('data-queries', '1');
  expect(opened).toHaveLength(0);
});

test('不限分时自动打开积分页，超时未获取积分仍继续核对文章', async ({ extension }) => {
  const { points, panel, opened } = extension;
  await points.close();
  await panel.press('开始');
  await panel.expectText('等待“我的积分”页面就绪');
  await expect.poll(() => opened.length).toBe(1);
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  await panel.expectText('未获取');
  await expect.poll(() => opened.length).toBe(2);
  await panel.press('暂停');
  await panel.expectText('手动暂停，已保留');
  await panel.press('历史记录');
  await panel.expectHistory('手动暂停');
  await panel.expectHistory('新增积分 未获取');
});

test('总分任务按查询分差显示新增积分，未确认文章不增加阅读和点赞', async ({ extension }) => {
  const { points, panel, opened } = extension;
  await points.locator('#btn1').evaluate(button => {
    const result = document.querySelector('.warning')!;
    const initial = result.textContent;
    let queries = 0;
    (button as HTMLButtonElement).onclick = () => {
      result.textContent = ++queries === 1 ? initial : initial.replace('90 分', '120 分');
    };
  });
  await panel.setTarget('115');
  await panel.selectGoalMode('总分');
  await panel.press('自动切换栏目', 'switch');
  await panel.press('开始');
  const detail = await until('已按起始分数启动', () => opened[0]);
  await panel.expectText('新增积分');
  await detail.close();
  await panel.expectText('已达标');
  await panel.expectText('起始 90 分 · 当前 120 分');
  const result = await panel.measure('region', 'uni-law | 法治学习助手');
  expect(result.text).toContain('新增阅读0新增点赞0新增积分+30');
  expect(result.text).toContain('查看未确认记录（1）');
  await panel.press('历史记录');
  await panel.expectHistory('有 1 篇文章待核对。');
  const history = await panel.measure('dialog', '历史记录');
  expect(history.text).toContain('新增阅读 0 篇新增点赞 0 次新增积分 +30');
  expect(history.text).not.toContain('旧版记录');
});

test('手动翻页时停止原任务，即使平台阻止点击事件冒泡也保留已打开的详情页', async ({ extension }) => {
  const { page, panel, opened } = extension;
  const pagination = page.locator('.ant-pagination');
  await pagination.evaluate(el => el.addEventListener('click', event => event.stopPropagation()));
  await panel.press('开始');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  await until('打开详情页', () => opened.length === 1);
  await page.getByText('2', { exact: true }).click();
  await panel.expectText('手动切换了页码，原任务已停止。');
  await expect(page.locator('.ant-pagination-item-active')).toHaveText('2');
  expect(opened).toHaveLength(1);
  expect(opened[0]!.isClosed()).toBe(false);
  await page.reload();
  await panel.press('历史记录');
  await panel.expectHistory('手动切换了页码，原任务已停止。');
  await panel.expectHistory('复制诊断日志');
  expect((await panel.measure('dialog', '历史记录')).text).not.toContain('已派发');
});

test('自动暂停后继续、运行中刷新、再次暂停和达标只展示同一条历史', async ({ extension }) => {
  const { points, page, panel, opened } = extension;
  const type = points.locator('.ant-select-selection-item');
  await type.evaluate(el => {
    el.textContent = '其他积分';
  });
  await panel.setTarget('90');
  await panel.selectGoalMode('总分');
  await panel.press('开始');
  const oneRow = async (label: string) => {
    await panel.press('历史记录');
    await panel.expectHistory(label);
    expect((await panel.measure('dialog', '历史记录')).text.match(/新增阅读/g)).toHaveLength(1);
    await panel.measure('button', '复制诊断日志');
    await panel.press('关闭历史记录');
    await until(
      '关闭后焦点回到历史记录按钮',
      async () => (await panel.measure('button', '历史记录')).focused
    );
  };
  await panel.expectText('已暂停');
  await oneRow('自动暂停');
  await type.evaluate(el => {
    el.textContent = '';
  });
  await panel.press('继续任务');
  await panel.expectText('等待“我的积分”页面就绪');
  await oneRow('运行中');
  await page.reload();
  await panel.expectText('等待“我的积分”页面就绪');
  await type.evaluate(el => {
    el.textContent = '其他积分';
  });
  await panel.expectText('已暂停');
  await oneRow('自动暂停');
  await points.reload();
  await panel.press('继续任务');
  await panel.expectText('已达标');
  await oneRow('已达标');
  expect(opened).toHaveLength(0);
});

test('同时关闭三篇文章再手动重开，原列表变为已读才计数，保留手动标签页', async ({ extension }) => {
  const { page, panel, opened } = extension;
  await page.locator('main i').evaluate(mark => mark.remove());
  const urls = await page.locator('main a').evaluate((link: HTMLAnchorElement) => {
    const urls = [link.href];
    for (const i of [2, 3]) {
      const row = link.parentElement!.cloneNode(true) as HTMLElement;
      const other = row.querySelector('a')!;
      other.textContent = `测试文章 ${i}`;
      other.href = link.href.replace('post-1', `post-${i}`);
      link.closest('main')!.append(row);
      urls.push(other.href);
    }
    return urls;
  });
  await page.context().route(new URL('.', page.url()).href, handler =>
    handler.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<main data-current-user-id="offline-user"><button class="review-content-bottom-item" onclick="this.textContent=1">点赞</button></main>',
    })
  );
  await panel.press('开始');
  await until('已打开三个详情页', () => opened.length === 3);
  await Promise.all(opened.map(tab => tab.close()));
  await panel.expectText('查看未确认记录');
  const manuals = [];
  for (const url of urls) {
    const manual = await page.context().newPage();
    await manual.goto(url);
    await expect(manual.locator('button')).toHaveText('点赞');
    manuals.push(manual);
  }
  await page.bringToFront();
  await panel.expectText('累计确认 0 篇 · 未确认 3 篇');
  await page.locator('main a').evaluateAll(links => {
    for (const link of links) link.insertAdjacentHTML('afterend', '<i>已读</i>');
  });
  await panel.expectText('自动化已完成');
  await panel.press('历史记录');
  await panel.expectHistory('新增阅读 3 篇');
  await panel.expectHistory('新增点赞 0 次');
  for (const manual of manuals) {
    expect(manual.isClosed()).toBe(false);
    await expect(manual.locator('button')).toHaveText('点赞');
  }
  expect(opened).toHaveLength(6);
});

test('查询超时后点继续触发第二次实际查询，列表恢复后不重复打开原文', async ({ extension }) => {
  test.setTimeout(75000);
  const { page, panel, opened } = extension;
  await page.locator('main i').evaluate(mark => mark.remove());
  await page.evaluate(() => {
    const button = document.createElement('button');
    button.textContent = '查询';
    button.id = 'btn1';
    button.dataset.queries = '0';
    const link = document.querySelector<HTMLAnchorElement>('main a')!;
    const original = link.href;
    button.onclick = () => {
      const count = Number(button.dataset.queries) + 1;
      button.dataset.queries = String(count);
      if (count === 1) link.href = original.replace('post-1', 'different-post');
      else {
        link.href = `${original}&from=query`;
        link.insertAdjacentHTML('afterend', '<i>已读</i>');
      }
    };
    document.body.append(button);
  });
  await panel.press('开始');
  const original = await until('已打开原文', () => opened[0]);
  await original.close();
  const query = page.locator('#btn1');
  await expect(query).toHaveAttribute('data-queries', '1');
  await expect.poll(() => panel.buttons(), { timeout: 26000 }).toContain('继续任务');
  await panel.expectText('恢复原筛选和排序');
  await query.evaluate(button => button.classList.add('ant-btn-loading'));
  await panel.press('继续任务');
  await panel.expectText('正在等待查询按钮可用');
  await expect(query).toHaveAttribute('data-queries', '1');
  await query.evaluate(button => button.classList.remove('ant-btn-loading'));
  await expect(query).toHaveAttribute('data-queries', '2', { timeout: 5000 });
  await panel.expectText('遍历结束');
  await panel.press('历史记录');
  await panel.expectHistory('已完成');
  expect((await panel.measure('dialog', '历史记录')).text.match(/新增阅读/g)).toHaveLength(1);
  expect(opened).toHaveLength(1);
});

test('查分过程中手动刷新同一个积分页，重连后只用新结果且保留原起始分', async ({ extension }) => {
  const { points, panel, opened } = extension;
  const button = points.locator('#btn1');
  await panel.setTarget('25');
  await panel.press('自动切换栏目', 'switch');
  await panel.press('开始');
  const detail = await until('以 90 分为起始分', () => opened[0]);
  await button.evaluate(el => {
    el.onclick = () => {
      el.dataset.queries = '2';
    };
  });
  await detail.close();
  await expect(button).toHaveAttribute('data-queries', '2');
  await points.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const result = document.querySelector('.warning')!;
      result.textContent = result.textContent.replace('90 分', '120 分');
    });
  });
  await points.reload();
  await panel.expectText('已达标');
  await panel.expectText('起始 90 分 · 当前 120 分');
  await panel.press('历史记录');
  await panel.expectHistory('新增积分 +30');
  expect(opened).toHaveLength(1);
});

test('整页刷新后筛选结果没有分页，点继续重新查询后定位原页', async ({ extension }) => {
  const { page, panel, opened } = extension;
  await page.getByText('2', { exact: true }).click();
  await panel.press('开始');
  await panel.expectText('本页待处理 0 篇 · 后台 1 篇');
  await panel.press('暂停');
  await panel.expectText('已暂停');
  await (await until('已打开文章', () => opened[0])).close();
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => {
      const bar = document.querySelector('.ant-pagination')!;
      bar.remove();
      document.querySelector('main')!.innerHTML =
        '<div class="publicity-more-right-cart"><span class="ant-empty">暂无数据</span></div>';
      const query = document.createElement('button');
      query.textContent = '查询';
      query.id = 'btn1';
      query.dataset.queries = '0';
      query.onclick = () => {
        query.dataset.queries = String(Number(query.dataset.queries) + 1);
        document.body.append(bar);
        bar.querySelector<HTMLElement>('.ant-pagination-item')!.click();
      };
      document.body.append(query);
    });
  });
  await page.reload();
  await panel.expectText('已暂停');
  const query = page.locator('#btn1');
  await expect(query).toHaveAttribute('data-queries', '0');
  await panel.press('继续任务');
  await expect(page.locator('.ant-pagination-item-active')).toHaveText('2');
  await panel.expectText('遍历结束');
  await expect(query).toHaveAttribute('data-queries', '1');
  expect(opened).toHaveLength(1);
});

test('从未确认记录手动重开，账号晚于正文加载也能关联，且保留原文', async ({ extension }) => {
  const { page, panel, opened } = extension;
  await page.locator('main i').evaluate(mark => mark.remove());
  await page.locator('main a').evaluate(link => link.setAttribute('aria-label', '原列表中的文章'));
  await page.context().route(new URL('.', page.url()).href, handler =>
    handler.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<main><button class="review-content-bottom-item" onclick="this.textContent=1">点赞</button></main>',
    })
  );
  await panel.press('开始');
  await (await until('已打开文章', () => opened[0])).close();
  await panel.expectText('查看未确认记录');
  await panel.press('暂停');
  await panel.expectText('已暂停');
  await panel.press('查看未确认记录（1）');
  const link = await until('链接已展开', async () => {
    const node = await panel.measure('link', '测试文章 1');
    return node.expanded && node;
  });
  const popup = page.context().waitForEvent('page');
  await page.mouse.click(link.x, link.y);
  const manual = await popup;
  await expect(manual.locator('button')).toHaveText('点赞');
  const worker = await extensionWorker(page);
  const matched = () =>
    worker.evaluate(async () => {
      const entries = Object.entries(await chrome.storage.session.get(null));
      const job = entries.find(([key]) => key.startsWith('job:'))?.[1] as {
        records: { check?: { reopened?: boolean } }[];
      };
      return !!job.records[0]?.check?.reopened;
    });
  expect(await matched()).toBe(false);
  await manual.locator('main').evaluate(el => (el.dataset.currentUserId = 'offline-user'));
  await expect.poll(matched).toBe(true);
  await page.bringToFront();
  await page.locator('main a').evaluate(link => link.insertAdjacentHTML('afterend', '<i>已读</i>'));
  await panel.press('继续任务');
  await panel.expectText('自动化已完成');
  await panel.press('历史记录');
  await panel.expectHistory('新增阅读 1 篇');
  await panel.expectHistory('新增点赞 0 次');
  await expect(manual.locator('button')).toHaveText('点赞');
  expect(opened).toHaveLength(2);
});
