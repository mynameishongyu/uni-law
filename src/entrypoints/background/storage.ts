import type { Job, SavedProgress, StorageRecords } from '../../types/storage.ts';

// 保留旧版的键格式和账号范围，浏览器重启后仍能找到原来的进度和历史。
export function createStorage(api: typeof chrome) {
  const store = api.storage.session;
  const jobKey = (id: number) => `job:${id}` as const;
  const childKey = (id: number) => `child:${id}` as const;
  const pointsKey = (id: number) => `points:${id}` as const;
  const clientKey = (id: number) => `client:${id}` as const;
  const historyKey = (scope: string) => `history:${scope}` as const;
  const activeKey = (job: Job) => `progress:${job.scope}:${job.run}` as const;
  const area = (scope: string) => scope.startsWith('tab:') ? store : api.storage.local;

  async function get<K extends keyof StorageRecords>(key: K, area = store): Promise<StorageRecords[K] | undefined> {
    return (await area.get(key) as StorageRecords)[key];
  }

  const put = <K extends keyof StorageRecords>(key: K, value: StorageRecords[K]) => store.set({ [key]: value });

  async function entries<K extends keyof StorageRecords>(prefix: K, area = store) {
    const records = await area.get(null);
    return Object.entries(records).filter(([key]) => key.startsWith(prefix)) as [string, StorageRecords[K]][];
  }

  const active = (job: Job) => get(activeKey(job), area(job.scope));

  async function write(job: Job, state: SavedProgress) {
    state.confirmed = job.confirmed;
    state.missed = job.missed;
    state.updated = Date.now();
    await area(job.scope).set({ [activeKey(job)]: state });
  }

  return {
    store, area, get, put, entries, jobKey, childKey, pointsKey, clientKey, historyKey, activeKey,
    active, write,
  };
}

export type Storage = ReturnType<typeof createStorage>;
