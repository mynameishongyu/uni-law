import * as v from 'valibot';

export const count = v.pipe(v.number(), v.safeInteger(), v.minValue(0));
export const word = v.pipe(v.string(), v.nonEmpty());
export const rangeSchema = v.object({ start: word, end: word });
export const scope = v.pipe(v.string(), v.regex(/^(?:account:[a-f0-9]{64}|tab:\d+)$/));
