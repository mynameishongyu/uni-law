import { expect, test, vi } from 'vitest';
import { panelView } from '@/panel/view-model';
import { content, stubRequest } from '../helpers/extension';
import { listSnapshot } from '../helpers/list';

function navigation() {
  const { app } = content();
  const reasons: string[] = [];
  const nav = app.createNavigation({
    pause: (_, reason) => reasons.push(reason),
    stop: reason => reasons.push(reason),
  });
  const s = {
    ...listSnapshot([{}]),
    page: '35',
    bar: {} as HTMLElement,
    column: '法治信息',
    selected: 'A',
    signature: '35-A',
  };
  app.list.snapshot = () => s;
  const runner = app.createRunner({ render() {}, repaint() {} });
  runner.control('idle', { target: '', kind: 'delta', multi: false });
  const t = runner.state().task!;
  nav.bindPage(t, s);
  return { app, t, s, nav, reasons };
}

test('翻页后只计算新页回执，同页查询和恢复不会把进度重置', () => {
  const { app, nav, t, s } = navigation();
  t.seen.add('第一页文章');
  t.stats.confirmed = 1;
  t.position = { kind: 'flip', target: '36', at: 0 };
  const next = {
    ...s,
    page: '36',
    signature: '36-A',
    list: listSnapshot([1, 2]).list,
    readFlags: [false, false],
  };
  const display = (task = t) =>
    panelView(next, { task, notice: '', inputError: false }, { ready: true }).display;
  expect(display().position).toContain('第 35 页');
  nav.transition(t, next, 2000);
  expect(display()).toMatchObject({ value: 0, done: 0, total: 2, position: 'A · 第 36 页' });
  t.seen.add('第二页文章');
  t.stats.confirmed++;
  t.cursor = 1;
  t.position = { kind: 'query', at: 2000, tries: 0, last: 0 };
  nav.transition(t, next, 4000);
  expect(display()).toMatchObject({ value: 1, done: 1, total: 2 });
  const saved = {
    ...app.recovery.pack(t),
    version: 2,
    run: t.run,
    route: 'r',
    seen: [...t.seen],
    confirmed: 2,
    missed: 0,
  };
  const restored = app.recovery.restore({ saved, stats: t.stats }, t.account);
  expect(display(restored)).toMatchObject({ value: 1, done: 1, total: 2 });
});

test('文章已就绪时延迟 15 秒或 60 秒检查翻页和刷新不误暂停', () => {
  for (const ms of [14999, 15000, 60000]) {
    const { nav, s, t, reasons } = navigation();
    t.position = { kind: 'query', at: 0, tries: 0, last: 0 };
    nav.transition(t, s, ms);
    expect(t.position.kind).toBe('ready');
    t.position = { kind: 'flip', target: '36', at: 0 };
    nav.transition(t, { ...s, page: '36', signature: '36-A' }, ms);
    expect(t.page).toBe('36');
    expect(t.position.kind).toBe('ready');
    expect(reasons).toStrictEqual([]);
  }
});

test('仍是旧正文、栏目或分页器缺失时不把临时状态作为完成证据', () => {
  const { nav, s, t, reasons } = navigation();
  for (const patch of [
    { column: '' },
    { selected: '' },
    { page: '1', bar: null },
    { valid: false, column: '其他' },
  ]) {
    const temp = { ...s, ...patch };
    expect(nav.incomplete(t, temp)).toBeTruthy();
    expect(nav.changedColumn(t, temp)).toBeFalsy();
  }
  expect(nav.changedColumn(t, { ...s, selected: 'B' })).toBeTruthy();
  t.position = { kind: 'flip', target: '36', at: 0 };
  nav.transition(t, { ...s, page: '36' }, 60000);
  expect(reasons[0]).toMatch(/翻页未确认/);
  expect(t.page).toBe('35');
});

test('切栏完成后即使延迟一分钟也先核验稳定的目标正文', () => {
  const { nav, s, t, reasons } = navigation();
  t.stats.confirmed = 1;
  t.seen.add('旧栏目文章');
  t.place = { key: 'A', section: '法律', label: 'A' };
  t.position = { kind: 'switch', target: { key: 'B', section: '法律', label: '动态' }, at: 0, previous: 1 };
  t.visited = new Set(['A']);
  const target = { ...s, page: '1', signature: '1-B', selected: 'B', column: '法律' };
  nav.waitColumn(t, target, 60000);
  nav.waitColumn(t, target, 61000);
  expect(reasons).toStrictEqual([]);
  expect(t.selected).toBe('B');
  expect(t.pageChecks).toEqual({ confirmedBefore: 1, seenBefore: 1, total: 1 });
  expect(t.position.kind).toBe('ready');
  expect(t.cursor).toBe(0);
  expect(t.visited.size).toBe(2);
});

