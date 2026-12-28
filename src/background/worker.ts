import { safeParse } from 'valibot';
import { createDetailCommand } from '@/background/commands/detail';
import { createListCommand } from '@/background/commands/list';
import { createScoreTabs } from '@/background/commands/points';
import { platform } from '@/platform';
import type { Command, Sender } from '@/protocol';
import { commandSchema } from '@/types/commands';
import { createProgress } from './progress';
import { createSession } from './session';
import { createStorage } from './storage';
import { installWatchdog } from './watchdog';

export function startWorker(api: typeof chrome, storage = createStorage(api.storage.session)) {
  const session = createSession(api, storage);
  const ensureWatch = installWatchdog(api, storage, session);
  const progress = createProgress(storage, session);
  const listCommand = createListCommand(api, storage, session, progress);
  const detailCommand = createDetailCommand(api, storage, session);
  const { scoreSource, readScore, verifySource, replaceSource } = createScoreTabs(api, storage, session);
  const { jobKey, get } = storage;
  const { ordered, afterWrites, settle } = session;

  const takeover = (id: number) => ordered(() => settle(id, 'missed'));
  api.tabs.onReplaced.addListener((added, removed) => {
    void ordered(async () => {
      await settle(removed, 'missed');
      const tab = await api.tabs.get(added).catch(() => undefined);
      if (tab?.discarded) {
        await replaceSource(removed, added);
        await progress.replaceDiscarded(removed, added, tab);
      }
    });
  });
  api.tabs.onActivated.addListener(({ tabId }) => {
    void takeover(tabId);
  });
  api.tabs.onDetached.addListener(id => {
    void takeover(id);
  });
  api.tabs.onUpdated.addListener((id, change, tab) => {
    if (change.pinned || change.audible) void takeover(id);
    if (change.discarded) void ordered(() => progress.interrupted(id));
    if (change.status === 'complete' && !tab?.discarded) void ordered(() => verifySource(id));
    if (change.status === 'loading')
      void ordered(async () => {
        const job = await get(jobKey(id));
        if (job && !job.navigating) await storage.put(jobKey(id), { ...job, navigating: true });
      });
  });
  api.tabs.onRemoved.addListener(id => {
    void ordered(async () => {
      try {
        await settle(id, 'missed');
      } finally {
        await progress.disconnect(id);
      }
    });
  });

  async function handle(msg: Command, sender: chrome.runtime.MessageSender) {
    if (
      sender.tab?.id === undefined ||
      sender.frameId !== 0 ||
      sender.id !== api.runtime.id ||
      !sender.documentId
    )
      return false;
    if (
      (msg.kind === 'connect' || msg.kind === 'list-entry') &&
      sender.documentLifecycle &&
      sender.documentLifecycle !== 'active'
    )
      return false;
    if (!sender.url) return false;
    const url = new URL(sender.url);
    if (!platform.inApp(url)) return false;
    if (msg.pageHash !== undefined) url.hash = msg.pageHash;
    const tab = sender.tab;
    const source: Sender = {
      tab: { id: sender.tab.id, windowId: tab.windowId, openerTabId: tab.openerTabId },
      documentId: sender.documentId,
      url: url.href,
    };
    switch (msg.kind) {
      case 'list-entry':
        return platform.pageKind(url) === 'guide' && progress.listEntry(msg.account, source);
      case 'points-ready':
      case 'points-leave':
        return scoreSource(msg, source);
      case 'score':
        return readScore(msg, source);
      case 'claim':
      case 'manual-detail':
      case 'check':
      case 'release':
      case 'close':
        return detailCommand(msg, source);
      default: {
        const result = await listCommand(msg, source);
        if (
          result &&
          (msg.kind === 'start' ||
            (msg.kind === 'checkpoint' && msg.state.mode === 'running') ||
            (msg.kind === 'connect' &&
              typeof result === 'object' &&
              'saved' in result &&
              result.saved?.mode === 'running'))
        )
          ensureWatch();
        return result;
      }
    }
  }
  api.runtime.onMessage.addListener((raw, sender, reply) => {
    const parsed = safeParse(commandSchema, raw);
    if (!parsed.success) {
      reply(false);
      return false;
    }
    const msg = parsed.output;
    const enqueue = msg.kind === 'score' ? afterWrites : ordered;
    enqueue(() => handle(msg, sender)).then(reply, () => reply(msg.kind === 'open' ? null : false));
    return true;
  });
}
