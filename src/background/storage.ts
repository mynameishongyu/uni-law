import type { HistoryRow, Job, SavedProgress, StorageRecords } from '@/types/storage';
import { createDatabase, historyLimit } from './database';

export function createStorage(api: typeof chrome, db = createDatabase(api.storage.local)) {
  // 窗口、文档、文章链接和匿名任务仅在浏览器会话内有效。
  const store = api.storage.session;
  const jobKey = (id: number) => `job:${id}` as const;
  const childKey = (id: number) => `child:${id}` as const;
  const pointsKey = (id: number) => `points:${id}` as const;
  const clientKey = (id: number) => `client:${id}` as const;
  const historyKey = (scope: string) => `history:${scope}` as const;
  const activeKey = (job: Job) => `progress:${job.scope}:${job.run}` as const;
  const temporary = (scope: string) => scope.startsWith('tab:');

  async function get<K extends keyof StorageRecords>(key: K): Promise<StorageRecords[K] | undefined> {
    return ((await store.get(key)) as StorageRecords)[key] ?? undefined;
  }

  const put = <K extends keyof StorageRecords>(key: K, value: StorageRecords[K]) =>
    store.set({ [key]: value });

  async function entries<K extends keyof StorageRecords>(prefix: K) {
    const records = await store.get(null);
    return Object.entries(records).filter(([key, value]) => key.startsWith(prefix) && value != null) as [
      string,
      StorageRecords[K],
    ][];
  }

  async function active(job: Job) {
    if (temporary(job.scope)) return get(activeKey(job));
    return (await db.progress.get([job.scope, job.run]))?.state;
  }

  async function findProgress(scope: string, route: string) {
    if (temporary(scope))
      return (await entries(`progress:${scope}:`)).find(([, s]) => s?.route === route)?.[1];
    return (await db.progress.where('[scope+state.route]').equals([scope, route]).first())?.state;
  }

  // 同一账号按自增主键倒序，毫秒时间戳相同时仍按写入顺序展示。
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
    const { scope, run, confirmed, missed } = job;
    Object.assign(state, { confirmed, missed, updated: Date.now() });
    if (temporary(scope)) {
      const update: StorageRecords = {};
      update[activeKey(job)] = terminal ? null : state;
      if (row) update[historyKey(scope)] = [row, ...(await readHistory(scope))].slice(0, historyLimit);
      try {
        await store.set(update);
      } catch (error) {
        if (terminal || !row || state.mode !== 'paused') throw error;
        await put(activeKey(job), state);
        return { historyFailed: true } as const;
      } finally {
        if (terminal) await store.remove(activeKey(job));
      }
      return;
    }
    if (!row) {
      await db.progress.put({ scope, state });
      return;
    }
    try {
      // 暂停、恢复和结束时，进度变更与历史归档共同提交。
      await db.transaction('rw', db.progress, db.history, async () => {
        if (terminal) await db.progress.delete([scope, run]);
        else await db.progress.put({ scope, state });
        await db.history.add({ scope, row });
        await history(scope).offset(historyLimit).delete();
      });
    } catch (error) {
      // 历史归档失败不能让已暂停的任务在重启后继续运行。新事务只写进度。
      if (!terminal && state.mode === 'paused') {
        await db.progress.put({ scope, state });
        return { historyFailed: true } as const;
      }
      // 写历史失败时仍要尊重主动停止，避免下次自动恢复。
      if (terminal) await db.progress.delete([scope, run]);
      throw error;
    }
  }

  return {
    store,
    get,
    put,
    entries,
    jobKey,
    childKey,
    pointsKey,
    clientKey,
    historyKey,
    active,
    findProgress,
    write,
    readHistory,
    clearHistory,
  };
}

export type Storage = ReturnType<typeof createStorage>;
