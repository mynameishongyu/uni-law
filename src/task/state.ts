import type { Stats } from '@/protocol';
import type { Column, Goal, ProgressSnapshot } from '@/types/storage';
import type { RunningGoal } from './goals';

export type TaskOptions = { target: string; kind: Goal['kind']; multi: boolean; includeRead?: boolean };
export type Mode = 'idle' | 'running' | 'paused' | 'done';
export type TaskClock = Pick<ProgressSnapshot, 'elapsedMs' | 'runningSince'>;

export function elapsedTime({ elapsedMs, runningSince }: TaskClock, now: number) {
  return elapsedMs + (runningSince === undefined ? 0 : Math.max(0, now - runningSince));
}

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
  | { kind: 'query'; at: number; tries: number; last: number; timedOut?: boolean; retry?: boolean };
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
      selectedOnce?: boolean;
      retry?: boolean;
    };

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
      return { kind: 'locate', target: position.target, since: now, retry: !position.target };
    case 'switch':
      if (position.timedOut && originalColumn && originalPage) return { kind: 'ready' };
      return { ...position, at: now, stable: 0, stamp: undefined, jumped: false, timedOut: false };
    case 'query':
      if (position.timedOut || position.retry)
        return { kind: 'query', at: now, tries: 0, last: 0, retry: true };
      return { kind: 'query', at: now, tries: 0, last: 0 };
    case 'flip':
      if (position.timedOut && originalPage) return { kind: 'ready' };
      return { kind: 'flip', at: now, target: position.target };
  }
}

export const detailTimeoutMs = 45000;
export const maxPending = (hasGoal: boolean) => (hasGoal ? 1 : 4);

type Work = {
  cursor: number;
  size: number;
  includeRead: boolean;
  lastProgress: number;
  stats: { pending: number };
  goal?: Pick<RunningGoal, 'target' | 'base' | 'check' | 'fresh' | 'checkedAt' | 'unavailable'> | null;
};

export function remainingArticles(
  { includeRead, size, cursor }: Pick<Work, 'includeRead' | 'size' | 'cursor'>,
  read: readonly boolean[]
) {
  return includeRead ? Math.max(0, size - cursor) : read.slice(cursor, size).filter(flag => !flag).length;
}

function needsScore(goal: Work['goal'], pending: number, now: number) {
  if (!goal || (goal.unavailable && (goal.base === null || !goal.check))) return false;
  if (goal.check === 'resume') return true;
  if (pending) return goal.target === null && goal.check === 'article';
  return Boolean(goal.check) || (!goal.fresh && now - goal.checkedAt > 20000);
}

export function nextWork(t: Work, read: readonly boolean[], now: number) {
  const { pending } = t.stats;
  const { goal } = t;
  const targeted = goal?.target != null;
  if (pending && now - t.lastProgress >= detailTimeoutMs) return { kind: 'timeout' } as const;
  if (needsScore(goal, pending, now)) return { kind: 'score' } as const;
  let cursor = t.cursor;
  if (!t.includeRead) while (cursor < t.size && read[cursor]) cursor++;
  if (cursor < t.size && pending < maxPending(targeted)) return { kind: 'dispatch', cursor } as const;
  if (pending) return { kind: 'wait', cursor } as const;
  return { kind: 'advance', cursor } as const;
}
