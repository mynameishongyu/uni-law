import { expect, test, vi } from 'vitest';
import { createDetail } from '@/content/pages/detail';
import { appBase } from '../helpers/extension';

function detailPage(liked = false) {
  const url = `${appBase}#/publicity/operationsManagement/review/index?articleId=1`;
  vi.stubGlobal('location', new URL(url));
  vi.stubGlobal('document', { hidden: true });
  vi.useFakeTimers();
  const click = vi.fn();
  const account = vi.fn(() => 'sample');
  const request = vi.fn(
    async (kind: string): Promise<boolean | 'running' | 'waiting'> => (kind === 'check' ? 'running' : true)
  );
  const button = { classList: { contains: () => liked }, click };
  const detail = createDetail({
    account,
    request: request as unknown as import('@/protocol').RequestBackground,
    text: () => '点赞',
    shown: () => [button as unknown as HTMLElement],
    disabled: () => false,
    spinning: () => false,
  });
  async function tick(ms = 1000) {
    await vi.advanceTimersByTimeAsync(ms);
    detail.tick();
    await vi.advanceTimersByTimeAsync(0);
  }
  return {
    detail,
    request,
    account,
    click,
    tick,
    url,
    markLiked: () => {
      liked = true;
    },
  };
}

test('只有实际补赞且按钮状态稳定后才报告新增点赞', async () => {
  const { detail, request, tick, click, markLiked, url } = detailPage();
  detail.enter();
  await tick();
  await tick(2000);
  expect(click).toHaveBeenCalledOnce();
  markLiked();
  await tick();
  expect(request.mock.calls.some(([kind]) => kind === 'close')).toBe(false);
  await tick(2000);
  expect(request).toHaveBeenCalledWith('close', { account: 'sample', liked: true });
  expect(detail.confirmClose(url)).toBe(true);
});

test('详情页等待账号加载后重新认领，核对同一账号并只点击一次', async () => {
  const { detail, account, request, tick, click } = detailPage();
  account.mockReturnValueOnce('');
  request.mockResolvedValueOnce('waiting');
  detail.enter();
  await tick();
  expect(request).toHaveBeenNthCalledWith(1, 'claim', { account: '' });
  expect(request).toHaveBeenNthCalledWith(2, 'claim', { account: 'sample' });
  expect(click).not.toHaveBeenCalled();
  await tick(2000);
  await tick();
  expect(request).toHaveBeenCalledWith('check', { account: 'sample' });
  expect(click).toHaveBeenCalledOnce();
});

test('后台授权回执到达前换号，禁止点击已稳定的点赞按钮', async () => {
  const { detail, account, request, tick, click } = detailPage();
  detail.enter();
  await tick();
  request.mockImplementationOnce(async () => {
    account.mockReturnValue('other');
    return 'running';
  });
  await tick(2000);
  expect(click).not.toHaveBeenCalled();
});

test('关闭请求发出后换号，最终确认会拒绝关闭', async () => {
  const { detail, account, request, tick, url } = detailPage(true);
  detail.enter();
  await tick();
  await tick(2000);
  expect(request).toHaveBeenCalledWith('close', { account: 'sample', liked: false });
  expect(detail.confirmClose(url)).toBe(true);
  account.mockReturnValue('other');
  expect(detail.confirmClose(url)).toBe(false);
});

test.each(['claim', 'check', 'close'])('等待 %s 时用户接管，迟到的回复不能恢复自动操作', async phase => {
  const { detail, request, tick, click, url } = detailPage(phase === 'close');
  const pending = Promise.withResolvers<true | 'running'>();
  request.mockImplementation(async kind => {
    if (kind === phase) return pending.promise;
    return kind === 'check' ? 'running' : true;
  });
  detail.enter();
  await tick();
  await tick(2000);
  await tick();
  expect(request.mock.calls.filter(([kind]) => kind === phase)).toHaveLength(1);
  detail.leave();
  pending.resolve(phase === 'check' ? 'running' : true);
  await tick(2000);
  detail.leave();
  expect(request.mock.calls.filter(([kind]) => kind === 'release')).toHaveLength(1);
  expect(click).not.toHaveBeenCalled();
  expect(detail.confirmClose(url)).toBe(false);
});

test('用户前台打开的文章只通知重开，切到后台后也不接管', async () => {
  const { detail, request, click, tick } = detailPage();
  vi.stubGlobal('document', { hidden: false });
  detail.enter();
  vi.stubGlobal('document', { hidden: true });
  await tick(5000);
  detail.leave();
  expect(request.mock.calls).toEqual([['manual-detail', { account: 'sample' }]]);
  expect(click).not.toHaveBeenCalled();
});

test.each([false, true])('手动重开的详情页账号延后加载时补发一次匹配请求，后台 %s', async hidden => {
  const { detail, account, request, click, tick } = detailPage();
  vi.stubGlobal('document', { hidden });
  account.mockReturnValue('');
  request.mockResolvedValue(false);
  detail.enter();
  await tick();
  account.mockReturnValue('sample');
  await tick();
  await tick(3000);
  expect(request.mock.calls).toEqual([
    [hidden ? 'claim' : 'manual-detail', { account: '' }],
    ['manual-detail', { account: 'sample' }],
  ]);
  expect(click).not.toHaveBeenCalled();
});

test.each(['切换文章', '等待超时'])('手动重开后%s，迟到的账号不再用于关联', async action => {
  const { detail, account, request, tick } = detailPage();
  vi.stubGlobal('document', { hidden: false });
  account.mockReturnValue('');
  detail.enter();
  if (action === '切换文章') location.hash += '_another';
  account.mockReturnValue('sample');
  await tick(action === '等待超时' ? 21000 : 1000);
  expect(request).toHaveBeenCalledExactlyOnceWith('manual-detail', { account: '' });
});

async function beforeLastLikeCheck() {
  const page = detailPage();
  page.detail.enter();
  await page.tick();
  await page.tick(2000);
  await page.tick(1000);
  await page.tick(2000);
  return page;
}

test('补赞未返回时只复查三次，交还详情页且不重复点击', async () => {
  const { request, tick, click, markLiked } = await beforeLastLikeCheck();
  expect(request).not.toHaveBeenCalledWith('release');
  await tick(4000);
  expect(request).toHaveBeenCalledWith('release');
  markLiked();
  await tick(3000);
  expect(request.mock.calls.some(([kind]) => kind === 'close')).toBe(false);
  expect(click).toHaveBeenCalledOnce();
});

test('补赞最后一次复查已生效，等待稳定后计入新增点赞', async () => {
  const { request, tick, click, markLiked } = await beforeLastLikeCheck();
  markLiked();
  await tick(4000);
  await tick(2000);
  expect(request).toHaveBeenCalledWith('close', { account: 'sample', liked: true });
  expect(request).not.toHaveBeenCalledWith('release');
  expect(click).toHaveBeenCalledOnce();
});
