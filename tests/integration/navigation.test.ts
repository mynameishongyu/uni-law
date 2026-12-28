import { expect, test, vi } from 'vitest';
import { diagnostic } from '@/content/diagnostics';
import { bindPage, changedColumn, incomplete, matchesPage, takeNavigationRetry } from '@/content/list-state';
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
  bindPage(t, s);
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
    expect(incomplete(t, temp)).toBeTruthy();
    expect(changedColumn(t, temp)).toBeFalsy();
  }
  expect(changedColumn(t, { ...s, selected: 'B' })).toBeTruthy();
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

test.each([0, 1])('等待已读标记超时只记录实际发出的列表查询次数 · %i 次', async times => {
  const { app } = content();
  const page = listSnapshot([{}]);
  app.list.snapshot = () => page;
  const click = vi.fn();
  app.list.queryButton = () => ({ click }) as unknown as HTMLElement;
  app.runtime.request = stubRequest(async kind =>
    kind === 'status' ? { pending: 0, confirmed: 1, missed: 0 } : true
  );
  const runner = app.createRunner({ render() {}, repaint() {} });
  runner.control('idle', { target: '', kind: 'delta', multi: false });
  const t = runner.state().task!;
  Object.assign(t, { goal: null, cursor: 1, seen: new Set(['1']) });
  const now = vi.spyOn(Date, 'now');
  for (const seconds of times ? [0, 10, 12, 60] : [0, 60]) {
    now.mockReturnValue(1000 + seconds * 1000);
    runner.tick(page);
    await new Promise<void>(resolve => setImmediate(resolve));
  }
  expect(click).toHaveBeenCalledTimes(times);
  expect(t.mode).toBe('running');
  expect(t.deferReads).toBe(true);
  expect(t.readQueries).toBe(times);
  runner.tick(page);
  await new Promise<void>(resolve => setImmediate(resolve));
  expect(t.mode).toBe('done');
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

test('第 27 页恢复超时后继续会重新查询一次，返回首页后跳回，完整匹配才恢复', () => {
  const { app } = content();
  const jump = vi.fn(() => true);
  const click = vi.fn();
  app.list.gotoPage = jump;
  app.list.queryButton = () => ({ click }) as unknown as HTMLElement;
  const original = {
    ...listSnapshot(Array(10).fill({})),
    page: '27',
    bar: {} as HTMLElement,
    selected: 'B',
    column: '工作动态',
    signature: 'original',
  };
  let page = original;
  app.list.snapshot = () => page;
  const runner = app.createRunner({ repaint() {}, render() {} });
  runner.control('idle', { kind: 'delta', target: '', multi: false });
  const t = runner.state().task!;
  t.cursor = 10;
  const pause = vi.fn((task, reason) => {
    task.mode = 'paused';
    task.pauseKind = 'auto';
    task.pauseReason = reason;
  });
  const nav = app.createNavigation({ pause });
  nav.advance(t, original, 1000);
  nav.advance(t, original, 11001);
  expect(click).toHaveBeenCalledOnce();
  page = { ...original, signature: 'reordered' };
  nav.transition(t, page, 31002);
  expect(t.pauseReason).toContain('恢复原筛选和排序');
  expect(t.mode).toBe('paused');
  expect(nav.verifiedReads(t, page)).toBeUndefined();
  const clock = vi.spyOn(Date, 'now').mockReturnValue(32000);
  runner.control('paused');
  expect(t.mode).toBe('running');
  nav.transition(t, { ...page, valid: false, loading: true }, 33000);
  expect(click).toHaveBeenCalledOnce();
  nav.transition(t, page, 34000);
  nav.transition(t, page, 34500);
  expect(click).toHaveBeenCalledTimes(2);
  expect(t.position.kind).toBe('query');
  nav.transition(t, { ...page, page: '1' }, 94000);
  expect(jump).toHaveBeenCalledExactlyOnceWith(page.bar, '27');
  expect(diagnostic(t)).toMatch(/目标第 27 页，实际第 1 页.*栏目一致.*文章不符.*跳页 1 次/);
  nav.transition(t, { ...page, loading: true, valid: false }, 96000);
  expect(diagnostic(t)).toContain('加载中');
  expect(t.position.kind).toBe('query');
  nav.transition(t, original, 96500);
  expect(t.position.kind).toBe('ready');
  expect(t.cursor).toBe(10);
  expect(pause).toHaveBeenCalledOnce();
  expect(t.trace?.map(step => step.text).join(' ')).toMatch(/重新查询.*恢复页码.*确认原列表/);
  clock.mockRestore();
});

test('查询后页面一直停在首页，后台晚唤醒也不能无限重试', () => {
  const { app, t, s } = navigation();
  const jump = vi.fn(() => true);
  app.list.gotoPage = jump;
  const pause = vi.fn();
  const nav = app.createNavigation({ pause });
  t.position = { kind: 'query', at: 1000, tries: 0, last: 0 };
  const first = { ...s, page: '1', signature: 'first' };
  nav.transition(t, first, 61000);
  nav.transition(t, first, 121000);
  expect(jump).toHaveBeenCalledOnce();
  expect(pause).toHaveBeenCalledOnce();
  expect(t.position.timedOut).toBe(true);
});

test('同一个详情编号可忽略跟踪参数，标题、编号、外站链接和重复编号均不得放宽', () => {
  const { app } = content();
  const get = (href: string, title = '文章') => {
    const row = {
      innerText: title,
      children: [],
      querySelector: () => ({ href }),
      getClientRects: () => [{}],
    };
    vi.stubGlobal('document', {
      querySelectorAll: (sel: string) => (sel.endsWith('list-header') ? [row] : []),
    });
    vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }));
    return app.list.snapshot();
  };
  const url = new URL(`${app.platform.DETAIL}index?articleId=abc`, location.href).href;
  const first = get(url);
  expect(first.legacySignature()).toBe(JSON.stringify([['文章', url]]));
  expect(get(`${url}&from=list`).signature).toBe(first.signature);
  expect(get(`${url}&articleId=abc`).signature).not.toBe(first.signature);
  expect(get(url, '另一篇').signature).not.toBe(first.signature);
  expect(get(`${url}2`).signature).not.toBe(first.signature);
  expect(get(url.replace(location.origin, 'https://example.org')).signature).not.toBe(first.signature);
});

