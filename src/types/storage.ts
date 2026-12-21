import type { HistoryRow, SavedProgress } from './archive';

export type { Column, Goal, HistoryRow, ProgressSnapshot, SavedProgress } from './archive';
// 键前缀决定存储值的类型。这里只声明后台读写的数据，不向运行时注入代码。
export interface StorageRecords {
  [key: `job:${string}`]: {
    scope: string;
    route: string;
    run: string;
    goal: boolean;
    windowId: number;
    document: string;
    navigating?: boolean;
    confirmed: number;
    missed: number;
    records: string[];
  };
  [key: `child:${string}`]: {
    owner: number;
    run: string;
    windowId: number;
    article: string;
    page: string;
    url: string;
    title: string;
    column: string;
    document?: string;
  };
  [key: `points:${string}`]: { id: number; document: string };
  [key: `client:${string}`]: { scope: string; document: string };
  [key: `progress:${string}`]: SavedProgress | null;
  [key: `history:${string}`]: HistoryRow[];
}
export type Job = StorageRecords['job:'];
export type Child = StorageRecords['child:'];
export type CheckpointResult = boolean | { blocked: string } | { historyFailed: true };
