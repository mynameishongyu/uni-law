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
type Snapshot = v.InferOutput<typeof snapshot>;
const valid = (data: Snapshot) =>
  data.cursor <= data.size &&
  !(data.flippingTo && data.movingTo) &&
  (!data.goal ||
    (data.goal.base === null ? data.goal.total === null : data.goal.total !== null && !!data.goal.range));
export const checkpointSchema = v.pipe(snapshot, v.check(valid));
export const savedSchema = v.pipe(
  v.object({
    ...snapshot.entries,
    schema: v.literal(1),
    run: word,
    route: word,
    seen: v.array(word),
    confirmed: count,
    missed: count,
    updated: v.optional(count),
  }),
  v.check(s => valid(s)),
  v.check(s => s.confirmed + s.missed <= s.seen.length && new Set(s.seen).size === s.seen.length)
);
export const historySchema = v.object({
  at: count,
  page,
  column: v.string(),
  status: v.string(),
  reason: v.string(),
  confirmed: count,
  missed: count,
});
export type SavedProgress = v.InferOutput<typeof savedSchema>;
export type ProgressSnapshot = Snapshot;
export type Goal = v.InferOutput<typeof goal>;
export type Column = v.InferOutput<typeof column>;
export type HistoryRow = v.InferOutput<typeof historySchema>;

// 旧记录缺失的导航字段使用保守默认值，日期未知时恢复逻辑会要求人工确认。
export function readSaved(data: unknown) {
  if (!data || typeof data !== 'object') return null;
  const result = v.safeParse(savedSchema, {
    day: '',
    paged: false,
    selected: '',
    column: '',
    includeRead: true,
    multi: false,
    reason: '',
    restoring: false,
    goal: null,
    size: 'cursor' in data ? data.cursor : 0,
    ...data,
  });
  return result.success ? result.output : null;
}
