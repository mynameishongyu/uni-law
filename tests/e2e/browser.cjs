'use strict';

const assert = require('node:assert/strict');
const { tmpdir } = require('node:os');
const { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const JSZip = require('jszip');
const { chromium } = require('playwright');
const root = join(__dirname, '../..');
const output = join(root, '.output/chrome-mv3');
const manifest = require(join(output, 'manifest.json'));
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
    const source = join(entry.name === 'uni-law/LICENSE' ? root : output, entry.name.slice('uni-law/'.length));
    assert.ok(bytes.equals(readFileSync(source)), entry.name + ' 与当前构建不一致，请先运行 pnpm build');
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
  async function find(role, name) {
    return until('找到控件 ' + (name || role), async () =>
      (await tree()).find(node => node.role.value === role && (!name || node.name?.value === name) &&
        !node.properties?.some(p => p.name === 'disabled' && p.value.value))
    );
  }
  async function focus(role, name) {
    const node = await find(role, name);
    await cdp.send('DOM.focus', { backendNodeId: node.backendDOMNodeId });
  }
  return {
    // 从 Chromium 的无障碍节点读取真实布局，无需开放扩展的 Shadow Root。
    async measure(role, name) {
      const node = await find(role, name);
      const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: node.backendDOMNodeId });
      try {
        const { result, exceptionDetails } = await cdp.send('Runtime.callFunctionOn', {
          objectId: object.objectId,
          returnByValue: true,
          functionDeclaration: `function () {
            const root = this.getRootNode();
            const box = this.getBoundingClientRect();
            const style = getComputedStyle(this);
            const thumb = this.querySelector('[data-slot="switch-thumb"]');
            return {
              mode: root.mode, focused: root.activeElement === this, colorScheme: style.colorScheme,
              x: box.x + box.width / 2, y: box.y + box.height / 2,
              fontSize: style.fontSize, border: style.borderLeftWidth,
              thumb: thumb && thumb.getBoundingClientRect().left - box.left,
            };
          }`,
        });
        assert.ok(!exceptionDetails, exceptionDetails?.text);
        return result.value;
      } finally {
        await cdp.send('Runtime.releaseObject', { objectId: object.objectId });
      }
    },
    async press(name, role = 'button') {
      log.push('操作 ' + name);
      await focus(role, name);
      await page.keyboard.press('Space');
    },
    async setTarget(value) {
      log.push('设置目标 ' + value);
      await focus('textbox');
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('Backspace');
      if (value) await page.keyboard.insertText(value);
    },
    async checked(name) {
      const node = await find('switch', name);
      return node.properties.find(p => p.name === 'checked')?.value.value === 'true';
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
    const errors = [];
    context.on('console', msg => log.push(msg.type() + ' ' + msg.text()));
    context.on('weberror', event => {
      const error = event.error();
      errors.push(error.message);
      log.push(error.stack || error.message);
    });
    const opened = [];
    context.on('page', tab => {
      opened.push(tab);
      log.push('打开后台标签页');
    });
    // 只有当前列表用本地页面应答。详情页保持离线，中断时还没有回执。
    await page.route(base, route => route.fulfill({ path: fixture, contentType: 'text/html; charset=utf-8' }));
    await page.goto(base + '#/publicityPage/more/index?columnTwo=offline');
    await scenario(page, await panel(context, page, log), opened);
    assert.deepEqual(errors, [], '浏览器中出现未捕获异常');
  } catch (error) {
    mkdirSync('test-results', { recursive: true });
    await page.screenshot({ path: 'test-results/' + phase + '.png', timeout: 5000 })
      .catch(reason => log.push('截图失败 ' + reason.message));
    throw error;
  } finally {
    await context.close();
  }
}

async function withExtension(t, scenario) {
  const directory = mkdtempSync(join(tmpdir(), 'uni-law-e2e-'));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const log = [];
  let stage = 'unpack';
  try {
    await unpack(directory);
    await scenario((phase, run) => {
      stage = phase;
      return runBrowser(directory, phase, log, run);
    });
  } catch (error) {
    mkdirSync('test-results', { recursive: true });
    writeFileSync('test-results/' + stage + '.log', [...log, error.stack].join('\n'));
    throw error;
  }
}

module.exports = { until, withExtension };
