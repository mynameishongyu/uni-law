'use strict';

// 启动时同步注册消息和标签页事件，后台重新唤醒后从 session 恢复。
importScripts('../shared/platform.js', 'session.js', 'points.js');

const { platform, session, scoreTabs } = globalThis.LawCheck;
const { isList, detailId, maxPending } = platform;
const { store, jobKey, pointsKey, childKey, get, put, ordered, afterWrites, children, stop, settle, gate } =
  session;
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
});
chrome.tabs.onRemoved.addListener(id => {
  void ordered(async () => {
    await settle(id, '已关闭，未确认结果');
    if (await get(jobKey(id))) await stop(id);
    await store.remove(pointsKey(id));
  });
});

function safeTab(tab, rec) {
  return (
    tab &&
    !tab.active &&
    !tab.pinned &&
    !tab.audible &&
    tab.windowId === rec.windowId &&
    (!tab.url || tab.url === rec.url)
  );
}

async function listCommand(msg, sender) {
  const { id, windowId } = sender.tab,
    key = jobKey(id);
  const job = await get(key);
  if (msg.kind === 'end') {
    if (job?.document === sender.documentId && job.run === msg.run) await stop(id);
    return true;
  }
  if (!isList(new URL(sender.url)) || typeof msg.run !== 'string' || !msg.run) return false;
  if (msg.kind === 'start') {
    if (msg.goal) {
      for (const [otherKey, other] of Object.entries(await store.get(null))) {
        if (!otherKey.startsWith('job:') || otherKey === key || !other.goal || other.windowId !== windowId)
          continue;
        const owner = Number(otherKey.slice(4));
        if ((await gate(owner, other)) !== 'stopped') return { error: '此窗口已有分数任务，请先结束原任务。' };
        await stop(owner);
      }
    }
    const next = {
      run: msg.run,
      goal: !!msg.goal,
      windowId,
      document: sender.documentId,
      confirmed: 0,
      missed: 0,
      records: [],
    };
    if ((await gate(id, next)) !== 'running') return false;
    if (job) await stop(id);
    await put(key, next);
    return true;
  }
  if (!job || job.run !== msg.run || job.document !== sender.documentId) return false;
  const owned = await children(id);
  if (msg.kind === 'status') {
    return { pending: owned.length, confirmed: job.confirmed, missed: job.missed, records: job.records };
  }
  const url = new URL(msg.url),
    article = detailId(url);
  if (!article || owned.length >= maxPending(job.goal) || owned.some(([, rec]) => rec.article === article))
    return false;
  if ((await gate(id, job)) !== 'running') return false;
  const tab = await chrome.tabs.create({ windowId, active: false, url: url.href });
  const rec = {
    owner: id,
    run: job.run,
    windowId,
    article,
    page: msg.page,
    url: url.href,
    title: String(msg.title).slice(0, 80),
    column: String(msg.column || '').slice(0, 40),
  };
  if (tab.active || tab.pinned || tab.audible || tab.windowId !== windowId) return false;
  await put(childKey(tab.id), rec);
  return true;
}
async function detailCommand(msg, sender) {
  const id = sender.tab.id,
    key = childKey(id),
    rec = await get(key);
  if (!rec) return false;
  if (
    rec.url !== sender.url ||
    !detailId(new URL(sender.url)) ||
    (rec.document && rec.document !== sender.documentId) ||
    !safeTab(await chrome.tabs.get(id), rec)
  ) {
    await settle(id, '页面已切换或被接管');
    return false;
  }
  if (msg.kind === 'claim' && !rec.document) {
    await put(key, { ...rec, document: sender.documentId });
    return true;
  }
  if (rec.document !== sender.documentId) return false;
  if (msg.kind === 'release') {
    await settle(id, '已转为手动管理');
    return true;
  }
  const job = await get(jobKey(rec.owner));
  const mode = job?.run === rec.run ? await gate(rec.owner, job) : 'stopped';
  if (mode === 'stopped') {
    await settle(id, '原列表已离开');
    return false;
  }
  if (mode === 'paused' || msg.kind === 'check') return mode;
  if (msg.kind !== 'close') return false;
  const confirmed = await chrome.tabs.sendMessage(
    id,
    { kind: 'confirm-close', url: rec.url },
    { documentId: rec.document }
  );
  if (confirmed !== true || !safeTab(await chrome.tabs.get(id), rec)) {
    await settle(id, '关闭前未通过检查');
    return false;
  }
  await chrome.tabs.remove(id);
  await settle(id, '');
  return true;
}
async function handle(msg, sender) {
  if (!sender.tab || sender.frameId !== 0 || sender.id !== chrome.runtime.id || !sender.documentId) return false;
  if (['points-ready', 'points-leave'].includes(msg.kind)) return scoreSource(msg, sender);
  if (msg.kind === 'score') return readScore(msg, sender);
  if (['start', 'status', 'open', 'end'].includes(msg.kind)) return listCommand(msg, sender);
  if (['claim', 'check', 'close', 'release'].includes(msg.kind)) return detailCommand(msg, sender);
  return false;
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  // 查询 UI 可能需要数秒，不占住后台页的接管、退出和清理队列。
  const enqueue = msg.kind === 'score' ? afterWrites : ordered;
  enqueue(() => handle(msg, sender)).then(reply, () => reply(false));
  return true;
});
