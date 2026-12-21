'use strict';

// 一次只推进一个页面或栏目。等待目标列表稳定后才重置游标。
globalThis.UniLaw.createNavigation = function createNavigation({ pause, stop, finish }) {
  const { list, runtime } = globalThis.UniLaw;
  const { disabled, visible, spinning } = runtime;
  const { gotoPage, menu: readMenu, queryButton, matchesBreadcrumb } = list;

  // 重绘期间分页器缺失时 snapshot 会给出默认的第 1 页，不能据此结束或跳过任务。
  const incomplete = (t, s) =>
    !s.valid || (t.paged && !s.bar) || (t.column && !s.column) || (t.selected && !s.selected);
  const changedColumn = (t, s) =>
    !t.move &&
    (t.url !== location.href ||
      (!incomplete(t, s) &&
        ((t.column && t.column !== s.column) || (t.selected && t.selected !== s.selected))));
  const samePage = (t, s) => s.page === t.page && s.signature === t.signature;
  function bindPage(t, s) {
    t.page = s.page;
    t.paged = !!s.bar;
    t.columnLabel = s.columnLabel;
    t.signature = s.signature;
    t.size = s.list.length;
    t.cursor = 0;
    t.ready = t.waitRead = t.nextQuery = 0;
    t.transition = null;
    t.hint = '正在核对第 ' + s.page + ' 页';
  }

  // 刷新前记住目标页。只有页码和内容都匹配才允许继续。
  function transition(t, s, now) {
    const p = t.transition,
      flip = p.kind === 'flip';
    const ready = !incomplete(t, s) && now - p.at >= 1500;
    if (ready && flip && s.page === p.target && s.signature !== t.signature) {
      bindPage(t, s);
      return;
    }
    if (ready && !flip && samePage(t, s)) {
      t.transition = null;
      t.hint = '已更新第 ' + t.page + ' 页';
      return;
    }
    if (now - p.at >= (flip ? 15000 : 20000)) {
      p.timedOut = true;
      pause(t, flip ? '翻页未确认，请检查页码和列表。' : '刷新或恢复页码超时，请检查列表。');
      return;
    }
    if (ready && !flip && s.page === '1' && t.page !== '1' && s.bar && now - p.last >= 2500) {
      if (p.tries >= 3 || !gotoPage(s.bar, t.page)) {
        pause(t, '无法恢复到第 ' + t.page + ' 页，请检查分页控件。');
        return;
      }
      p.tries++;
      p.last = now;
      t.hint = '正在恢复第 ' + t.page + ' 页';
    }
  }
  function refresh(t, now) {
    if (!t.waitRead) {
      t.waitRead = now;
      t.nextQuery = now + 10000;
    }
    if (now - t.waitRead >= 45000) {
      pause(t, '已读标记仍未更新，请核对列表。继续时只核对结果。');
      return;
    }
    if (now < t.nextQuery) {
      t.hint = '等待已读标记更新，' + Math.ceil((t.nextQuery - now) / 1000) + ' 秒后查询';
      return;
    }
    const q = queryButton();
    if (!q) {
      pause(t, '没有找到可用的查询按钮。');
      return;
    }
    t.transition = { kind: 'query', at: now, tries: 0, last: 0 };
    t.nextQuery = now + 10000;
    t.hint = '正在刷新第 ' + t.page + ' 页';
    q.click();
  }
  function expandGroup(t, section, btn) {
    if (!btn) return false;
    if (t.expanding === section) {
      if (Date.now() - t.expandAt > 6000) pause(t, '无法展开「' + section + '」，请检查左侧栏目。');
      return true;
    }
    t.expanding = section;
    t.expandAt = Date.now();
    t.hint = '正在展开「' + section + '」';
    btn.click();
    return true;
  }
  function identifyColumn(t) {
    const menu = readMenu();
    if (menu.error) {
      pause(t, menu.error);
      return false;
    }
    if (!menu.current) {
      if (menu.hidden && expandGroup(t, menu.hidden.section, menu.hidden.expand)) return false;
      pause(t, '没有识别到当前选中的栏目，请核对左侧红色选中项。');
      return false;
    }
    t.place = menu.current;
    t.visited.add(t.place.key);
    t.selected = t.place.key;
    t.expanding = '';
    return true;
  }

  // 到达当前组最后一个可见栏目时才展开，按页面顺序走到末组，不绕回。
  function nextColumn(t, s, now) {
    const menu = readMenu();
    if (menu.error) {
      pause(t, menu.error);
      return;
    }
    if (menu.current?.key !== t.place.key) {
      stop('所选栏目已改变，原任务已停止。');
      return;
    }
    const { next, current } = menu;
    if (next?.section !== current.section && expandGroup(t, current.section, current.expand)) return;
    t.expanding = '';
    if (!next) {
      finish(t);
      return;
    }
    if (t.visited.has(next.key)) {
      pause(t, '栏目顺序已变化，已阻止重复进入「' + next.label + '」。');
      return;
    }
    if (!t.ready) t.ready = now;
    if (now - t.ready < 1500) {
      t.hint = '本栏目已核对，下一栏目「' + next.label + '」';
      return;
    }
    t.hint = '正在切换至「' + next.section + ' · ' + next.label + '」';
    t.move = { target: next, at: now, previous: s.list[0], stable: 0, loaded: false };
    next.el.click();
  }

  function waitColumn(t, s, now) {
    const m = t.move,
      dest = m.target;
    const loaded = s.valid && !spinning();
    const arrived =
      loaded &&
      s.selected === dest.key &&
      s.page === '1' &&
      (!t.column || s.column) &&
      matchesBreadcrumb(dest.section, dest.label) &&
      (m.loaded || s.empty || s.signature !== t.signature || m.previous !== s.list[0]);
    if (!arrived && now - m.at > 22000) {
      m.timedOut = true;
      pause(t, '未确认「' + dest.label + '」第 1 页，请检查栏目和页码。');
      return;
    }
    if (!loaded) {
      m.loaded = true;
      m.stable = 0;
      return;
    }
    if (s.selected && s.selected !== t.place.key && s.selected !== dest.key) {
      stop('已切换到其他栏目，原任务已停止。');
      return;
    }
    if (s.selected !== dest.key) {
      // 组件重绘后可能再次折叠，选中项需要重新显示。
      if (!s.selected) {
        const g = readMenu().groups?.find(g => g.section === dest.section);
        if (g?.expand) expandGroup(t, dest.section, g.expand);
      }
      m.stable = 0;
      return;
    }
    if (!matchesBreadcrumb(dest.section, dest.label)) {
      m.stable = 0;
      return;
    }
    if (s.page !== '1') {
      if (!m.jumped && now - m.at > 1600 && s.bar) m.jumped = gotoPage(s.bar, '1');
      m.stable = 0;
      return;
    }
    // 选中样式可能先变，须等正文也完成切换。
    if (!arrived) return;
    const stamp = JSON.stringify([location.href, s.column, s.signature, s.empty]);
    if (!m.stable || stamp !== m.stamp) {
      m.stamp = stamp;
      m.stable = now;
      return;
    }
    if (now - m.stable < 1000) return;
    t.url = location.href;
    t.column = s.column;
    t.selected = s.selected;
    t.place = dest;
    t.visited.add(dest.key);
    t.move = null;
    t.expanding = '';
    t.invalidAt = 0;
    bindPage(t, s);
    if (t.goal) t.goal.check = 'column';
  }

  function advance(t, s, now) {
    if (s.count !== s.list.length) {
      t.ready = 0;
      refresh(t, now);
      return;
    }
    if (s.empty || !s.bar || (s.arrow && disabled(s.arrow))) {
      if (t.multi) nextColumn(t, s, now);
      else finish(t);
      return;
    }
    if (!visible(s.arrow) || s.arrow.getAttribute('aria-disabled') !== 'false') {
      pause(t, '无法确认下一页是否可用，请核对分页控件。');
      return;
    }
    if (!t.ready) t.ready = now;
    if (now - t.ready < 2000) {
      t.hint = '本页已核对，即将翻页';
      return;
    }
    t.transition = { kind: 'flip', target: String(Number(t.page) + 1), at: now };
    t.hint = '正在等待第 ' + t.transition.target + ' 页加载';
    s.arrow.click();
  }

  return { samePage, changedColumn, incomplete, bindPage, transition, waitColumn, identifyColumn, advance };
};
