import { safeParse } from 'valibot';
import { createDetailCommand } from '@/background/commands/detail';
import { createListCommand } from '@/background/commands/list';
import { createScoreTabs } from '@/background/commands/points';
import { platform } from '@/platform';
import type { Command, Sender } from '@/protocol';
import { checkpointSchema, endingSchema } from '@/types/archive';
import { createProgress } from './progress';
import { createSession } from './session';
import { createStorage } from './storage';

export function startWorker(api: typeof chrome, storage = createStorage(api.storage.session)) {
  const session = createSession(api, storage);
  const progress = createProgress(storage, session);
  const listCommand = createListCommand(api, storage, session, progress);
  const detailCommand = createDetailCommand(api, storage, session);
  const { scoreSource, readScore, verifySource } = createScoreTabs(api, storage, session);
  const { jobKey, get } = storage;
  const { ordered, afterWrites, settle } = session;

  const takeover = (id: number) => ordered(() => settle(id, 'missed'));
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
    if (msg.kind === 'connect' && sender.documentLifecycle && sender.documentLifecycle !== 'active')
      return false;
    if (!sender.url) return false;
    const url = new URL(sender.url);
    if (!platform.inApp(url)) return false;
    if (msg.pageHash !== undefined) {
      if (typeof msg.pageHash !== 'string' || (msg.pageHash && !msg.pageHash.startsWith('#'))) return false;
      url.hash = msg.pageHash;
    }
    const tab = sender.tab;
    const source: Sender = {
      tab: { id: sender.tab.id, windowId: tab.windowId },
      documentId: sender.documentId,
      url: url.href,
    };
    switch (msg.kind) {
      case 'points-ready':
      case 'points-leave':
        return scoreSource(msg, source);
      case 'score':
        return readScore(msg, source);
      case 'claim':
      case 'check':
      case 'release':
      case 'close':
        return detailCommand(msg, source);
      case 'start':
      case 'checkpoint': {
        const parsed = safeParse(checkpointSchema, msg.state);
        if (!parsed.success) return false;
        return listCommand({ ...msg, state: parsed.output }, source);
      }
      case 'prepare-end': {
        const result = safeParse(endingSchema, msg);
        if (!result.success) return false;
        return listCommand({ kind: msg.kind, run: msg.run, ...result.output }, source);
      }
      case 'connect':
      case 'status':
      case 'open':
      case 'end':
      case 'history':
      case 'clear-history':
        return listCommand(msg, source);
      default:
        return false;
    }
  }
  api.runtime.onMessage.addListener((msg, sender, reply) => {
    if (!msg || typeof msg.kind !== 'string') return false;
    const enqueue = msg.kind === 'score' ? afterWrites : ordered;
    enqueue(() => handle(msg, sender)).then(reply, () => reply(msg.kind === 'open' ? null : false));
    return true;
  });
}
