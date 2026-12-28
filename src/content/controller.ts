import { safeParse } from 'valibot';
import type { ContentScriptContext } from 'wxt/utils/content-script-context';
import { createDetail } from '@/content/pages/detail';
import { createList, type Snapshot } from '@/content/pages/list';
import { createPoints } from '@/content/pages/points';
import type { createPanel as mountPanel } from '@/panel/mount';
import type { Connection, Settings } from '@/panel/view-model';
import { platform } from '@/platform';
import type { HistoryRequest } from '@/protocol';
import type { Mode } from '@/task/state';
import { pageMessageSchema } from '@/types/page-messages';
import { report, withEvents } from './diagnostics';
import { createRecovery } from './recovery';
import { createRunner } from './runner';
import { createRuntime } from './runtime';

type Link = Connection & { account: string; savedColumn?: string };
export type Context = Pick<
  ContentScriptContext,
  'onInvalidated' | 'addEventListener' | 'setTimeout' | 'setInterval' | 'isInvalid' | 'signal'
>;

export function createPageServices(signal?: AbortSignal) {
  const runtime = createRuntime(signal);
  const list = createList(runtime);
  return {
    runtime,
    list,
    detail: createDetail(runtime),
    points: createPoints(runtime),
    recovery: createRecovery(list),
  };
}

