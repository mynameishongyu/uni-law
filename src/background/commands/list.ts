import type { Progress } from '@/background/progress';
import type { Session } from '@/background/session';
import type { Storage } from '@/background/storage';
import { platform } from '@/platform';
import type { Command, ListMessage, Sender } from '@/protocol';
import { maxPending } from '@/task/state';
import type { Child, Job } from '@/types/storage';

export function createListCommand(
  api: typeof chrome,
  storage: Storage,
  session: Session,
  progress: Progress
) {
  const { isList, detailId } = platform;
  const { jobKey, childKey, get, put } = storage;
  const { children, stop, settle, gate } = session;

  async function start(msg: Command<'start'>, sender: Sender) {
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

  async function openArticle(
    msg: Command<'open'>,
    { id, windowId }: Sender['tab'],
    job: Job,
    owned: [string, Child][]
  ) {
    const url = new URL(msg.url),
      article = detailId(url);
    if (!article || owned.length >= maxPending(job.goal) || owned.some(([, rec]) => rec.article === article))
      return false;
    if ((await gate(id, job)) !== 'running') return false;
    const rollback = await progress.reserve(job, article);
    if (!rollback) return false;
    let tab: chrome.tabs.Tab;
    try {
      tab = await api.tabs.create({ windowId, active: false, url: url.href });
    } catch {
      // 浏览器明确拒绝创建标签页时，继续任务仍可重试该文章。
      await rollback();
      return false;
    }
    if (tab.id === undefined) return null;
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

  async function listCommand(msg: ListMessage, sender: Sender) {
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
    if (msg.kind === 'start') {
      if (!job) return start(msg, sender);
      // 首次注册的回复丢失时允许同一文档确认原任务，不能覆盖已派发的记录。
      return (
        job.run === msg.run &&
        job.document === sender.documentId &&
        job.route === (await platform.fingerprint(sender.url))
      );
    }
    if (!job || job.run !== msg.run || job.document !== sender.documentId) return false;
    if (msg.kind === 'checkpoint') return progress.checkpoint(id, job, sender.url, msg.state);
    if (job.route !== (await platform.fingerprint(sender.url))) return false;
    const owned = await children(id);
    if (msg.kind === 'status') {
      const stats = {
        pending: owned.length,
        confirmed: job.confirmed,
        missed: job.missed,
        records: job.records,
      };
      if (
        !msg.uncertain &&
        (msg.known === undefined || msg.known === owned.length + job.confirmed + job.missed)
      )
        return stats;
      const state = await storage.active(job);
      if (!state || state.route !== job.route) return false;
      const missed = state.seen.length - owned.length - job.confirmed;
      if (missed < job.missed || owned.some(([, child]) => !state.seen.includes(child.article))) return false;
      if (missed > job.missed) {
        // 预登记后未留下在途记录，不能证明已打开或已完成。沿用重启时的未确认规则。
        job.missed = missed;
        await put(jobKey(id), job);
        await storage.write(job, state);
      }
      return { ...stats, missed, seen: state.seen };
    }

    return openArticle(msg, sender.tab, job, owned);
  }

  return listCommand;
}