test('继续时查询按钮还未就绪，等待可用后只触发一次查询', () => {
  const { app, t, s } = navigation();
  const click = vi.fn();
  const button = { click } as unknown as HTMLElement;
  app.list.queryButton = vi.fn().mockReturnValueOnce(undefined).mockReturnValue(button);
  const pause = vi.fn();
  const nav = app.createNavigation({ pause });
  const stale = { ...s, signature: 'other' };
  t.position = { kind: 'query', at: 1000, last: 0, tries: 0, retry: true };
  nav.transition(t, stale, 2000);
  expect(pause).not.toHaveBeenCalled();
  nav.transition(t, stale, 3000);
  nav.transition(t, stale, 4000);
  expect(click).toHaveBeenCalledOnce();
  nav.transition(t, s, 6000);
  expect(t.position.kind).toBe('ready');
});

test('运行中整页刷新，原栏目暂无分页，自动恢复时能重新查询并跳回原页', async () => {
  const { app, t: original, s } = navigation();
  const click = vi.fn();
  const jump = vi.fn(() => true);
  app.list.queryButton = () => ({ click }) as unknown as HTMLElement;
  app.list.gotoPage = jump;
  const pause = vi.fn();
  const nav = app.createNavigation({ pause });
  const saved = {
    ...app.recovery.pack(original),
    version: 2,
    run: original.run,
    route: 'saved',
    signature: await app.platform.fingerprint(s.signature),
    seen: [],
    confirmed: 0,
    missed: 0,
  };
  const t = app.recovery.restore({ saved, stats: original.stats }, original.account);
  const empty = { ...s, ...listSnapshot([]), column: s.column, selected: s.selected, empty: true };
  const start = Date.now();
  const clock = vi.spyOn(Date, 'now');
  const locate = async (ms: number, snapshot: typeof empty) => {
    clock.mockReturnValue(start + ms);
    await app.recovery.locate(t, snapshot, nav, () => true, pause);
  };
  await locate(2000, { ...empty, valid: false, loading: true });
  await locate(3000, { ...empty, column: '其他栏目' });
  expect(click).not.toHaveBeenCalled();
  await locate(4000, empty);
  await locate(5000, empty);
  await locate(6000, empty);
  expect(click).toHaveBeenCalledOnce();
  expect(t.position.kind).toBe('locate');
  const first = { ...s, page: '1', signature: 'first' };
  await locate(7000, first);
  await locate(8000, first);
  expect(jump).toHaveBeenCalledExactlyOnceWith(s.bar, '35');
  await locate(9000, s);
  await locate(10000, s);
  expect(t.position.kind).toBe('ready');
  expect(pause).not.toHaveBeenCalled();
});

test('已确认原页但没有查询按钮时限时等待，超时后延迟核对而不阻塞翻页', () => {
  const { app, t, s } = navigation();
  app.list.queryButton = () => undefined;
  const pause = vi.fn();
  const nav = app.createNavigation({ pause });
  nav.advance(t, s, 1000);
  nav.advance(t, s, 11000);
  nav.advance(t, s, 30999);
  expect(pause).not.toHaveBeenCalled();
  nav.advance(t, s, 31000);
  expect(pause).not.toHaveBeenCalled();
  expect(t.deferReads).toBe(true);
  expect(t.readQueries).toBe(0);
});

