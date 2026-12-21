'use strict';

globalThis.UniLaw.createHistory = (root, request) => {
  const byId = id => root.getElementById(id);
  const open = byId('history'),
    dialog = byId('historyDialog'),
    clear = byId('clearHistory');
  const confirmation = byId('clearDialog'),
    confirm = byId('confirmClear');
  const records = byId('records'),
    notice = byId('historyNotice');
  let selection = null;

  function line(tag, text, className = '') {
    const node = document.createElement(tag);
    node.textContent = text;
    node.className = className;
    return node;
  }

  function item(row) {
    const li = document.createElement('li');
    const header = line('div', '', 'row');
    const attention = ['已暂停', '中断', '未达标'].includes(row.status);
    const date = new Date(row.at).toLocaleString('zh-CN', { hour12: false });
    header.append(line('strong', row.status, attention ? 'interrupted' : ''), line('time', date));
    const position = (row.column ? row.column + ' · ' : '') + '第 ' + row.page + ' 页';
    li.append(header, line('p', position, 'info'), line('p', row.reason));
    li.append(line('p', '已确认 ' + row.confirmed + ' 篇 · 未确认 ' + row.missed + ' 篇'));
    return li;
  }

  function message(text) {
    notice.hidden = !text;
    notice.textContent = text;
  }

  function reset() {
    selection = null;
    confirmation.close();
    dialog.close();
    records.replaceChildren();
    clear.hidden = true;
  }

  open.onclick = async () => {
    const view = (selection = { scope: '' });
    clear.hidden = true;
    records.replaceChildren();
    byId('historyScope').textContent = '';
    message('正在读取历史记录…');
    dialog.showModal();
    const data = await request('history');
    if (selection !== view || !dialog.open) return;
    if (!data) return message('读取失败，请关闭后重试。');
    view.scope = data.scope;
    const temporary = data.scope.startsWith('tab:');
    byId('historyScope').textContent = temporary
      ? '未识别到账号，仅保留本标签页最近 100 条记录。'
      : '仅在本机保存当前账号最近 100 条记录。';
    byId('clearWarning').textContent =
      '将永久删除' + (temporary ? '本标签页' : '当前账号在本机') + '的所有历史记录，清空后无法恢复。';
    message(data.rows.length ? '' : '暂无历史记录');
    clear.hidden = !data.rows.length;
    clear.disabled = false;
    records.replaceChildren(...data.rows.map(item));
    records.scrollTop = 0;
  };
  byId('back').onclick = reset;
  clear.onclick = () => {
    if (dialog.open && selection?.scope && records.childElementCount) confirmation.showModal();
  };
  byId('cancelClear').onclick = () => confirmation.close();
  confirm.onclick = async () => {
    const view = selection;
    if (!confirmation.open || !view?.scope || clear.disabled) return;
    confirmation.close();
    clear.disabled = true;
    const ok = await request('clear-history', { scope: view.scope, confirmed: true });
    if (view !== selection || !dialog.open) return;
    clear.disabled = false;
    if (ok !== true) return message('未能清空历史记录，请重试。');
    clear.hidden = true;
    records.replaceChildren();
    message('历史记录已清空');
    byId('back').focus();
  };

  return { reset };
};
