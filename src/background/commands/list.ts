import type { Progress } from '@/background/progress';
import { jobStats, type Session } from '@/background/session';
import type { Storage } from '@/background/storage';
import { platform } from '@/platform';
import type { Command, ListMessage, Sender } from '@/protocol';
import { goals } from '@/task/goals';
import { confirmReads } from '@/task/receipts';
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
    return progress.register(id, next, msg.state);
  }

  async function openArticle(
    msg: Command<'open'>,
    { id, windowId }: Sender['tab'],
    job: Job,
    owned: [string, Child][]
  ) {
    const url = new URL(msg.url),
      article = detailId(url);
    if (typeof msg.title !== 'string' || !msg.title.trim()) return false;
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
      title: msg.title.trim(),
    };
    await put(childKey(tab.id), rec);
    if (tab.active || tab.pinned || tab.audible || tab.windowId !== windowId) await settle(tab.id, 'missed');
    return true;
  }

  async function listCommand(msg: ListMessage, sender: Sender) {
    const { id } = sender.tab;
    const job = await get(jobKey(id));
    if (msg.kind === 'prepare-end' || msg.kind === 'end') return progress.terminate(msg, sender, job);
    if (!isList(new URL(sender.url))) return false;
    if (msg.kind === 'connect') return progress.connect(msg, sender);
    if (msg.kind === 'history' || msg.kind === 'clear-history') return progress.history(msg, sender);
    if (job?.ending) return false;
    if (typeof msg.run !== 'string' || !msg.run) return false;
    if (msg.kind === 'start') {
      if (!job) return start(msg, sender);
      return (
        job.run === msg.run &&
        job.document === sender.documentId &&
        job.route === (await platform.fingerprint(sender.url)) &&
        !!(await storage.active(job))
      );
    }
    if (!job || job.run !== msg.run || job.document !== sender.documentId) return false;
    if (msg.kind === 'checkpoint') return progress.checkpoint(id, job, sender.url, msg.state, msg.readFlags);
    if (job.route !== (await platform.fingerprint(sender.url))) return false;
    const owned = await children(id);
    if (msg.kind === 'status') {
      const outcomes = confirmReads(job.outcomes, msg.readFlags);
      if (outcomes !== job.outcomes) {
        const saved = await storage.active(job);
        if (!saved || saved.route !== job.route || saved.size !== msg.readFlags?.length) return false;
        job.outcomes = outcomes;
        await put(jobKey(id), job);
        await storage.write(job, saved);
      }
      const stats = jobStats(job, owned.length);
      if (!msg.uncertain && msg.known === owned.length + job.confirmed + job.missed) return stats;
      const state = await storage.active(job);
      if (!state || state.route !== job.route) return false;
      const missed = state.seen.length - owned.length - job.confirmed;
      if (missed < job.missed || owned.some(([, child]) => !state.seen.includes(child.article))) return false;
      if (missed > job.missed) {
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
