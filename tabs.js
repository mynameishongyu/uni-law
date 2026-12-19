'use strict';

// 每个列表文档只拥有自己的任务和后台页。会话存储可跨 service worker 休眠保留。
const store = chrome.storage.session;
const jobKey = id => 'job:' + id;
const childKey = id => 'child:' + id;
const pointsKey = id => 'points:' + id;
const get = async key => (await store.get(key))[key];
const put = (key, value) => store.set({[key]: value});
const inApp = url => url.origin === 'https://lawplatform.chinaunicom.cn' &&
  url.pathname === '/web/' && !url.username && !url.password;
const isList = url => inApp(url) && url.hash.startsWith('#/publicityPage/more/');
function detailId(url) {
  if (!inApp(url) || !url.hash.startsWith('#/publicity/operationsManagement/review/index?')) return '';
  const ids = new URLSearchParams(url.hash.slice(url.hash.indexOf('?') + 1)).getAll('articleId');
  return ids.length === 1 ? ids[0].trim() : '';
}

// 创建、认领、回收和统计串行提交，避免新页先于所有权记录到达或重复结算。
let tail = Promise.resolve();
function ordered(fn) {
  const result = tail.then(fn);
  tail = result.catch(error => console.warn('[law-check]', error.message));
  return result;
}
async function children(owner) {
  return Object.entries(await store.get(null)).filter(([key, rec]) =>
    key.startsWith('child:') && rec.owner === owner);
}
async function stop(owner) {
  const keys = (await children(owner)).map(([key]) => key);
  await store.remove([jobKey(owner), ...keys]);
}
async function settle(id, reason) {
  const key = childKey(id), rec = await get(key);
  if (!rec) return;
  const job = await get(jobKey(rec.owner));
  if (job && job.run === rec.run) {
    if (reason) {
      job.missed++;
      job.records.unshift((rec.column ? rec.column + ' · ' : '') + '第 ' + rec.page + ' 页「' + rec.title + '」' + reason);
      if (job.records.length > 20) job.records.pop();
    } else job.confirmed++;
    await put(jobKey(rec.owner), job);
  }
  await store.remove(key);
}
const takeover = id => ordered(() => settle(id, '已转为手动管理'));
chrome.tabs.onActivated.addListener(({tabId}) => { void takeover(tabId); });
chrome.tabs.onDetached.addListener(id => { void takeover(id); });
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

// 列表是唯一开关。每次操作前询问原文档，切换栏目、暂停或列表消失时不再执行。
async function gate(owner, job) {
  try {
    const mode = await chrome.tabs.sendMessage(owner, {kind:'authorize', run:job.run},
      {documentId:job.document});
    return mode === 'running' || mode === 'paused' ? mode : 'stopped';
  } catch {
    return 'stopped';
  }
}
function safeTab(tab, rec) {
  return tab && !tab.active && !tab.pinned && !tab.audible &&
    tab.windowId === rec.windowId && (!tab.url || tab.url === rec.url);
}
// 积分页只登记自身标签和文档，不需要读取浏览器里的其他网页。
async function scoreSource(msg, sender) {
  const url = new URL(sender.url), key = pointsKey(sender.tab.id);
  if (msg.kind === 'points-leave') {
    if ((await get(key))?.document === sender.documentId) await store.remove(key);
    return true;
  }
  if (!inApp(url) || url.hash.split('?')[0] !== '#/work/points') return false;
  await put(key, {id:sender.tab.id, document:sender.documentId});
  return true;
}
async function readScore(msg, sender) {
  const {id, windowId} = sender.tab;
  const job = await get(jobKey(id));
  if (!isList(new URL(sender.url)) || !job?.goal || job.run !== msg.run ||
      job.document !== sender.documentId || await gate(id, job) !== 'running') return false;
  const sources = [];
  for (const [key, record] of Object.entries(await store.get(null))) {
    if (!key.startsWith('points:')) continue;
    try {
      const tab = await chrome.tabs.get(record.id);
      if (tab?.windowId === windowId && !tab.discarded) sources.push(record);
    } catch { /* 关闭标签页时由 onRemoved 清理 */ }
  }
  if (!sources.length) {
    // 只在启动时补开一次，积分页留给用户核对，绝不按详情页自动关闭。
    if (msg.allowOpen) {
      const points = new URL(sender.url);
      points.hash = '#/work/points';
      if (await gate(id, job) !== 'running') return false;
      const tab = await chrome.tabs.create({windowId, active:false, url:points.href});
      return {waiting:true, opening:tab.id};
    }
    if (msg.opening) return {waiting:true};
    return {error:'同一窗口未找到积分页，请打开“我的积分”后继续。'};
  }
  if (sources.length > 1) return {error:'同一窗口有多个积分页，请只保留本次使用的一个，再继续。'};
  const source = sources[0];
  if (msg.opening && msg.opening !== source.id) return {error:'积分页已变化，请核对后继续。'};
  if (msg.source && msg.source !== source.document) return {error:'积分页已更换，请核对账号和日期，再继续。'};
  try {
    const result = await chrome.tabs.sendMessage(source.id, {kind:'query-points', mode:msg.mode, range:msg.range}, {documentId:source.document});
    if (result?.waiting) return {waiting:true};
    if (result?.error) return {error:result.error};
    if (result) return {date:result.date, total:result.total, range:result.range, source:source.document};
  } catch { /* 异步查询期间刷新或离开积分页 */ }
  return {error:'积分页已离开或未响应，请检查后继续。'};
}

