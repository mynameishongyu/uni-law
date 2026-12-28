import { type Sender, sendToPage } from '@/protocol';
import { confirmReads } from '@/task/receipts';
import type { Job, SavedProgress } from '@/types/storage';
import type { Storage } from './storage';

export function ownsJob(job: Job, sender: Sender, run: string) {
  return job.document === sender.documentId && job.run === run;
}

export function jobStats({ confirmed, missed, outcomes, records }: Job, pending: number) {
  return { pending, confirmed, missed, outcomes, records: records.map(({ title, url }) => ({ title, url })) };
}

// 打开详情本身不算成果。原栏目、原页、原顺序的同一行变为已读后，才核销一次。
export function applyReads(job: Job, flags: boolean[], state: SavedProgress) {
  if (state.size !== flags.length || state.route !== job.route) return false;
  const outcomes = confirmReads(job.outcomes, flags);
  // 已翻页的回执只认相同、唯一的文章编号，不再按原行号匹配。
  if (!outcomes) return false;
  let changed = outcomes !== job.outcomes;
  if (outcomes.deferred?.length && state.pageIds) {
    const ids = state.pageIds;
    outcomes.deferred = outcomes.deferred.filter(id => {
      const index = ids.indexOf(id);
      if (!id || index < 0 || index !== ids.lastIndexOf(id) || !flags[index]) return true;
      outcomes.reads++;
      changed = true;
      return false;
    });
  }
  job.outcomes = outcomes;
  job.records = job.records.filter(({ check }) => {
    if (
      !check?.reopened ||
      check.page !== state.page ||
      check.selected !== state.selected ||
      check.signature !== state.signature ||
      check.route !== state.route ||
      !flags[check.index] ||
      !job.missed
    )
      return true;
    job.missed--;
    job.confirmed++;
    outcomes.reads++;
    changed = true;
    return false;
  });
  return changed;
}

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
    const ready = async () => {
      const tab = await api.tabs.get(id);
      return job.navigating && tab?.status === 'complete' && !tab.discarded;
    };
    try {
      if (!(await ready())) return false;
      try {
        const present = await sendToPage(api, id, { kind: 'list-presence' }, { frameId: 0 });
        return present === false;
      } catch (error) {
        return /Receiving end does not exist/i.test(String(error)) && (await ready());
      }
    } catch (error) {
      // 浏览器重启后台时可能错过 onRemoved。普通查询失败不能释放占用。
      return /No tab with id\b/i.test(String(error));
    }
  }
  async function settle(id: number, outcome: 'confirmed' | 'missed', liked = false) {
    const key = childKey(id),
      rec = await get(key);
    if (!rec) return;
    const job = await get(jobKey(rec.owner));
    if (!job || job.run !== rec.run) return store.remove(key);
    const state = await active(job);
    job[outcome]++;
    if (outcome === 'missed') {
      const check =
        state && rec.unreadIndex !== undefined
          ? {
              page: state.page,
              selected: state.selected,
              signature: state.signature,
              route: state.route,
              index: rec.unreadIndex,
            }
          : undefined;
      job.records.unshift({ title: rec.title, url: rec.url, check });
      if (job.records.length > 20) job.records.pop();
    } else if (job.outcomes) {
      if (liked) job.outcomes.likes++;
      if (rec.unreadIndex !== undefined) job.outcomes.pendingReads.push(rec.unreadIndex);
    }
    await store.set({ [jobKey(rec.owner)]: job, [key]: null });
    try {
      if (state) await write(job, state);
    } finally {
      await store.remove(key);
    }
  }
  const afterWrites = <T>(fn: () => Promise<T>) => tail.then(fn);

  async function gate(owner: number, job: Job, score = false) {
    if (job.ending) return 'stopped';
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
