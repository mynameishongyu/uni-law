'use strict';

// 仅在扩展的隔离环境中运行。积分和栏目都取自页面可见控件。
globalThis.createLawPlan = function createLawPlan({text, shown, visible, disabled, spinning, typing, POINTS}) {
  const compact = el => text(el).replace(/\s+/g, '');
  const today = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
  const dayOf = date => date?.match(/\d+/g)?.map(n => n.padStart(2,'0')).join('-');
  const scoreArea = '.work-points-content';
  const summary = scoreArea + ' .warning-box .warning';
  function rangeNow() {
    const boxes = shown(summary);
    if (boxes.length !== 1 || spinning()) return null;
    const m = text(boxes[0]).match(/^(\d{4}年\d{1,2}月\d{1,2}日)\s*[-–至]\s*(\d{4}年\d{1,2}月\d{1,2}日)\s*全部积分\s*(\d+|\d{1,3}(?:,\d{3})+)\s*分$/);
    if (!m) return null;
    const total = Number(m[3].replaceAll(',','')), start = dayOf(m[1]), end = dayOf(m[2]);
    if (!Number.isSafeInteger(total) || start > end) return null;
    return {start, end, total};
  }
  function filters() {
    const dates = shown(scoreArea + ' .ant-picker-range input');
    const type = shown(scoreArea + ' form .ant-select-selection-item');
    if (dates.length !== 2 || type.length !== 1 || compact(type[0]) !== '全部积分') return null;
    return {start:dates[0].value, end:dates[1].value};
  }
  const equalRange = (a, b) => a && b && a.start === b.start && a.end === b.end;
  const onPoints = () => location.hash.split('?')[0] === POINTS;
  const filterHelp = '请在“我的积分”选择截至今天的区间和“全部积分”，查询后继续。';

  // 看见一次查询结果更新后才允许推进。未更新的旧数字不能作本次回执。
  let querying = false;
  async function queryScore({kind, range}) {
    if (!onPoints()) return {error:'积分页已离开，请检查后继续。'};
    if (querying || spinning() || !shown(scoreArea).length) return {waiting:true};
    if (typing() && document.hasFocus()) return {error:'积分页正在编辑，待页面稳定后继续。'};
    const day = today(), selectedRange = filters();
    if (!selectedRange || !/^\d{4}-\d{2}-\d{2}$/.test(selectedRange.start) ||
        selectedRange.start > day || selectedRange.end !== day) return {error:filterHelp};
    if (kind === 'total' && selectedRange.start !== day)
      return {error:'当日总分需要将起止日期都设为今天，请调整后继续。'};
    if (range && !equalRange(range, selectedRange))
      return {error:'查询区间发生变化，请恢复 ' + range.start + ' 至 ' + range.end + ' 后继续。'};
    const buttons = shown(scoreArea + ' button#btn1').filter(el => compact(el) === '查询' && !disabled(el));
    if (buttons.length !== 1) return {error:'未找到可用的积分查询按钮。'};
    querying = true;
    try {
      const btn = buttons[0], before = rangeNow();
      const waiting = () => spinning() || disabled(btn) || btn.classList.contains('ant-btn-loading');
      return await new Promise(resolve => {
        let timer, timeout, updated = false, stableSince = 0, last = '', finished = false;
        const observer = new MutationObserver(records => {
          for (const mutation of records) {
            const e = mutation.target.nodeType === 1 ? mutation.target : mutation.target.parentElement;
            if (!e?.closest(scoreArea)) continue;
            if (e.closest('tbody,.ant-empty,.ant-table-placeholder,.warning,[aria-busy="true"]') ||
              /ant-spin-spinning|ant-spin-blur|ant-btn-loading/.test(mutation.oldValue || '') ||
              (mutation.attributeName === 'aria-busy' && mutation.oldValue === 'true') ||
              (e === btn && mutation.attributeName === 'disabled' && mutation.oldValue !== null) ||
              [...mutation.addedNodes].some(n => n.matches?.('tbody,.ant-spin-spinning,.ant-empty'))) updated = true;
          }
          if (waiting()) { updated = true; stableSince = 0; }
        });
        function finish(result) {
          if (finished) return;
          finished = true;
          observer.disconnect();
          clearTimeout(timeout);
          clearTimeout(timer);
          resolve(result);
        }
        function poll() {
          if (!onPoints() || today() !== day) return finish({error:'积分页或日期已变化，请重新核对。'});
          if (shown('.ant-message-error,.ant-notification-notice-error').length)
            return finish({error:'积分页提示查询失败，请核对后继续。'});
          if (waiting()) { updated = true; stableSince = 0; }
          else {
            const score = rangeNow(), key = JSON.stringify(score);
            if (score && key !== JSON.stringify(before)) updated = true;
            if (key !== last) { last = key; stableSince = 0; }
            if (updated) {
              if (!stableSince) stableSince = Date.now();
              if (Date.now() - stableSince >= 800) {
                if (!equalRange(score, selectedRange) || !equalRange(filters(), selectedRange))
                  return finish({error:'积分筛选条件和结果不一致，请重新查询后继续。'});
                return finish({date:day, total:score.total, range:selectedRange});
              }
            }
          }
          timer = setTimeout(poll, 200);
        }
        observer.observe(document.body, {subtree:true, childList:true, characterData:true, attributes:true,
          attributeFilter:['class','disabled','aria-busy'], attributeOldValue:true});
        timeout = setTimeout(() => finish({error:!equalRange(before, selectedRange) ? filterHelp :
          '未确认积分页已更新，已暂停。请检查“查询”结果后继续。'}), 12000);
        try { btn.click(); poll(); } catch { finish({error:'积分查询失败，请检查积分页。'}); }
      });
    } finally { querying = false; }
  }

  // 同一任务的基线只取一次。核对结果和达标判断共用一个数值。
  function newGoal(input, kind) {
    const value = input.trim().replace(/，/g, ',');
    if (!value) return null;
    const target = Number(value.replaceAll(',',''));
    if (!/^(?:[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(value) || !Number.isSafeInteger(target))
      return {error:'请填写正整数目标分数，或留空取消分数限制。'};
    return {kind, target, date:today(), base:null, total:null, check:'initial', after:0, checkedAt:0};
  }
  const progress = g => g.kind === 'delta' ? g.total - g.base : g.total;
  const remaining = g => Math.max(0, g.target - progress(g));
  function updateGoal(g, score) {
    if (!score || score.error) return score?.error || '积分页未响应，请检查积分页后继续。';
    if (score.date !== g.date || today() !== g.date) return '日期已变化，请重新设置当日任务。';
    if (!Number.isSafeInteger(score.total) || score.total < 0) return '未读到有效的区间积分。';
    if (score.range?.end !== g.date || !score.range.start || (g.range && !equalRange(g.range, score.range)) ||
        (g.kind === 'total' && score.range.start !== g.date)) return '积分查询日期不符，请核对。';
    if (g.total !== null && score.total < g.total) return '积分低于上次查询结果，请核对账号和筛选条件。';
    const unchanged = score.total === g.total;
    g.range ??= score.range;
    g.base ??= score.total;
    g.total = score.total;
    g.checkedAt = Date.now();
    // 分数可能延迟入账。无变化时再查一次，已读已赞的文章也可能没有新增。
    g.check = g.check === 'article' && unchanged ? 'retry' : '';
    g.after = g.check ? Date.now() + 2200 : 0;
    return '';
  }

  // 平台同名条目按“分组 + 栏目”区分。只查左侧栏目卡片，不触碰页面其他菜单。
  const card = '.publicity-more-left-cart';
  const group = card + '-column';
  const item = group + '-list-item';
  const title = group + '-title';
  const key = (section, name) => JSON.stringify([section, name]);
  function selected() {
    const choices = shown(card + ' ' + item + '.choosed');
    if (choices.length !== 1) return '';
    const choice = choices[0];
    return key(text(choice.closest(group)?.querySelector(title)), text(choice));
  }
  function menu() {
    const roots = shown(card);
    if (roots.length !== 1) return {error:'未识别到唯一的左侧栏目区，请检查列表。'};
    const groups = [], entries = [], keys = new Set();
    for (const el of roots[0].querySelectorAll(group)) {
      if (!visible(el)) continue;
      const section = text(el.querySelector(title));
      const expand = [...el.querySelectorAll(group + '-more button')].find(b =>
        visible(b) && !disabled(b) && compact(b) === '展开');
      groups.push({section, expand});
      for (const link of el.querySelectorAll(item)) {
        const label = text(link);
        if (!section || !label || !visible(link) || disabled(link)) continue;
        const id = key(section, label);
        if (keys.has(id)) return {error:'「' + section + '」下有重名栏目，请核对后继续。'};
        keys.add(id);
        entries.push({key:id, section, label, el:link, expand});
      }
    }
    const current = selected();
    const index = entries.findIndex(e => e.key === current);
    const crumbs = shown('.ant-breadcrumb-link').map(text);
    const hidden = groups.find(g => g.expand && crumbs.includes(g.section));
    return {groups, entries, index, current:entries[index], next:entries[index + 1], hidden};
  }
  function inMenu(el) {
    return el?.closest?.(card + ' ' + item);
  }
  function empty() {
    return shown('.publicity-more-right-cart .ant-empty, .publicity-more-page-content .ant-empty-description, ' +
      '.publicity-more-right-cart [class*="empty"]').some(e => /暂无数据|暂无内容|暂无文章|暂无相关数据|没有数据|No data/i.test(text(e)));
  }
  return {today, onPoints, rangeNow, queryScore, newGoal, progress, remaining, updateGoal, menu, selected, inMenu, empty};
};
