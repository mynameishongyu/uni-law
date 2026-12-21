import { expect, type Page } from '@playwright/test';

export async function until<T>(message: string, check: () => T | Promise<T>): Promise<NonNullable<T>> {
  let value: T | undefined;
  await expect
    .poll(
      async () => {
        value = await check();
        return Boolean(value);
      },
      { message }
    )
    .toBe(true);
  if (value == null) throw new Error(message);
  return value;
}

// 面板位于 closed Shadow DOM，通过 Chromium 的无障碍树查找按钮并发送真实按键。
export async function createPanel(page: Page, log: string[]) {
  const cdp = await page.context().newCDPSession(page);
  const tree = async () => (await cdp.send('Accessibility.getFullAXTree')).nodes;
  async function find(role: string, name?: string) {
    return until(`找到控件 ${name || role}`, async () =>
      (await tree()).find(
        node =>
          node.role?.value === role &&
          (!name || node.name?.value === name) &&
          !node.properties?.some(p => p.name === 'disabled' && p.value.value)
      )
    );
  }
  async function focus(role: string, name?: string) {
    const node = await find(role, name);
    await cdp.send('DOM.focus', { backendNodeId: node.backendDOMNodeId });
  }
  return {
    // 从 Chromium 的无障碍节点读取真实布局，无需开放扩展的 Shadow Root。
    async measure(role: string, name?: string) {
      const node = await find(role, name);
      const { object } = await cdp.send('DOM.resolveNode', { backendNodeId: node.backendDOMNodeId });
      if (!object.objectId) throw new Error('控件已失效');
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
        expect(exceptionDetails, exceptionDetails?.text).toBeUndefined();
        return result.value;
      } finally {
        await cdp.send('Runtime.releaseObject', { objectId: object.objectId });
      }
    },
    async press(name: string, role = 'button') {
      log.push(`操作 ${name}`);
      await focus(role, name);
      await page.keyboard.press('Space');
    },
    async setTarget(value: string) {
      log.push(`设置目标 ${value}`);
      await focus('textbox');
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.press('Backspace');
      if (value) await page.keyboard.insertText(value);
    },
    async checked(name: string) {
      const node = await find('switch', name);
      return node.properties?.find(p => p.name === 'checked')?.value.value === 'true';
    },
    async expectText(text: string) {
      log.push(`检查 ${text}`);
      await until(`面板显示「${text}」`, async () =>
        (await tree()).some(node => node.role?.value === 'StaticText' && node.name?.value.includes(text))
      );
    },
  };
}
