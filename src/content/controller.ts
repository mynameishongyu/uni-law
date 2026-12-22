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
import { createRecovery } from './recovery';
import { createRunner } from './runner';
import { createRuntime } from './runtime';

type Link = Connection & { account: string };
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
  const { LIST, DETAIL, POINTS } = platform;
  const { request } = runtime;
  const runner = createRunner(services, { render, repaint });
  let route = '',
    ui: ReturnType<typeof mountPanel> | null = null,
    connection: Link | null = null;

  const onMessage = (raw: unknown, _sender: chrome.runtime.MessageSender, reply: (data: unknown) => void) => {
    const parsed = safeParse(pageMessageSchema, raw);
    if (!parsed.success) return false;
    const msg = parsed.output;
    if (msg.kind === 'list-presence') reply(platform.isList(new URL(location.href)));
    if (msg.kind === 'points-presence') {
      const present = platform.inApp(new URL(location.href)) && points.onPoints();
      if (present && msg.register) {
        request('points-ready').then(reply);
        return true;
      }
      reply(present);
    }
    if (msg.kind === 'query-points') {
      points.queryScore(msg).then(reply, () => reply({ error: '未能读取“我的积分”查询结果。' }));
      return true;
    }
    if (msg.kind === 'authorize') reply(connection?.ready ? runner.authorize(msg.run, msg.score) : 'paused');
    if (msg.kind === 'confirm-close') reply(detail.confirmClose(msg.url));
  };
  chrome.runtime.onMessage.addListener(onMessage);
  ctx.onInvalidated(() => {
    connection = null;
    route = '';
    runner.suspend();
    detail.leave();
    ui?.destroy();
    ui = null;
    if (chrome.runtime?.id) chrome.runtime.onMessage.removeListener(onMessage);
  });

  function leave(message: string, suspending = false) {
    points.cancel();
    if (!suspending && route.split('?')[0] === POINTS) void request('points-leave');
    if (suspending) runner.suspend();
    else runner.reset(message);
    connection = null;
    detail.leave();
    ui?.reset();
    route = '';
  }

  function attach() {
    const account = runtime.account();
    if (connection && account === connection.account) return;
    if (connection) {
      runner.suspend();
      ui?.reset();
    }
    const link: Link = { account, ready: false, temporary: false, message: '正在检查本地任务进度…' };
    connection = link;
    const discarded = 'wasDiscarded' in document && document.wasDiscarded === true;
    request('connect', { account, discarded }).then(data => {
      if (link !== connection) return;
      if (route !== location.hash || account !== runtime.account()) {
        connection = null;
        render();
        return;
      }
      link.message = data ? data.blocked : '无法读取任务进度，请检查本地存储或重新加载扩展。';
      link.ready = !!data && !data.blocked;
      link.temporary = data ? data.temporary : undefined;
      if (data !== false && data.saved)
        ui?.restore(runner.restore({ saved: data.saved, stats: data.stats }, account));
      if (!link.ready)
        ctx.setTimeout(() => {
          if (connection === link) connection = null;
        }, 5000);
      render();
    });
  }

  function syncRoute() {
    if (route === location.hash) return;
    if (runner.isMoving() && location.hash.startsWith(LIST)) {
      route = location.hash;
      return;
    }
    leave(runner.isActive() ? '页面已切换，原任务已停止。' : '');
    route = location.hash;
    if (points.onPoints()) void request('points-ready');
    if (route.startsWith(DETAIL)) detail.enter();
  }

  function controlTask(expected: Mode, settings: Settings) {
    syncRoute();
    if (route.startsWith(LIST) && connection?.ready && connection.account === runtime.account())
      runner.control(expected, settings);
    render();
  }

  function stopTask() {
    if (runner.isActive() && connection?.account === runtime.account())
      runner.stop('任务已停止，已打开的详情页将保持原状。');
    render();
  }

  function repaint(snapshot?: Snapshot) {
    if (ui && connection && route === location.hash && route.startsWith(LIST)) {
      ui.draw(snapshot || list.snapshot(), runner.state(), connection);
    }
  }

  const historyRequest: HistoryRequest = async (kind, ...args) => {
    if (!connection?.ready || connection.account !== runtime.account()) return false as const;
    return request(kind, ...args);
  };

  function render() {
    if (ctx.isInvalid) return;
    syncRoute();
    if (route.startsWith(LIST)) {
      ui ??= createPanel(chrome.runtime.getManifest(), {
        controlTask,
        stopTask,
        clearInputError: runner.clearInputError,
        historyRequest,
      });
      attach();
      if (connection?.ready) runner.tick(list.snapshot());
      else repaint();
    } else if (route.startsWith(DETAIL)) {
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
      if (!runner.isActive() || !e.isTrusted || !(e.target instanceof Element)) return;
      const { task } = runner.state();
      if (task?.position.kind === 'locate' && task.mode === 'paused') return;
      if (list.inMenu(e.target)) runner.stop('手动选择了栏目，原任务已停止。');
      if (e.target.closest('.ant-pagination li:not(.ant-pagination-options)'))
        runner.stop('手动切换了页码，原任务已停止。');
    },
    { capture: true }
  );
  ctx.addEventListener(window, 'pagehide', () => leave('', true));
  ctx.addEventListener(window, 'pageshow', render);
  ctx.addEventListener(window, 'storage', render);
  ctx.addEventListener(window, 'hashchange', render);
  ctx.addEventListener(window, 'popstate', render);
  render();
  ctx.setInterval(render, 1000);
}