test('切换到目标栏目后正文持续变化，达到等待上限时暂停并保留原页', () => {
  const { nav, s, t, reasons } = navigation();
  t.position = { kind: 'switch', target: { key: 'B', section: '法律', label: '动态' }, at: 0 };
  const target = { ...s, selected: 'B', column: '法律', page: '1' };
  for (let i = 1; i <= 22; ++i) {
    nav.waitColumn(t, { ...target, signature: `B-${i}` }, i * 1000);
  }
  expect(reasons).toEqual([expect.stringContaining('未确认「动态」')]);
  expect(t.position).toMatchObject({ kind: 'switch', timedOut: true });
  expect(t.page).toBe('35');
});

test('恢复进度时正文持续变化，不能无限重置等待时间', async () => {
  const { app, t, s, nav } = navigation();
  const now = vi.spyOn(Date, 'now');
  const pause = vi.fn();
  t.position = { kind: 'locate', since: 0 };
  for (let i = 1; i <= 20; ++i) {
    now.mockReturnValue(i * 1000);
    await app.recovery.locate(t, { ...s, signature: `A-${i}` }, nav, () => true, pause);
  }
  expect(pause).toHaveBeenCalledExactlyOnceWith(t, expect.stringContaining('第 35 页'));
  expect(t.position.kind).toBe('locate');
});

test.each(['delta', 'total'] as const)('填写目标后查分失败会暂停，不打开文章 · %s', async kind => {
  const { app } = content();
  const page = listSnapshot([{}]);
  app.list.snapshot = () => page;
  const calls: string[] = [];
  app.runtime.request = stubRequest(async action => {
    calls.push(action);
    if (action === 'status') return { pending: 0, confirmed: 0, missed: 0 };
    if (action === 'score') return { error: '积分页未响应' };
    return true;
  });
  const runner = app.createRunner({ render() {}, repaint() {} });
  runner.control('idle', { target: '25', kind, multi: false });
  runner.tick(page);
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(runner.state().task).toMatchObject({ mode: 'paused', hint: '积分页未响应' });
  expect(calls).not.toContain('open');
});

test('不限分时逐次核对分差，查分中断后仍沿用原起始分，不等待所有详情页关闭', async () => {
  const { app } = content();
  const date = app.goals.today(Date.now());
  const range = { start: date, end: date };
  const page = listSnapshot([{}, {}]);
  app.list.snapshot = () => page;
  let confirmed = 0;
  let pending = 0;
  const totals = [90, null, 107];
  app.runtime.request = stubRequest(async kind => {
    if (kind === 'status') return { pending, confirmed, missed: 0 };
    if (kind === 'score') {
      const total = totals.shift();
      return total == null ? { error: '积分页暂时不可用' } : { date, range, total };
    }
    return true;
  });
  const runner = app.createRunner({ render() {}, repaint() {} });
  runner.control('idle', { target: '', kind: 'total', multi: false });
  const t = runner.state().task!;
  const tick = async () => {
    runner.tick(page);
    await new Promise<void>(resolve => setImmediate(resolve));
    return panelView(page, runner.state(), { ready: true }).outcomes?.points;
  };
  expect(await tick()).toBe('0');
  t.cursor = 2;
  t.seen = new Set(['1', '2']);
  confirmed = pending = 1;
  expect(await tick()).toBe('未获取');
  expect(t.mode).toBe('running');
  expect(await tick()).toBe('未获取');
  pending = 0;
  confirmed = 2;
  expect(await tick()).toBe('+17');
  expect(t.goal?.base).toBe(90);
  expect(t.reached).toBeUndefined();
});

test('有在途文章时先验证原积分，再等回执查分，达标不派发下一篇', async () => {
  const { app } = content();
  const date = app.goals.today(Date.now()),
    range = { start: date, end: date };
  const s = { ...listSnapshot([{}, {}]), selected: 'A', signature: 'entries' };
  app.list.snapshot = () => s;
  const sequence: string[] = [];
  let pending = 1;
  app.runtime.request = stubRequest(async kind => {
    if (kind === 'status') return { pending, confirmed: 1 - pending, missed: 0 };
    if (kind === 'score') {
      sequence.push(kind);
      return { date, range, total: pending ? 90 : 100 };
    }
    if (kind === 'end' || kind === 'open') sequence.push(kind);
    return true;
  });
  const runner = app.createRunner({ render() {}, repaint() {} });
  runner.control('idle', { target: '10', kind: 'delta', multi: false });
  const t = runner.state().task!;
  t.registration = 'active';
  t.cursor = 1;
  t.seen.add('1');
  Object.assign(t.goal!, { base: 90, total: 90, range, check: 'resume' });
  runner.tick(s);
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(t.goal!.check).toBe('article');
  pending = 0;
  runner.tick(s);
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(sequence).toStrictEqual(['score', 'score', 'end']);
  expect(t.reached).toBe(true);
});
