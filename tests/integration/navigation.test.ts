import { expect, test } from 'vitest';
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
  return { t, s, nav, reasons };
}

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
  t.place = { key: 'A', section: '法律', label: 'A' };
  t.position = { kind: 'switch', target: { key: 'B', section: '法律', label: '动态' }, at: 0, previous: 1 };
  t.visited = new Set(['A']);
  const target = { ...s, page: '1', signature: '1-B', selected: 'B', column: '法律' };
  nav.waitColumn(t, target, 60000);
  nav.waitColumn(t, target, 61000);
  expect(reasons).toStrictEqual([]);
  expect(t.selected).toBe('B');
  expect(t.position.kind).toBe('ready');
  expect(t.cursor).toBe(0);
  expect(t.visited.size).toBe(2);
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
  t.registered = true;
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