test('原页未变时最多补翻三次，只在确认新内容后推进', () => {
  const { t, s, nav, reasons } = navigation();
  const click = vi.fn();
  const target = {
    click,
    getAttribute: () => 'false',
    matches: () => false,
    getClientRects: () => [{}],
  } as unknown as HTMLElement;
  vi.stubGlobal('getComputedStyle', () => ({ visibility: 'visible' }));
  const old = { ...s, arrow: target };
  t.position = { kind: 'flip', target: '36', at: 0 };
  for (const now of [15000, 30000, 45000]) nav.transition(t, old, now);
  expect(click).toHaveBeenCalledTimes(3);
  expect(reasons).toEqual([]);
  nav.transition(t, { ...old, page: '36', signature: 'new' }, 50000);
  expect(t.page).toBe('36');
});
test('同页重排必须有唯一编号交集，重新扫描时保留已派发集合', () => {
  const { nav, t, s } = navigation();
  t.pageIds = ['9'];
  t.seen.add('9');
  t.cursor = 1;
  const reordered = { ...s, list: listSnapshot([{}, {}]).list, pageIds: ['8', '9'], signature: 'new' };
  expect(nav.reconcile(t, { ...reordered, pageIds: ['8', '8'] }, 100)).toBe(false);
  expect(nav.reconcile(t, { ...reordered, pageIds: ['7', '8'] }, 200)).toBe(false);
  expect(nav.reconcile(t, reordered, 300)).toBe(true);
  expect(t.cursor).toBe(1);
  nav.reconcile(t, reordered, 2200);
  expect(t.cursor).toBe(0);
  expect(t.seen.has('9')).toBe(true);
  expect(t.pageIds).toEqual(['8', '9']);
});
function column(key: string, label: string) {
  return { section: '测试', key, label, el: { click: vi.fn() } as unknown as HTMLElement, expand: undefined };
}

test('切栏按钮未生效时重试，原栏目仍可确认才跳过失败栏目', () => {
  const { app, t, s } = navigation();
  const current = column('A', '首栏');
  const bad = column('B', '失效栏目');
  const good = column('C', '末栏');
  app.list.menu = () => ({
    current,
    next: bad,
    entries: [current, bad, good],
    groups: [],
    hidden: undefined,
  });
  const pause = vi.fn();
  const nav = app.createNavigation({ pause });
  t.multi = true;
  expect(nav.identifyColumn(t)).toBe(true);
  expect(t.place?.key).toBe('A');
  expect(t.visited.has('A')).toBe(true);
  t.position = { kind: 'switch', target: bad, at: 0 };
  for (const ms of [22000, 44000, 66000, 88000]) nav.waitColumn(t, s, ms);
  expect(bad.el.click).toHaveBeenCalledTimes(3);
  expect(t.skippedColumns).toBe(1);
  const last = { ...s, count: 1, bar: null };
  nav.advance(t, last, 89000);
  nav.advance(t, last, 91000);
  expect(good.el.click).toHaveBeenCalledOnce();
  expect(pause).not.toHaveBeenCalled();
});

test('重排时移出的待处理文章暂记异常，下一页再次出现时清除，无需补赞的已读文章不标异常', () => {
  const { nav, t, s, app } = navigation();
  t.includeRead = false;
  const original = {
    ...s,
    list: listSnapshot([{}, {}, {}, {}]).list,
    pageIds: ['3', '4', '5', '6'],
    readFlags: [true, false, false, false],
  };
  bindPage(t, original);
  t.seen.add('4');
  const fresh = { ...s, signature: 'fresh', pageIds: ['6'] };
  nav.reconcile(t, fresh, 1000);
  nav.reconcile(t, fresh, 3100);
  expect(app.recovery.pack(t).missingIds).toEqual(['5']);
  expect(panelView(fresh, { task: t, notice: '', inputError: false }, { ready: true }).issueCount).toBe(1);
  bindPage(t, { ...s, page: '36', pageIds: ['5'], signature: 'later' });
  expect(t.missingIds).toEqual([]);
  expect(t.cursor).toBe(0);
});

test('列表持续变化时有等待上限，未稳定前不处理新文章', () => {
  const { nav, t, s, reasons } = navigation();
  t.pageIds = ['1'];
  for (let i = 0; i <= 20; i++) {
    nav.reconcile(t, { ...s, signature: String(i), pageIds: ['1'] }, i * 1000);
  }
  expect(reasons).toEqual([expect.stringContaining('列表持续变化')]);
  expect(t.signature).toBe(s.signature);
});

