import type { Snapshot } from '@/content/pages/list';
export function listSnapshot(list: unknown[]): Snapshot {
  return {
    list: list as HTMLElement[],
    firstRow: undefined,
    bar: null,
    arrow: undefined,
    page: '1',
    column: 'A',
    columnLabel: 'A',
    selected: '',
    empty: !list.length,
    signature: 'articles',
    valid: true,
    readFlags: list.map(() => false),
    count: 0,
  };
}
