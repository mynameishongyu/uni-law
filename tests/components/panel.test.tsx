// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import { Panel, type PanelActions } from '@/panel/app';
import { PanelDialog } from '@/panel/components/panel-dialog';
import { type PanelTask, panelView } from '@/panel/view-model';
import { version } from '../../package.json';
import { listSnapshot } from '../helpers/list';

afterEach(cleanup);

const manifest: chrome.runtime.Manifest = { name: 'uni-law', version, manifest_version: 3 };
const settings = { target: '', kind: 'delta', multi: false, includeRead: true } as const;
const page = listSnapshot(['文章一', '文章二']);
const history = {
  scope: 'account:sample',
  rows: [
    {
      status: '已暂停',
      column: '工作动态',
      page: '3',
      confirmed: 2,
      missed: 0,
      at: 123,
      reason: '手动暂停',
    },
  ],
};
const button = (name: string) => screen.getByRole('button', { name });

function setup(ready = true) {
  const user = userEvent.setup();
  const overlays = document.body.appendChild(document.createElement('div'));
  onTestFinished(() => overlays.remove());
  const actions = {
    controlTask: vi.fn(),
    stopTask: vi.fn(),
    clearInputError: vi.fn(),
    historyRequest: vi.fn(),
    diagnosticLog: vi.fn(),
  } satisfies PanelActions;
  function panel(ready: boolean, task: PanelTask | null = null) {
    const state = { task, notice: '', inputError: false };
    const view = panelView(page, state, { ready });
    return (
      <PanelDialog container={overlays} version={manifest.version} actions={actions}>
        <Panel
          manifest={manifest}
          actions={actions}
          connection={{ ready }}
          view={view}
          initialSettings={settings}
        />
      </PanelDialog>
    );
  }
  const { rerender } = render(panel(ready));
  return { user, actions, refresh: (task?: PanelTask) => rerender(panel(true, task)) };
}

test('连接完成前禁用启动和历史入口，连接后可以按默认设置启动', async () => {
  const { user, actions, refresh } = setup(false);
  expect(button('开始')).toBeDisabled();
  const historyTrigger = button('历史记录');
  expect(historyTrigger).toBeDisabled();
  expect(historyTrigger).toHaveTextContent(/^$/);
  expect(historyTrigger.querySelector('svg')).toBeInTheDocument();
  refresh();
  expect(button('历史记录')).toBeEnabled();
  await user.click(button('开始'));
  expect(actions.controlTask).toHaveBeenCalledWith('idle', settings);
});

test('版本信息取自扩展清单，独立于平台连接和历史记录，折叠时隐藏', async () => {
  const { user, actions } = setup(false);
  const info = button('版本信息');
  expect(info).toHaveTextContent(/^$/);
  await user.click(info);
  const dialog = await screen.findByRole('dialog', { name: '版本信息' });
  expect(dialog).toHaveAccessibleDescription(`当前版本 v${manifest.version}`);
  expect(actions.historyRequest).not.toHaveBeenCalled();
  await user.click(within(dialog).getByRole('button', { name: '关闭版本信息' }));
  expect(screen.queryByRole('dialog')).toBeNull();
  await user.click(button('收起'));
  expect(screen.queryByRole('button', { name: '版本信息' })).toBeNull();
});

test('输入目标自动开启切栏，手动修改范围后继续输入和刷新都保留选择', async () => {
  const { user, actions, refresh } = setup();
  const target = screen.getByRole('textbox', { name: /目标分数/ });
  const multi = screen.getByRole('switch', { name: '自动切换栏目' });
  expect(multi).not.toBeChecked();
  await user.type(target, '2');
  expect(multi).toBeChecked();
  await user.click(multi);
  await user.type(target, '5');
  await user.selectOptions(screen.getByRole('combobox', { name: '计分方式' }), 'total');
  const includeRead = screen.getByRole('switch', { name: '已读文章补赞' });
  await user.click(includeRead);
  refresh();
  expect(target).toHaveValue('25');
  expect(multi).not.toBeChecked();
  expect(includeRead).not.toBeChecked();
  await user.click(button('开始'));
  expect(actions.controlTask).toHaveBeenCalledWith('idle', {
    target: '25',
    kind: 'total',
    multi: false,
    explicitScope: true,
    includeRead: false,
  });
});