test('连续第三个栏目重试仍失败时暂停，已跳过的两个栏目随进度保存', () => {
  const { app, t, s } = navigation();
  const target = column('D', '第三次');
  app.list.menu = () => ({
    current: undefined,
    next: undefined,
    entries: [target],
    groups: [],
    hidden: undefined,
  });
  t.bypassed = ['B', 'C'];
  t.skippedColumns = 2;
  t.position = { kind: 'switch', target, at: 0 };
  const pause = vi.fn();
  const nav = app.createNavigation({ pause });
  for (const ms of [22000, 44000, 66000, 88000]) nav.waitColumn(t, s, ms);
  expect(target.el.click).toHaveBeenCalledTimes(3);
  expect(pause).toHaveBeenCalledOnce();
  expect(app.recovery.pack(t)).toMatchObject({ skippedColumns: 2, bypassed: ['B', 'C'] });
});

test('连续三次重新查询都未更新已读状态时延后核对，不再重复查询', () => {
  const { app, t, s } = navigation();
  const click = vi.fn();
  app.list.queryButton = () => ({ click }) as unknown as HTMLElement;
  const pause = vi.fn();
  const nav = app.createNavigation({ pause });
  nav.advance(t, s, 1000);
  for (const now of [11000, 21000, 31000]) {
    nav.advance(t, s, now);
    nav.transition(t, s, now + 2000);
    expect(t.position.kind).toBe('ready');
  }
  nav.advance(t, s, 41000);
  expect(t.deferReads).toBe(true);
  expect(click).toHaveBeenCalledTimes(3);
  expect(pause).not.toHaveBeenCalled();
});

test('只有原列表加载完整且栏目、页码和文章指纹都匹配时才允许派发', () => {
  const { t, s } = navigation();
  expect(matchesPage(t, s)).toBe(true);
  for (const patch of [
    { valid: false },
    { bar: null },
    { column: '其他' },
    { selected: 'B' },
    { page: '36' },
    { signature: 'changed' },
  ]) {
    expect(matchesPage(t, { ...s, ...patch })).toBe(false);
  }
  expect(matchesPage({ ...t, url: `${t.url}&other` }, s)).toBe(false);
});

test('同一页最多重试三次导航，绑定新页后重置', () => {
  const { t, s } = navigation();
  expect(Array.from({ length: 5 }, () => takeNavigationRetry(t))).toEqual([true, true, true, false, false]);
  expect(t.navigationRetries).toBe(3);
  bindPage(t, { ...s, page: '36' });
  expect(takeNavigationRetry(t)).toBe(true);
  expect(t.navigationRetries).toBe(1);
});

test('折叠栏目只展开一次，展开超时保留任务并提示检查', () => {
  const { app, t } = navigation();
  const expand = { click: vi.fn() } as unknown as HTMLElement;
  const hidden = { section: '测试', expand };
  app.list.menu = () => ({ groups: [hidden], entries: [], hidden, current: undefined, next: undefined });
  const pause = vi.fn();
  const nav = app.createNavigation({ pause });
  const clock = vi.spyOn(Date, 'now').mockReturnValue(1000);
  expect(nav.identifyColumn(t)).toBe(false);
  clock.mockReturnValue(7000);
  expect(nav.identifyColumn(t)).toBe(false);
  expect(pause).not.toHaveBeenCalled();
  clock.mockReturnValue(7001);
  expect(nav.identifyColumn(t)).toBe(false);
  expect(expand.click).toHaveBeenCalledOnce();
  expect(pause).toHaveBeenCalledWith(t, expect.stringContaining('无法展开'));
});

test('切栏后仍在旧页时仅跳转一次，首页稳定后才接管新栏目', () => {
  const { app, t, s } = navigation();
  const jump = vi.fn(() => true);
  app.list.gotoPage = jump;
  const nav = app.createNavigation({});
  t.position = { kind: 'switch', target: column('B', '次栏'), at: 0 };
  const next = { ...s, selected: 'B', signature: 'changed' };
  nav.waitColumn(t, { ...next, valid: false }, 1000);
  nav.waitColumn(t, next, 2000);
  nav.waitColumn(t, next, 3000);
  expect(jump).toHaveBeenCalledExactlyOnceWith(s.bar, '1');
  const first = { ...next, page: '1' };
  nav.waitColumn(t, first, 4000);
  nav.waitColumn(t, first, 4999);
  expect(t.selected).toBe('A');
  nav.waitColumn(t, first, 5000);
  expect(t.selected).toBe('B');
  expect(t.position.kind).toBe('ready');
});
