import { Dexie, type DexieOptions, type Table } from 'dexie';
import type { HistoryRow, SavedProgress } from '@/types/storage';

export const historyLimit = 100;
type Database = Dexie & {
  progress: Table<{ scope: string; state: SavedProgress }, [string, string]>;
  history: Table<{ scope: string; row: HistoryRow }, number>;
};

// 只由扩展的 Service Worker 打开。按任务更新，按账号和列表定位重启后的进度。
export function createDatabase(options?: DexieOptions) {
  const db = new Dexie('UniLaw', options) as Database;
  db.version(1).stores({
    progress: '[scope+state.run], [scope+state.route]',
    history: '++id, scope',
  });
  return db;
}
