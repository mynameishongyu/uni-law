import * as v from 'valibot';
import { rangeSchema, scope, word } from './fields';

export const pageMessageSchema = v.variant('kind', [
  v.object({ kind: v.literal('authorize'), run: word, score: v.boolean() }),
  v.object({ kind: v.literal('wake'), run: word }),
  v.object({ kind: v.literal('list-presence') }),
  v.object({ kind: v.literal('points-presence'), register: v.boolean() }),
  v.object({ kind: v.literal('confirm-close'), url: v.pipe(v.string(), v.url()) }),
  v.object({ kind: v.literal('query-points'), scope, range: v.optional(rangeSchema) }),
]);

export type PageMessage = v.InferOutput<typeof pageMessageSchema>;
