'use strict';

globalThis.UniLaw.session = (() => {
  // 每个列表文档只拥有自己的任务和后台页。会话存储可跨 service worker 休眠保留。
  const store = chrome.storage.session;
  const jobKey = id => 'job:' + id;
  const childKey = id => 'child:' + id;
  const pointsKey = id => 'points:' + id;
  const get = async key => (await store.get(key))[key];
  const put = (key, value) => store.set({ [key]: value });

  // 创建、认领、回收和统计串行提交，避免新页先于所有权记录到达或重复结算。
  let tail = Promise.resolve();
  function ordered(fn) {
    const result = tail.then(fn);
    tail = result.catch(error => console.warn('[UniLaw]', error.message));
    return result;
  }
  async function children(owner) {
    return Object.entries(await store.get(null)).filter(
      ([key, rec]) => key.startsWith('child:') && rec.owner === owner
    );
  }
  async function stop(owner) {
    const keys = (await children(owner)).map(([key]) => key);
    await store.remove([jobKey(owner), ...keys]);
  }
  async function settle(id, reason) {
    const key = childKey(id),
      rec = await get(key);
    if (!rec) return;
    const job = await get(jobKey(rec.owner));
    if (job && job.run === rec.run) {
      if (reason) {
        job.missed++;
        job.records.unshift(
          (rec.column ? rec.column + ' · ' : '') + '第 ' + rec.page + ' 页「' + rec.title + '」' + reason
        );
        if (job.records.length > 20) job.records.pop();
      } else job.confirmed++;
      await put(jobKey(rec.owner), job);
    }
    await store.remove(key);
    if (job && job.run === rec.run) await globalThis.UniLaw.progress.settled(job);
  }
  // 慢查询只等当前写入完成，不阻塞后续的用户接管和任务清理。
  const afterWrites = fn => tail.then(fn);

  // 列表是唯一开关。每次操作前询问原文档，切换栏目、暂停或列表消失时不再执行。
  async function gate(owner, job, score = false) {
    try {
      const mode = await chrome.tabs.sendMessage(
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

  return { store, jobKey, childKey, pointsKey, get, put, ordered, afterWrites, children, stop, settle, gate };
})();
