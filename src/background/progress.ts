import { safeParse } from 'valibot';
import { platform } from '@/platform';
import type { Command, ConnectionResult, Sender } from '@/protocol';
import { savedSchema } from '@/types/archive';
import type { CheckpointResult, Job, ProgressSnapshot, SavedProgress } from '@/types/storage';
import type { Session } from './session';
import type { Storage } from './storage';

// 只在后台的串行写队列中调用。持久化任务与历史分表，运行时的标签归属仅存本次会话。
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

  // 启动、恢复和自动换栏在同一写队列里检查占用，不能只在首次启动时检查。
  async function conflict(id: number, scope: string, route: string, windowId: number, goal: boolean) {
    for (const [key, other] of await entries('job:')) {
      if (key === jobKey(id)) continue;
      const sameList = other.scope === scope && other.route === route;
      if (!sameList && !(goal && other.goal && other.windowId === windowId)) continue;
      const owner = Number(key.slice('job:'.length));
      if (await session.leftList(owner, other)) {
        await interrupted(owner);
        await stop(owner);
        continue;
      }
      return sameList ? '此列表在其他标签页有任务，请回到原标签页。' : '此窗口已有分数任务，请先结束原任务。';
    }
  }

  async function destination(id: number, job: Job, route: string) {
    const blocked = await conflict(id, job.scope, route, job.windowId, job.goal);
    if (blocked) return blocked;
    const saved = await findProgress(job.scope, route);
    if (saved && saved.run !== job.run) return '此列表有未结束的进度，请先在原列表恢复或停止任务。';
  }

  // 不落盘页面链接、姓名、文章标题、DOM 或积分页文档 ID。
  async function save(job: Job, data: ProgressSnapshot, initial = false) {
    const previous = initial ? null : await active(job);
    if ((!initial || data.restoring) && !previous) return false;
    const next = {
      ...data,
      run: job.run,
      route: job.route,
      signature: data.restoring && previous ? previous.signature : await fingerprint(data.signature),
      seen: previous?.seen || [],
      confirmed: job.confirmed,
      missed: job.missed,
    };
    const paused = next.mode === 'paused' && previous?.mode !== 'paused';
    const result = await write(job, next, paused ? historyRow(job, next, '已暂停', next.reason) : undefined);
    return result ?? true;
  }

  async function checkpoint(
    id: number,
    job: Job,
    url: string,
    state: ProgressSnapshot
  ): Promise<CheckpointResult> {
    if (job.goal !== Boolean(state.goal)) return false;
    const route = await fingerprint(url);
    if (job.route === route) return save(job, state);
    const blocked = await destination(id, job, route);
    if (blocked) {
      // 发生冲突时保存上一栏目的游标，目标列表中的另一份进度保持不变。
      const previous = await active(job);
      if (!previous) return false;
      const row = previous.mode === 'paused' ? undefined : historyRow(job, previous, '已暂停', blocked);
      await write(job, { ...previous, mode: 'paused', reason: blocked }, row);
      return { blocked };
    }
    const moved = { ...job, route };
    const result = await save(moved, state);
    if (result) await put(jobKey(id), moved);
    return result;
  }

  // 先记文章编号，再创建标签页。即使原文档在回执前消失，恢复后也不会再派发这一篇。
  async function reserve(job: Job, article: string) {
    const state = await active(job);
    if (!state || state.seen.includes(article)) return false;
    state.seen.push(article);
    await write(job, state);
    return async () => {
      state.seen.pop();
      await write(job, state);
    };
  }

  function historyRow(job: Job, state: SavedProgress, status: string, reason: string) {
    return {
      at: (status === '中断' && state.interruptedAt) || Date.now(),
      page: state.page,
      column: state.place?.label || state.columnLabel || state.column,
      status,
      reason,
      confirmed: job.confirmed,
      missed: job.missed,
    };
  }

  async function interrupted(id: number) {
    const job = await get(jobKey(id));
    if (!job) return;
    const state = await active(job);
    if (state?.mode !== 'running' || state.interruptedAt) return;
    state.interruptedAt = Date.now();
    await write(job, state);
  }

  async function end(job: Job, status: string, reason: string) {
    const state = await active(job);
    if (!state) return;
    job.missed = state.seen.length - job.confirmed;
    await write(job, state, historyRow(job, state, status, reason), true);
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

  async function disconnect(id: number) {
    const owner = await get(clientKey(id));
    await store.remove(clientKey(id));
    if (owner?.scope.startsWith('tab:')) {
      const scope = owner.scope;
      const keys = Object.keys(await store.get(null)).filter(k => k.startsWith(`progress:${scope}:`));
      await store.remove([historyKey(scope), ...keys]);
    }
  }

  // 匹配原文档的标签，或在浏览器重启后接管没有活动所有者的进度。其他列表不能抢占。
  async function connect(msg: Command<'connect'>, sender: Sender): Promise<ConnectionResult> {
    const { id, windowId } = sender.tab;
    const scope = msg.account ? `account:${await fingerprint(msg.account)}` : `tab:${id}`;
    const route = await fingerprint(sender.url);
    const old = await get(jobKey(id));
    // 用户资料可能晚于列表加载，不能把已有账号任务降为临时任务。
    if (!msg.account && old?.scope?.startsWith('account:'))
      return { blocked: '正在等待原任务的账号信息，请确认已登录。' };
    const previous = old?.scope === scope ? await active(old) : null;
    const warm = !!old && previous?.route === route;
    if (old && !warm) {
      // 重新连接到不同的列表不是主动停止，保留原列表的进度。
      await interrupted(id);
      await stop(id);
    }
    if (msg.account && (await get(clientKey(id)))?.scope.startsWith('tab:')) await disconnect(id);
    await put(clientKey(id), { scope, document: sender.documentId });
    const offline = { temporary: !msg.account };
    const source = warm ? previous : await findProgress(scope, route);
    const parsed = source && safeParse(savedSchema, source);
    if (parsed && !parsed.success) return { ...offline, blocked: '任务进度格式异常，无法安全恢复。' };
    const saved = parsed?.output;
    const blocked = await conflict(id, scope, route, windowId, !!saved?.goal);
    if (blocked) return { ...offline, blocked };
    if (!saved) return offline;
    const pending = warm ? (await children(id)).length : 0;
    const confirmed = warm ? old.confirmed : saved.confirmed;
    const missed = saved.seen.length - confirmed - pending;
    if (missed < 0) return { ...offline, blocked: '任务回执不一致，请检查原列表。' };
    const job = {
      scope,
      route,
      windowId,
      document: sender.documentId,
      run: saved.run,
      goal: !!saved.goal,
      confirmed,
      missed,
      records: warm ? old.records : [],
    };
    if (missed > saved.missed)
      job.records.unshift(`中断前有 ${missed - saved.missed} 篇未收到回执，已跳过。`);
    const cause = msg.discarded ? '浏览器回收了列表标签页' : warm ? '列表页面重新加载' : '重新打开列表';
    await put(jobKey(id), job);
    const row =
      saved.mode === 'running' ? historyRow(job, saved, '中断', `${cause}，已载入保存的进度。`) : undefined;
    delete saved.interruptedAt;
    await write(job, saved, row);
    return { ...offline, saved, stats: { pending, confirmed, missed, records: job.records } };
  }

  return { save, checkpoint, reserve, end, interrupted, connect, client, history, disconnect, destination };
}

export type Progress = ReturnType<typeof createProgress>;
