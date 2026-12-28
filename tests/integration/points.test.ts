// @vitest-environment jsdom
import { webcrypto } from 'node:crypto';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { createPoints } from '@/content/pages/points';
import { createRuntime } from '@/content/runtime';
import { platform } from '@/platform';

const day = '2026-01-10';
const options = { range: { start: day, end: day }, scope: 'tab:1' };
const summary = (score: string) => `2026年1月10日 至 2026年1月10日 全部积分 ${score} 分`;

beforeEach(() => {
  vi.useFakeTimers();
  // jsdom 的 AbortSignal.timeout 使用原生时钟，让积分超时和轮询共享测试时钟。
  vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException('Timed out', 'TimeoutError')), ms);
    return controller.signal;
  });
  vi.setSystemTime(new Date(`${day}T12:00:00+08:00`));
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

function pointsPage(signal?: AbortSignal) {
  return createPoints({
    ...createRuntime(signal),
    shown: (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)),
  });
}

function query() {
  return pointsPage().queryScore(options);
}

test('积分页先显示空表单，日期和积分类型分步就绪后只查询一次', async () => {
  const points = pointsPage();
  const click = vi.fn();
  document.querySelector('#btn1')!.addEventListener('click', click);
  const dates = document.querySelectorAll('input');
  const type = document.querySelector('.ant-select-selection-item')!;
  type.remove();
  for (const input of dates) input.value = '';
  await expect(points.queryScore(options)).resolves.toMatchObject({ waiting: true });
  document.querySelector('form')!.append(type);
  await expect(points.queryScore(options)).resolves.toMatchObject({ waiting: true });
  for (const input of dates) input.value = day;
  const spinner = document.createElement('div');
  spinner.className = 'ant-spin-spinning';
  document.querySelector('main')!.append(spinner);
  await expect(points.queryScore(options)).resolves.toMatchObject({ waiting: true });
  expect(click).not.toHaveBeenCalled();
  spinner.remove();
  const result = points.queryScore(options);
  document.querySelector('table')!.createTBody();
  await vi.advanceTimersByTimeAsync(1200);
  expect(await result).toEqual({ date: day, total: 990, range: options.range });
  expect(click).toHaveBeenCalledTimes(1);
});

test('已选择其他积分类型时提示核对，不点击查询', async () => {
  const click = vi.fn();
  document.querySelector('#btn1')!.addEventListener('click', click);
  document.querySelector('.ant-select-selection-item')!.textContent = '阅读积分';
  await expect(query()).resolves.toEqual({ error: expect.stringContaining('全部积分') });
  expect(click).not.toHaveBeenCalled();
});

test('积分页的日期与任务区间不符时暂停，不触发查询', async () => {
  const click = vi.fn();
  document.querySelector('#btn1')!.addEventListener('click', click);
  document.querySelector('input')!.value = '2026-01-01';
  await expect(query()).resolves.toEqual({ error: expect.stringContaining('查询区间发生变化') });
  expect(click).not.toHaveBeenCalled();
});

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
  expect(await result).toEqual({ error: expect.stringContaining('未确认积分页已更新'), retry: 'query' });
});

test('积分查询期间切换账号，放弃本次结果', async () => {
  const result = query();
  document.querySelector('main')!.dataset.currentUserId = 'other';
  document.querySelector('.warning')!.textContent = summary('2,000');
  await vi.advanceTimersByTimeAsync(200);
  expect(await result).toEqual({ error: expect.stringContaining('账号或日期已变化') });
});

test('离开积分页时立即释放观察器，回来后仍需新的刷新证据', async () => {
  const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
  const points = pointsPage();
  const first = points.queryScore(options);
  document.querySelector('.warning')!.textContent = summary('1,000');
  await vi.advanceTimersByTimeAsync(600);
  points.cancel();
  await expect(first).resolves.toEqual({ error: expect.stringContaining('取消') });
  expect(disconnect).toHaveBeenCalledTimes(1);
  const next = points.queryScore(options);
  await vi.advanceTimersByTimeAsync(12_000);
  await expect(next).resolves.toEqual({
    error: expect.stringContaining('未确认积分页已更新'),
    retry: 'query',
  });
});

test('扩展失效后取消正在等待的积分查询，并拒绝再次点击', async () => {
  const controller = new AbortController();
  const points = pointsPage(controller.signal);
  const click = vi.spyOn(document.querySelector('button')!, 'click');
  const result = points.queryScore(options);
  controller.abort();
  await expect(result).resolves.toEqual({ error: expect.stringContaining('取消') });
  await expect(points.queryScore(options)).resolves.toHaveProperty('error');
  expect(click).toHaveBeenCalledTimes(1);
});

test('账号校验尚未返回时离开并重进积分页，旧查询不点击按钮', async () => {
  vi.stubGlobal('crypto', webcrypto);
  const points = pointsPage();
  const scope = `account:${await platform.fingerprint('sample')}`;
  const click = vi.spyOn(document.querySelector('button')!, 'click');
  const result = points.queryScore({ ...options, scope });
  points.cancel();
  await expect(result).resolves.toHaveProperty('error');
  expect(click).not.toHaveBeenCalled();
});

test('账号校验期间并发查询只点击一次，结束后可再次查询', async () => {
  vi.stubGlobal('crypto', webcrypto);
  const points = pointsPage();
  const scope = `account:${await platform.fingerprint('sample')}`;
  const click = vi.fn();
  document.querySelector('#btn1')!.addEventListener('click', click);
  const first = points.queryScore({ ...options, scope });
  const second = points.queryScore({ ...options, scope });
  await vi.waitFor(() => expect(click).toHaveBeenCalled());
  document.querySelector('.warning')!.textContent = summary('1,002');
  await vi.advanceTimersByTimeAsync(13000);
  expect(await first).toMatchObject({ total: 1002 });
  expect(await second).toEqual({ waiting: true });
  expect(click).toHaveBeenCalledTimes(1);
  const next = points.queryScore(options);
  await vi.advanceTimersByTimeAsync(12000);
  expect(await next).toHaveProperty('error');
  expect(click).toHaveBeenCalledTimes(2);
});

test('账号不符、按钮缺失、查询超时都释放查询权', async () => {
  vi.stubGlobal('crypto', webcrypto);
  const points = pointsPage();
  expect(await points.queryScore({ ...options, scope: 'account:other' })).toMatchObject({
    error: expect.stringContaining('账号不一致'),
  });
  const btn = document.querySelector('button')!;
  const parent = btn.parentElement!;
  btn.remove();
  expect(await points.queryScore(options)).toMatchObject({ waiting: true });
  parent.append(btn);
  btn.disabled = true;
  expect(await points.queryScore(options)).toMatchObject({ error: expect.stringContaining('按钮') });
  btn.disabled = false;
  const timeout = points.queryScore(options);
  await vi.advanceTimersByTimeAsync(12000);
  expect(await timeout).toHaveProperty('error');
  const success = points.queryScore(options);
  document.querySelector('.warning')!.textContent = summary('1,000');
  await vi.advanceTimersByTimeAsync(1300);
  expect(await success).toMatchObject({ total: 1000 });
});
