import * as v from 'valibot';

const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const page = v.pipe(v.string(), v.regex(/^[1-9]\d*$/));
const word = v.pipe(v.string(), v.nonEmpty());
const outcomes = v.object({
  reads: count,
  likes: count,
  pendingReads: v.array(count),
});
export type Outcomes = v.InferOutput<typeof outcomes>;
export const endingSchema = v.object({
  reason: v.string(),
  status: v.optional(v.picklist(['已完成', '已达标', '未达标'])),
  finalTotal: v.optional(count),
  readFlags: v.optional(v.array(v.boolean())),
});
export type Ending = v.InferOutput<typeof endingSchema>;
const column = v.object({ section: v.string(), label: v.string(), key: word });
const goal = v.object({
  kind: v.picklist(['delta', 'total']),
  target: v.nullable(v.pipe(count, v.minValue(1))),
  unavailable: v.optional(v.boolean()),
  date: word,
  base: v.nullable(count),
  total: v.nullable(count),
  range: v.optional(v.object({ start: word, end: word })),
});

const snapshot = v.object({
  mode: v.picklist(['running', 'paused']),
  page,
  day: v.string(),
  signature: v.string(),
  size: count,
  cursor: count,
  pageChecks: v.optional(v.object({ confirmedBefore: count, seenBefore: count, total: count })),
  paged: v.boolean(),
  selected: v.string(),
  column: v.string(),
  columnLabel: v.optional(v.string()),
  includeRead: v.boolean(),
  multi: v.boolean(),
  place: v.nullish(column),
  destination: v.optional(v.union([page, column])),
  visited: v.array(word),
  reason: v.string(),
  restoring: v.boolean(),
  pauseKind: v.optional(v.picklist(['manual', 'auto'])),
  elapsedMs: v.optional(count, 0),
  runningSince: v.optional(count),
  interruptedAt: v.optional(count),
  goal: v.nullable(goal),
});
export type ProgressSnapshot = v.InferOutput<typeof snapshot>;
const valid = (data: ProgressSnapshot) =>
  data.cursor <= data.size &&
  (!data.pageChecks ||
    (data.pageChecks.total <= data.size && data.pageChecks.confirmedBefore <= data.pageChecks.seenBefore)) &&
  (!data.goal ||
    (data.goal.base === null ? data.goal.total === null : data.goal.total !== null && !!data.goal.range));
export const checkpointSchema = v.pipe(snapshot, v.check(valid));
const savedGoalKind = v.picklist([...goal.entries.kind.options, 'range']);
export const archiveVersion = 2;
export const savedSchema = v.pipe(
  v.object({
    ...snapshot.entries,
    version: v.optional(v.literal(archiveVersion)),
    goal: v.nullable(v.object({ ...goal.entries, kind: savedGoalKind })),
    run: word,
    route: word,
    seen: v.array(word),
    confirmed: count,
    missed: count,
    outcomes: v.optional(outcomes),
    ending: v.optional(endingSchema),
  }),
  v.transform(({ version, goal, ...s }) => {
    // v1.0.2 的 total 仅限当日。已有成果统计的过渡版已合并为区间总分。
    const current: Goal | null = goal && {
      ...goal,
      kind: goal.kind === 'range' ? 'total' : goal.kind,
    };
    if (!version && !s.outcomes && goal?.kind === 'total' && current?.base === null && !current.range)
      current.range = { start: goal.date, end: goal.date };
    return { ...s, version: archiveVersion, goal: current };
  }),
  v.check(s => valid(s)),
  v.check(
    ({ pageChecks, confirmed, seen }) =>
      !pageChecks || (pageChecks.confirmedBefore <= confirmed && pageChecks.seenBefore <= seen.length)
  ),
  v.check(
    ({ outcomes: result, confirmed, size }) =>
      !result ||
      (result.likes <= confirmed &&
        result.reads + result.pendingReads.length <= confirmed &&
        result.pendingReads.every(index => index < size) &&
        new Set(result.pendingReads).size === result.pendingReads.length)
  ),
  v.check(s => s.confirmed + s.missed <= s.seen.length && new Set(s.seen).size === s.seen.length)
);
export type SavedProgress = v.InferOutput<typeof savedSchema>;
export type Goal = v.InferOutput<typeof goal>;
export type Column = v.InferOutput<typeof column>;