test('新增模式只在目标分数有效时显示预计时长，按整篇计算', async () => {
  const { user } = setup();
  const input = screen.getByRole('textbox', { name: /目标分数/ });
  const start = button('开始');
  expect(start).not.toHaveAccessibleDescription();
  await user.type(input, '25');
  expect(start).toHaveAccessibleDescription('预计 30 秒');
  await user.type(input, '.5');
  expect(start).not.toHaveAccessibleDescription();
  await user.clear(input);
  expect(start).toHaveTextContent(/^开始$/);
});

test('切到总分后按钮只显示「开始」，切回新增按当前目标重新估时', async () => {
  const { user } = setup();
  const input = screen.getByRole('textbox', { name: /目标分数/ });
  const select = screen.getByRole('combobox', { name: '计分方式' });
  expect(
    within(select)
      .getAllByRole('option')
      .map(option => option.textContent)
  ).toEqual(['新增', '总分']);
  const start = button('开始');
  await user.type(input, '115');
  expect(start).toHaveAccessibleDescription('预计 2 分钟');
  await user.selectOptions(select, 'total');
  expect(start).toHaveTextContent(/^开始$/);
  expect(start).not.toHaveAccessibleDescription();
  expect(start).not.toHaveAttribute('aria-describedby');
  await user.clear(input);
  await user.type(input, '80');
  expect(start).toHaveTextContent(/^开始$/);
  await user.selectOptions(select, 'delta');
  expect(start).toHaveAccessibleDescription('预计 1 分钟');
});

test('收起时隐藏设置并禁止交互，重新展开后保留输入', async () => {
  const { user } = setup();
  const target = screen.getByRole('textbox', { name: /目标分数/ });
  await user.type(target, '25');
  await user.click(button('收起'));
  expect(target.closest('[inert]')).toBeInTheDocument();
  expect(screen.queryByRole('textbox')).toBeNull();
  await user.click(button('展开'));
  expect(target.closest('[inert]')).toBeNull();
  expect(screen.getByRole('textbox')).toHaveValue('25');
});

test('未确认记录按原顺序列出标题，同名文章各自链接到对应详情页', async () => {
  const { user, refresh } = setup();
  const records = ['2', '1'].map(id => ({
    title: '同名文章',
    url: `https://example.org/article?id=${id}`,
  }));
  const task: PanelTask = {
    mode: 'done',
    page: page.page,
    elapsedMs: 10000,
    size: 2,
    cursor: 2,
    includeRead: true,
    multi: false,
    visited: new Set(),
    stats: { confirmed: 0, missed: 2, pending: 0, records },
    hint: '待核对',
  };
  refresh(task);
  expect(screen.queryByRole('timer')).toBeNull();
  await user.click(button('查看未确认记录（2）'));
  const rows = within(screen.getByRole('list')).getAllByRole('listitem');
  expect(rows.map(row => row.textContent)).toEqual(records.map(row => row.title));
  for (const [index, row] of rows.entries()) {
    const link = within(row).getByRole('link', { name: records[index]!.title });
    expect(link).toHaveAttribute('href', records[index]!.url);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  }
  refresh({ ...task, stats: { ...task.stats, records: [] } });
  expect(screen.queryByRole('button', { name: /查看未确认记录/ })).toBeNull();
  expect(screen.getByText('2 篇未确认，未保留文章链接，请回原列表核对。')).toBeVisible();
});

