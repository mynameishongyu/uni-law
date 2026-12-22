import { TimeoutError } from 'p-timeout';
import type { Session } from '@/background/session';
import type { Storage } from '@/background/storage';
import { platform } from '@/platform';
import { type Command, type Sender, sendToPage } from '@/protocol';

export function createScoreTabs(api: typeof chrome, storage: Storage, session: Session) {
  const { inApp, isList, POINTS } = platform;
  const { store, get, put, entries, jobKey, pointsKey } = storage;
  const { gate } = session;

  async function scoreSource(msg: Command<'points-ready' | 'points-leave'>, sender: Sender) {
    const url = new URL(sender.url),
      key = pointsKey(sender.tab.id);
    if (msg.kind === 'points-leave') {
      if ((await get(key))?.document === sender.documentId) await store.remove(key);
      return true;
    }
    if (!inApp(url) || url.hash.split('?')[0] !== POINTS) return false;
    await put(key, { id: sender.tab.id, document: sender.documentId });
    return true;
  }

  async function verifySource(id: number) {
    const key = pointsKey(id);
    const source = await get(key);
    if (!source) return;
    try {
      const present = await sendToPage(
        api,
        id,
        { kind: 'points-presence', register: false },
        { documentId: source.document }
      );
      if (present !== false) return;
    } catch (error) {
      if (!/Receiving end does not exist/i.test(String(error))) return;
    }
    await store.remove(key);
  }

  async function reconnect(id: number, windowId: number) {
    const tab = await api.tabs.get(id).catch(() => undefined);
    if (!tab) return { error: '未找到原积分页，请打开“我的积分”后继续。' };
    if (tab.windowId !== windowId) return { error: '请将“我的积分”移回当前窗口后继续。' };
    if (tab.status === 'complete' && !tab.discarded) {
      const connected = await sendToPage(
        api,
        id,
        { kind: 'points-presence', register: true },
        { frameId: 0 }
      ).catch(() => false);
      if (!connected)
        return { waiting: true, opening: id, reason: '积分页未连接，请确认登录并刷新“我的积分”后继续。' };
    }
    return { waiting: true, opening: id };
  }

  async function pointsTabs(windowId: number) {
    const sources = [];
    for (const [, record] of await entries('points:')) {
      try {
        const tab = await api.tabs.get(record.id);
        if (tab?.windowId === windowId) sources.push({ ...record, discarded: tab.discarded });
      } catch {}
    }
    return sources;
  }

  async function readScore(msg: Command<'score'>, sender: Sender) {
    const { id, windowId } = sender.tab;
    const job = await get(jobKey(id));
    if (
      !isList(new URL(sender.url)) ||
      (job?.scoring !== 'target' && job?.scoring !== 'track') ||
      job.ending ||
      job.route !== (await platform.fingerprint(sender.url)) ||
      job.run !== msg.run ||
      job.document !== sender.documentId ||
      (await gate(id, job, true)) !== 'running'
    )
      return false;
    if (job.scoring === 'track') {
      const busy = (await entries('job:')).some(
        ([, other]) => other.windowId === windowId && other.scoring === 'target'
      );
      if (busy) return { error: '此窗口已有分数任务。' };
    }
    const sources = await pointsTabs(windowId);
    const source = sources[0];
    if (!source) {
      const known = msg.opening ?? msg.tabId;
      if (known !== undefined) return reconnect(known, windowId);
      if (msg.allowOpen) {
        const points = new URL('.', sender.url);
        points.hash = POINTS;
        if ((await gate(id, job, true)) !== 'running') return false;
        const tab = await api.tabs.create({ windowId, active: false, url: points.href });
        return { waiting: true, opening: tab.id };
      }
      return { error: '同一窗口未找到积分页，请打开“我的积分”后继续。' };
    }
    if (sources.length > 1) return { error: '同一窗口有多个积分页，请只保留本次使用的一个，再继续。' };

    if (msg.opening && msg.opening !== source.id) return { error: '积分页已变化，请核对后继续。' };
    if (msg.tabId && msg.tabId !== source.id) return { error: '积分页已更换，请核对账号和日期，再继续。' };
    if (source.discarded) {
      if (!msg.reloading) await api.tabs.reload(source.id);
      return { waiting: true, opening: source.id, reloading: true };
    }
    try {
      const result = await sendToPage(
        api,
        source.id,
        { kind: 'query-points', range: msg.range, scope: job.scope },
        { documentId: source.document }
      );
      if ('waiting' in result) return { waiting: true, opening: source.id, reason: result.reason };
      if ('error' in result) return { error: result.error };
      if (result) return { date: result.date, total: result.total, range: result.range, tabId: source.id };
    } catch (error) {
      if (error instanceof TimeoutError) return { error: '积分页响应超时，请检查查询结果后继续。' };
    }
    return reconnect(source.id, windowId);
  }

  return { scoreSource, readScore, verifySource };
}
