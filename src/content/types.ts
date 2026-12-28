import type { List, Snapshot } from '@/content/pages/list';
import type { CheckpointResult } from '@/protocol';
import type { Retry } from '@/task/retry';
import type { TaskData } from '@/task/state';
import type { createRecovery } from './recovery';
import type { Runtime } from './runtime';

export type Task = TaskData & {
  url: string;
  account: string;
  registration: 'new' | 'unconfirmed' | 'active';
  epoch: number;
  timer: ReturnType<typeof setTimeout> | 0;
  busy: boolean;

  expanding?: string;
  expandAt?: number;
  trace?: { at: number; text: string }[];
  lastTick?: number;
  tickGap?: number;
  readQueries?: number;
  articleRetry?: Retry;
  failedInRow?: number;
  expirePending?: number;
  deferReads?: boolean;
  listChange?: { signature: string; since: number; stable: number };
  reloadRequested?: boolean;
  navigationRetries?: number;
  verification?: string;
  advanceRecovered?: boolean;
  uncertain?: string;
  saveMessage?: string;
  saveRetry?: Retry;
  connectionRetry?: Retry;
  savedStamp?: string;
  saving?: Promise<CheckpointResult> | null;
  driveAfterSave?: boolean;
};
export type Services = { runtime: Runtime; list: List; recovery: ReturnType<typeof createRecovery> };
export type PauseOptions = { kind?: Task['pauseKind']; historyReason?: string };
export type Hooks = {
  pause: (t: Task, reason: string, options?: PauseOptions) => void;
  stop: (reason: string) => void;
  finish: (t: Task) => void;
};
export type Render = { render: () => void; repaint: (s?: Snapshot) => void };
