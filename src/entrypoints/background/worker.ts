import type { Command } from "../../protocol";
import { createStorage } from './storage.ts';
import { createSession } from './session.ts';
import { createProgress } from './progress.ts';
import { createListCommand } from './commands/list.js';
import { createDetailCommand } from './commands/detail.js';
import { createScoreTabs } from './commands/points.js';
import { platform } from '../../utils/platform.ts';

// 在启动事件中同步注册所有监听器，唤醒时从会话存储取得原任务。
export function startWorker(api: typeof chrome, storage = createStorage(api)) {
  const session = createSession(api, storage);
  const progress = createProgress(storage, session);
  const listCommand = createListCommand(api, storage, session, progress);
  const detailCommand = createDetailCommand(api, storage, session);
  const scoreTabs = createScoreTabs(api, storage, session);
  const { store, jobKey, pointsKey, get } = storage;
  const { ordered, afterWrites, settle } = session;
  const { scoreSource, readScore } = scoreTabs;

  const takeover = (id: number) => ordered(() => settle(id, '已转为手动管理'));
  api.tabs.onActivated.addListener(({ tabId }) => {
    void takeover(tabId);
  });
  api.tabs.onDetached.addListener(id => {
    void takeover(id);
  });
  api.tabs.onUpdated.addListener((id, change) => {
    if (change.pinned || change.audible) void takeover(id);
    if (change.discarded) void ordered(() => progress.interrupted(id));
    if (change.status === 'loading') void ordered(async () => {
      await store.remove(pointsKey(id));
      const job = await get(jobKey(id));
      if (job && !job.navigating) await storage.put(jobKey(id), { ...job, navigating: true });
    });
  });
  api.tabs.onRemoved.addListener(id => {
    void ordered(async () => {
      await settle(id, '已关闭，未确认结果');
      if (await get(jobKey(id))) {
        await progress.interrupted(id);
        await session.stop(id);
      }
      await progress.disconnect(id);
      await store.remove(pointsKey(id));
    });
  });

  async function handle(msg: Command, sender: chrome.runtime.MessageSender) {
    if (!sender.tab || sender.frameId !== 0 || sender.id !== api.runtime.id || !sender.documentId)
      return false;
    if (msg.kind === 'connect' && sender.documentLifecycle && sender.documentLifecycle !== 'active') return false;
    // 站点、路径、标签页和文档始终以浏览器为准。脚本只能补充当前页内路由。
    if (!sender.url) return false;
    const url = new URL(sender.url);
    if (!platform.inApp(url)) return false;
    if (msg.pageHash !== undefined) {
      if (typeof msg.pageHash !== 'string' || (msg.pageHash && !msg.pageHash.startsWith('#'))) return false;
      url.hash = msg.pageHash;
      sender = { ...sender, url: url.href };
    }
    if (['points-ready', 'points-leave'].includes(msg.kind)) return scoreSource(msg, sender);
    if (msg.kind === 'score') return readScore(msg, sender);
    if (
      ['connect', 'start', 'status', 'checkpoint', 'open', 'end', 'history', 'clear-history'].includes(msg.kind)
    )
      return listCommand(msg, sender);
    if (['claim', 'check', 'close', 'release'].includes(msg.kind)) return detailCommand(msg, sender);
    return false;
  }
  api.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || typeof msg.kind !== 'string') return false;
    // 查询 UI 可能需要数秒，不占住后台页的接管、退出和清理队列。
    const enqueue = msg.kind === 'score' ? afterWrites : ordered;
    enqueue(() => handle(msg, sender)).then(reply, () => reply(msg.kind === 'open' ? null : false));
    return true;
  });
}
