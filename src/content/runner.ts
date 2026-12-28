import type { Snapshot } from '@/content/pages/list';
import { platform } from '@/platform';
import type { Restored, ToBackground } from '@/protocol';
import { goals } from '@/task/goals';
import { confirmReads, skippedCount, unresolvedReads } from '@/task/receipts';
import { maxRetries, nextRetry } from '@/task/retry';
import { controlAction, elapsedTime, type Mode, resumePosition, type TaskOptions } from '@/task/state';
import { diagnostic, report, trace } from './diagnostics';
import { changedColumn, matchesPage, pageState } from './list-state';
import { createNavigation } from './navigation';
import { createStep } from './step';
import type { PauseOptions, Render, Services, Task } from './types';

export function createRunner(services: Services, { render, repaint }: Render) {
  const { list, runtime, recovery } = services;
  const { LIST } = platform;
  const { snapshot } = list;
  const { request } = runtime;
  const nav = createNavigation(services, { pause, stop, finish });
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
    // 只在进度本来就要保存时附带现场。单纯轮询或计时不增加写入。
    if (t.mode === 'running') state.diagnostic = diagnostic(t);
    t.savedStamp = stamp;
    const previousRetry = t.saveRetry;
    t.saveRetry = undefined;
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
        trace(t, '保存进度失败');
        t.savedStamp = '';
        if (t.mode === 'running') {
          t.saveRetry = nextRetry(previousRetry);
          if (!t.saveRetry) return pause(t, '保存进度连续失败，请检查本地存储和扩展状态后继续。');
          t.saveMessage = `保存进度失败，正在重试（${t.saveRetry.attempt}/${maxRetries}）`;
        } else {
          t.saveMessage = '暂停状态保存失败，刷新或重启可能自动继续。将自动重试。';
          t.saveRetry = { attempt: 0, at: Date.now() + 5000 };
        }
      } else if (t.mode === 'paused') {
        if (typeof result === 'object' && result.stats) t.stats = result.stats;
        t.saveMessage =
          typeof result === 'object' && result.historyFailed ? '暂停进度已保存，但未能写入历史记录。' : '';
      } else {
        t.saveMessage = '';
        if (t.reloadRequested && running(t)) {
          trace(t, '重新加载列表');
          t.reloadRequested = false;
          location.reload();
          return;
        }
        if (t.driveAfterSave) drive(t);
        return;
      }
      repaint();
    });
  }

  function restore(data: Restored, account: string) {
    task = recovery.restore(data, account);
    trace(task, '定位原页');
    checkpoint(task);
    return task;
  }

  function suspend() {
    ending = null;
    if (!task) return;
    clearTimeout(task.timer);
    task.epoch++;
    if (task.mode === 'running') {
      task.interruptedAt = Date.now();
      trace(task, '页面离开');
    }
    // SPA 已跳出列表时沿用上次保存的进度，不能用新页面的地址覆盖它。
    if (platform.isList(new URL(location.href))) checkpoint(task);
    task = null;
  }

  const running = (t: Task) =>
    task === t &&
    t.mode === 'running' &&
    !runtime.offline &&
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
      ...pageState(s, settings),
      seen: new Set(),
      registration: 'new',
      busy: false,
      stats: { pending: 0, confirmed: 0, missed: 0, outcomes: { reads: 0, likes: 0, pendingReads: [] } },
      lastProgress: now,
      timer: 0,
      invalidAt: 0,
    };
    trace(task, '开始');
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
    if (options.kind !== 'manual') trace(t, '自动暂停');
    t.diagnostic = options.kind === 'manual' ? undefined : diagnostic(t);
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
    t.diagnostic = t.lastTick = t.tickGap = undefined;
    t.saveMessage = '';
    t.saveRetry = undefined;
    t.lastProgress = Date.now();
    t.runningSince = t.lastProgress;
    t.expanding = '';
    t.failedInRow = 0;
    t.listChange = undefined;
    t.connectionRetry = undefined;
    t.reloadRequested = false;
    t.navigationRetries = 0;
    t.expirePending = undefined;

    if (t.goal) t.goal = goals.beginCheck(t.goal, t.registration === 'active' ? 'resume' : 'initial');
    if (!goals.hasTarget(t.goal)) t.day = goals.today(t.lastProgress);
    t.position = resumePosition(
      t.position,
      t.lastProgress,
      matchesPage(t, s),
      s.selected === t.place?.key && location.href === t.url
    );
    if (t.position.kind === 'ready' && t.waitRead && t.pauseKind === 'auto' && s.count !== t.size)
      t.position = { kind: 'query', at: t.lastProgress, tries: 0, last: 0, retry: true };
    t.waitRead = t.invalidAt = 0;
    t.hint = '正在恢复任务';
    trace(t, '继续');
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
  function stop(reason: string, source: 'manual' | 'auto' = 'auto') {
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
    if (source !== 'manual') trace(old, '停止');
    ending = {
      data: {
        run: old.run,
        reason,
        readFlags,
        diagnostic: source === 'manual' ? undefined : diagnostic(old),
      },
      retryAt: 0,
    };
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
    } else t.hint = t.stats.missed || skippedCount(t) ? '遍历结束，仍有未确认的文章。' : '自动化已完成';
    if (t.skippedColumns) t.hint += ` 已跳过 ${t.skippedColumns} 个栏目。`;
    const readFlags = t.stats.outcomes?.pendingReads.length ? lastReads(t) : undefined;
    t.stats.outcomes = confirmReads(t.stats.outcomes, readFlags);
    const unresolved = unresolvedReads(t.stats.outcomes);
    if (unresolved) t.hint += ` 有 ${unresolved} 篇阅读待核对。`;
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
    if (
      runtime.offline ||
      task.saveRetry ||
      task.position.kind !== 'ready' ||
      task.account !== runtime.account()
    )
      return 'paused';
    if (task.url !== location.href) return 'stopped';
    const s = snapshot();
    if (!matchesPage(task, s)) return 'paused';
    if (goals.hasTarget(task.goal)) {
      if (task.goal.check === 'resume' && !score) return 'paused';
      if (task.goal.date !== goals.today(Date.now())) return 'paused';
    }
    return running(task) ? 'running' : 'paused';
  }

  function scheduleNext(t: Task, current: () => boolean) {
    t.timer = setTimeout(() => {
      t.timer = 0;
      if (current()) render();
    }, 800);
  }

  async function drive(t: Task, observed?: Snapshot) {
    if (t.busy || t.timer || t.saveRetry || !running(t)) return;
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
    if (task?.mode === 'running') {
      if (runtime.offline) {
        task.hint = '网络已断开，联网后自动继续';
        repaint(s);
        return;
      }
      const now = Date.now();
      const late = (task.tickGap ?? 0) >= 15000;
      task.tickGap = now - (task.lastTick ?? now);
      task.lastTick = now;
      if (task.tickGap >= 5000) trace(task, '检查延迟');
      // 首次从长时间休眠中恢复时给平台一次同步机会；连续慢检查仍有上限。
      if (task.tickGap >= 15000 && !late) {
        clearTimeout(task.timer);
        task.timer = 0;
        task.lastProgress = now;
        task.listChange = undefined;
        task.expirePending = undefined;
        if (task.invalidAt) task.invalidAt = now;
        if (task.goal?.waitAt) task.goal.waitAt = now;
        const position = task.position;
        if (position.kind === 'locate') position.since = now;
        else if (position.kind !== 'ready') position.at = now;
      }
    }
    const change = task && task.position.kind !== 'locate' && changedColumn(task, s);
    if (change) stop(change);
    if (task?.saveRetry && Date.now() >= task.saveRetry.at) checkpoint(task);
    repaint(s);
    if (task) drive(task, s);
  }

  function currentLog() {
    if (ending?.data.diagnostic) return report('停止待确认', ending.data.diagnostic, ending.data.reason);
    if (task?.mode === 'running') return report('当前任务 · 运行中', diagnostic(task) ?? '');
    if (task?.mode === 'paused' && task.diagnostic && (task.saveMessage || task.registration !== 'active'))
      return report('当前任务 · 自动暂停', task.diagnostic, task.pauseReason);
  }

  return {
    currentLog,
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
