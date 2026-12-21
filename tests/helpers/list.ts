export function listSnapshot(list: unknown[]) {
  return {
    list, firstRow: undefined, bar: null, arrow: null, page: '1', column: 'A', columnLabel: 'A', selected: '',
    empty: !list.length, signature: 'articles', valid: true, readFlags: list.map(() => false), count: 0,
  };
}
