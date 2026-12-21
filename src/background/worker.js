'use strict';

// 启动时同步注册消息和标签页事件，后台重新唤醒后从 session 恢复。
importScripts('../shared/platform.js', 'session.js', 'progress.js', 'points.js');

const { platform, session, scoreTabs, progress } = globalThis.UniLaw;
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
  if (change.discarded) void ordered(() => progress.interrupted(id));
  if (change.status === 'loading') void ordered(() => store.remove(pointsKey(id)));
});
chrome.tabs.onRemoved.addListener(id => {
  void ordered(async () => {
    await settle(id, '已关闭，未确认结果');
    if (await get(jobKey(id))) {
      await progress.interrupted(id);
      await stop(id);
    }
    await progress.disconnect(id);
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
    if (job?.document === sender.documentId && job.run === msg.run) {
      try {
        await progress.end(job, msg.status || '已停止', msg.reason || '任务已停止。');
      } finally {
        await stop(id);
      }
    }
    return true;
  }
  if (!isList(new URL(sender.url))) return false;
  if (msg.kind === 'connect') return progress.connect(msg, sender);
  if (msg.kind === 'history' || msg.kind === 'clear-history') return progress.history(msg, sender);
  if (typeof msg.run !== 'string' || !msg.run) return false;
  if (msg.kind === 'start') {
    const client = await progress.client(sender);
    if (!client || !msg.state || job) return false;
    const route = await platform.fingerprint(sender.url);
    for (const [otherKey, other] of Object.entries(await store.get(null))) {
      if (otherKey.startsWith('job:') && client.scope === other.scope && other.route === route)
        return { error: '此列表在其他标签页有任务，请回到原标签页。' };
      if (!msg.goal) continue;
      if (!otherKey.startsWith('job:') || otherKey === key || !other.goal || other.windowId !== windowId)
        continue;
      const owner = Number(otherKey.slice(4));
      if ((await gate(owner, other)) !== 'stopped') return { error: '此窗口已有分数任务，请先结束原任务。' };
      await progress.end(other, '已停止', '原列表任务已离开。');
      await stop(owner);
    }
    const next = {
      scope: client.scope,
      route,
      run: msg.run,
      goal: !!msg.goal,
      windowId,
      document: sender.documentId,
      confirmed: 0,
      missed: 0,
      records: [],
    };
    if ((await gate(id, next)) !== 'running') return false;
    await progress.save(next, msg.state, true);
    await put(key, next);
    return true;
  }
  if (!job || job.run !== msg.run || job.document !== sender.documentId) return false;
  if (msg.kind === 'checkpoint') {
    const route = await platform.fingerprint(sender.url);
    if (job.route !== route) {
      job.route = route;
      await put(key, job);
    }
    return progress.save(job, msg.state);
  }
  const owned = await children(id);
  if (msg.kind === 'status') {
    return { pending: owned.length, confirmed: job.confirmed, missed: job.missed, records: job.records };
  }
  const url = new URL(msg.url),
    article = detailId(url);
  if (!article || owned.length >= maxPending(job.goal) || owned.some(([, rec]) => rec.article === article))
    return false;
  if ((await gate(id, job)) !== 'running') return false;
  const rollback = await progress.reserve(job, article);
  if (!rollback) return false;
  let tab;
  try {
    tab = await chrome.tabs.create({ windowId, active: false, url: url.href });
  } catch {
    // 浏览器明确拒绝创建标签页时，继续任务仍可重试该文章。
    await rollback();
    return false;
  }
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
  await put(childKey(tab.id), rec);
  if (tab.active || tab.pinned || tab.audible || tab.windowId !== windowId)
    await settle(tab.id, '已转为手动管理');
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