test('折叠后仍能暂停和继续，展开后可以停止任务', async () => {
  const { user, actions, refresh } = setup();
  const task: PanelTask = {
    mode: 'running',
    page: page.page,
    pageChecks: { confirmedBefore: 0, seenBefore: 0, total: 2 },
    elapsedMs: 205000,
    size: 2,
    cursor: 1,
    includeRead: true,
    multi: false,
    visited: new Set(),
    stats: { confirmed: 1, missed: 0, pending: 0, outcomes: { reads: 1, likes: 0, pendingReads: [] } },
    hint: '正在逐篇核对',
  };
  refresh(task);
  const progress = screen.getByLabelText('本页已核对');
  expect(progress).toHaveAttribute('aria-valuenow', '1');
  expect(progress).toHaveAttribute('aria-valuemax', '2');
  expect(screen.getByText('/ 2 篇已核对')).toBeVisible();
  const results = screen.getByLabelText('本次成果');
  expect(Array.from(results.querySelectorAll('dt'), el => el.textContent)).toEqual([
    '新增阅读',
    '新增点赞',
    '新增积分',
  ]);
  expect(Array.from(results.querySelectorAll('dd'), el => el.textContent)).toEqual(['1', '0', '未获取']);
  expect(screen.queryByText('本页待办')).toBeNull();
  await user.click(button('收起'));
  expect(screen.getByRole('timer', { name: '运行中，已用时间' })).toHaveTextContent('00:03:25');
  expect(button('展开').closest('header')).not.toHaveTextContent(/已确认|篇已读|篇已核对|第 .* 页/);
  expect(button('展开')).toHaveAttribute('aria-expanded', 'false');
  await user.click(button('暂停'));
  refresh({
    ...task,
    mode: 'paused',
    hint: '手动暂停',
    goal: { kind: 'delta', target: 25, base: 90, total: 100, date: '2026-01-10' },
  });
  expect(screen.getByRole('timer', { name: '已暂停，已用时间' })).toHaveTextContent('00:03:25');
  expect(button('展开').closest('header')).not.toHaveTextContent('还差');
  await user.click(button('继续任务'));
  expect(actions.controlTask.mock.calls).toEqual([
    ['running', settings],
    ['paused', settings],
  ]);
  await user.click(button('展开'));
  expect(screen.getByText('还差 15 分')).toBeVisible();
  await user.click(button('停止'));
  expect(actions.stopTask).toHaveBeenCalledOnce();
});

test('历史只有一个诊断入口，列表不展示技术细节，剪贴板被拒时可以手动复制', async () => {
  const { user, actions } = setup();
  const write = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValueOnce()
    .mockRejectedValueOnce(new Error());
  const reason = '已读标记仍未更新，请核对列表。';
  const diagnostic = '列表在后台 · 已等待 60 秒，查询 0 次 · 检查间隔 60 秒';
  const report = `自动暂停\n${reason}\n${diagnostic}`;
  actions.diagnosticLog.mockResolvedValue(report);
  actions.historyRequest.mockResolvedValueOnce({
    ...history,
    rows: [
      { ...history.rows[0], reason, diagnostic },
      { ...history.rows[0], column: '其他栏目', diagnostic: '其他诊断' },
    ],
  });
  await user.click(button('历史记录'));
  expect(await screen.findByText(reason)).toBeVisible();
  expect(screen.queryByText(diagnostic)).toBeNull();
  expect(actions.diagnosticLog).not.toHaveBeenCalled();
  await user.click(button('复制诊断日志'));
  expect(write).toHaveBeenCalledExactlyOnceWith(report);
  await user.click(button('已复制'));
  expect(await screen.findByText('请手动复制')).toBeVisible();
  const field = screen.getByRole('textbox', { name: '诊断日志' });
  expect(field).toHaveValue(report);
  expect(field).toHaveAttribute('readonly');
});

test('没有日志时不改动剪贴板', async () => {
  const { user, actions } = setup();
  const write = vi.spyOn(navigator.clipboard, 'writeText');
  actions.historyRequest.mockResolvedValueOnce({ ...history, rows: [] });
  await user.click(button('历史记录'));
  await screen.findByText('暂无历史记录');
  await user.click(button('复制诊断日志'));
  expect(await screen.findByText('暂无诊断日志')).toBeVisible();
  expect(write).not.toHaveBeenCalled();
});

