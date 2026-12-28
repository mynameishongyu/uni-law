import { elapsedTime } from '@/task/state';
import {
  type HistoryRow,
  historyLimit,
  type Job,
  type SavedProgress,
  type StorageRecords,
} from '@/types/storage';
import { createDatabase } from './database';

type TaskKey = Pick<Job, 'scope' | 'run'>;

function updateHistory(run: string, row: HistoryRow, previous?: HistoryRow): HistoryRow {
  const { at, page, reason } = row;
  const status =
    row.status === '已暂停' ? (row.pauseKind === 'manual' ? '手动暂停' : '自动暂停') : row.status;
  const events = [...(previous?.events ?? []), { at, page, status, reason }].slice(-32);
  // 继续时的普通检查点不能冲掉上次暂停的现场。
  const diagnostic =
    row.status === '运行中' && previous?.diagnostic
      ? previous.diagnostic
      : (row.diagnostic ?? previous?.diagnostic);
  return { ...row, run, events, diagnostic };
}

export function createStorage(store: typeof chrome.storage.session, db = createDatabase()) {
  const jobKey = (id: number) => `job:${id}` as const;
  const childKey = (id: number) => `child:${id}` as const;
  const pointsKey = (id: number) => `points:${id}` as const;
  const clientKey = (id: number) => `client:${id}` as const;
  const historyKey = (scope: string) => `history:${scope}` as const;
  const activeKey = (job: TaskKey) => `progress:${job.scope}:${job.run}` as const;
  const temporary = (scope: string) => scope.startsWith('tab:');

  async function get<K extends keyof StorageRecords>(key: K): Promise<StorageRecords[K] | undefined> {
    return ((await store.get(key)) as StorageRecords)[key] ?? undefined;
  }

  const put = <K extends keyof StorageRecords>(key: K, value: StorageRecords[K]) =>
    store.set({ [key]: value });

  // 旧浏览器缺少 getKeys，保留一次全量读取的兼容路径。
  async function keys(prefix: string) {
    const names =
      typeof store.getKeys === 'function' ? await store.getKeys() : Object.keys(await store.get(null));
    return names.filter(key => key.startsWith(prefix));
  }

  async function entries<K extends keyof StorageRecords>(prefix: K) {
    const names = typeof store.getKeys === 'function' ? await keys(prefix) : null;
    if (names?.length === 0) return [];
    const records = await store.get(names);
    return Object.entries(records).filter(([key, value]) => key.startsWith(prefix) && value != null) as [
      string,
      StorageRecords[K],
    ][];
  }

  async function active(job: TaskKey) {
    if (temporary(job.scope)) return get(activeKey(job));
    return (await db.progress.get([job.scope, job.run]))?.state;
  }

  async function findProgress(scope: string, route: string) {
    if (temporary(scope))
      return (await entries(`progress:${scope}:`)).find(([, s]) => s?.route === route)?.[1];
    return (await db.progress.where('[scope+state.route]').equals([scope, route]).first())?.state;
  }

  async function progressFor(scope: string) {
    if (temporary(scope))
      return (await entries(`progress:${scope}:`)).flatMap(([, state]) => (state ? [state] : []));
    return (await db.progress.where('scope').equals(scope).toArray()).map(row => row.state);
  }

  const history = (scope: string) => db.history.where('scope').equals(scope).reverse();

  async function readHistory(scope: string): Promise<HistoryRow[]> {
    if (temporary(scope)) return (await get(historyKey(scope))) || [];
    return (await history(scope).toArray()).map(item => item.row);
  }

  async function clearHistory(scope: string) {
    if (temporary(scope)) return store.remove(historyKey(scope));
    await history(scope).delete();
  }

  async function write(job: Job, state: SavedProgress, row?: HistoryRow, terminal = false) {
    const { scope, run, confirmed, missed, outcomes } = job;
    Object.assign(state, { confirmed, missed, outcomes });
    if (state.runningSince !== undefined) {
      const now = state.interruptedAt ?? Date.now();
      state.elapsedMs = elapsedTime(state, now);
      state.runningSince = state.mode === 'running' && !state.interruptedAt ? now : undefined;
    }
    if (temporary(scope)) {
      const update: StorageRecords = {};
      update[activeKey(job)] = terminal ? null : state;
      if (row) {
        const rows = await readHistory(scope);
        const latest = updateHistory(
          run,
          row,
          rows.find(item => item.run === run)
        );
        update[historyKey(scope)] = [latest, ...rows.filter(item => item.run !== run)].slice(0, historyLimit);
      }
      try {
        await store.set(update);
      } catch (error) {
        if (terminal && !state.ending) await store.remove(activeKey(job));
        if (terminal || !row || state.mode !== 'paused') throw error;
        await put(activeKey(job), state);
        return { historyFailed: true } as const;
      }
      if (terminal) await store.remove(activeKey(job));
      return;
    }
    if (!row) {
      await db.progress.put({ scope, state });
      return;
    }
    try {
      await db.transaction('rw', db.progress, db.history, async () => {
        if (terminal) await db.progress.delete([scope, run]);
        else await db.progress.put({ scope, state });
        // 和进度在同一事务中更新。重新排到队首，失败时保留上一条记录。
        const previous = await db.history.where('[scope+row.run]').equals([scope, run]).first();
        if (previous?.id !== undefined) await db.history.delete(previous.id);
        await db.history.add({ scope, row: updateHistory(run, row, previous?.row) });
        await history(scope).offset(historyLimit).delete();
      });
    } catch (error) {
      if (!terminal && state.mode === 'paused') {
        await db.progress.put({ scope, state });
        return { historyFailed: true } as const;
      }
      // 有结束标记时保留事务回滚后的记录供重试，旧版没有标记时仍优先防止恢复。
      if (terminal && !state.ending) await db.progress.delete([scope, run]);
      throw error;
    }
  }

  return {
    store,
    get,
    put,
    keys,
    entries,
    jobKey,
    childKey,
    pointsKey,
    clientKey,
    historyKey,
    active,
    findProgress,
    progressFor,
    write,
    readHistory,
    clearHistory,
  };
}

export type Storage = ReturnType<typeof createStorage>;
