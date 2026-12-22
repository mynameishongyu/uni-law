import type { Runtime } from '@/content/runtime';
import { platform } from '@/platform';
import type { ToPage } from '@/protocol';
import { goals } from '@/task/goals';

type Query = ToPage['query-points'][0];
type Result = ToPage['query-points'][1];

export function createPoints(runtime: Runtime) {
  const { POINTS } = platform;
  const { compact, disabled, shown, text, typing } = runtime;
  const { today, equalRange } = goals;

  const dayOf = (date: string) =>
    date
      ?.match(/\d+/g)
      ?.map(n => n.padStart(2, '0'))
      .join('-') ?? '';
  const scoreArea = '.work-points-content';
  const loading = () => shown(`${scoreArea} :is(.ant-spin-spinning, .ant-spin-blur)`).length > 0;
  const summary = `${scoreArea} .warning-box .warning`;
  function rangeNow() {
    const boxes = shown(summary);
    if (boxes.length !== 1) return null;
    const m = text(boxes[0]).match(
      /^(\d{4}年\d{1,2}月\d{1,2}日)\s*[-–至]\s*(\d{4}年\d{1,2}月\d{1,2}日)\s*全部积分\s*(\d+|\d{1,3}(?:,\d{3})+)\s*分$/
    );
    if (!m?.[1] || !m[2] || !m[3]) return null;
    const total = Number(m[3].replaceAll(',', '')),
      start = dayOf(m[1]),
      end = dayOf(m[2]);
    if (!Number.isSafeInteger(total) || start > end) return null;
    return { start, end, total };
  }
  function filters() {
    const dates = shown(`${scoreArea} .ant-picker-range input`);
    const type = shown(`${scoreArea} form .ant-select-selection-item`);
    if (dates.length !== 2 || type.length !== 1) return null;
    const [from, to] = dates;
    if (!(from instanceof HTMLInputElement && to instanceof HTMLInputElement)) return null;
    return { range: { start: from.value, end: to.value }, type: compact(type[0]) };
  }
  const onPoints = () => location.hash.split('?')[0] === POINTS;
  const hasQueryError = () => shown('.ant-message-error,.ant-notification-notice-error').length > 0;
  const filterHelp = '请在“我的积分”选择截至今天的区间和“全部积分”，查询后继续。';

  let querying = false;
  async function queryScore(query: Query): Promise<Result> {
    if (querying) return { waiting: true };
    querying = true;
    try {
      return await readScore(query);
    } finally {
      querying = false;
    }
  }

  async function readScore({ range, scope }: Query): Promise<Result> {
    if (!onPoints()) return { error: '积分页已离开，请检查后继续。' };
    if (shown(scoreArea).length !== 1)
      return { waiting: true, reason: '未识别到积分区域，请刷新“我的积分”后继续。' };
    if (loading()) return { waiting: true, reason: '积分列表仍在加载，请检查“我的积分”后继续。' };
    if (typing() && document.hasFocus()) return { error: '积分页正在编辑，待页面稳定后继续。' };
    const user = runtime.account();
    if (scope.startsWith('account:')) {
      if (!user) return { waiting: true, reason: '积分页未识别到账号，请确认已登录同一账号后继续。' };
      if (`account:${await platform.fingerprint(user)}` !== scope)
        return { error: '积分页账号不一致，已暂停。' };
    }
    if (!onPoints() || runtime.account() !== user) return { error: '积分页或账号已变化，请重新核对。' };
    const day = today(Date.now());
    const form = filters();
    if (!form?.range.start || !form.range.end || !form.type)
      return { waiting: true, reason: '积分筛选项未加载完整，请检查日期和积分类型后继续。' };
    const selectedRange = form.range;
    if (
      form.type !== '全部积分' ||
      !/^\d{4}-\d{2}-\d{2}$/.test(selectedRange.start) ||
      selectedRange.start > day ||
      selectedRange.end !== day
    )
      return { error: filterHelp };
    if (range && !equalRange(range, selectedRange))
      return { error: `查询区间发生变化，请恢复 ${range.start} 至 ${range.end} 后继续。` };
    const buttons = shown(`${scoreArea} button#btn1`).filter(el => compact(el) === '查询');
    const btn = buttons[0];
    if (!btn || btn.classList.contains('ant-btn-loading'))
      return { waiting: true, reason: '积分查询按钮不可用，请检查“我的积分”后继续。' };
    if (buttons.length !== 1 || disabled(btn)) return { error: '未找到可用的积分查询按钮。' };
    const before = rangeNow();
    const beforeKey = JSON.stringify(before);
    const waiting = () => loading() || disabled(btn) || btn.classList.contains('ant-btn-loading');
    return await new Promise<Result>(resolve => {
      let timer: ReturnType<typeof setTimeout>,
        timeout: ReturnType<typeof setTimeout>,
        updated = false,
        stableSince = 0,
        last = '',
        finished = false;
      const observer = new MutationObserver(records => {
        for (const mutation of records) {
          const e = mutation.target instanceof Element ? mutation.target : mutation.target.parentElement;
          if (!e?.closest(scoreArea)) continue;
          if (
            e.closest('tbody,.ant-empty,.ant-table-placeholder,.warning,[aria-busy="true"]') ||
            /ant-spin-spinning|ant-spin-blur|ant-btn-loading/.test(mutation.oldValue || '') ||
            (mutation.attributeName === 'aria-busy' && mutation.oldValue === 'true') ||
            (e === btn && mutation.attributeName === 'disabled' && mutation.oldValue !== null) ||
            [...mutation.addedNodes].some(
              n => n instanceof Element && n.matches('tbody,.ant-spin-spinning,.ant-empty')
            )
          )
            updated = true;
        }
        if (waiting()) {
          updated = true;
          stableSince = 0;
        }
      });
      function finish(result: Result) {
        if (finished) return;
        finished = true;
        observer.disconnect();
        clearTimeout(timeout);
        clearTimeout(timer);
        resolve(result);
      }
      function poll() {
        if (!onPoints() || today(Date.now()) !== day || runtime.account() !== user)
          return finish({ error: '积分页、账号或日期已变化，请重新核对。' });
        if (hasQueryError()) return finish({ error: '积分页提示查询失败，请核对后继续。' });
        if (waiting()) {
          updated = true;
          stableSince = 0;
        } else {
          const score = rangeNow(),
            key = JSON.stringify(score);
          if (score && key !== beforeKey) updated = true;
          if (key !== last) {
            last = key;
            stableSince = 0;
          }
          if (updated) {
            if (!stableSince) stableSince = Date.now();
            if (Date.now() - stableSince >= 800) {
              const current = filters();
              if (
                !score ||
                !equalRange(score, selectedRange) ||
                current?.type !== '全部积分' ||
                !equalRange(current.range, selectedRange)
              )
                return finish({ error: '积分筛选条件和结果不一致，请重新查询后继续。' });
              return finish({ date: day, total: score.total, range: selectedRange });
            }
          }
        }
        timer = setTimeout(poll, 200);
      }
      observer.observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
        attributes: true,
        attributeFilter: ['class', 'disabled', 'aria-busy'],
        attributeOldValue: true,
      });
      timeout = setTimeout(
        () =>
          finish({
            error: !equalRange(before, selectedRange)
              ? filterHelp
              : '未确认积分页已更新，已暂停。请检查“查询”结果后继续。',
          }),
        12000
      );
      try {
        btn.click();
        poll();
      } catch {
        finish({ error: '积分查询失败，请检查积分页。' });
      }
    });
  }

  return { onPoints, queryScore };
}
