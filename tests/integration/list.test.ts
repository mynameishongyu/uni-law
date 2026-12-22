// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, expect, test, vi } from 'vitest';
import { installCapture } from '@/content/capture';
import { createNavigation } from '@/content/navigation';
import { createList } from '@/content/pages/list';
import { createRecovery } from '@/content/recovery';
import { createRunner } from '@/content/runner';
import { createRuntime } from '@/content/runtime';
import { platform } from '@/platform';

const detail = `${platform.DETAIL}index?articleId=1`;
const header = 'publicity-more-right-cart-list-header';
const list = createList({
  ...createRuntime(),
  shown: selector => Array.from(document.querySelectorAll<HTMLElement>(selector)),
  visible: (element): element is HTMLElement => element instanceof HTMLElement && !element.hidden,
});

beforeAll(installCapture);
beforeEach(() => {
  vi.useFakeTimers();
  window.history.replaceState(null, '', `/web/${platform.LIST}index`);
  document.body.innerHTML = `<div class="${header}"><span>模拟标题</span></div>`;
});
afterEach(() => {
  window.dispatchEvent(new Event('pagehide'));
  document.body.replaceChildren();
});

test('没有链接时解析异步打开的详情，随后恢复原来的 window.open', async () => {
  const row = document.querySelector('div')!;
  const original = window.open;
  row.onclick = () => setTimeout(() => window.open(detail), 50);
  const result = list.getTarget(row);
  await vi.advanceTimersByTimeAsync(50);
  expect(await result).toBe(new URL(detail, location.href).href);
  expect(window.open).toBe(original);
  expect(row.hasAttribute('data-uni-law-destination')).toBe(false);
});

test.each(['超时', '取消', '多条地址', '页面切换'])('详情解析遇到%s时恢复页面并放弃结果', async scenario => {
  const row = document.querySelector('div')!;
  const original = window.open;
  if (scenario === '多条地址')
    row.onclick = () => {
      window.open(detail);
      window.open(`${detail}2`);
    };
  const result = list.getTarget(row);
  if (scenario === '取消') row.dispatchEvent(new Event('uni-law:cancel'));
  if (scenario === '页面切换') window.dispatchEvent(new Event('pagehide'));
  await vi.advanceTimersByTimeAsync(1500);
  expect(await result).toBeNull();
  expect(window.open).toBe(original);
  expect(vi.getTimerCount()).toBe(0);
});

test('扩展失效立即终止详情地址解析，恢复 window.open 并清除等待', async () => {
  const controller = new AbortController();
  const current = createList(createRuntime(controller.signal));
  const row = document.querySelector('div')!;
  const original = window.open;
  const result = current.getTarget(row);
  expect(window.open).not.toBe(original);
  controller.abort();
  await expect(result).resolves.toBeNull();
  expect(window.open).toBe(original);
  expect(vi.getTimerCount()).toBe(0);
});

test('同名文章以链接区分，已读标记变化不改变正文签名', async () => {
  const row = document.querySelector('div')!;
  row.innerHTML = `<a href="${detail}">相同标题</a>`;
  const before = list.snapshot();
  expect(await list.getTarget(row)).toBe(new URL(detail, location.href).href);
  row.insertAdjacentHTML('beforeend', '<i>已读</i>');
  expect(list.snapshot()).toMatchObject({ signature: before.signature, count: 1 });
  row.querySelector('a')!.href = `${detail}2`;
  expect(list.snapshot().signature).not.toBe(before.signature);
});

test('分页器缺失、栏目切换或正文替换期间不能跨页采纳已读标记', () => {
  const runtime = createRuntime();
  const services = { runtime, list, recovery: createRecovery(list) };
  const nav = createNavigation(services, { stop: vi.fn(), pause: vi.fn(), finish: vi.fn() });
  const runner = createRunner(services, { render: vi.fn(), repaint: vi.fn() });
  document.body.insertAdjacentHTML(
    'beforeend',
    '<ul class="ant-pagination"><li class="ant-pagination-item-active">1</li></ul><span class="ant-breadcrumb">栏目甲</span>'
  );
  runner.control('idle', { target: '', kind: 'delta', multi: false });
  const task = runner.state().task!;
  const initial = list.snapshot();
  expect(nav.verifiedReads(task, initial)).toEqual([false]);
  document.querySelector('ul')!.remove();
  expect(nav.verifiedReads(task, list.snapshot())).toBeUndefined();
  expect(nav.verifiedReads(task, { ...initial, column: '栏目乙' })).toBeUndefined();
  expect(nav.verifiedReads(task, { ...initial, signature: 'other' })).toBeUndefined();
});