export function startContent(
  ctx: Context,
  createPanel: typeof mountPanel,
  services = createPageServices(ctx.signal)
) {
  const { runtime, list, detail, points } = services;
  const { request } = runtime;
  let runner: ReturnType<typeof createRunner> | undefined;
  let route = '',
    kind: ReturnType<typeof platform.pageKind> = 'hidden',
    guideDestination = '',
    ui: ReturnType<typeof mountPanel> | null = null,
    connection: Link | null = null;

  const onMessage = (raw: unknown, _sender: chrome.runtime.MessageSender, reply: (data: unknown) => void) => {
    const parsed = safeParse(pageMessageSchema, raw);
    if (!parsed.success) return false;
    const msg = parsed.output;
    if (msg.kind === 'wake') {
      const task = runner?.state().task;
      const active =
        !!connection?.ready && kind === 'list' && task?.run === msg.run && task.mode === 'running';
      reply(active);
      if (active) render();
      return;
    }
    if (msg.kind === 'list-presence') reply(platform.isList(new URL(location.href)));
    if (msg.kind === 'points-presence') {
      const present = platform.inApp(new URL(location.href)) && points.onPoints();
      if (present && msg.register) {
        // 只有确认已离开积分页才回复 false。登记暂时失败时后台还会重连。
        request('points-ready').then(registered => reply(registered || null));
        return true;
      }
      reply(present);
    }
    if (msg.kind === 'query-points') {
      points.queryScore(msg).then(reply, () => reply({ error: '未能读取“我的积分”查询结果。' }));
      return true;
    }
    if (msg.kind === 'authorize')
      reply(connection?.ready && runner ? runner.authorize(msg.run, msg.score) : 'paused');
    if (msg.kind === 'confirm-close') reply(detail.confirmClose(msg.url));
  };
  chrome.runtime.onMessage.addListener(onMessage);
  ctx.onInvalidated(() => {
    connection = null;
    route = '';
    runner?.suspend();
    detail.leave();
    ui?.destroy();
    ui = null;
    if (chrome.runtime?.id) chrome.runtime.onMessage.removeListener(onMessage);
  });

  function leave(message: string, suspending = false) {
    points.cancel();
    if (!suspending && kind === 'points') void request('points-leave');
    if (suspending) runner?.suspend();
    else runner?.reset(message);
    connection = null;
    detail.leave();
    ui?.reset();
    route = '';
    kind = 'hidden';
  }

  function attach(taskRunner: ReturnType<typeof createRunner>) {
    const account = runtime.account();
    if (connection && account === connection.account) return;
    if (connection) {
      taskRunner.suspend();
      ui?.reset();
    }
    const link: Link = { account, ready: false, temporary: false, message: '正在检查本地任务进度…' };
    connection = link;
    const discarded = 'wasDiscarded' in document && document.wasDiscarded === true;
    const fromGuide = guideDestination === route;
    request('connect', { account, discarded, fromGuide }).then(data => {
      if (link !== connection) return;
      if (route !== location.hash || account !== runtime.account()) {
        connection = null;
        render();
        return;
      }
      link.message = data ? data.blocked : '无法读取任务进度，请检查本地存储或重新加载扩展。';
      link.ready = !!data && !data.blocked;
      // 页面可能先以临时身份连接，等账号加载后仍应由用户决定是否继续。
      if (link.ready && account) guideDestination = '';
      link.temporary = data ? data.temporary : undefined;
      if (data !== false && data.saved) {
        if (fromGuide) link.savedColumn = data.saved.selected;
        ui?.restore(taskRunner.restore({ saved: data.saved, stats: data.stats }, account));
      }
      if (!link.ready)
        ctx.setTimeout(() => {
          if (connection === link) connection = null;
        }, 5000);
      render();
    });
  }

  function syncRoute() {
    if (route === location.hash) return;
    const next = platform.pageKind(new URL(location.href));
    if (runner?.isMoving() && next === 'list') {
      route = location.hash;
      return;
    }
    const keepPaused = kind === 'list' && next !== 'list' && runner?.state().task?.mode === 'paused';
    leave(runner?.isActive() ? '页面已切换，原任务已停止。' : '', keepPaused);
    route = location.hash;
    kind = next;
    if (route !== guideDestination) guideDestination = '';
    if (kind === 'points') void request('points-ready');
    if (kind === 'detail') detail.enter();
  }

  async function enterList() {
    if (kind !== 'guide' || route !== location.hash || ctx.isInvalid) return false;
    const origin = location.href;
    const account = runtime.account();
    const hash = await request('list-entry', { account });
    if (
      !hash ||
      !platform.isEntryHash(hash) ||
      ctx.isInvalid ||
      origin !== location.href ||
      route !== location.hash ||
      account !== runtime.account()
    )
      return false;
    guideDestination = hash;
    location.assign(new URL(hash, new URL('.', location.href)).href);
    return true;
  }

  function controlTask(expected: Mode, settings: Settings) {
    syncRoute();
    if (kind === 'list' && connection?.ready && connection.account === runtime.account())
      runner?.control(expected, settings);
    render();
  }

  function stopTask() {
    if (runner?.isActive() && connection?.account === runtime.account())
      runner.stop('任务已停止，已打开的详情页将保持原状。', 'manual');
    render();
  }

  function repaint(snapshot?: Snapshot) {
    if (ui && connection && runner && route === location.hash && kind === 'list') {
      ui.draw(snapshot || list.snapshot(), runner.state(), connection);
    }
  }

  const historyRequest: HistoryRequest = async (kind, ...args) => {
    if (!connection?.ready || connection.account !== runtime.account()) return false as const;
    return request(kind, ...args);
  };

  async function diagnosticLog() {
    const link = connection;
    if (!link?.ready || link.account !== runtime.account()) return;
    // 弹窗打开后任务也可能停止。复制时重新取最新一条，避免分享过期现场。
    const history = await historyRequest('history');
    if (link !== connection || link.account !== runtime.account()) return;
    const rows = history ? history.rows : [];
    const current = runner?.currentLog();
    const run = runner?.state().task?.run;
    const active = run && rows.find(item => item.run === run);
    if (current) return withEvents(current, active || undefined);
    const row = active || rows.find(item => item.diagnostic || item.events?.length);
    if (!row) return;
    const status =
      row.status === '已暂停' ? (row.pauseKind === 'manual' ? '手动暂停' : '自动暂停') : row.status;
    return withEvents(
      report(`${new Date(row.at).toLocaleString('zh-CN')} · ${status}`, row.diagnostic ?? '', row.reason),
      row
    );
  }

  function render() {
    if (ctx.isInvalid) return;
    syncRoute();
    if (kind === 'list' || kind === 'guide') {
      ui ??= createPanel(chrome.runtime.getManifest(), {
        controlTask,
        stopTask,
        clearInputError: () => runner?.clearInputError(),
        historyRequest,
        diagnosticLog,
      });
      if (kind === 'guide') return ui.guide(enterList);
      runner ??= createRunner(services, { render, repaint });
      attach(runner);
      if (!connection?.ready) return repaint();
      const snapshot = list.snapshot();
      // 平台切换左侧栏目时地址可能不变。仅在引导返回时按原分组和栏目精确匹配一次。
      if (connection.savedColumn && snapshot.valid && snapshot.selected) {
        const key = connection.savedColumn;
        connection.savedColumn = undefined;
        if (key !== snapshot.selected)
          list
            .menu()
            .entries?.find(item => item.key === key)
            ?.el.click();
      }
      runner.tick(snapshot);
    } else if (kind === 'detail') {
      detail.tick();
    }
  }

  ctx.addEventListener(document, 'visibilitychange', () => {
    if (!document.hidden) detail.leave();
  });
  ctx.addEventListener(
    document,
    'click',
    e => {
      if (!runner?.isActive() || !e.isTrusted || !(e.target instanceof Element)) return;
      const { task } = runner.state();
      if (task?.position.kind === 'locate' && task.mode === 'paused') {
        if (connection && list.inMenu(e.target)) connection.savedColumn = undefined;
        return;
      }
      if (list.inMenu(e.target)) runner.stop('手动选择了栏目，原任务已停止。');
      if (e.target.closest('.ant-pagination li:not(.ant-pagination-options)'))
        runner.stop('手动切换了页码，原任务已停止。');
    },
    { capture: true }
  );
  ctx.addEventListener(document, 'input', runtime.onInput, { capture: true });
  ctx.addEventListener(window, 'offline', () => {
    runtime.offline = true;
    render();
  });
  ctx.addEventListener(window, 'online', () => {
    runtime.offline = false;
    render();
  });
  ctx.addEventListener(window, 'pagehide', () => leave('', true));
  ctx.addEventListener(window, 'pageshow', render);
  ctx.addEventListener(window, 'storage', render);
  ctx.addEventListener(window, 'hashchange', render);
  ctx.addEventListener(window, 'popstate', render);
  render();
  ctx.setInterval(render, 1000);
}
