import { platform } from '@/platform';
import { sendToPage } from '@/protocol';
import type { Job } from '@/types/storage';
import type { Session } from './session';
import type { Storage } from './storage';

const alarmName = 'uni-law-watch';

// 只检查正在运行的列表，不另开窗口，不重载用户已经切走的页面。
export function installWatchdog(api: typeof chrome, storage: Storage, session: Session) {
  async function arm() {
    if (!(await api.alarms.get(alarmName))) await api.alarms.create(alarmName, { periodInMinutes: 1 });
  }

  async function check(id: number, job: Job) {
    const state = await storage.active(job);
    if (state?.mode !== 'running' || state.ending || job.ending) return false;
    const tab = await api.tabs.get(id).catch(() => undefined);
    if (!tab || tab.windowId !== job.windowId || job.navigating || tab.status === 'loading' || tab.pendingUrl)
      return true;
    if (tab.url && (await platform.fingerprint(tab.url)) !== job.route) return true;
    if (tab.discarded) {
      if (!state.interruptedAt || job.reloading) return true;
      await api.tabs.reload(id);
      await storage.put(storage.jobKey(id), { ...job, reloading: true });
    } else {
      // 不等内容脚本完成任务，避免阻塞同一队列里的暂停/停止消息。
      void sendToPage(api, id, { kind: 'wake', run: job.run }, { documentId: job.document }).catch(
        () => false
      );
    }
    return true;
  }

  api.alarms.onAlarm.addListener(alarm => {
    if (alarm.name !== alarmName) return;
    return session.ordered(async () => {
      let running = false;
      for (const [key, job] of await storage.entries('job:')) {
        const active = await check(Number(key.slice('job:'.length)), job).catch(() => true);
        running ||= active;
      }
      if (!running) await api.alarms.clear(alarmName);
    });
  });
  // 后台进程重启时闹钟可能不存在。没有任务的窗口无需周期性唤醒。
  const ensure = () => void arm().catch(() => console.warn('[uni-law] 无法登记定时检查'));
  void storage
    .keys('job:')
    .then(keys => {
      if (keys.length) ensure();
    })
    .catch(() => {});
  return ensure;
}
