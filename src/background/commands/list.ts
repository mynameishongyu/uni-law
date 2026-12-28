import type { Progress } from '@/background/progress';
import { applyReads, jobStats, ownsJob, type Session } from '@/background/session';
import type { Storage } from '@/background/storage';
import { platform } from '@/platform';
import type { Command, ListMessage, Sender } from '@/protocol';
import { goals } from '@/task/goals';
import { maxPending } from '@/task/state';
import type { Child, Job, SavedProgress } from '@/types/storage';

export function createListCommand(
  api: typeof chrome,
  storage: Storage,
  session: Session,
  progress: Progress
) {
  const { isList, detailId } = platform;
  const { jobKey, childKey, get, put } = storage;
  const { children, settle, gate } = session;

  async function start(msg: Command<'start'>, sender: Sender) {
    const { id, windowId } = sender.tab;
    const client = await progress.client(sender);
    if (!client) return false;
    const route = await platform.fingerprint(sender.url);
    const next: Job = {
      scope: client.scope,
      route,
      run: msg.run,
      scoring: goals.scoring(msg.state.goal),
      windowId,
      document: sender.documentId,
      confirmed: 0,
      missed: 0,
      outcomes: { reads: 0, likes: 0, pendingReads: [] },
      records: [],
    };
    const error = await progress.destination(id, next, route);
    if (error) return { error };
    if ((await gate(id, next)) !== 'running') return false;
    return progress.register(id, next, msg.state, sender.url);
  }

  async function openArticle(
    msg: Command<'open'>,
    { id, windowId }: Sender['tab'],
    job: Job,
    owned: [string, Child][]
  ) {
    const url = new URL(msg.url),
      article = detailId(url);
    if (
      !article ||
      owned.length >= maxPending(job.scoring === 'target') ||
      owned.some(([, rec]) => rec.article === article)
    )
      return false;
    if ((await gate(id, job)) !== 'running') return false;
    const rollback = await progress.reserve(job, article, msg.unreadIndex);
    if (!rollback) return false;
    let tab: chrome.tabs.Tab;
    try {
      tab = await api.tabs.create({ windowId, active: false, url: url.href });
    } catch {
      await rollback();
      return false;
    }
    if (tab.id === undefined) return null;
    const rec = {
      owner: id,
      run: job.run,
      windowId,
      article,
      unreadIndex: msg.unreadIndex,
      url: url.href,
      title: msg.title,
    };
    await put(childKey(tab.id), rec);
    if (tab.active || tab.pinned || tab.audible || tab.windowId !== windowId) await settle(tab.id, 'missed');
    return true;
  }

  async function readStatus(msg: Command<'status'>, id: number, job: Job, owned: [string, Child][]) {
    const total = owned.length + job.confirmed + job.missed;
    async function saveStats(state: SavedProgress) {
      await put(jobKey(id), job);
      await storage.write(job, state);
    }

    if (
      msg.expire &&
      msg.expire === owned.length &&
      !msg.uncertain &&
      msg.known === total &&
      (await storage.active(job))?.mode === 'running'
    ) {
      for (const [key, rec] of owned) {
        if (rec.run === job.run) await settle(Number(key.slice('child:'.length)), 'missed');
      }
      const fresh = await get(jobKey(id));
      if (!fresh || fresh.run !== job.run) return false;
      return jobStats(fresh, (await children(id)).length);
    }
    if (
      msg.readFlags &&
      (job.outcomes?.pendingReads.length ||
        job.outcomes?.deferred?.length ||
        job.records.some(r => r.check?.reopened))
    ) {
      const saved = await storage.active(job);
      if (!saved || saved.route !== job.route || saved.size !== msg.readFlags.length) return false;
      if (applyReads(job, msg.readFlags, saved)) await saveStats(saved);
    }
    const stats = jobStats(job, owned.length);
    if (!msg.uncertain && msg.known === total) return stats;
    const state = await storage.active(job);
    if (!state || state.route !== job.route) return false;
    const missed = state.seen.length - owned.length - job.confirmed;
    if (missed < job.missed || owned.some(([, child]) => !state.seen.includes(child.article))) return false;
    if (missed > job.missed) {
      job.missed = missed;
      await saveStats(state);
    }
    return { ...stats, missed, seen: state.seen };
  }

  async function listCommand(msg: ListMessage, sender: Sender) {
    const { id } = sender.tab;
    const job = await get(jobKey(id));
    if (msg.kind === 'prepare-end' || msg.kind === 'end') return progress.terminate(msg, sender, job);
    if (!isList(new URL(sender.url))) return false;
    if (msg.kind === 'connect') return progress.connect(msg, sender);
    if (msg.kind === 'history' || msg.kind === 'clear-history') return progress.history(msg, sender);
    if (!job) return msg.kind === 'start' && start(msg, sender);
    if (job.ending || !ownsJob(job, sender, msg.run)) return false;
    // 切换栏目后的第一份检查点会更新列表地址，其他命令只能来自已登记的地址。
    if (msg.kind === 'checkpoint') return progress.checkpoint(id, job, sender.url, msg.state, msg.readFlags);
    if (job.route !== (await platform.fingerprint(sender.url))) return false;
    if (msg.kind === 'start') return !!(await storage.active(job));
    const owned = await children(id);
    if (msg.kind === 'status') return readStatus(msg, id, job, owned);
    return openArticle(msg, sender.tab, job, owned);
  }

  return listCommand;
}
