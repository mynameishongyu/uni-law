import type { Session } from '@/background/session';
import type { Storage } from '@/background/storage';
import { platform } from '@/platform';
import { type Command, type Sender, sendToPage } from '@/protocol';
import type { Child } from '@/types/storage';

export function createDetailCommand(api: typeof chrome, storage: Storage, session: Session) {
  const { detailId } = platform;
  const { childKey, jobKey, get, put } = storage;
  const { gate, settle } = session;

  function safeTab(tab: chrome.tabs.Tab, rec: Child) {
    return (
      tab &&
      !tab.active &&
      !tab.pinned &&
      !tab.audible &&
      tab.windowId === rec.windowId &&
      (!tab.url || tab.url === rec.url)
    );
  }

  async function detailCommand(msg: Command<'release' | 'claim' | 'close' | 'check'>, sender: Sender) {
    const id = sender.tab.id,
      key = childKey(id),
      rec = await get(key);
    if (!rec) return false;
    if (
      rec.url !== sender.url ||
      !detailId(new URL(sender.url)) ||
      (rec.document && rec.document !== sender.documentId) ||
      !safeTab(await api.tabs.get(id), rec)
    ) {
      await settle(id, 'missed');
      return false;
    }
    if (msg.kind === 'release') {
      await settle(id, 'missed');
      return true;
    }
    const job = await get(jobKey(rec.owner));
    if (!job || job.run !== rec.run) {
      await settle(id, 'missed');
      return false;
    }
    if (job.scope.startsWith('account:')) {
      if (!msg.account) return msg.kind === 'claim' ? 'waiting' : 'paused';
      if (`account:${await platform.fingerprint(msg.account)}` !== job.scope) {
        await settle(id, 'missed');
        return false;
      }
    }
    if (msg.kind === 'claim' && !rec.document) {
      await put(key, { ...rec, document: sender.documentId });
      return true;
    }
    if (rec.document !== sender.documentId) return false;
    const mode = await gate(rec.owner, job);
    if (mode === 'stopped') {
      await settle(id, 'missed');
      return false;
    }
    if (mode === 'paused' || msg.kind === 'check') return mode;
    if (msg.kind !== 'close') return false;
    const confirmed = await sendToPage(
      api,
      id,
      { kind: 'confirm-close', url: rec.url },
      { documentId: rec.document }
    ).catch(() => false);
    if (confirmed !== true || !safeTab(await api.tabs.get(id), rec)) {
      await settle(id, 'missed');
      return false;
    }
    await api.tabs.remove(id);
    await settle(id, 'confirmed', msg.liked === true);
    return true;
  }

  return detailCommand;
}
