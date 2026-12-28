import * as v from 'valibot';
import { checkpointSchema, endingSchema } from './archive';
import { count, rangeSchema, scope, word } from './fields';

const pageHash = v.optional(v.pipe(v.string(), v.regex(/^(?:#|$)/)));
const account = v.string();
const run = word;
const range = v.optional(rangeSchema);
const { readFlags } = endingSchema.entries;

function command<K extends string, T extends v.ObjectEntries>(kind: K, fields: T) {
  return v.object({ kind: v.literal(kind), pageHash, ...fields });
}

export const commandSchema = v.variant('kind', [
  command('list-entry', { account }),
  command('connect', { account, discarded: v.optional(v.boolean()), fromGuide: v.optional(v.boolean()) }),
  command('start', { run, state: checkpointSchema }),
  command('status', {
    run,
    known: v.optional(count),
    uncertain: v.optional(v.string()),
    expire: v.optional(count),
    readFlags,
  }),
  command('checkpoint', { run, state: checkpointSchema, readFlags }),
  command('open', {
    run,
    url: v.pipe(v.string(), v.url()),
    title: v.pipe(v.string(), v.trim(), v.nonEmpty()),
    unreadIndex: v.optional(count),
  }),
  command('prepare-end', { run, ...endingSchema.entries }),
  command('end', { run, ...endingSchema.entries }),
  command('history', {}),
  command('clear-history', { scope, confirmed: v.literal(true) }),
  command('claim', { account }),
  command('manual-detail', { account }),
  command('check', { account }),
  command('release', {}),
  command('close', { account, liked: v.optional(v.boolean(), false) }),
  command('points-ready', {}),
  command('points-leave', {}),
  command('score', {
    run,
    range,
    tabId: v.optional(count),
    opening: v.optional(count),
    allowOpen: v.optional(v.boolean(), false),
    reloading: v.optional(v.boolean()),
  }),
]);

export type BackgroundMessage = v.InferOutput<typeof commandSchema>;
