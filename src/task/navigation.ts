import { maxRetries } from './retry';
import type { SwitchColumn, Turn } from './state';

type Page = { page: string; signature: string };
type TurnFacts = Page & { complete: boolean; paged: boolean };

export function samePage(current: Page, observed: Page) {
  return observed.page === current.page && observed.signature === current.signature;
}

export function turnAction(current: Page, turn: Turn, page: TurnFacts, now: number) {
  const elapsed = now - turn.at;
  const ready = page.complete && elapsed >= 1500;
  if (turn.kind === 'flip') {
    if (ready && page.page === turn.target && page.signature !== current.signature) return 'arrived';
    return elapsed >= 15000 ? 'timeout' : 'wait';
  }
  if (ready && samePage(current, page)) return 'refreshed';
  // 查询会回到首页。后台计时器首次唤醒很晚时，仍允许尝试一次定位。
  if (
    ready &&
    page.page === '1' &&
    current.page !== '1' &&
    page.paged &&
    now - turn.last >= 2500 &&
    (!turn.tries || elapsed < 20000)
  )
    return turn.tries >= maxRetries ? 'failed' : 'jump';
  return elapsed >= 20000 ? 'timeout' : 'wait';
}

type ColumnFacts = Page & {
  loaded: boolean;
  selected: string;
  column: string;
  url: string;
  breadcrumb: boolean;
  empty: boolean;
  firstRow?: number;
  paged: boolean;
};

export function columnAction(
  source: { selected: string; column: string; signature: string },
  move: SwitchColumn,
  page: ColumnFacts,
  now: number
) {
  const selected = page.selected === move.target.key;
  const arrived =
    page.loaded &&
    selected &&
    page.page === '1' &&
    (!source.column || page.column) &&
    page.breadcrumb &&
    (move.loaded || page.empty || page.signature !== source.signature || move.previous !== page.firstRow);
  const expired = now - move.at >= 22_000;
  if (!arrived && expired) return { kind: 'timeout' } as const;
  if (!page.loaded) return { kind: 'loading' } as const;
  if (!selected) {
    if (!page.selected) return { kind: 'expand' } as const;
    return { kind: page.selected === source.selected ? 'wait' : 'stop' } as const;
  }
  if (!page.breadcrumb) return { kind: 'wait' } as const;
  if (page.page !== '1' && !move.jumped && now - move.at > 1600 && page.paged)
    return { kind: 'jump' } as const;
  if (!arrived) return { kind: 'wait' } as const;
  const stamp = JSON.stringify([page.url, page.column, page.signature, page.empty]);
  if (!move.stable || move.stamp !== stamp) {
    // 后台计时器可能很晚才第一次执行。允许首次观察，后续变化不能无限延长等待。
    if (expired && move.stamp !== undefined) return { kind: 'timeout' } as const;
    return { kind: 'observe', stamp } as const;
  }
  return { kind: now - move.stable < 1000 ? 'settling' : 'arrived' } as const;
}

export function pageAction(
  page: { count: number; size: number; empty: boolean; paged: boolean; last: boolean; canFlip: boolean },
  multi: boolean
) {
  if (page.count !== page.size) return 'refresh';
  if (page.empty || !page.paged || page.last) return multi ? 'nextColumn' : 'finish';
  return page.canFlip ? 'flip' : 'unknown';
}
