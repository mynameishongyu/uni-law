import type { Snapshot } from '@/content/pages/list';
import type { Restored } from '@/protocol';
import type { Mode } from '@/task/state';
import type { Goal } from '@/types/storage';
import type { Render, Services, Task } from './types';

type StartOptions = { target: string; kind: Goal['kind']; multi: boolean; includeRead?: boolean };

import { platform } from '@/platform';
import { goals } from '@/task/goals';
import { controlAction, resumePosition } from '@/task/state';
import { createNavigation } from './navigation';
import { createStep } from './step';

// 定时器只属于当前文档。后台负责持久化进度，接管时必须先核对原列表。
export function createRunner(services: Services, { render, repaint }: Render) {
  const { list, runtime, recovery } = services;
  const { LIST } = platform;
  const { snapshot } = list;
  const { request } = runtime;
  const nav = createNavigation(services, { pause, stop, finish });
  const { samePage, changedColumn, incomplete } = nav;
  let task: Task | null = null;
  let notice = '',
    inputError = false;
  const step = createStep(services, {
    nav,
    pause,
    stop,
    finish,
    scheduleNext,
    repaint,
    owns: t => task === t,
  });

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

  function checkpoint(t: Task) {
    if (task !== t || !t.registered || t.mode === 'done') return;
    const state = recovery.pack(t);
    const stamp = JSON.stringify([location.hash, state]);
    if (stamp === t.savedStamp) return;
    t.savedStamp = stamp;
    t.retrySaveAt = 0;
    if (t.mode === 'paused') t.saveMessage = '已暂停，正在保存进度…';
    const pending = request('checkpoint', { run: t.run, state });
    t.saving = pending;
    void pending.then(result => {
      if (task !== t || t.mode === 'done' || pending !== t.saving) return;
      t.saving = null;
      if (typeof result === 'object' && 'blocked' in result) {
        // 后台已将上一栏目的进度置为暂停。等用户解除占用后重新申请目标栏目。
        t.savedStamp = '';
        markPaused(t, result.blocked);
      } else if (!result) {
        t.savedStamp = '';
        if (t.mode === 'running') pause(t, '保存进度失败，请检查本地存储和扩展状态后继续。');
        else {
          t.saveMessage = '暂停状态保存失败，刷新或重启可能自动继续。将自动重试。';
          t.retrySaveAt = Date.now() + 5000;
        }
      } else if (t.mode === 'paused') {
        t.saveMessage =
          typeof result === 'object' && result.historyFailed ? '暂停进度已保存，但未能写入历史记录。' : '';
      } else {
        if (t.driveAfterSave) drive(t);
        return;
      }
      repaint();
    });
  }

  function restore(data: Restored, account: string) {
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

  const running = (t: Task) =>
    task === t &&
    t.mode === 'running' &&
    t.account === runtime.account() &&
    (t.url === location.href || (t.position.kind === 'switch' && location.hash.startsWith(LIST)));
  function start(s: Snapshot, settings: StartOptions) {
    if (!s.valid) {
      notice = '列表或页码尚未就绪，请等加载完成后再试。';
      return;
    }
    const { target, kind, multi } = settings;
    const goal = goals.newGoal(target, kind, Date.now());
    inputError = false;
    if (goal && 'error' in goal) {
      inputError = true;
      notice = goal.error;
      task = null;
      return;
    }
    notice = '';
    task = {
      run: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      account: runtime.account(),
      day: goals.today(Date.now()),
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
      ...nav.pageState(s),
      seen: new Set(),
      registered: false,
      busy: false,
      stats: { pending: 0, confirmed: 0, missed: 0 },
      lastProgress: Date.now(),
      timer: 0,
      invalidAt: 0,
    };
  }
  function markPaused(t: Task, reason: string, pauseReason = reason) {
    clearTimeout(t.timer);
    t.timer = 0;
    t.epoch++;
    t.mode = 'paused';
    t.hint = reason;
    t.pauseReason = pauseReason;
    t.saveMessage = '';
    t.ready = 0;
  }
  function pause(t: Task, reason: string, pauseReason = reason) {
    if (task !== t || t.mode !== 'running') return;
    markPaused(t, reason, pauseReason);
    checkpoint(t);
  }
  function resume(t: Task, s: Snapshot) {
    t.mode = 'running';
    t.saveMessage = '';
    t.retrySaveAt = 0;
    t.lastProgress = Date.now();
    t.expanding = '';

    if (!t.goal) t.day = goals.today(Date.now());
    if (t.goal) {
      // 继续时保留原基线，允许重新连接用户修正后的积分页。
      t.goal.check = t.registered ? 'resume' : 'initial';
      t.goal.tabId = undefined;
      t.goal.reloading = t.goal.triedOpen = false;
      t.goal.waitAt = 0;
      t.goal.opening = undefined;
      t.goal.after = 0;
    }
    t.position = resumePosition(
      t.position,
      t.lastProgress,
      s.valid && samePage(t, s),
      s.selected === t.place?.key && location.href === t.url
    );
    t.waitRead = t.invalidAt = 0;
    t.hint = '正在恢复任务';
    checkpoint(t);
  }
  function stop(reason: string) {
    if (task) {
      const old = task;
      clearTimeout(old.timer);
      task = null;
      if (old.mode !== 'done') void request('end', { run: old.run, reason });
    }
    notice = reason;
  }
  function finish(t: Task) {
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
  function authorize(run: string, score = false) {
    if (!task || run !== task.run || task.mode === 'done') return 'stopped';
    if (task.position.kind !== 'ready' || task.account !== runtime.account()) return 'paused';
    if (task.url !== location.href) return 'stopped';
    const s = snapshot();
    if (incomplete(task, s) || changedColumn(task, s)) return 'paused';
    if (task.goal?.check === 'resume' && !score) return 'paused';
    if (task.goal && task.goal.date !== goals.today(Date.now())) return 'paused';
    return running(task) && s.valid && samePage(task, s) ? 'running' : 'paused';
  }

  function scheduleNext(t: Task, current: () => boolean) {
    t.timer = setTimeout(() => {
      t.timer = 0;
      if (current()) render();
    }, 800);
  }

  async function drive(t: Task) {
    if (t.busy || t.timer || !running(t)) return;
    // 继续或换栏后等待后台确认归属，保留等待期间已到达的轮询。
    t.driveAfterSave = Boolean(t.saving);
    if (t.driveAfterSave) return;
    const epoch = t.epoch,
      current = () => running(t) && t.epoch === epoch;
    t.busy = true;
    let verified: Snapshot | undefined;
    try {
      verified = (await step(t, current)) || undefined;
    } catch (error) {
      console.warn('[UniLaw]', String(error));
      if (current()) pause(t, '页面结构或扩展状态异常，请核对后继续。');
    } finally {
      t.busy = false;
      checkpoint(t);
      repaint(verified);
    }
  }

  // 消息或定时器可能刚刚改变任务状态，只响应画面上对应的操作。
  function control(expected: Mode, settings?: StartOptions) {
    const action = controlAction(task?.mode ?? 'idle', expected);
    if (action === 'ignore') return;
    if (task && action === 'pause') pause(task, `手动暂停，已保留第 ${task.page} 页的进度。`);
    else if (task && action === 'resume') resume(task, snapshot());
    else if (action === 'start' && settings) start(snapshot(), settings);
  }
  function tick(s: Snapshot) {
    if (task && task.position.kind !== 'locate' && changedColumn(task, s)) stop('栏目已切换，原任务已停止。');
    if (task?.mode === 'paused' && task.retrySaveAt && Date.now() >= task.retrySaveAt) checkpoint(task);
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
    isMoving: () => task?.position.kind === 'switch',
    isActive: () => Boolean(task && task.mode !== 'done'),
    state: () => ({ task, notice, inputError }),
  };
}
