'use strict';

// 内容脚本入口。只有列表页会创建面板，同一文档内切换路由时复用该面板。
(() => {
  const { platform, runtime, list, detail, points, createRunner, createPanel } = globalThis.LawCheck;
  const { LIST, DETAIL, POINTS } = platform;
  const { request } = runtime;
  const runner = createRunner({ render, repaint });
  let route = '',
    ui = null;

  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (msg.kind === 'query-points') {
      points
        .queryScore({ kind: msg.mode, range: msg.range })
        .then(reply, () => reply({ error: '未能读取“我的积分”查询结果。' }));
      return true;
    }
    if (msg.kind === 'authorize') reply(runner.authorize(msg.run));
    if (msg.kind === 'confirm-close') reply(detail.confirmClose(msg.url));
  });

  function leave(message) {
    if (route.split('?')[0] === POINTS) void request('points-leave');
    runner.reset(message);
    detail.leave();
    ui?.reset();
    route = '';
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
    if (route.startsWith(LIST)) runner.control(expected, ui.settings());
    render();
  }

  function stopTask() {
    if (runner.isActive()) runner.stop('任务已停止，已打开的详情页将保持原状。');
    render();
  }

  function repaint(snapshot) {
    if (ui && route === location.hash && route.startsWith(LIST)) {
      ui.draw(snapshot || list.snapshot(), runner.state());
    }
  }

  function render() {
    syncRoute();
    if (route.startsWith(LIST)) {
      ui ??= createPanel(chrome.runtime.getManifest?.().version || '1.0.0', {
        controlTask,
        stopTask,
        clearInputError: runner.clearInputError,
      });
      runner.tick(list.snapshot());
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
      if (runner.isActive() && e.isTrusted && list.inMenu(e.target)) runner.stop('手动选择了栏目，原任务已停止。');
    },
    true
  );
  window.addEventListener('pagehide', () => leave());
  window.addEventListener('hashchange', render);
  window.addEventListener('popstate', render);
  render();
  setInterval(render, 1000);
})();
