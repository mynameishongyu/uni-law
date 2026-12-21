// @vitest-environment jsdom
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createRuntime } from '@/entrypoints/assistant.content/runtime';
import { createPoints } from '@/entrypoints/assistant.content/pages/points';
import { platform } from '@/utils/platform';

const day = '2026-01-10';
const options = { kind: 'total' as const, range: { start: day, end: day }, scope: null };
const summary = (score: string) => '2026年1月10日 至 2026年1月10日 全部积分 ' + score + ' 分';

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(day + 'T12:00:00+08:00'));
  window.history.replaceState(null, '', platform.POINTS);
  document.body.innerHTML = `
    <main class="work-points-content" data-current-user-id="sample">
      <div class="ant-picker-range"><input value="${day}"><input value="${day}"></div>
      <form><span class="ant-select-selection-item">全部积分</span></form>
      <button id="btn1">查询</button>
      <table></table>
      <div class="warning-box"><span class="warning">${summary('990')}</span></div>
    </main>`;
});

afterEach(() => {
  document.body.replaceChildren();
  window.history.replaceState(null, '', '/');
});

function query() {
  // jsdom 没有布局，模拟页中的所有元素都可见。
  const points = createPoints({
    ...createRuntime(),
    shown: (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)),
  });
  return points.queryScore(options);
}

test('积分查询等待最后一次更新稳定，正确读取千分位', async () => {
  const result = query();
  const box = document.querySelector('.warning')!;
  box.textContent = summary('999');
  await vi.advanceTimersByTimeAsync(600);
  box.textContent = summary('1,002');
  await vi.advanceTimersByTimeAsync(1200);
  expect(await result).toEqual({ date: day, total: 1002, range: options.range });
});

test('积分没有新增但列表已刷新时，允许按原分数结算', async () => {
  const result = query();
  document.querySelector('table')!.createTBody();
  await vi.advanceTimersByTimeAsync(1200);
  expect(await result).toEqual({ date: day, total: 990, range: options.range });
});

test('没有刷新证据时等待查询超时，旧数字不能当作本次回执', async () => {
  const result = query();
  await vi.advanceTimersByTimeAsync(12_000);
  expect(await result).toEqual({ error: expect.stringContaining('未确认积分页已更新') });
});

test('积分查询期间切换账号，放弃本次结果', async () => {
  const result = query();
  document.querySelector('main')!.dataset.currentUserId = 'other';
  document.querySelector('.warning')!.textContent = summary('2,000');
  await vi.advanceTimersByTimeAsync(200);
  expect(await result).toEqual({ error: expect.stringContaining('账号或日期已变化') });
});
