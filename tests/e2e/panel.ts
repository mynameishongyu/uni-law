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
    async buttons() {
      return (await tree()).filter(node => node.role?.value === 'button').map(node => node.name?.value);
    },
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
            const content = this.closest('[data-slot="collapsible-content"]');
            const dot = this.parentElement?.querySelector('.task-pulse');
            return {
              mode: root.mode, focused: root.activeElement === this, colorScheme: style.colorScheme,
              text: this.textContent, pulse: dot && getComputedStyle(dot, '::before').animationDuration,
              x: box.x + box.width / 2, y: box.y + box.height / 2,
              expanded: content && content.clientHeight >= content.scrollHeight,
              fontSize: style.fontSize, border: style.borderLeftWidth,
              truncated: style.whiteSpace === 'nowrap' && style.textOverflow === 'ellipsis' && this.scrollWidth > this.clientWidth,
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
    async selectGoalMode(mode: '新增' | '总分') {
      await focus('combobox', '计分方式');
      const key = mode.charAt(0);
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key });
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
    async expectHistory(text: string) {
      log.push(`检查历史弹窗 ${text}`);
      await expect.poll(async () => (await this.measure('dialog', '历史记录')).text).toContain(text);
    },
  };
}
