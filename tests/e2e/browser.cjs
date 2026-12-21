'use strict';

const assert = require('node:assert/strict');
const { mkdirSync, readFileSync, writeFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const JSZip = require('jszip');
const { chromium } = require('playwright');
const root = join(__dirname, '../..');
const manifest = require('../../manifest.json');
const base = new URL('.', manifest.content_scripts[0].matches[0]).href;
const fixture = join(__dirname, 'fixtures/list.html');

async function unpack(directory) {
  const file = join(root, 'dist', 'uni-law-' + manifest.version + '.zip');
  const zip = await JSZip.loadAsync(readFileSync(file), { checkCRC32: true });
  assert.ok(zip.file('uni-law/manifest.json'), '安装包缺少扩展清单');
  for (const entry of Object.values(zip.files)) {
    assert.match(entry.name, /^uni-law\/[\w./-]+$/);
    assert.ok(!entry.name.split('/').includes('..'));
    const dest = join(directory, entry.name);
    mkdirSync(dirname(dest), { recursive: true });
    const bytes = await entry.async('nodebuffer');
    const source = join(root, entry.name.slice('uni-law/'.length));
    assert.ok(bytes.equals(readFileSync(source)), entry.name + ' 与源码不一致，请先运行 pnpm build');
    writeFileSync(dest, bytes);
  }
}

async function until(description, check) {
  const deadline = Date.now() + 20000;
  do {
    const result = await check();
    if (result) return result;
    await delay(100);
  } while (Date.now() < deadline);
  throw new Error('等待超时，' + description);
}

// 面板位于 closed Shadow DOM，通过 Chromium 的无障碍树查找按钮并发送真实按键。
async function panel(context, page, log) {
  const cdp = await context.newCDPSession(page);
  const tree = async () => (await cdp.send('Accessibility.getFullAXTree')).nodes;
  return {
    async press(name) {
      log.push('操作 ' + name);
      const button = await until('可操作按钮「' + name + '」', async () =>
        (await tree()).find(node => node.role.value === 'button' && node.name?.value === name &&
          !node.properties.some(p => p.name === 'disabled' && p.value.value))
      );
      await cdp.send('DOM.focus', { backendNodeId: button.backendDOMNodeId });
      await page.keyboard.press('Space');
    },
    async expectText(text) {
      log.push('检查 ' + text);
      await until('面板显示「' + text + '」', async () =>
        (await tree()).some(node => node.role.value === 'StaticText' && node.name?.value.includes(text))
      );
    },
  };
}

async function runBrowser(directory, phase, log, scenario) {
  const extension = join(directory, 'uni-law');
  const context = await chromium.launchPersistentContext(join(directory, 'profile'), {
    channel: 'chromium',
    headless: true,
    offline: true,
    locale: 'zh-CN',
    args: [
      '--disable-extensions-except=' + extension,
      '--load-extension=' + extension,
      '--host-resolver-rules=MAP * ~NOTFOUND',
    ],
  });
  const page = context.pages()[0];
  try {
    log.push(phase);
    context.on('console', msg => log.push(msg.type() + ' ' + msg.text()));
    context.on('weberror', error => log.push(String(error.error())));
    const opened = [];
    context.on('page', tab => {
      opened.push(tab);
      log.push('打开后台标签页');
    });
    // 只有当前列表用本地页面应答。详情页保持离线，中断时还没有回执。
    await page.route(base, route => route.fulfill({ path: fixture, contentType: 'text/html; charset=utf-8' }));
    await page.goto(base + '#/publicityPage/more/index?columnTwo=offline');
    await scenario(page, await panel(context, page, log), opened);
  } catch (error) {
    mkdirSync('test-results', { recursive: true });
    await page.screenshot({ path: 'test-results/' + phase + '.png', timeout: 5000 })
      .catch(reason => log.push('截图失败 ' + reason.message));
    throw error;
  } finally {
    await context.close();
  }
}

module.exports = { unpack, until, runBrowser };
