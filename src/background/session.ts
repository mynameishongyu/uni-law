import { sendToPage } from '@/protocol';
import type { Job } from '@/types/storage';
import type { Storage } from './storage';

export function createSession(api: typeof chrome, storage: Storage) {
  const { store, jobKey, childKey, get, entries, active, write } = storage;

  let tail: Promise<unknown> = Promise.resolve();
  function ordered<T>(fn: () => Promise<T>) {
    const result = tail.then(fn);
    tail = result.catch(error => console.warn('[uni-law]', error.message));
    return result;
  }
  async function children(owner: number) {
    return (await entries('child:')).filter(([, rec]) => rec.owner === owner);
  }
  async function stop(owner: number) {
    const keys = (await children(owner)).map(([key]) => key);
    await store.remove([jobKey(owner), ...keys]);
  }
  async function leftList(id: number, job: Job) {
    if (!job.navigating) return false;
    const ready = async () => {
      const tab = await api.tabs.get(id);
      return tab?.status === 'complete' && !tab.discarded;
    };
    if (!(await ready())) return false;
    try {
      const present = await sendToPage(api, id, { kind: 'list-presence' }, { frameId: 0 });
      return present === false;
    } catch (error) {
      return /Receiving end does not exist/i.test(String(error)) && (await ready());
    }
  }
  async function settle(id: number, reason: string) {
    const key = childKey(id),
      rec = await get(key);
    if (!rec) return;
    const job = await get(jobKey(rec.owner));
    if (!job || job.run !== rec.run) return store.remove(key);
    if (reason) {
      job.missed++;
      job.records.unshift(
        `${rec.column ? `${rec.column} · ` : ''}第 ${rec.page} 页「${rec.title}」${reason}`
      );
      if (job.records.length > 20) job.records.pop();
    } else job.confirmed++;
    await store.set({ [jobKey(rec.owner)]: job, [key]: null });
    try {
      const state = await active(job);
      if (state) await write(job, state);
    } finally {
      await store.remove(key);
    }
  }
  const afterWrites = <T>(fn: () => Promise<T>) => tail.then(fn);

  async function gate(owner: number, job: Job, score = false) {
    try {
      const mode = await sendToPage(
        api,
        owner,
        { kind: 'authorize', run: job.run, score },
        { documentId: job.document }
      );
      return mode === 'running' || mode === 'paused' ? mode : 'stopped';
    } catch {
      return 'paused';
    }
  }

  return { ordered, afterWrites, children, stop, settle, gate, leftList };
}

export type Session = ReturnType<typeof createSession>;
