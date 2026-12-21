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
  return { detail, request, account, click, tick, url };
}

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
  expect(request).toHaveBeenCalledWith('close', { account: 'sample' });
  expect(detail.confirmClose(url)).toBe(true);
  account.mockReturnValue('other');
  expect(detail.confirmClose(url)).toBe(false);
});
