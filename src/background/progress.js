'use strict';

// 只在后台的串行写队列中调用。持久化任务与历史分键，运行时的标签归属仅存本次会话。
globalThis.UniLaw.progress = (() => {
  const { session, platform } = globalThis.UniLaw;
  const { fingerprint } = platform;
  const { store, get, put, jobKey, children, stop } = session;
  const clientKey = id => 'client:' + id;
  const historyKey = scope => 'history:' + scope;
  const activeKey = job => 'progress:' + job.scope + ':' + job.run;
  const area = scope => (scope.startsWith('tab:') ? store : chrome.storage.local);
  const read = async (scope, key) => (await area(scope).get(key))[key];
  const active = job => read(job.scope, activeKey(job));

  async function write(job, state) {
    state.confirmed = job.confirmed;
    state.missed = job.missed;
    state.updated = Date.now();
    await area(job.scope).set({ [activeKey(job)]: state });
  }

  // 不落盘页面链接、姓名、文章标题、DOM 或积分页文档 ID。
  async function save(job, data, initial = false) {
    const previous = initial ? null : await active(job);
    if (!initial && !previous) return false;
    const next = {
      ...data,
      run: job.run,
      route: job.route,
      signature: data.restoring ? previous.signature : await fingerprint(data.signature),
      seen: previous?.seen || [],
      schema: 1,
    };
    await write(job, next);
    if (next.mode === 'paused' && previous?.mode !== 'paused') {
      await log(job, next, '已暂停', next.reason);
    }
    return true;
  }

  // 先记文章编号，再创建标签页。即使原文档在回执前消失，恢复后也不会再派发这一篇。
  async function reserve(job, article) {
    const state = await active(job);
    if (!state || state.seen.includes(article)) return false;
    state.seen.push(article);
    await write(job, state);
    return async () => {
      state.seen.pop();
      await write(job, state);
    };
  }

  async function settled(job) {
    const state = await active(job);
    if (state) await write(job, state);
  }

  async function log(job, state, status, reason, terminal = false) {
    const key = historyKey(job.scope);
    const rows = (await read(job.scope, key)) || [];
    const row = {
      at: (status === '中断' && state.interruptedAt) || Date.now(),
      page: state.page,
      column: state.place?.label || state.columnLabel || state.column,
      status,
      reason,
      confirmed: job.confirmed,
      missed: job.missed,
    };
    const update = { [key]: [row, ...rows].slice(0, 100) };
    // 与归档一起注销进度，防止后台在两次写入间休眠后误恢复。
    if (terminal) update[activeKey(job)] = null;
    try {
      await area(job.scope).set(update);
    } finally {
      // 即使历史写入失败，也不能把已主动停止的任务留作下次恢复。
      if (terminal) await area(job.scope).remove(activeKey(job));
    }
  }

  async function interrupted(id) {
    const job = await get(jobKey(id));
    const state = job && (await active(job));
    if (!state || state.mode !== 'running' || state.interruptedAt) return;
    state.interruptedAt = Date.now();
    await write(job, state);
  }

  async function end(job, status, reason) {
    const state = await active(job);
    if (!state) return;
    job.missed = state.seen.length - job.confirmed;
    await log(job, state, status, reason, true);
  }

  async function client(sender) {
    const record = await get(clientKey(sender.tab.id));
    return record?.document === sender.documentId ? record : null;
  }

  async function history(msg, sender) {
    const owner = await client(sender);
    if (!owner) return false;
    const { scope } = owner,
      key = historyKey(scope);
    if (msg.kind === 'clear-history') {
      if (msg.confirmed !== true || msg.scope !== scope) return false;
      await area(scope).remove(key);
      return true;
    }
    return { scope, rows: (await read(scope, key)) || [] };
  }

  async function disconnect(id) {
    const owner = await get(clientKey(id));
    await store.remove(clientKey(id));
    if (owner?.scope.startsWith('tab:')) {
      const scope = owner.scope;
      const keys = Object.keys(await store.get(null)).filter(k => k.startsWith('progress:' + scope + ':'));
      await store.remove([historyKey(scope), ...keys]);
    }
  }

  // 匹配原文档的标签，或在浏览器重启后接管没有活动所有者的进度。其他列表不能抢占。
  async function connect(msg, sender) {
    const { id, windowId } = sender.tab;
    const scope = msg.account ? 'account:' + (await fingerprint(msg.account)) : 'tab:' + id;
    const route = await fingerprint(sender.url);
    const old = await get(jobKey(id));
    // 用户资料可能晚于列表加载，不能把已有账号任务降为临时任务。
    if (!msg.account && old?.scope?.startsWith('account:'))
      return { blocked: '正在等待原任务的账号信息，请确认已登录。' };
    const otherJobs = Object.entries(await store.get(null))
      .filter(([key]) => key.startsWith('job:') && key !== jobKey(id))
      .map(([, value]) => value);
    const previous = old?.scope === scope ? await active(old) : null;
    const warm = previous?.route === route;
    if (old && !warm) {
      if (old.scope === scope) await end(old, '已停止', '列表地址已改变，已停止原任务。');
      await stop(id);
    }
    if (msg.account && (await get(clientKey(id)))?.scope.startsWith('tab:')) await disconnect(id);
    await put(clientKey(id), { scope, document: sender.documentId });
    const offline = { temporary: !msg.account };
    if (otherJobs.some(job => job.scope === scope && job.route === route))
      return { ...offline, blocked: '此列表在其他标签页有任务，请回到原标签页。' };
    const saved = warm
      ? previous
      : Object.entries(await area(scope).get(null)).find(
          ([key, state]) => key.startsWith('progress:' + scope + ':') && state?.route === route
        )?.[1];
    if (!saved) return offline;
    if (saved.schema !== 1 || !Array.isArray(saved.seen) || !Array.isArray(saved.visited))
      return { ...offline, blocked: '任务进度格式异常，无法安全恢复。' };
    if (saved.goal && otherJobs.some(job => job.goal && job.windowId === windowId))
      return { ...offline, blocked: '此窗口已有分数任务，请先结束原任务。' };
    const pending = warm ? (await children(id)).length : 0;
    const confirmed = warm ? old.confirmed : saved.confirmed;
    const missed = saved.seen.length - confirmed - pending;
    if (missed < 0) return { ...offline, blocked: '任务回执不一致，请检查原列表。' };
    const job = {
      scope,
      route,
      windowId,
      document: sender.documentId,
      run: saved.run,
      goal: !!saved.goal,
      confirmed,
      missed,
      records: warm ? old.records : [],
    };
    if (missed > saved.missed)
      job.records.unshift('中断前有 ' + (missed - saved.missed) + ' 篇未收到回执，已跳过。');
    const cause = msg.discarded ? '浏览器回收了列表标签页' : warm ? '列表页面重新加载' : '重新打开列表';
    await put(jobKey(id), job);
    if (saved.mode === 'running') await log(job, saved, '中断', cause + '，已载入保存的进度。');
    delete saved.interruptedAt;
    await write(job, saved);
    return { ...offline, saved, stats: { pending, confirmed, missed, records: job.records } };
  }

  return { save, reserve, settled, end, interrupted, connect, client, history, disconnect };
})();
