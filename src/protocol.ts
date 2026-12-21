import type { CheckpointResult, Goal, HistoryRow, ProgressSnapshot, SavedProgress } from '@/types/storage';

export type Stats = { pending: number; confirmed: number; missed: number; records?: string[] };
type Status = Stats & { seen?: string[] };
export type Restored = { saved: SavedProgress; stats: Stats };
export type ConnectionResult = { temporary?: boolean; blocked?: string } & (
  | Restored
  | { saved?: never; stats?: never }
);
export type Range = NonNullable<Goal['range']>;
type ScoreQuery = { mode: Goal['kind']; range?: Range };
export type Score = { total: number; date: string; range: Range };
type PendingScore = { waiting: true; opening?: number; reloading?: boolean };
export type Failure = { error: string };
type Running = { run: string };
type SnapshotMessage = Running & { state: ProgressSnapshot };
export type HistoryData = { scope: string; rows: HistoryRow[] };
type Account = { account: string };
type Mode = 'running' | 'paused' | 'stopped';

// 每个键一次定义负载和回复。false 是后台拒绝，open 的 null 表示通信中断，结果未知。
export interface ToBackground {
  connect: [Account & { discarded?: boolean }, ConnectionResult];
  start: [SnapshotMessage, true | Failure];
  status: [Running & { known: number; uncertain?: string }, Status];
  checkpoint: [SnapshotMessage, CheckpointResult];
  open: [Running & { url: string; title: string; column?: string; page: string }, true | null];
  end: [Running & { reason: string; status?: string }, boolean];
  history: [undefined, HistoryData];
  'clear-history': [{ scope: string; confirmed: true }, boolean];
  claim: [Account, true | 'waiting'];
  check: [Account, Mode];
  release: [undefined, boolean];
  close: [Account, true | 'paused'];
  'points-ready': [undefined, boolean];
  'points-leave': [undefined, boolean];
  score: [
    Running & ScoreQuery & { tabId?: number; opening?: number; allowOpen: boolean; reloading?: boolean },
    (Score & { tabId: number }) | PendingScore | Failure,
  ];
}
export interface ToPage {
  authorize: [Running & { score: boolean }, Mode];
  'list-presence': [undefined, boolean];
  'confirm-close': [{ url: string }, boolean];
  'query-points': [ScoreQuery & { scope: string }, Score | PendingScore | Failure];
}
export type Command<K extends keyof ToBackground = keyof ToBackground> = {
  [P in K]: { kind: P; pageHash?: string } & (ToBackground[P][0] extends undefined
    ? unknown
    : ToBackground[P][0]);
}[K];
export type PageMessage = {
  [P in keyof ToPage]: { kind: P } & (ToPage[P][0] extends undefined ? unknown : ToPage[P][0]);
}[keyof ToPage];
export type Reply<K extends keyof ToBackground> = ToBackground[K][1] | false;
export type RequestBackground<Keys extends keyof ToBackground = keyof ToBackground> = <K extends Keys>(
  kind: K,
  ...args: ToBackground[K][0] extends undefined ? [] : [ToBackground[K][0]]
) => Promise<Reply<K>>;

export type HistoryRequest = RequestBackground<'history' | 'clear-history'>;
export type Sender = { tab: { id: number; windowId: number }; documentId: string; url: string };
export type ListMessage = Command<
  'start' | 'checkpoint' | 'open' | 'end' | 'connect' | 'status' | 'history' | 'clear-history'
>;

export function sendToPage<K extends keyof ToPage>(
  api: typeof chrome,
  tabId: number,
  msg: Extract<PageMessage, { kind: K }> & { kind: K },
  target: { documentId: string } | { frameId: 0 }
): Promise<ToPage[K][1]> {
  return api.tabs.sendMessage(tabId, msg, target);
}
