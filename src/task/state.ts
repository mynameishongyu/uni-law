import type { Stats } from '@/protocol';
import type { Column, Goal, ProgressSnapshot } from '@/types/storage';
import type { RunningGoal } from './goals';

export type TaskOptions = { target: string; kind: Goal['kind']; multi: boolean; includeRead?: boolean };
export type Mode = 'idle' | 'running' | 'paused' | 'done';
export type TaskData = Omit<
  ProgressSnapshot,
  'goal' | 'visited' | 'restoring' | 'destination' | 'mode' | 'reason'
> & {
  run: string;
  mode: Exclude<Mode, 'idle'>;
  position: Position;
  visited: Set<string>;
  seen: Set<string>;
  stats: Stats;
  goal: RunningGoal | null;
  lastProgress: number;
  invalidAt: number;
  ready: number;
  waitRead: number;
  nextQuery: number;
  hint: string;
  reached?: boolean;
  pauseReason?: string;
};

export type Turn =
  | { kind: 'flip'; target: string; at: number; timedOut?: boolean }
  | { kind: 'query'; at: number; tries: number; last: number; timedOut?: boolean };
export type SwitchColumn = {
  kind: 'switch';
  target: Column;
  at: number;
  previous?: number;
  stable?: number;
  stamp?: string;
  loaded?: boolean;
  jumped?: boolean;
  timedOut?: boolean;
};
type Position =
  | { kind: 'ready' }
  | Turn
  | SwitchColumn
  | {
      kind: 'locate';
      target?: ProgressSnapshot['destination'];
      since: number;
      stable?: number;
      stamp?: string;
      jumped?: boolean;
    };

// 运行模式和页面位置独立。暂停不会丢弃尚未完成的翻页或切栏。
export function controlAction(mode: Mode, expected: Mode) {
  if (mode !== expected) return 'ignore';
  if (mode === 'running') return 'pause';
  if (mode === 'paused') return 'resume';
  return 'start';
}

export function resumePosition(
  position: Position,
  now: number,
  originalPage: boolean,
  originalColumn: boolean
): Position {
  switch (position.kind) {
    case 'ready':
      return position;
    case 'locate':
      return { kind: 'locate', target: position.target, since: now };
    case 'switch':
      if (position.timedOut && originalColumn && originalPage) return { kind: 'ready' };
      return { ...position, at: now, stable: 0, jumped: false, timedOut: false };
    case 'query':
    case 'flip':
      if (position.timedOut && originalPage) return { kind: 'ready' };
      return position.kind === 'query'
        ? { kind: 'query', at: now, tries: 0, last: 0 }
        : { kind: 'flip', at: now, target: position.target };
  }
}

export const maxPending = (hasGoal: boolean) => (hasGoal ? 1 : 2);

type Work = {
  cursor: number;
  size: number;
  includeRead: boolean;
  multi: boolean;
  lastProgress: number;
  stats: { pending: number };
  goal?: { check?: string; fresh?: boolean; checkedAt: number } | null;
};

export function nextWork(t: Work, read: readonly boolean[], hidden: boolean, now: number) {
  const { pending } = t.stats;
  const { goal } = t;
  if (pending && now - t.lastProgress >= 45000) return { kind: 'timeout' } as const;
  if (
    goal &&
    (goal.check === 'resume' || (!pending && (goal.check || (!goal.fresh && now - goal.checkedAt > 20000))))
  )
    return { kind: 'score' } as const;
  let cursor = t.cursor;
  if (!t.includeRead) while (cursor < t.size && read[cursor]) cursor++;
  if (cursor < t.size && pending < maxPending(!!goal)) return { kind: 'dispatch', cursor } as const;
  if (pending) return { kind: 'wait', cursor } as const;
  if (hidden && !goal && !t.multi) return { kind: 'foreground', cursor } as const;
  return { kind: 'advance', cursor } as const;
}
