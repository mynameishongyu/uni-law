import { Dexie, type DexieOptions, type Table } from 'dexie';
import type { HistoryRow, SavedProgress } from '@/types/storage';

type Database = Dexie & {
  progress: Table<{ scope: string; state: SavedProgress }, [string, string]>;
  history: Table<{ id?: number; scope: string; row: HistoryRow }, number>;
};

export function createDatabase(options?: DexieOptions) {
  const db = new Dexie('uni-law', options) as Database;
  db.version(1).stores({
    progress: '[scope+state.run], [scope+state.route]',
    history: '++id, scope',
  });
  // 旧历史没有 run，不参与复合索引，保留原有顺序。
  db.version(2).stores({ history: '++id, scope, &[scope+row.run]' });
  return db;
}