test('历史按记录展示本次成果、暂停原因和待核对提醒，旧版记录保留确认篇数', async () => {
  const { user, actions } = setup();
  const old = history.rows[0]!;
  const current = { ...old, confirmed: 10, outcomes: { reads: 8, likes: 5, points: 80 } };
  actions.historyRequest.mockResolvedValueOnce({
    scope: 'tab:54',
    rows: [
      { ...current, page: '8', reason: '手动暂停，已保留第 8 页的进度。' },
      { ...current, page: '7', reason: '翻页未确认，请检查页码和列表。' },
      {
        ...current,
        column: '要闻热点',
        page: '26',
        status: '已完成',
        reason: '遍历结束，仍有未确认的详情页',
        missed: 2,
        outcomes: { reads: 12, likes: 8, points: null },
      },
      { ...old, status: '已达标', reason: '积分已达标，已停止后续操作。' },
    ],
  });
  await user.click(button('历史记录'));
  const dialog = await screen.findByRole('dialog', { name: '历史记录' });
  expect(dialog).toHaveAccessibleDescription('仅保留最近100条记录');
  const rows = await within(dialog).findAllByRole('listitem');
  expect(rows).toHaveLength(4);
  expect(rows[0]).toHaveTextContent('工作动态 · 第 8 页手动暂停');
  expect(rows[0]).toHaveTextContent('新增阅读 8 篇新增点赞 5 次新增积分 +80');
  expect(rows[0]).not.toHaveTextContent(/已保留|已确认|待核对/);
  expect(rows[1]).toHaveTextContent('自动暂停');
  expect(rows[1]).toHaveTextContent('翻页未确认，请检查页码和列表。');
  expect(rows[2]).toHaveTextContent('新增积分 未获取');
  expect(rows[2]).toHaveTextContent('有 2 篇文章待核对。');
  expect(rows[2]).not.toHaveTextContent('遍历结束');
  expect(rows[3]).toHaveTextContent('已确认 2 篇未确认 0 篇旧版记录');
  expect(rows[3]).not.toHaveTextContent(/新增|已停止后续操作/);
});

test('取消清空不发送请求，确认后只处理当前账号，失败时保留原记录', async () => {
  const {
    user,
    actions: { historyRequest },
  } = setup();
  historyRequest.mockResolvedValueOnce(history).mockResolvedValueOnce(false);
  await user.click(button('历史记录'));
  const row = '工作动态 · 第 3 页';
  expect(await screen.findByTitle(row)).toHaveTextContent(row);
  expect(screen.getByRole('dialog')).toHaveAccessibleDescription('仅保留最近100条记录');
  await user.click(button('清空历史'));
  const confirm = await screen.findByRole('alertdialog', { name: '确认清空历史记录？' });
  expect(confirm).toHaveAccessibleDescription(/当前任务和恢复进度会保留/);
  await user.click(within(confirm).getByRole('button', { name: '取消' }));
  expect(historyRequest.mock.calls).toEqual([['history']]);
  await user.click(await screen.findByRole('button', { name: '清空历史' }));
  await user.click(button('确认清空'));
  expect(historyRequest).toHaveBeenLastCalledWith('clear-history', { scope: history.scope, confirmed: true });
  expect(await screen.findByText('未能清空历史记录，请重试。')).toBeVisible();
  expect(screen.getByTitle(row)).toBeVisible();
});

test('读取历史失败时显示重试提示并隐藏清空按钮', async () => {
  const { user, actions } = setup();
  actions.historyRequest.mockResolvedValue(false);
  await user.click(button('历史记录'));
  expect(await screen.findByText('读取失败，请关闭后重试。')).toBeVisible();
  expect(screen.queryByRole('button', { name: '清空历史' })).toBeNull();
});
