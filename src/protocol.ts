import pTimeout from 'p-timeout';
import type { BackgroundMessage } from '@/types/commands';
import type { PageMessage } from '@/types/page-messages';
import type { ArticleLink, Goal, HistoryRow, SavedProgress } from '@/types/storage';

export type Stats = Pick<SavedProgress, 'confirmed' | 'missed' | 'outcomes'> & {
  pending: number;
  records?: ArticleLink[];
};
type Status = Stats & { seen?: string[] };
export type CheckpointResult =
  | boolean
  | { blocked: string }
  | { historyFailed: true; stats?: Stats }
  | { historyFailed?: never; stats: Stats };
export type Restored = { saved: SavedProgress; stats: Stats };
export type ConnectionResult = { temporary?: boolean; blocked?: string } & (
  | Restored
  | { saved?: never; stats?: never }
);
export type Range = NonNullable<Goal['range']>;
export type Score = { total: number; date: string; range: Range };
type PendingScore = { waiting: true; opening?: number; reloading?: boolean; reason?: string };
export type Failure = { error: string; retry?: 'reopen' | 'query' };
export type HistoryData = { scope: string; rows: HistoryRow[] };
type Mode = 'running' | 'paused' | 'stopped';

type Payload<M> = keyof Omit<M, 'kind' | 'pageHash'> extends never ? undefined : Omit<M, 'kind' | 'pageHash'>;
type Protocol<M extends { kind: string }, Replies extends Record<M['kind'], unknown>> = {
  [K in M['kind']]: [Payload<Extract<M, { kind: K }>>, Replies[K]];
};

export type ToBackground = Protocol<
  BackgroundMessage,
  {
    'list-entry': string;
    connect: ConnectionResult;
    start: true | Failure;
    status: Status;
    checkpoint: CheckpointResult;
    open: true | null;
    'prepare-end': boolean;
    end: boolean;
    history: HistoryData;
    'clear-history': boolean;
    claim: true | 'waiting';
    'manual-detail': boolean;
    check: Mode;
    release: boolean;
    close: true | 'paused';
    'points-ready': boolean;
    'points-leave': boolean;
    score: (Score & { tabId: number }) | PendingScore | Failure;
  }
>;
export type ToPage = Protocol<
  PageMessage,
  {
    authorize: Mode;
    wake: boolean;
    'list-presence': boolean;
    'points-presence': boolean | null;
    'confirm-close': boolean;
    'query-points': Score | PendingScore | Failure;
  }
>;
export type Command<K extends keyof ToBackground = keyof ToBackground> = Extract<
  BackgroundMessage,
  { kind: K }
>;
export type Reply<K extends keyof ToBackground> = ToBackground[K][1] | false;
export type RequestBackground<Keys extends keyof ToBackground = keyof ToBackground> = <K extends Keys>(
  kind: K,
  ...args: ToBackground[K][0] extends undefined ? [] : [ToBackground[K][0]]
) => Promise<Reply<K>>;

export type HistoryRequest = RequestBackground<'history' | 'clear-history'>;
export type Sender = {
  tab: { id: number; windowId: number; openerTabId?: number };
  documentId: string;
  url: string;
};
export type ListMessage = Command<
  'start' | 'checkpoint' | 'open' | 'prepare-end' | 'end' | 'connect' | 'status' | 'history' | 'clear-history'
>;

export function sendToPage<K extends keyof ToPage>(
  api: typeof chrome,
  tabId: number,
  msg: Extract<PageMessage, { kind: K }> & { kind: K },
  target: { documentId: string } | { frameId: 0 }
): Promise<ToPage[K][1]> {
  // 积分页需要最多 12 秒验证结果，外层请求还要留出授权与回传时间。
  return pTimeout(api.tabs.sendMessage(tabId, msg, target), {
    milliseconds: msg.kind === 'query-points' ? 13_000 : 2_500,
  });
}
