import type { Session } from '@/background/session';
import type { Storage } from '@/background/storage';
import { accountScope, platform, tabScope } from '@/platform';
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

  async function observeManual(sender: Sender, account: string) {
    const { openerTabId, windowId } = sender.tab;
    const article = detailId(new URL(sender.url));
    if (!article) return;
    const scope = account
      ? await accountScope(account)
      : openerTabId === undefined
        ? null
        : tabScope(openerTabId);
    if (!scope) return;
    // 连续手动开页时，浏览器可能把上一张详情页作为来源。有明确列表来源则限定该任务，
    // 否则仅接受同账号、同窗口中唯一匹配的未确认文章。匿名任务始终依赖原列表来源。
    const jobs = await storage.entries('job:');
    const opener = openerTabId === undefined ? undefined : jobKey(openerTabId);
    const fromList = jobs.some(([key]) => key === opener);
    const matches = [];
    for (const [key, job] of jobs) {
      if (job.ending || job.windowId !== windowId || job.scope !== scope) continue;
      if (fromList && key !== opener) continue;
      for (const record of job.records) {
        if (record.check && detailId(new URL(record.url)) === article)
          matches.push({ key, job, check: record.check });
      }
    }
    const match = matches[0];
    if (matches.length !== 1 || !match || match.check.reopened) return;
    match.check.reopened = true;
    await storage.store.set({ [match.key]: match.job });
  }

  async function detailCommand(
    msg: Command<'manual-detail' | 'release' | 'claim' | 'close' | 'check'>,
    sender: Sender
  ) {
    const id = sender.tab.id,
      key = childKey(id),
      rec = await get(key);
    // 手动打开的标签页只提供重开证据，始终拒绝认领、点赞和关闭。
    if (!rec && (msg.kind === 'manual-detail' || msg.kind === 'claim'))
      await observeManual(sender, msg.account);
    if (!rec || msg.kind === 'manual-detail') return false;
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
      if ((await accountScope(msg.account)) !== job.scope) {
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
