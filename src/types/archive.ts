import * as v from 'valibot';

const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
const page = v.pipe(v.string(), v.regex(/^[1-9]\d*$/));
const word = v.pipe(v.string(), v.nonEmpty());
const column = v.object({ section: v.string(), label: v.string(), key: word });
const goal = v.object({
  kind: v.picklist(['delta', 'total', 'range']),
  target: v.pipe(count, v.minValue(1)),
  date: word,
  base: v.nullable(count),
  total: v.nullable(count),
  range: v.optional(v.object({ start: word, end: word })),
});

// 按白名单读取。账号、地址、标题和前端临时字段不能随对象展开进入数据库。
const snapshot = v.object({
  mode: v.picklist(['running', 'paused']),
  page,
  day: v.string(),
  signature: v.string(),
  size: count,
  cursor: count,
  paged: v.boolean(),
  selected: v.string(),
  column: v.string(),
  columnLabel: v.optional(v.string()),
  includeRead: v.boolean(),
  multi: v.boolean(),
  place: v.nullish(column),
  movingTo: v.nullish(column),
  flippingTo: v.optional(page),
  visited: v.array(word),
  reason: v.string(),
  restoring: v.boolean(),
  interruptedAt: v.optional(count),
  goal: v.nullable(goal),
});
export type ProgressSnapshot = v.InferOutput<typeof snapshot>;
const valid = (data: ProgressSnapshot) =>
  data.cursor <= data.size &&
  !(data.flippingTo && data.movingTo) &&
  (!data.goal ||
    (data.goal.base === null ? data.goal.total === null : data.goal.total !== null && !!data.goal.range));
export const checkpointSchema = v.pipe(snapshot, v.check(valid));
export const savedSchema = v.pipe(
  v.object({
    ...snapshot.entries,
    run: word,
    route: word,
    seen: v.array(word),
    confirmed: count,
    missed: count,
  }),
  v.check(s => valid(s)),
  v.check(s => s.confirmed + s.missed <= s.seen.length && new Set(s.seen).size === s.seen.length)
);
export type SavedProgress = v.InferOutput<typeof savedSchema>;
export type Goal = v.InferOutput<typeof goal>;
export type Column = v.InferOutput<typeof column>;
