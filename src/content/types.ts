import type { List, Snapshot } from '@/content/pages/list';
import type { TaskData } from '@/task/state';
import type { CheckpointResult } from '@/types/storage';
import type { createRecovery } from './recovery';
import type { Runtime } from './runtime';

export type Task = TaskData & {
  url: string;
  account: string;
  registered: boolean;
  epoch: number;
  timer: ReturnType<typeof setTimeout> | 0;
  busy: boolean;

  expanding?: string;
  expandAt?: number;
  advanceRecovered?: boolean;
  uncertain?: string;
  saveMessage?: string;
  retrySaveAt?: number;
  savedStamp?: string;
  saving?: Promise<CheckpointResult> | null;
  driveAfterSave?: boolean;
};
export type Services = { runtime: Runtime; list: List; recovery: ReturnType<typeof createRecovery> };
export type Hooks = {
  pause: (t: Task, reason: string, pauseReason?: string) => void;
  stop: (reason: string) => void;
  finish: (t: Task) => void;
};
export type Render = { render: () => void; repaint: (s?: Snapshot) => void };
