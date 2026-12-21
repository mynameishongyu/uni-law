import { platform } from '../../../utils/platform.ts';
import { goals } from './goals.js';
import { createNavigation } from './navigation.js';
import { createStep } from './step.js';

// 定时器只属于当前文档。后台负责持久化进度，接管时必须先核对原列表。
export function createRunner(services, { render, repaint }) {
  const { list, runtime, recovery } = services;
  const { LIST } = platform;
  const { snapshot } = list;
  const { request } = runtime;
  const nav = createNavigation(services, { pause, stop, finish });
  const { samePage, changedColumn, incomplete, bindPage } = nav;
  let task = null;
  let notice = '',
    inputError = false;
  const step = createStep(services, { nav, pause, stop, finish, scheduleNext, repaint, owns: t => task === t });

  function reset(message = '') {
    if (task) stop(message);
    inputError = false;
    notice = message;
  }

  function clearInputError() {
    if (!inputError) return;
    inputError = false;
    notice = '';
    repaint();
  }

  function checkpoint(t) {
    if (task !== t || !t.registered || t.mode === 'done') return;
    const state = recovery.pack(t);
    const stamp = JSON.stringify(state);
    if (stamp === t.savedStamp) return;
    t.savedStamp = stamp;
    void request('checkpoint', { run: t.run, state }).then(ok => {
      if (ok !== true && task === t && t.mode !== 'done' && stamp === t.savedStamp) {
        t.savedStamp = '';
        pause(t, '保存进度失败，请检查本地存储和扩展状态后继续。');
        repaint();
      }
    });
  }

  function restore(data, account) {
    task = recovery.restore(data, account);
    checkpoint(task);
    return task;
  }

  function suspend() {
    if (!task) return;
    clearTimeout(task.timer);
    task.epoch++;
    if (task.mode === 'running') task.interruptedAt = Date.now();
    checkpoint(task);
    task = null;
  }

  const running = t =>
    task === t &&
    t.mode === 'running' &&
    t.account === runtime.account() &&
    (t.url === location.href || (t.move && location.hash.startsWith(LIST)));
  function start(s, settings) {
    if (!s.valid) {
      notice = '列表或页码尚未就绪，请等加载完成后再试。';
      return;
    }
    const { target, kind, multi } = settings;
    const goal = goals.newGoal(target, kind);
    inputError = Boolean(goal?.error);
    if (inputError) {
      notice = goal.error;
      task = null;
      return;
    }
    notice = '';
    task = {
      run: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      account: runtime.account(),
      day: goals.today(),
      url: location.href,
      column: s.column,
      mode: 'running',
      epoch: 0,
      goal,
      multi,
      includeRead: settings.includeRead !== false,
      selected: s.selected,
      visited: new Set(),
      place: null,
      move: null,
      seen: new Set(),
      registered: false,
      busy: false,
      stats: { pending: 0, confirmed: 0, missed: 0 },
      lastProgress: Date.now(),
      timer: 0,
      invalidAt: 0,
    };
    bindPage(task, s);
  }
  function pause(t, reason) {
    if (task !== t || t.mode !== 'running') return;
    clearTimeout(t.timer);
    t.timer = 0;
    t.epoch++;
    t.mode = 'paused';
    t.hint = reason;
    t.ready = 0;
    checkpoint(t);
  }
  function resume(t, s) {
    t.mode = 'running';
    t.lastProgress = Date.now();
    t.expanding = '';
    if (t.restoring) t.restoring = { since: Date.now() };
    if (!t.goal) t.day = goals.today();
    if (t.goal) {
      // 继续时保留原基线，允许重新连接用户修正后的积分页。
      t.goal.check = 'resume';
      t.goal.tabId = null;
      t.goal.reloading = t.goal.triedOpen = false;
      t.goal.waitAt = 0;
      t.goal.opening = null;
      t.goal.after = 0;
    }
    if (t.move) {
      if (t.move.timedOut && s.selected === t.place.key && samePage(t, s) && location.href === t.url)
        t.move = null;
      else {
        t.move.at = Date.now();
        t.move.stable = 0;
        t.move.jumped = false;
      }
    }
    t.waitRead = t.invalidAt = 0;
    // 翻页超时后，如果仍在原页，继续时允许重新发起翻页，不重复处理文章。
    if (t.transition?.timedOut && s.valid && samePage(t, s)) t.transition = null;
    if (t.transition) {
      t.transition.at = Date.now();
      t.transition.tries = t.transition.last = 0;
    }
    t.hint = '正在恢复任务';
    checkpoint(t);
  }
  function stop(reason) {
    if (task) {
      const old = task;
      clearTimeout(old.timer);
      task = null;
      if (old.mode !== 'done') void request('end', { run: old.run, reason });
    }
    notice = reason;
  }
  function finish(t) {
    t.mode = 'done';
    if (t.goal) {
      t.reached = goals.remaining(t.goal) === 0;
      t.hint = t.reached
        ? '积分已达标，已停止后续操作。'
        : t.multi
          ? '已到最后一个栏目，仍未达标。'
          : '本栏目已遍历，仍未达标。';
    } else t.hint = t.stats.missed ? '遍历结束，仍有未确认的详情页' : '自动化已完成';
    void request('end', {
      run: t.run,
      reason: t.hint,
      status: t.goal ? (t.reached ? '已达标' : '未达标') : '已完成',
    });
  }
  function authorize(run, score = false) {
    if (!task || run !== task.run || task.mode === 'done') return 'stopped';
    if (task.move || task.restoring || task.account !== runtime.account()) return 'paused';
    if (task.url !== location.href) return 'stopped';
    const s = snapshot();
    if (incomplete(task, s) || changedColumn(task, s)) return 'paused';
    if (task.goal?.check === 'resume' && !score) return 'paused';
    if (task.goal && task.goal.date !== goals.today()) return 'paused';
    return running(task) && s.valid && samePage(task, s) && !task.transition ? 'running' : 'paused';
  }

  function scheduleNext(t, current) {
    t.timer = setTimeout(() => {
      t.timer = 0;
      if (current()) render();
    }, 800);
  }

  function drive(t) {
    if (t.busy || t.timer || !running(t)) return;
    const epoch = t.epoch,
      current = () => running(t) && t.epoch === epoch;
    t.busy = true;
    step(t, current)
      .catch(error => {
        console.warn('[UniLaw]', error.message);
        if (current()) pause(t, '页面结构或扩展状态异常，请核对后继续。');
      })
      .finally(() => {
        t.busy = false;
        checkpoint(t);
        repaint();
      });
  }

  // 消息或定时器可能刚刚改变任务状态，只响应画面上对应的操作。
  function control(expected, settings) {
    if ((task?.mode || 'idle') !== expected) return;
    if (expected === 'running') pause(task, '手动暂停，已保留第 ' + task.page + ' 页的进度。');
    else if (expected === 'paused') resume(task, snapshot());
    else start(snapshot(), settings);
  }
  function tick(s) {
    if (task && !task.restoring && changedColumn(task, s)) stop('栏目已切换，原任务已停止。');
    repaint(s);
    if (task) drive(task);
  }

  return {
    control,
    tick,
    stop,
    reset,
    suspend,
    restore,
    authorize,
    clearInputError,
    isMoving: () => Boolean(task?.move),
    isActive: () => Boolean(task && task.mode !== 'done'),
    state: () => ({ task, notice, inputError }),
  };
}
