import type { Snapshot } from '@/content/pages/list';
import { platform } from '@/platform';
import type { Restored, ToBackground } from '@/protocol';
import { goals } from '@/task/goals';
import { confirmReads } from '@/task/receipts';
import { controlAction, elapsedTime, type Mode, resumePosition, type TaskOptions } from '@/task/state';
import { createNavigation } from './navigation';
import { createStep } from './step';
import type { PauseOptions, Render, Services, Task } from './types';

export function createRunner(services: Services, { render, repaint }: Render) {
  const { list, runtime, recovery } = services;
  const { LIST } = platform;
  const { snapshot } = list;
  const { request } = runtime;
  const nav = createNavigation(services, { pause, stop, finish });
  const { samePage, changedColumn, incomplete } = nav;
  let task: Task | null = null;
  type PendingEnd = { data: ToBackground['end'][0]; retryAt: number };
  let ending: PendingEnd | null = null;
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
    notice = ending ? '' : message;
    ending = null;
  }

  function clearInputError() {
    if (!inputError) return;
    inputError = false;
    notice = '';
    repaint();
  }

  function lastReads(t: Task) {
    if (t.registration !== 'active') return;
    try {
      return nav.verifiedReads(t, snapshot());
    } catch {
      // 页面销毁期间仍要完成暂停或停止，未核实的阅读保留为待核对。
      return;
    }
  }

  function checkpoint(t: Task) {
    if (task !== t || t.registration !== 'active' || t.mode === 'done') return;
    const state = recovery.pack(t);
    const stamp = JSON.stringify([location.hash, state]);
    if (stamp === t.savedStamp) return;
    t.savedStamp = stamp;
    t.retrySaveAt = 0;
    if (t.mode === 'paused') t.saveMessage = '已暂停，正在保存进度…';
    const readFlags = t.mode === 'paused' ? lastReads(t) : undefined;
    const pending = request('checkpoint', { run: t.run, state, readFlags });
    t.saving = pending;
    void pending.then(result => {
      if (task !== t || t.mode === 'done' || pending !== t.saving) return;
      t.saving = null;
      if (typeof result === 'object' && 'blocked' in result) {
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
        if (typeof result === 'object' && result.stats) t.stats = result.stats;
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
    ending = null;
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
  function start(s: Snapshot, settings: TaskOptions) {
    if (!s.valid) {
      notice = '列表或页码尚未就绪，请等加载完成后再试。';
      return;
    }
    const { target, kind, multi } = settings;
    const now = Date.now();
    const goal = goals.newGoal(target, kind, now);
    inputError = false;
    if ('error' in goal) {
      inputError = true;
      notice = goal.error;
      task = null;
      return;
    }
    notice = '';
    task = {
      run: crypto.getRandomValues(new Uint32Array(4)).join('-'),
      account: runtime.account(),
      day: goals.today(now),
      url: location.href,
      column: s.column,
      mode: 'running',
      elapsedMs: 0,
      runningSince: now,
      epoch: 0,
      goal,
      multi,
      includeRead: settings.includeRead !== false,
      selected: s.selected,
      visited: new Set(),
      place: null,
      ...nav.pageState(s, settings),
      seen: new Set(),
      registration: 'new',
      busy: false,
      stats: { pending: 0, confirmed: 0, missed: 0, outcomes: { reads: 0, likes: 0, pendingReads: [] } },
      lastProgress: now,
      timer: 0,
      invalidAt: 0,
    };
  }
  function freezeClock(t: Task) {
    t.elapsedMs = elapsedTime(t, Date.now());
    t.runningSince = undefined;
  }
  function markPaused(t: Task, reason: string, options: PauseOptions = {}) {
    clearTimeout(t.timer);
    t.timer = 0;
    t.epoch++;
    freezeClock(t);
    t.mode = 'paused';
    t.pauseKind = options.kind ?? 'auto';
    t.hint = reason;
    t.pauseReason = options.historyReason ?? reason;
    t.saveMessage = '';
    t.ready = 0;
  }
  function pause(t: Task, reason: string, options?: PauseOptions) {
    if (task !== t || t.mode !== 'running') return;
    markPaused(t, reason, options);
    checkpoint(t);
  }
  function resume(t: Task, s: Snapshot) {
    t.mode = 'running';
    t.saveMessage = '';
    t.retrySaveAt = 0;
    t.lastProgress = Date.now();
    t.runningSince = t.lastProgress;
    t.expanding = '';

    if (t.goal) t.goal = goals.beginCheck(t.goal, t.registration === 'active' ? 'resume' : 'initial');
    if (!goals.hasTarget(t.goal)) t.day = goals.today(t.lastProgress);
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
  function sendEnd(pending: PendingEnd) {
    pending.retryAt = 0;
    // 后台按到达顺序处理。两条消息都立即发送，刷新时无需等第一条回执。
    void request('prepare-end', pending.data);
    void request('end', pending.data).then(ok => {
      if (ending !== pending) return;
      if (ok) ending = null;
      else pending.retryAt = Date.now() + 3000;
      if (task) task.saveMessage = ok ? '' : '任务结果保存待确认，将自动重试。';
      else notice = ok ? pending.data.reason : '停止待确认，将自动重试。请保留此页面。';
      repaint();
    });
  }
  function stop(reason: string) {
    if (ending) return;
    const old = task;
    if (old) clearTimeout(old.timer);
    task = null;
    if (!old || old.mode === 'done' || old.registration === 'new') {
      notice = reason;
      return;
    }
    notice = '正在停止…';
    const readFlags = lastReads(old);
    ending = { data: { run: old.run, reason, readFlags }, retryAt: 0 };
    sendEnd(ending);
  }
  function finish(t: Task) {
    freezeClock(t);
    t.mode = 'done';
    if (goals.hasTarget(t.goal)) {
      t.reached = goals.remaining(t.goal) === 0;
      t.hint = t.reached
        ? '积分已达标，已停止后续操作。'
        : t.multi
          ? '已到最后一个栏目，仍未达标。'
          : '本栏目已遍历，仍未达标。';
    } else t.hint = t.stats.missed ? '遍历结束，仍有未确认的详情页' : '自动化已完成';
    const readFlags = t.stats.outcomes?.pendingReads.length ? lastReads(t) : undefined;
    t.stats.outcomes = confirmReads(t.stats.outcomes, readFlags);
    const unresolved = t.stats.outcomes?.pendingReads.length;
    if (t.reached && unresolved) t.hint += `有 ${unresolved} 篇阅读待核对。`;
    t.saveMessage = '正在保存任务结果…';
    ending = {
      data: {
        run: t.run,
        reason: t.hint,
        readFlags,
        finalTotal: t.goal?.total ?? undefined,
        status: goals.hasTarget(t.goal) ? (t.reached ? '已达标' : '未达标') : '已完成',
      },
      retryAt: 0,
    };
    sendEnd(ending);
  }
  function authorize(run: string, score = false) {
    if (!task || run !== task.run || task.mode === 'done') return 'stopped';
    if (task.position.kind !== 'ready' || task.account !== runtime.account()) return 'paused';
    if (task.url !== location.href) return 'stopped';
    const s = snapshot();
    if (incomplete(task, s) || changedColumn(task, s)) return 'paused';
    if (goals.hasTarget(task.goal)) {
      if (task.goal.check === 'resume' && !score) return 'paused';
      if (task.goal.date !== goals.today(Date.now())) return 'paused';
    }
    return running(task) && s.valid && samePage(task, s) ? 'running' : 'paused';
  }

  function scheduleNext(t: Task, current: () => boolean) {
    t.timer = setTimeout(() => {
      t.timer = 0;
      if (current()) render();
    }, 800);
  }

  async function drive(t: Task, observed?: Snapshot) {
    if (t.busy || t.timer || !running(t)) return;
    t.driveAfterSave = Boolean(t.saving);
    if (t.driveAfterSave) return;
    const epoch = t.epoch,
      current = () => running(t) && t.epoch === epoch;
    t.busy = true;
    let verified: Snapshot | undefined;
    try {
      verified = (await step(t, current, observed ?? snapshot())) || undefined;
    } catch (error) {
      console.warn('[uni-law]', String(error));
      if (current()) pause(t, '页面结构或扩展状态异常，请核对后继续。');
    } finally {
      t.busy = false;
      checkpoint(t);
      repaint(verified);
    }
  }

  function control(expected: Mode, settings?: TaskOptions) {
    if (ending) return;
    const action = controlAction(task?.mode ?? 'idle', expected);
    if (action === 'ignore') return;
    if (task && action === 'pause')
      pause(task, `手动暂停，已保留第 ${task.page} 页的进度。`, { kind: 'manual' });
    else if (task && action === 'resume') resume(task, snapshot());
    else if (action === 'start' && settings) start(snapshot(), settings);
  }
  function tick(s: Snapshot) {
    if (ending?.retryAt && Date.now() >= ending.retryAt) sendEnd(ending);
    if (task && task.position.kind !== 'locate' && changedColumn(task, s)) stop('栏目已切换，原任务已停止。');
    if (task?.mode === 'paused' && task.retrySaveAt && Date.now() >= task.retrySaveAt) checkpoint(task);
    repaint(s);
    if (task) drive(task, s);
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
    state: () => ({ task, notice, inputError, ending: !!ending }),
  };
}
