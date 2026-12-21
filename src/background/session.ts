import { sendToPage } from '@/protocol';
import type { Job } from '@/types/storage';
import type { Storage } from './storage';

export function createSession(api: typeof chrome, storage: Storage) {
  // 每个列表文档只拥有自己的任务和后台页。会话存储可跨 service worker 休眠保留。
  const { store, jobKey, childKey, get, entries, active, write } = storage;

  // 创建、认领、回收和统计串行提交，避免新页先于所有权记录到达或重复结算。
  let tail: Promise<unknown> = Promise.resolve();
  function ordered<T>(fn: () => Promise<T>) {
    const result = tail.then(fn);
    tail = result.catch(error => console.warn('[UniLaw]', error.message));
    return result;
  }
  async function children(owner: number) {
    return (await entries('child:')).filter(([, rec]) => rec.owner === owner);
  }
  async function stop(owner: number) {
    const keys = (await children(owner)).map(([key]) => key);
    await store.remove([jobKey(owner), ...keys]);
  }
  // 只有观察到新导航并确认已经加载完成，才允许释放仍未重连的原文档。
  // 刷新中和被回收的标签页都可能暂时收不到消息。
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
      // 空白页和站外页面不会加载内容脚本。其他通信错误保守地保留占用。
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
    // 用同一次会话写入更新计数并撤销归属。后台即使在清理空键前终止，迟到的关闭事件也不会再次结算。
    await store.set({ [jobKey(rec.owner)]: job, [key]: null });
    try {
      const state = await active(job);
      if (state) await write(job, state);
    } finally {
      await store.remove(key);
    }
  }
  // 慢查询只等当前写入完成，不阻塞后续的用户接管和任务清理。
  const afterWrites = <T>(fn: () => Promise<T>) => tail.then(fn);

  // 列表是唯一开关。每次操作前询问原文档，切换栏目、暂停或列表消失时不再执行。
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
      // 列表重载或被回收时文档暂不可达，保留在途详情，但禁止操作。
      return 'paused';
    }
  }

  return { ordered, afterWrites, children, stop, settle, gate, leftList };
}

export type Session = ReturnType<typeof createSession>;
