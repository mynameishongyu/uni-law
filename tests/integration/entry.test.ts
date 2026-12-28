import { expect, test, vi } from 'vitest';
import { platform } from '@/platform';
import { appBase, checkpoint, content, worker } from '../helpers/extension';

const home = '#/homePage?access_token=sample';
const guide = '#/publicityPage/index';
const other = '#/publicityPage/more/index?columnOne=section&columnTwo=other';
const tab = (hash: string, id = 1) => ({
  id: 'test',
  frameId: 0,
  documentId: `document-${id}`,
  tab: { id, windowId: 1 },
  url: appBase + hash,
});

test('普通浏览页显示引导，工作台、详情、登录和操作路由不显示', () => {
  const kind = (hash: string) => platform.pageKind(new URL(appBase + hash));
  for (const hash of [home, guide, '#/rule/index', '#/compliance/index', '#/workNews/index'])
    expect(kind(hash)).toBe('guide');
  for (const hash of [
    '',
    '#/work',
    '#/work/personal-center',
    '#/work/points/log',
    '#/sso/callback',
    '#/login?next=home',
    '#/auth',
    '#/rule/edit/1',
    '#/publicity/operationsManagement/index',
  ])
    expect(kind(hash)).toBe('hidden');
  expect(kind(`${platform.POINTS}?day=1`)).toBe('points');
  expect(kind(`${platform.DETAIL}index?articleId=a`)).toBe('detail');
  expect(kind(platform.defaultList)).toBe('list');
  expect(platform.pageKind(new URL(`https://example.org/web/${guide}`))).toBe('hidden');
  expect(platform.isEntryHash(platform.defaultList)).toBe(true);
});

test('进入引导页不读进度或派发任务，点击后在原标签导航且不携带首页登录信息', async () => {
  const show = vi.fn();
  const { events, app, url } = content(home, () => ({ guide: show, draw: vi.fn(), destroy: vi.fn() }));
  const assign = vi.fn();
  Object.assign(url, { assign });
  const message = vi
    .spyOn(chrome.runtime, 'sendMessage')
    .mockImplementation(async () => platform.defaultList);
  const snapshot = vi.spyOn(app.list, 'snapshot');
  events.tick!();
  expect(snapshot).not.toHaveBeenCalled();
  expect(message).not.toHaveBeenCalled();
  const enter = show.mock.calls[0]![0];
  expect(await enter()).toBe(true);
  expect(message).toHaveBeenCalledExactlyOnceWith({
    kind: 'list-entry',
    account: '',
    pageHash: '#/homePage',
  });
  expect(assign).toHaveBeenCalledExactlyOnceWith(appBase + platform.defaultList);
  url.hash = platform.defaultList;
  events.hashchange!();
  expect(message).toHaveBeenCalledWith(expect.objectContaining({ kind: 'connect', fromGuide: true }));
});

test('从入口进入列表后才识别账号，仍需用户确认才继续任务', async () => {
  const show = vi.fn();
  const draw = vi.fn();
  const { app, events, url } = content(guide, () => ({ guide: show, draw, destroy: vi.fn() }));
  Object.assign(url, { assign: (href: string) => Object.assign(url, { href }) });
  const message = vi
    .spyOn(chrome.runtime, 'sendMessage')
    .mockImplementationOnce(async () => platform.defaultList)
    .mockImplementationOnce(async () => ({ temporary: true }))
    .mockImplementation(async () => ({ temporary: false }));
  await show.mock.calls[0]![0]();
  events.hashchange!();
  await vi.waitFor(() =>
    expect(draw).toHaveBeenCalledWith(
      expect.anything(),
      expect.anything(),
      expect.objectContaining({ ready: true })
    )
  );
  app.runtime.account = () => 'signed-in';
  events.tick!();
  expect(message).toHaveBeenLastCalledWith(
    expect.objectContaining({ kind: 'connect', account: 'signed-in', fromGuide: true })
  );
});

test('查询等待期间离开引导页、切换账号或扩展失效后不再跳转', async () => {
  for (const change of ['route', 'path', 'account', 'dispose']) {
    const show = vi.fn();
    const { app, events, url } = content(guide, () => ({ guide: show, draw: vi.fn(), destroy: vi.fn() }));
    const assign = vi.fn();
    Object.assign(url, { assign });
    const pending = Promise.withResolvers<string>();
    vi.spyOn(chrome.runtime, 'sendMessage').mockImplementation(() => pending.promise);
    const attempt = show.mock.calls[0]![0]();
    if (change === 'route') url.hash = platform.POINTS;
    if (change === 'path') url.pathname = '/web/login';
    if (change === 'account') app.runtime.account = () => 'second';
    if (change === 'dispose') events.dispose!();
    pending.resolve(other);
    expect(await attempt).toBe(false);
    expect(assign).not.toHaveBeenCalled();
  }
});

const entry = (account: string) => ({ kind: 'list-entry', account });
async function save(env: ReturnType<typeof worker>, hash: string, account: string, id: number, run: string) {
  env.tabs.sendMessage.mockResolvedValue('running');
  const list = tab(hash, id);
  await env.send({ kind: 'connect', account }, list);
  expect(await env.send({ kind: 'start', run, state: checkpoint }, list)).toBe(true);
  return list;
}

test('从同账号最近的未结束任务返回，忽略已结束、跨账号、旧版及非栏目地址', async () => {
  const env = worker();
  const { send, db } = env;
  const from = tab(home, 4);
  const read = () => send(entry('mine'), from);
  expect(await read()).toBe(platform.defaultList);
  expect(await send(entry('mine'), tab(platform.POINTS))).toBe(false);
  const now = vi.spyOn(Date, 'now').mockReturnValue(1000);
  await save(env, other, 'mine', 1, 'first');
  now.mockReturnValue(2000);
  const recent = await save(env, `${other}2`, 'mine', 2, 'second');
  expect(await read()).toBe(`${other}2`);
  expect(await send(entry('someone'), from)).toBe(platform.defaultList);
  expect(await send({ kind: 'prepare-end', run: 'second', reason: '停止' }, recent)).toBe(true);
  expect(await read()).toBe(other);
  await send({ kind: 'end', run: 'second', reason: '停止' }, recent);
  const first = await db.progress.toCollection().first();
  if (!first) throw new Error('没有找到进度');
  await db.progress.put({ ...first, state: { ...first.state, entry: { hash: `${other}3`, at: 9999 } } });
  expect(await read()).toBe(platform.defaultList);
  delete first.state.entry;
  await db.progress.put(first);
  expect(await read()).toBe(platform.defaultList);
  await save(env, `${other}&access_token=secret`, 'mine', 3, 'unsafe');
  expect(await read()).toBe(platform.defaultList);
  expect(JSON.stringify(await db.progress.toArray())).not.toContain('secret');
});

test('临时进度仅在原标签可见，点击入口不启动原来的任务或产生文章标签', async () => {
  const env = worker();
  const list = await save(env, other, '', 1, 'temp');
  expect(await env.send(entry(''), tab(home, 2))).toBe(platform.defaultList);
  expect(await env.send(entry(''), tab(guide))).toBe(other);
  const result = await env.send({ kind: 'connect', account: '', fromGuide: true }, list);
  expect(result.saved).toMatchObject({ mode: 'paused', run: 'temp' });
  expect(env.tabs.create).not.toHaveBeenCalled();
  expect(await env.send({ kind: 'end', run: 'temp', reason: '停止' }, list)).toBe(true);
  expect(await env.send(entry(''), tab(guide))).toBe(platform.defaultList);
});
