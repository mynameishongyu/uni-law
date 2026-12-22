import { Dexie, type DexieOptions, type Table } from 'dexie';
import type { HistoryRow, SavedProgress } from '@/types/storage';

export const historyLimit = 100;
type Database = Dexie & {
  progress: Table<{ scope: string; state: SavedProgress }, [string, string]>;
  history: Table<{ scope: string; row: HistoryRow }, number>;
};

export function createDatabase(options?: DexieOptions) {
  const db = new Dexie('uni-law', options) as Database;
  db.version(1).stores({
    progress: '[scope+state.run], [scope+state.route]',
    history: '++id, scope',
  });
  return db;
}
