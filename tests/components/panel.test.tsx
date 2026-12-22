// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, onTestFinished, test, vi } from 'vitest';
import { Panel, type PanelActions } from '@/panel/app';
import { HistoryDialog } from '@/panel/components/history';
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
  } satisfies PanelActions;
  function panel(ready: boolean, task: PanelTask | null = null) {
    const state = { task, notice: '', inputError: false };
    const view = panelView(page, state, { ready });
    return (
      <HistoryDialog container={overlays} request={actions.historyRequest}>
        <Panel
          manifest={manifest}
          actions={actions}
          connection={{ ready }}
          view={view}
          initialSettings={settings}
        />
      </HistoryDialog>
    );
  }
  const { rerender } = render(panel(ready));
  return { user, actions, refresh: (task?: PanelTask) => rerender(panel(true, task)) };
}

test('连接完成前禁用启动和历史入口，连接后可以按默认设置启动', async () => {
  const { user, actions, refresh } = setup(false);
  expect(button('开启自动化')).toBeDisabled();
  expect(button('历史记录')).toBeDisabled();
  refresh();
  expect(button('历史记录')).toBeEnabled();
  await user.click(button('开启自动化'));
  expect(actions.controlTask).toHaveBeenCalledWith('idle', settings);
});

test('输入目标自动开启切栏，手动修改范围后继续输入和刷新都保留选择', async () => {
  const { user, actions, refresh } = setup();
  const target = screen.getByRole('textbox', { name: /目标分数/ });
  const multi = screen.getByRole('switch', { name: /自动切换到下一栏目/ });
  expect(multi).not.toBeChecked();
  await user.type(target, '2');
  expect(multi).toBeChecked();
  await user.click(multi);
  await user.type(target, '5');
  await user.selectOptions(screen.getByRole('combobox', { name: '计分方式' }), 'range');
  await user.click(screen.getByRole('switch', { name: '已读文章也核对点赞' }));
  refresh();
  expect(target).toHaveValue('25');
  expect(multi).not.toBeChecked();
  expect(button('开启自动化')).toHaveAccessibleDescription(/只打开未读文章/);
  await user.click(button('开启自动化'));
  expect(actions.controlTask).toHaveBeenCalledWith('idle', {
    target: '25',
    kind: 'range',
    multi: false,
    explicitScope: true,
    includeRead: false,
  });
});

test('折叠后仍能暂停和继续，展开后可以停止任务', async () => {
  const { user, actions, refresh } = setup();
  const task: PanelTask = {
    mode: 'running',
    size: 2,
    cursor: 1,
    includeRead: true,
    multi: false,
    visited: new Set(),
    stats: { confirmed: 1, missed: 0, pending: 0 },
    hint: '正在逐篇核对',
  };
  refresh(task);
  await user.click(button('收起'));
  expect(button('展开')).toHaveAttribute('aria-expanded', 'false');
  await user.click(button('暂停自动化'));
  refresh({ ...task, mode: 'paused', hint: '手动暂停' });
  await user.click(button('继续任务'));
  expect(actions.controlTask.mock.calls).toEqual([
    ['running', settings],
    ['paused', settings],
  ]);
  await user.click(button('展开'));
  await user.click(button('停止任务'));
  expect(actions.stopTask).toHaveBeenCalledOnce();
});

test('取消清空不发送请求，确认后只处理当前账号，失败时保留原记录', async () => {
  const {
    user,
    actions: { historyRequest },
  } = setup();
  historyRequest.mockResolvedValueOnce(history).mockResolvedValueOnce(false);
  await user.click(button('历史记录'));
  const row = '工作动态 · 第 3 页';
  expect(await screen.findByText(row)).toBeVisible();
  await user.click(button('清空历史'));
  const confirm = await screen.findByRole('alertdialog', { name: '确认清空历史记录？' });
  expect(confirm).toHaveAccessibleDescription(/当前任务和恢复进度会保留/);
  await user.click(within(confirm).getByRole('button', { name: '取消' }));
  expect(historyRequest.mock.calls).toEqual([['history']]);
  await user.click(await screen.findByRole('button', { name: '清空历史' }));
  await user.click(button('确认清空'));
  expect(historyRequest).toHaveBeenLastCalledWith('clear-history', { scope: history.scope, confirmed: true });
  expect(await screen.findByText('未能清空历史记录，请重试。')).toBeVisible();
  expect(screen.getByText(row)).toBeVisible();
});

test('读取历史失败时显示重试提示并隐藏清空按钮', async () => {
  const { user, actions } = setup();
  actions.historyRequest.mockResolvedValue(false);
  await user.click(button('历史记录'));
  expect(await screen.findByText('读取失败，请关闭后重试。')).toBeVisible();
  expect(screen.queryByRole('button', { name: '清空历史' })).toBeNull();
});
