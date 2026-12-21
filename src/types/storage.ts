// 键前缀决定存储值的类型。这里只声明后台读写的数据，不向运行时注入代码。
export interface StorageRecords {
  [key: `job:${string}`]: {
    scope: string
    route: string
    run: string
    goal: boolean
    windowId: number
    document: string
    confirmed: number
    missed: number
    records: string[]
  }
  [key: `child:${string}`]: {
    owner: number
    run: string
    windowId: number
    article: string
    page: string
    url: string
    title: string
    column: string
    document?: string
  }
  [key: `points:${string}`]: { id: number, document: string }
  [key: `client:${string}`]: { scope: string, document: string }
  [key: `progress:${string}`]: {
    schema: number
    run: string
    route: string
    signature: string
    seen: string[]
    visited: string[]
    confirmed: number
    missed: number
    goal: Goal | null
    mode: 'running' | 'paused'
    page: string
    reason: string
    column: string
    columnLabel?: string
    place?: { section: string, label: string, key: string }
    restoring: boolean
    updated?: number
    interruptedAt?: number
  } | null
  [key: `history:${string}`]: {
    at: number
    page: string
    column: string
    status: string
    reason: string
    confirmed: number
    missed: number
  }[]
}

export type Job = StorageRecords['job:'];
export type SavedProgress = NonNullable<StorageRecords['progress:']>;
export type HistoryRow = StorageRecords['history:'][number];

export type Goal = {
  kind: 'delta' | 'total' | 'range';
  target: number;
  date: string;
  base: number | null;
  total: number | null;
  range?: { start: string; end: string };
};
