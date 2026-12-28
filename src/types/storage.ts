import type { Ending, Outcomes, SavedProgress } from './archive';

export type { Column, Goal, ProgressSnapshot, SavedProgress } from './archive';
export const historyLimit = 100;

export type ArticleLink = { title: string; url: string };
// 只在当前浏览器会话中核对手动重开的未读文章。历史和诊断都不保存文章链接。
type Unconfirmed = ArticleLink & {
  check?: Pick<SavedProgress, 'page' | 'selected' | 'signature' | 'route'> & {
    index: number;
    reopened?: boolean;
  };
};
export type OutcomeCounts = Pick<Outcomes, 'reads' | 'likes'>;

export type HistoryRow = {
  run?: string;
  events?: { at: number; page: string; status: string; reason: string }[];
  at: number;
  page: string;
  column: string;
  status: string;
  pauseKind?: SavedProgress['pauseKind'];
  reason: string;
  diagnostic?: string;
  confirmed: number;
  missed: number;
  unverifiedReads?: number;
  skippedColumns?: number;
  outcomes?: OutcomeCounts & { points: number | null };
};

export interface StorageRecords {
  [key: `job:${string}`]: {
    scope: string;
    route: string;
    run: string;
    scoring: 'off' | 'track' | 'target';
    windowId: number;
    document: string;
    navigating?: boolean;
    reloading?: boolean;
    ending?: Ending;
    confirmed: number;
    missed: number;
    outcomes?: Outcomes;
    records: Unconfirmed[];
  };
  [key: `child:${string}`]: ArticleLink & {
    owner: number;
    run: string;
    windowId: number;
    article: string;
    unreadIndex?: number;
    document?: string;
  };
  [key: `points:${string}`]: { id: number; document: string; replaced?: number };
  [key: `client:${string}`]: { scope: string; document: string };
  [key: `progress:${string}`]: SavedProgress | null;
  [key: `history:${string}`]: HistoryRow[];
}
export type Job = StorageRecords['job:'];
export type Child = StorageRecords['child:'];
