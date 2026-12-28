import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { type BrowserContext, test as base, expect, type Page } from '@playwright/test';
import JSZip from 'jszip';
import { createPanel, until } from './panel';

const root = join(import.meta.dirname, '../..');
const output = join(root, '.output/chrome-mv3');
const fixture = join(root, 'tests/fixtures/list.html');

export async function openList(page: Page, url: string) {
  await page.route(url, route => route.fulfill({ path: fixture, contentType: 'text/html; charset=utf-8' }));
  await page.goto(`${url}#/publicityPage/more/index?columnTwo=offline`);
}

export function extensionWorker(page: Page) {
  return until('扩展后台已启动', () =>
    page
      .context()
      .serviceWorkers()
      .find(w => w.url().startsWith('chrome-extension://'))
  );
}

async function unpack(directory: string) {
  const manifest = JSON.parse(readFileSync(join(output, 'manifest.json'), 'utf8'));
  const file = join(root, 'dist', `uni-law-${manifest.version}.zip`);
  const zip = await JSZip.loadAsync(readFileSync(file), { checkCRC32: true });
  expect(zip.file('uni-law/manifest.json'), '安装包缺少扩展清单').toBeTruthy();
  for (const entry of Object.values(zip.files)) {
    expect(entry.name).toMatch(/^uni-law\/[\w./-]+$/);
    expect(entry.name.split('/')).not.toContain('..');
    const dest = join(directory, entry.name);
    const bytes = await entry.async('nodebuffer');
    const source = join(
      entry.name === 'uni-law/LICENSE' ? root : output,
      entry.name.slice('uni-law/'.length)
    );
    expect(bytes.equals(readFileSync(source)), `${entry.name} 与当前构建不一致，请先运行 pnpm build`).toBe(
      true
    );
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, bytes);
  }
  return new URL('.', manifest.content_scripts[0].matches[0]).href;
}

async function openPoints(page: Page) {
  const points = await page.context().newPage();
  const url = new URL('.', page.url()).href;
  const today = new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const date = `${today.replace('-', '年').replace('-', '月')}日`;
  await points.route(url, route =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: `<main class="work-points-content" data-current-user-id="offline-user">
      <div class="ant-picker-range"><input value="2025-01-01"><input value="${today}"></div>
      <form><span class="ant-select-selection-item">全部积分</span></form>
      <button id="btn1" data-queries="0" onclick="this.dataset.queries++; const box=document.querySelector('.warning'); box.textContent=box.textContent">查询</button>
      <div class="warning-box"><span class="warning">2025年1月1日 至 ${date} 全部积分 90 分</span></div>
    </main>`,
    })
  );
  await points.goto(`${url}#/work/points`);
  await page.bringToFront();
  return points;
}

type Session = { page: Page; points: Page; panel: Awaited<ReturnType<typeof createPanel>>; opened: Page[] };
export type Extension = Session & { restart: () => Promise<Session> };

export const test = base.extend<{ extension: Extension }>({
  extension: async ({ playwright, headless, channel }, use, testInfo) => {
    const directory = mkdtempSync(join(tmpdir(), 'uni-law-e2e-'));
    const extension = join(directory, 'uni-law');
    const profile = join(directory, 'profile');
    const errors: string[] = [];
    const log: string[] = [];
    let context: BrowserContext | undefined;

    async function launch(url: string): Promise<Session> {
      context = await playwright.chromium.launchPersistentContext(profile, {
        channel,
        headless,
        offline: true,
        locale: 'zh-CN',
        args: [
          `--disable-extensions-except=${extension}`,
          `--load-extension=${extension}`,
          '--host-resolver-rules=MAP * ~NOTFOUND',
        ],
      });
      const page = context.pages()[0] ?? (await context.newPage());
      const opened: Page[] = [];
      context.on('console', msg => log.push(`${msg.type()} ${msg.text()}`));
      context.on('weberror', event => {
        const error = event.error();
        errors.push(error.message);
        log.push(error.stack || error.message);
      });
      await openList(page, url);
      const points = await openPoints(page);
      context.on('page', tab => {
        opened.push(tab);
        log.push('打开后台标签页');
      });
      return { page, points, panel: await createPanel(page, log), opened };
    }

    try {
      log.push('解压并校验安装包');
      const url = await unpack(directory);
      const session = await launch(url);
      await use({
        ...session,
        restart: () =>
          base.step('关闭 Chromium，再用同一份浏览器配置启动', async () => {
            log.push('重启浏览器');
            await context?.close();
            return launch(url);
          }),
      });
      expect(errors, '浏览器中出现未捕获异常').toEqual([]);
    } catch (error) {
      errors.push(String(error));
      throw error;
    } finally {
      try {
        await context?.close();
        if (testInfo.status !== testInfo.expectedStatus || errors.length) {
          const path = join(directory, 'browser.log');
          writeFileSync(path, [...log, ...errors].join('\n'));
          await testInfo.attach('browser.log', { path, contentType: 'text/plain' });
        }
      } finally {
        rmSync(directory, { recursive: true, force: true });
      }
    }
  },
});
