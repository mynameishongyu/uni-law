import { platform } from '../../../utils/platform.ts';

/** @param {typeof chrome} api */
export function createDetailCommand(api, storage, session) {
  const { detailId } = platform;
  const { childKey, jobKey, get, put } = storage;
  const { gate, settle } = session;

  function safeTab(tab, rec) {
    return (
      tab &&
      !tab.active &&
      !tab.pinned &&
      !tab.audible &&
      tab.windowId === rec.windowId &&
      (!tab.url || tab.url === rec.url)
    );
  }

  async function detailCommand(msg, sender) {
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
      await settle(id, '页面已切换或被接管');
      return false;
    }
    if (msg.kind === 'release') {
      await settle(id, '已转为手动管理');
      return true;
    }
    const job = await get(jobKey(rec.owner));
    if (!job || job.run !== rec.run) {
      await settle(id, '原列表已离开');
      return false;
    }
    if (job.scope.startsWith('account:')) {
      if (!msg.account) return msg.kind === 'claim' ? 'waiting' : 'paused';
      if ('account:' + await platform.fingerprint(msg.account) !== job.scope) {
        await settle(id, '详情页账号不一致，已转为手动管理');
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
      await settle(id, '原列表已离开');
      return false;
    }
    if (mode === 'paused' || msg.kind === 'check') return mode;
    if (msg.kind !== 'close') return false;
    const confirmed = await api.tabs.sendMessage(
      id,
      { kind: 'confirm-close', url: rec.url },
      { documentId: rec.document }
    );
    if (confirmed !== true || !safeTab(await api.tabs.get(id), rec)) {
      await settle(id, '关闭前未通过检查');
      return false;
    }
    await api.tabs.remove(id);
    await settle(id, '');
    return true;
  }

  return detailCommand;
}
