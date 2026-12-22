import type { Runtime } from '@/content/runtime';
export function createList(runtime: Runtime) {
  const { text, visible, compact, shown, spinning, disabled, signal } = runtime;
  const header = '.publicity-more-right-cart-list-header';

  const read = (h: HTMLElement) =>
    /(^|\s)已读$/.test(text(h)) || [...h.children].some(c => text(c) === '已读' && visible(c));
  const name = (h: HTMLElement) =>
    text(h)
      .replace(/\s*已读\s*$/, '')
      .trim();

  const card = '.publicity-more-left-cart';
  const group = `${card}-column`;
  const item = `${group}-list-item`;
  const title = `${group}-title`;
  const key = (section: string, name: string) => JSON.stringify([section, name]);
  function selectedColumn() {
    const choices = shown(`${card} ${item}.choosed`);
    const choice = choices[0];
    if (!choice || choices.length !== 1) return null;
    const label = text(choice);
    const section = text(choice.closest(group)?.querySelector(title));
    return { key: key(section, label), label };
  }
  function menu() {
    const roots = shown(card);
    const root = roots[0];
    if (!root || roots.length !== 1) return { error: '未识别到唯一的左侧栏目区，请检查列表。' };
    const groups = [],
      entries = [],
      keys = new Set();
    for (const el of root.querySelectorAll<HTMLElement>(group)) {
      if (!visible(el)) continue;
      const section = text(el.querySelector(title));
      const expand = [...el.querySelectorAll<HTMLElement>(`${group}-more button`)].find(
        b => visible(b) && !disabled(b) && compact(b) === '展开'
      );
      groups.push({ section, expand });
      for (const link of el.querySelectorAll<HTMLElement>(item)) {
        const label = text(link);
        if (!section || !label || !visible(link) || disabled(link)) continue;
        const id = key(section, label);
        if (keys.has(id)) return { error: `「${section}」下有重名栏目，请核对后继续。` };
        keys.add(id);
        entries.push({ key: id, section, label, el: link, expand });
      }
    }
    const current = selectedColumn()?.key;
    const index = entries.findIndex(e => e.key === current);
    const crumbs = shown('.ant-breadcrumb-link').map(text);
    const hidden = groups.find(g => g.expand && crumbs.includes(g.section));
    return { groups, current: entries[index], next: entries[index + 1], hidden };
  }
  function inMenu(el: Element) {
    return el?.closest?.(`${card} ${item}`);
  }
  function empty() {
    return shown(
      '.publicity-more-right-cart .ant-empty, .publicity-more-page-content .ant-empty-description, ' +
        '.publicity-more-right-cart [class*="empty"]'
    ).some(e => /暂无数据|暂无内容|暂无文章|暂无相关数据|没有数据|No data/i.test(text(e)));
  }

  const rows = new WeakMap<HTMLElement, number>();
  let sequence = 0;
  function snapshot() {
    const list = shown(header),
      bars = shown('.ant-pagination');
    if (list[0] && !rows.has(list[0])) rows.set(list[0], ++sequence);
    const bar = bars.length === 1 ? (bars[0] ?? null) : null;
    const page = bars.length ? text(bar?.querySelector('.ant-pagination-item-active')) : '1';
    const arrow = bar?.querySelector<HTMLElement>('.ant-pagination-next');
    const column = shown('.ant-breadcrumb').map(text).join('|');
    const titles = list.map(name);
    const signature = JSON.stringify(
      list.map((h, i) => [titles[i], h.querySelector<HTMLAnchorElement>('a[href]')?.href || ''])
    );
    const readFlags = list.map(read);
    const selection = selectedColumn();
    const noArticles = list.length === 0 && empty();
    const valid =
      /^[1-9]\d*$/.test(page) && (list.length > 0 || noArticles) && titles.every(Boolean) && !spinning();
    return {
      list,
      firstRow: list[0] && rows.get(list[0]),
      bar,
      page,
      arrow,
      column,
      selected: selection?.key || '',
      columnLabel: selection?.label || '',
      empty: noArticles,
      signature,
      valid,
      readFlags,
      count: readFlags.filter(Boolean).length,
    };
  }
  function gotoPage(bar: HTMLElement | null, page: string) {
    if (!bar) return false;
    const item = [...bar.querySelectorAll<HTMLElement>('.ant-pagination-item')].find(
      e => text(e) === page && visible(e)
    );
    if (item && !disabled(item)) {
      item.click();
      return true;
    }
    const input = bar.querySelector<HTMLInputElement>('.ant-pagination-options-quick-jumper input');
    if (!visible(input) || disabled(input)) {
      const active = Number(text(bar.querySelector('.ant-pagination-item-active')));
      const next = bar.querySelector<HTMLElement>('.ant-pagination-next');
      if (
        active + 1 !== Number(page) ||
        !visible(next) ||
        next.getAttribute('aria-disabled') !== 'false' ||
        disabled(next)
      )
        return false;
      next.click();
      return true;
    }
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    if (!setter) return false;
    setter.call(input, page);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    for (const type of ['keydown', 'keyup'])
      input.dispatchEvent(
        new KeyboardEvent(type, { key: 'Enter', code: 'Enter', keyCode: 13, bubbles: true })
      );
    return true;
  }

  function queryButton() {
    return shown('button#btn1').find(b => compact(b) === '查询' && !disabled(b));
  }

  function matchesBreadcrumb(section: string, label: string) {
    const crumbs = shown('.ant-breadcrumb-link').map(text);
    return !crumbs.length || (crumbs.includes(section) && crumbs.includes(label));
  }

  function getTarget(h: HTMLElement) {
    if (signal?.aborted) return Promise.resolve(null);
    const attr = 'data-uni-law-destination';
    return new Promise<string | null>(resolve => {
      const done = () => finish(false);
      const cancel = () => finish(true);
      const timeout = setTimeout(cancel, 1400);
      function finish(cancelled: boolean) {
        clearTimeout(timeout);
        signal?.removeEventListener('abort', cancel);
        h.removeEventListener('uni-law:resolved', done);
        if (cancelled) h.dispatchEvent(new Event('uni-law:cancel'));
        const url = cancelled ? null : h.getAttribute(attr);
        h.removeAttribute(attr);
        resolve(url);
      }
      h.removeAttribute(attr);
      signal?.addEventListener('abort', cancel, { once: true });
      h.addEventListener('uni-law:resolved', done);
      h.dispatchEvent(new Event('uni-law:resolve', { bubbles: true }));
    });
  }

  return { name, snapshot, menu, inMenu, gotoPage, getTarget, queryButton, matchesBreadcrumb };
}

export type List = ReturnType<typeof createList>;
export type Snapshot = ReturnType<List['snapshot']>;
