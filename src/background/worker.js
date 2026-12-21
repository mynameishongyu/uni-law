'use strict';

// 启动时同步注册消息和标签页事件，后台重新唤醒后从 session 恢复。
importScripts(
  '../shared/platform.js',
  'storage.js',
  'session.js',
  'progress.js',
  'commands/list.js',
  'commands/detail.js',
  'commands/points.js'
);

const { storage, session, scoreTabs, progress, listCommand, detailCommand } = globalThis.UniLaw;
const { store, jobKey, pointsKey, get } = storage;
const { ordered, afterWrites, settle } = session;
const { scoreSource, readScore } = scoreTabs;

const takeover = id => ordered(() => settle(id, '已转为手动管理'));
chrome.tabs.onActivated.addListener(({ tabId }) => {
  void takeover(tabId);
});
chrome.tabs.onDetached.addListener(id => {
  void takeover(id);
});
chrome.tabs.onUpdated.addListener((id, change) => {
  if (change.pinned || change.audible) void takeover(id);
  if (change.discarded) void ordered(() => progress.interrupted(id));
  if (change.status === 'loading') void ordered(() => store.remove(pointsKey(id)));
});
chrome.tabs.onRemoved.addListener(id => {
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

async function handle(msg, sender) {
  if (!sender.tab || sender.frameId !== 0 || sender.id !== chrome.runtime.id || !sender.documentId)
    return false;
  if (msg.kind === 'connect' && sender.documentLifecycle && sender.documentLifecycle !== 'active') return false;
  if (['points-ready', 'points-leave'].includes(msg.kind)) return scoreSource(msg, sender);
  if (msg.kind === 'score') return readScore(msg, sender);
  if (
    ['connect', 'start', 'status', 'checkpoint', 'open', 'end', 'history', 'clear-history'].includes(msg.kind)
  )
    return listCommand(msg, sender);
  if (['claim', 'check', 'close', 'release'].includes(msg.kind)) return detailCommand(msg, sender);
  return false;
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  // 查询 UI 可能需要数秒，不占住后台页的接管、退出和清理队列。
  const enqueue = msg.kind === 'score' ? afterWrites : ordered;
  enqueue(() => handle(msg, sender)).then(reply, () => reply(false));
  return true;
});
