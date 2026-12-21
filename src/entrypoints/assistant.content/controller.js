import { platform } from '../../utils/platform.ts';
import { createRuntime } from './runtime.js';
import { createList } from './pages/list.js';
import { createDetail } from './pages/detail.js';
import { createPoints } from './pages/points.js';
import { createRecovery } from './task/recovery.js';
import { createRunner } from './task/runner.js';

export function createPageServices() {
  const runtime = createRuntime();
  const list = createList(runtime);
  return { runtime, list, detail: createDetail(runtime), points: createPoints(runtime), recovery: createRecovery(list) };
}

// 每个文档拥有独立的任务和页面状态，只有进入列表时才挂载面板。
export function startContent(ctx, createPanel, services = createPageServices()) {
  const { runtime, list, detail, points } = services;
  const { LIST, DETAIL, POINTS } = platform;
  const { request } = runtime;
  const runner = createRunner(services, { render, repaint });
  let route = '',
    ui = null,
    connection = null;

  const onMessage = (msg, _sender, reply) => {
    if (msg.kind === 'list-presence') reply(platform.isList(new URL(location.href)));
    if (msg.kind === 'query-points') {
      points
        .queryScore({ kind: msg.mode, range: msg.range, scope: msg.scope })
        .then(reply, () => reply({ error: '未能读取“我的积分”查询结果。' }));
      return true;
    }
    if (msg.kind === 'authorize') reply(connection?.ready ? runner.authorize(msg.run, msg.score) : 'paused');
    if (msg.kind === 'confirm-close') reply(detail.confirmClose(msg.url));
  };
  chrome.runtime.onMessage.addListener(onMessage);
  ctx.onInvalidated(() => {
    // 热更新或扩展重载后，旧请求仍可能完成，不能再向已卸载的 React 根节点绘制。
    connection = null;
    route = '';
    runner.suspend();
    detail.leave();
    ui?.destroy();
    ui = null;
    if (chrome.runtime?.id) chrome.runtime.onMessage.removeListener(onMessage);
  });

  function leave(message, suspending = false) {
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
      // 切换账号时立即隐藏上一账号的状态，保留它独立的进度。
      runner.suspend();
      ui.reset();
    }
    const link = { account, ready: false, temporary: false, message: '正在检查本地任务进度…' };
    connection = link;
    const discarded = 'wasDiscarded' in document && document.wasDiscarded;
    request('connect', { account, discarded }).then(data => {
      if (link !== connection) return;
      if (route !== location.hash || account !== runtime.account()) {
        connection = null;
        render();
        return;
      }
      link.message = data ? data.blocked : '无法读取任务进度，请检查本地存储或重新加载扩展。';
      link.ready = !!data && !data.blocked;
      link.temporary = data?.temporary;
      if (data?.saved) ui.restore(runner.restore(data, account));
      if (!link.ready)
        ctx.setTimeout(() => {
          if (connection === link) connection = null;
        }, 5000);
      render();
    });
  }

  function syncRoute() {
    if (route === location.hash) return;
    // 任务正在切换栏目时，保留同一列表文档的进度。
    if (runner.isMoving() && location.hash.startsWith(LIST)) {
      route = location.hash;
      return;
    }
    leave(runner.isActive() ? '页面已切换，原任务已停止。' : '');
    route = location.hash;
    if (points.onPoints()) void request('points-ready');
    if (route.startsWith(DETAIL)) detail.enter();
  }

  function controlTask(expected, settings) {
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

  function repaint(snapshot) {
    if (ui && route === location.hash && route.startsWith(LIST)) {
      ui.draw(snapshot || list.snapshot(), runner.state(), connection);
    }
  }

  function render() {
    if (ctx.isInvalid) return;
    syncRoute();
    if (route.startsWith(LIST)) {
      ui ??= createPanel(chrome.runtime.getManifest(), {
        controlTask,
        stopTask,
        clearInputError: runner.clearInputError,
        historyRequest(kind, data) {
          if (!connection?.ready || connection.account !== runtime.account()) return Promise.resolve(false);
          return request(kind, data);
        },
      });
      attach();
      if (connection.ready) runner.tick(list.snapshot());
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
      // 自动定位失败后，允许用户在原列表手动定位，再由恢复流程复核内容。
      if (task.position.kind === 'locate' && task.mode === 'paused') return;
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
