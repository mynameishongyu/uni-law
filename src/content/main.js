'use strict';

// 内容脚本入口。只有列表页会创建面板，同一文档内切换路由时复用该面板。
(() => {
  const { platform, runtime, list, detail, points, createRunner, createPanel } = globalThis.UniLaw;
  const { LIST, DETAIL, POINTS } = platform;
  const { request } = runtime;
  const runner = createRunner({ render, repaint });
  let route = '',
    ui = null,
    connection = null;

  chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
    if (msg.kind === 'query-points') {
      points
        .queryScore({ kind: msg.mode, range: msg.range, scope: msg.scope })
        .then(reply, () => reply({ error: '未能读取“我的积分”查询结果。' }));
      return true;
    }
    if (msg.kind === 'authorize') reply(connection?.ready ? runner.authorize(msg.run, msg.score) : 'paused');
    if (msg.kind === 'confirm-close') reply(detail.confirmClose(msg.url));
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
        setTimeout(() => {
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

  function controlTask(expected) {
    syncRoute();
    if (route.startsWith(LIST) && connection?.ready && connection.account === runtime.account())
      runner.control(expected, ui.settings());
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

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) detail.leave();
  });
  document.addEventListener(
    'click',
    e => {
      if (!runner.isActive() || !e.isTrusted || !(e.target instanceof Element)) return;
      const { task } = runner.state();
      // 自动定位失败后，允许用户在原列表手动定位，再由恢复流程复核内容。
      if (task.restoring && task.mode === 'paused') return;
      if (list.inMenu(e.target)) runner.stop('手动选择了栏目，原任务已停止。');
      if (e.target.closest('.ant-pagination li:not(.ant-pagination-options)'))
        runner.stop('手动切换了页码，原任务已停止。');
    },
    true
  );
  window.addEventListener('pagehide', () => leave('', true));
  window.addEventListener('pageshow', render);
  window.addEventListener('storage', render);
  window.addEventListener('hashchange', render);
  window.addEventListener('popstate', render);
  render();
  setInterval(render, 1000);
})();
