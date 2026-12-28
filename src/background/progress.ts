import { safeParse } from 'valibot';
import { accountScope, platform, tabScope } from '@/platform';
import type { CheckpointResult, Command, ConnectionResult, Sender } from '@/protocol';
import { goals } from '@/task/goals';
import { skippedCount, unresolvedReads } from '@/task/receipts';
import { archiveVersion, type Ending, savedSchema } from '@/types/archive';
import type { HistoryRow, Job, ProgressSnapshot, SavedProgress } from '@/types/storage';
import { applyReads, jobStats, ownsJob, type Session } from './session';
import type { Storage } from './storage';

function restoredJob(scope: string, sender: Sender, saved: SavedProgress, pending = 0, warm?: Job): Job {
  const confirmed = warm?.confirmed ?? saved.confirmed;
  return {
    scope,
    route: saved.route,
    windowId: sender.tab.windowId,
    document: sender.documentId,
    run: saved.run,
    scoring: goals.scoring(saved.goal),
    confirmed,
    missed: saved.seen.length - confirmed - pending,
    outcomes: warm ? warm.outcomes : saved.outcomes,
    records: warm?.records ?? [],
    ending: saved.ending,
  };
}

export function createProgress(storage: Storage, session: Session) {
  const { fingerprint } = platform;
  const { children, stop } = session;
  const {
    store,
    get,
    put,
    entries,
    jobKey,
    clientKey,
    historyKey,
    active,
    write,
    findProgress,
    readHistory,
    clearHistory,
  } = storage;

  async function checkOwnership(id: number, scope: string, route: string, windowId: number, goal: boolean) {
    let released = false;
    for (const [key, other] of await entries('job:')) {
      if (key === jobKey(id)) continue;
      const sameList = other.scope === scope && other.route === route;
      if (!sameList && !(goal && other.scoring === 'target' && other.windowId === windowId)) continue;
      const owner = Number(key.slice('job:'.length));
      if (await session.leftList(owner, other)) {
        await release(owner);
        if (sameList) released = true;
        continue;
      }
      return {
        blocked: sameList
          ? '此列表在其他标签页有任务，请回到原标签页。'
          : '此窗口已有分数任务，请先结束原任务。',
      };
    }
    return { released };
  }

  async function destination(id: number, job: Job, route: string) {
    const { blocked } = await checkOwnership(id, job.scope, route, job.windowId, job.scoring === 'target');
    if (blocked) return blocked;
    const saved = await findProgress(job.scope, route);
    if (saved && saved.run !== job.run) return '此列表有未结束的进度，请先在原列表恢复或停止任务。';
  }

  async function register(id: number, job: Job, state: ProgressSnapshot, url: string) {
    // 所有写入已串行化。先登记归属，避免会话写入失败后留下可自动恢复的任务。
    await put(jobKey(id), job);
    let saved = false;
    try {
      saved = !!(await save(id, job, state, url, true));
      return saved;
    } finally {
      if (!saved) await store.remove(jobKey(id));
    }
  }

  async function save(id: number, job: Job, data: ProgressSnapshot, url: string, initial = false) {
    const previous = initial ? null : await active(job);
    if ((!initial || data.restoring) && !previous) return false;
    const { hash, search } = new URL(url);
    const next = {
      ...data,
      version: archiveVersion,
      run: job.run,
      route: job.route,
      entry: !search && platform.isEntryHash(hash) ? { hash, at: Date.now() } : undefined,
      signature: data.restoring && previous ? previous.signature : await fingerprint(data.signature),
      seen: previous?.seen || [],
      confirmed: job.confirmed,
      missed: job.missed,
    };
    // 换页或重排前把旧页未到账的回执按文章编号移出行号队列。
    const outcomes = job.outcomes;
    const moved =
      previous &&
      !data.restoring &&
      (previous.signature !== next.signature ||
        previous.page !== next.page ||
        previous.route !== next.route ||
        previous.selected !== next.selected);
    const defer = moved && outcomes?.pendingReads.length;
    if (defer && outcomes) {
      job.outcomes = {
        ...outcomes,
        pendingReads: [],
        deferred: [
          ...(outcomes.deferred ?? []),
          ...outcomes.pendingReads.map(i => previous?.pageIds?.[i] ?? ''),
        ],
      };
    }
    let row: HistoryRow | undefined;
    if (next.mode === 'paused' && previous?.mode !== 'paused')
      row = historyRow(job, next, '已暂停', next.reason);
    else if (next.mode === 'running' && previous?.mode === 'paused')
      row = historyRow(job, next, '运行中', '继续任务');
    else if (next.mode === 'running' && previous?.restoring && !next.restoring)
      row = historyRow(job, next, '运行中', '已恢复原列表');
    // 先解除原行号的关联。会话写入失败时保持原页，可在下次保存时重试。
    if (defer && previous?.route === job.route) await put(jobKey(id), job);
    const result = await write(job, next, row);
    return result ?? true;
  }

  async function checkpoint(
    id: number,
    job: Job,
    url: string,
    state: ProgressSnapshot,
    readFlags?: boolean[]
  ): Promise<CheckpointResult> {
    if (job.scoring !== goals.scoring(state.goal)) return false;
    const route = await fingerprint(url);
    if (job.route === route) {
      if (state.mode !== 'paused' || state.size !== readFlags?.length) return save(id, job, state, url);
      const saved = await active(job);
      if (saved && applyReads(job, readFlags, saved)) {
        await put(jobKey(id), job);
      }
      const stats = jobStats(job, (await children(id)).length);
      const result = await save(id, job, state, url);
      return result && { ...(result === true ? {} : result), stats };
    }
    const blocked = await destination(id, job, route);
    if (blocked) {
      const previous = await active(job);
      if (!previous) return false;
      const paused = { ...previous, mode: 'paused' as const, reason: blocked, diagnostic: state.diagnostic };
      const row = previous.mode === 'paused' ? undefined : historyRow(job, paused, '已暂停', blocked);
      await write(job, paused, row);
      return { blocked };
    }
    const moved = { ...job, route };
    const result = await save(id, moved, state, url);
    if (result) await put(jobKey(id), moved);
    return result;
  }

  async function reserve(job: Job, article: string, unreadIndex?: number) {
    const state = await active(job);
    if (!state || state.seen.includes(article)) return false;
    if (unreadIndex !== undefined && unreadIndex >= state.size) return false;
    state.seen.push(article);
    await write(job, state);
    return async () => {
      state.seen.pop();
      await write(job, state);
    };
  }

  function historyRow(job: Job, state: SavedProgress, status: string, reason: string): HistoryRow {
    const { outcomes } = job;
    const unverifiedReads = unresolvedReads(outcomes);
    return {
      at: (status === '中断' && state.interruptedAt) || Date.now(),
      page: state.page,
      column: state.place?.label || state.columnLabel || state.column,
      status,
      reason,
      diagnostic: state.diagnostic,
      ...(status === '已暂停' ? { pauseKind: state.pauseKind ?? ('auto' as const) } : {}),
      confirmed: job.confirmed,
      missed: job.missed + skippedCount(state),
      ...(state.skippedColumns ? { skippedColumns: state.skippedColumns } : {}),
      ...(unverifiedReads ? { unverifiedReads } : {}),
      outcomes: outcomes && { reads: outcomes.reads, likes: outcomes.likes, points: goals.gain(state.goal) },
    };
  }

  async function interrupted(id: number, pauseTemporary = false) {
    const job = await get(jobKey(id));
    if (!job) return;
    if (job.ending) return end(job, job.ending);
    const state = await active(job);
    if (state?.mode !== 'running') return;
    if (pauseTemporary) {
      state.mode = 'paused';
      state.pauseKind = 'auto';
      state.reason = '已识别账号，临时任务已暂停。';
    }
    state.interruptedAt ??= Date.now();
    await write(job, state, pauseTemporary ? historyRow(job, state, '已暂停', state.reason) : undefined);
  }

  async function release(id: number) {
    try {
      await interrupted(id);
    } finally {
      await stop(id);
    }
  }

  async function terminate(msg: Command<'prepare-end' | 'end'>, sender: Sender, job?: Job) {
    const { id, windowId } = sender.tab;
    if (!job) {
      // 旧版本可能只写入了进度。核实原文档和列表归属后只能收尾，不能恢复派发。
      const owner = await client(sender);
      if (!owner) return false;
      const route = await fingerprint(sender.url);
      const { blocked } = await checkOwnership(id, owner.scope, route, windowId, false);
      const source = await active({ scope: owner.scope, run: msg.run });
      if (!source) return msg.kind === 'end';
      const saved = safeParse(savedSchema, source);
      if (blocked || !saved.success || saved.output.route !== route) return false;
      job = restoredJob(owner.scope, sender, saved.output);
    }
    if (!ownsJob(job, sender, msg.run)) return false;
    if (msg.kind === 'prepare-end') return prepareEnd(id, job, msg);
    await end(job, job.ending ?? msg);
    await stop(id);
    return true;
  }

  async function prepareEnd(
    id: number,
    job: Job,
    { reason, diagnostic, status, finalTotal, readFlags }: Ending
  ) {
    // 先锁住当前会话，再标记持久化进度。即使归档消息丢失，重连也只会收尾。
    const ending = job.ending ?? { reason, diagnostic, status, finalTotal, readFlags };
    await put(jobKey(id), { ...job, ending });
    const state = await active(job);
    if (state && !state.ending) await write(job, { ...state, ending });
    return true;
  }

  async function end(job: Job, { status, reason, diagnostic, finalTotal, readFlags }: Ending) {
    const state = await active(job);
    if (!state) return;
    if (readFlags) applyReads(job, readFlags, state);
    // 达标时直接结束任务，不会再有下一次进度保存。首次查询即达标时，起始分即当前分。
    const { goal } = state;
    if (
      goal &&
      finalTotal !== undefined &&
      Number.isSafeInteger(finalTotal) &&
      finalTotal >= (goal.total ?? 0)
    ) {
      goal.base ??= finalTotal;
      goal.total = finalTotal;
    }
    job.missed = state.seen.length - job.confirmed;
    state.diagnostic = diagnostic;
    const row = historyRow(job, state, status || '已停止', reason || '任务已停止。');
    await write(job, state, row, true);
  }

  async function client(sender: Sender) {
    const record = await get(clientKey(sender.tab.id));
    return record?.document === sender.documentId ? record : null;
  }

  async function history(msg: Command<'history' | 'clear-history'>, sender: Sender) {
    const owner = await client(sender);
    if (!owner) return false;
    const { scope } = owner;
    if (msg.kind === 'clear-history') {
      if (msg.confirmed !== true || msg.scope !== scope) return false;
      await clearHistory(scope);
      return true;
    }
    return { scope, rows: await readHistory(scope) };
  }

  // Chromium 回收页面时有时会替换标签编号。仅迁移原任务及其在途文章的归属。
  async function replaceDiscarded(from: number, to: number, tab: chrome.tabs.Tab) {
    const job = await get(jobKey(from));
    if (!job || job.ending || job.navigating || job.windowId !== tab.windowId || (await get(jobKey(to))))
      return;
    if (tab.url && (await fingerprint(tab.url)) !== job.route) return;
    const oldScope = tabScope(from);
    const scope = job.scope === oldScope ? tabScope(to) : job.scope;
    const changes: Record<string, unknown> = { [jobKey(to)]: { ...job, scope } };
    const obsolete = [jobKey(from), clientKey(from)] as string[];
    if (scope !== job.scope) {
      const keys = [...(await storage.keys(`progress:${oldScope}:`)), historyKey(oldScope)];
      for (const [key, value] of Object.entries(await store.get(keys))) {
        changes[key.replace(oldScope, scope)] = value;
        obsolete.push(key);
      }
    }
    for (const [key, child] of await children(from)) {
      if (child.run === job.run) changes[key] = { ...child, owner: to };
    }
    await store.set(changes);
    await store.remove(obsolete);
    await interrupted(to);
  }

  async function disconnect(id: number) {
    try {
      if (await get(jobKey(id))) await release(id);
    } finally {
      // 账号可能已变更，临时记录始终由原标签页关闭事件清理。
      const scope = tabScope(id);
      const keys = await storage.keys(`progress:${scope}:`);
      await store.remove([clientKey(id), storage.pointsKey(id), historyKey(scope), ...keys]);
    }
  }

  const scopeOf = async (account: string, id: number) => (account ? accountScope(account) : tabScope(id));

  async function listEntry(account: string, sender: Sender) {
    const scope = await scopeOf(account, sender.tab.id);
    const states = await storage.progressFor(scope);
    let latest: SavedProgress['entry'];
    for (const state of states) {
      if (!state.entry || state.ending || (latest && state.entry.at <= latest.at)) continue;
      if (!platform.isEntryHash(state.entry.hash) || !safeParse(savedSchema, state).success) continue;
      const url = new URL(state.entry.hash, new URL('.', sender.url));
      if ((await fingerprint(url.href)) === state.route) latest = state.entry;
    }
    return latest?.hash ?? platform.defaultList;
  }

  async function connect(msg: Command<'connect'>, sender: Sender): Promise<ConnectionResult> {
    const { id, windowId } = sender.tab;
    const scope = await scopeOf(msg.account, id);
    const route = await fingerprint(sender.url);
    let old = await get(jobKey(id));
    if (old?.ending) {
      await end(old, old.ending);
      await stop(id);
      old = undefined;
    }
    if (!msg.account && old?.scope?.startsWith('account:'))
      return { blocked: '正在等待原任务的账号信息，请确认已登录。' };
    const previous = old?.scope === scope ? await active(old) : null;
    const warm = previous?.route === route ? old : undefined;
    if (old && !warm) {
      await interrupted(id, !!msg.account && old.scope.startsWith('tab:'));
      await stop(id);
    }
    await put(clientKey(id), { scope, document: sender.documentId });
    const offline = { temporary: !msg.account };
    const source = warm ? previous : await findProgress(scope, route);
    const { blocked, released } = await checkOwnership(
      id,
      scope,
      route,
      windowId,
      goals.hasTarget(source?.goal)
    );
    if (blocked) return { ...offline, blocked };
    // 释放旧归属可能刚刚完成归档，不能再拿释放前的快照恢复。
    const current = released ? await findProgress(scope, route) : source;
    const parsed = current && safeParse(savedSchema, current);
    if (parsed && !parsed.success) return { ...offline, blocked: '任务进度格式异常，无法安全恢复。' };
    const saved = parsed?.output;
    if (!saved) return offline;
    const pending = warm ? (await children(id)).length : 0;
    const job = restoredJob(scope, sender, saved, pending, warm);
    if (job.missed < 0) return { ...offline, blocked: '任务回执不一致，请检查原列表。' };
    if (saved.ending) {
      await end(job, saved.ending);
      if (warm) await stop(id);
      return offline;
    }
    const cause = msg.discarded ? '浏览器回收了列表标签页' : warm ? '列表页面重新加载' : '重新打开列表';
    await put(jobKey(id), job);
    let row =
      saved.mode === 'running' ? historyRow(job, saved, '中断', `${cause}，已载入保存的进度。`) : undefined;
    // 引导按钮只进入列表，普通重载仍按原规则恢复运行中的任务。
    if (msg.fromGuide && saved.mode === 'running') {
      saved.mode = 'paused';
      saved.pauseKind = 'auto';
      saved.reason = '已找到未完成的任务，确认后可继续。';
      row = historyRow(job, saved, '已暂停', saved.reason);
      delete saved.runningSince;
    }
    if (!warm) delete saved.runningSince;
    delete saved.interruptedAt;
    await write(job, saved, row);
    return { ...offline, saved, stats: jobStats(job, pending) };
  }

  return {
    listEntry,
    register,
    checkpoint,
    reserve,
    terminate,
    interrupted,
    connect,
    client,
    history,
    replaceDiscarded,
    disconnect,
    destination,
  };
}

export type Progress = ReturnType<typeof createProgress>;
