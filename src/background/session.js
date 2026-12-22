'use strict';

globalThis.UniLaw.session = (() => {
  const store = chrome.storage.session;
  const jobKey = id => 'job:' + id;
  const childKey = id => 'child:' + id;
  const pointsKey = id => 'points:' + id;
  const get = async key => (await store.get(key))[key];
  const put = (key, value) => store.set({ [key]: value });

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
  const afterWrites = fn => tail.then(fn);

  async function gate(owner, job, score = false) {
    try {
      const mode = await chrome.tabs.sendMessage(
        owner,
        { kind: 'authorize', run: job.run, score },
        { documentId: job.document }
      );
      return mode === 'running' || mode === 'paused' ? mode : 'stopped';
    } catch {
      return 'paused';
    }
  }

  return { store, jobKey, childKey, pointsKey, get, put, ordered, afterWrites, children, stop, settle, gate };
})();
