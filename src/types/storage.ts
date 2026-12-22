import type { Ending, Outcomes, SavedProgress } from './archive';

export type { Column, Goal, ProgressSnapshot, SavedProgress } from './archive';
export const historyLimit = 100;

export type ArticleLink = { title: string; url: string };
export type OutcomeCounts = Pick<Outcomes, 'reads' | 'likes'>;

export type HistoryRow = {
  at: number;
  page: string;
  column: string;
  status: string;
  pauseKind?: SavedProgress['pauseKind'];
  reason: string;
  confirmed: number;
  missed: number;
  unverifiedReads?: number;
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
    ending?: Ending;
    confirmed: number;
    missed: number;
    outcomes?: Outcomes;
    records: ArticleLink[];
  };
  [key: `child:${string}`]: ArticleLink & {
    owner: number;
    run: string;
    windowId: number;
    article: string;
    unreadIndex?: number;
    document?: string;
  };
  [key: `points:${string}`]: { id: number; document: string };
  [key: `client:${string}`]: { scope: string; document: string };
  [key: `progress:${string}`]: SavedProgress | null;
  [key: `history:${string}`]: HistoryRow[];
}
export type Job = StorageRecords['job:'];
export type Child = StorageRecords['child:'];
