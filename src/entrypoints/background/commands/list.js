import { platform } from '../../../utils/platform.ts';

/** @param {typeof chrome} api */
export function createListCommand(api, storage, session, progress) {
  const { isList, detailId, maxPending } = platform;
  const { jobKey, childKey, get, put } = storage;
  const { children, stop, settle, gate } = session;

  async function start(msg, sender) {
    const { id, windowId } = sender.tab;
    const client = await progress.client(sender);
    if (!client || !msg.state) return false;
    const route = await platform.fingerprint(sender.url);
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
    const error = await progress.destination(id, next, route);
    if (error) return { error };
    if ((await gate(id, next)) !== 'running') return false;
    if (!(await progress.save(next, msg.state, true))) return false;
    await put(jobKey(id), next);
    return true;
  }

  async function openArticle(msg, { id, windowId }, job, owned) {
    const url = new URL(msg.url),
      article = detailId(url);
    if (!article || owned.length >= maxPending(job.goal) || owned.some(([, rec]) => rec.article === article))
      return false;
    if ((await gate(id, job)) !== 'running') return false;
    const rollback = await progress.reserve(job, article);
    if (!rollback) return false;
    let tab;
    try {
      tab = await api.tabs.create({ windowId, active: false, url: url.href });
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

  async function listCommand(msg, sender) {
    const { id } = sender.tab;
    const job = await get(jobKey(id));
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
    if (msg.kind === 'start') return job ? false : start(msg, sender);
    if (!job || job.run !== msg.run || job.document !== sender.documentId) return false;
    if (msg.kind === 'checkpoint') return progress.checkpoint(id, job, sender.url, msg.state);
    const owned = await children(id);
    if (msg.kind === 'status') {
      return { pending: owned.length, confirmed: job.confirmed, missed: job.missed, records: job.records };
    }
    if (msg.kind !== 'open' || job.route !== await platform.fingerprint(sender.url)) return false;
    return openArticle(msg, sender.tab, job, owned);
  }

  return listCommand;
}