async function listCommand(msg, sender) {
  const {id, windowId} = sender.tab, key = jobKey(id);
  const job = await get(key);
  if (msg.kind === 'end') {
    if (job?.document === sender.documentId && job.run === msg.run) await stop(id);
    return true;
  }
  if (!isList(new URL(sender.url)) || typeof msg.run !== 'string' || !msg.run) return false;
  if (msg.kind === 'start') {
    if (msg.goal) {
      for (const [otherKey, other] of Object.entries(await store.get(null))) {
        if (!otherKey.startsWith('job:') || otherKey === key || !other.goal || other.windowId !== windowId) continue;
        const owner = Number(otherKey.slice(4));
        if (await gate(owner, other) !== 'stopped') return {error:'此窗口已有分数任务，请先结束原任务。'};
        await stop(owner);
      }
    }
    const next = {run:msg.run, goal:!!msg.goal, windowId, document:sender.documentId, confirmed:0, missed:0, records:[]};
    if (await gate(id, next) !== 'running') return false;
    if (job) await stop(id);
    await put(key, next);
    return true;
  }
  if (!job || job.run !== msg.run || job.document !== sender.documentId) return false;
  const owned = await children(id);
  if (msg.kind === 'status') {
    return {pending:owned.length, confirmed:job.confirmed, missed:job.missed, records:job.records};
  }
  const url = new URL(msg.url), article = detailId(url);
  if (!article || owned.length >= (job.goal ? 1 : 2) || owned.some(([, rec]) => rec.article === article)) return false;
  if (await gate(id, job) !== 'running') return false;
  const tab = await chrome.tabs.create({windowId, active:false, url:url.href});
  const rec = {owner:id, run:job.run, windowId, article, page:msg.page, url:url.href, title:String(msg.title).slice(0, 80), column:String(msg.column || '').slice(0,40)};
  if (tab.active || tab.pinned || tab.audible || tab.windowId !== windowId) return false;
  await put(childKey(tab.id), rec);
  return true;
}
async function detailCommand(msg, sender) {
  const id = sender.tab.id, key = childKey(id), rec = await get(key);
  if (!rec) return false;
  if (rec.url !== sender.url || !detailId(new URL(sender.url)) ||
      (rec.document && rec.document !== sender.documentId) || !safeTab(await chrome.tabs.get(id), rec)) {
    await settle(id, '页面已切换或被接管');
    return false;
  }
  if (msg.kind === 'claim' && !rec.document) {
    await put(key, {...rec, document:sender.documentId});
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
  const confirmed = await chrome.tabs.sendMessage(id, {kind:'confirm-close', url:rec.url},
    {documentId:rec.document});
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
  if (msg.kind === 'score') tail.then(() => handle(msg, sender)).then(reply, () => reply(false));
  else ordered(() => handle(msg, sender)).then(reply, () => reply(false));
  return true;
});
