import { Dexie, type DexieOptions, type Table } from 'dexie';
import { array, safeParse } from 'valibot';
import { historySchema, readSaved } from '@/types/archive';
import type { HistoryRow, SavedProgress } from '@/types/storage';

export const historyLimit = 100;
type Database = Dexie & {
  progress: Table<{ scope: string; state: SavedProgress }, [string, string]>;
  history: Table<{ scope: string; row: HistoryRow }, number>;
  migrations: Table<string[], string>;
};

// 只由扩展的 Service Worker 打开。按任务更新，按账号和列表定位重启后的进度。
export function createDatabase(local: typeof chrome.storage.local, options?: DexieOptions) {
  const db = new Dexie('UniLaw', options) as Database;
  db.version(1).stores({
    progress: '[scope+state.run], [scope+state.route]',
    history: '++id, scope',
    migrations: '',
  });
  db.on('ready', vip => migrateLegacy(vip as Database, local), true);
  return db;
}

const legacySource = 'chrome.storage.local';

// 旧存储和 IndexedDB 不能共享事务。把待清理键和数据一同提交，重启只重试清理，
// 避免把用户已经清空的历史或停止的任务再导入一次。
async function migrateLegacy(db: Database, local: typeof chrome.storage.local) {
  let pending = await db.migrations.get(legacySource);
  if (!pending) {
    const records = await local.get(null);
    pending = await db.transaction('rw', db.progress, db.history, db.migrations, async () => {
      const keys: string[] = [];
      for (const [key, value] of Object.entries(records)) {
        const progress = /^progress:(account:[^:]+):(.+)$/.exec(key);
        const history = /^history:(account:[^:]+)$/.exec(key);
        if (progress) {
          // 旧版归档曾在删除前写入 null。
          if (value !== null) {
            const state = readSaved(value);
            if (!state || state.run !== progress[2] || !progress[1]) continue;
            await db.progress.add({ scope: progress[1], state });
          }
        } else if (history?.[1]) {
          const scope = history[1];
          const parsed = safeParse(array(historySchema), value);
          if (!parsed.success) continue;
          const rows = parsed.output.slice(0, historyLimit).reverse();
          await db.history.bulkAdd(rows.map(row => ({ scope, row })));
        } else continue;
        keys.push(key);
      }
      await db.migrations.add(keys, legacySource);
      return keys;
    });
  }
  if (!pending.length) return;
  try {
    await local.remove(pending);
    await db.migrations.put([], legacySource);
  } catch {
    console.warn('[UniLaw] 进度和历史已迁移，下次打开数据库时重试清理旧记录。');
  }
}
