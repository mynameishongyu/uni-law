import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon } from './Icon.jsx';

function Record({ row }) {
  const attention = ['已暂停', '中断', '未达标'].includes(row.status);
  return (
    <li>
      <div className="row">
        <strong className={attention ? 'interrupted' : ''}>{row.status}</strong>
        <time>{new Date(row.at).toLocaleString('zh-CN', { hour12: false })}</time>
      </div>
      <p className="info">{row.column && row.column + ' · '}第 {row.page} 页</p>
      <p>{row.reason}</p>
      <p>已确认 {row.confirmed} 篇 · 未确认 {row.missed} 篇</p>
    </li>
  );
}

export function History({ request, onClose }) {
  const dialog = useRef(null);
  const confirmation = useRef(null);
  const back = useRef(null);
  const cancel = useRef(null);
  const [data, setData] = useState(null);
  const [message, setMessage] = useState('正在读取历史记录…');
  const [clearing, setClearing] = useState(false);
  const temporary = data?.scope.startsWith('tab:');

  useLayoutEffect(() => {
    const modal = dialog.current;
    const prompt = confirmation.current;
    modal.showModal();
    back.current.focus();
    return () => {
      prompt.close();
      modal.close();
    };
  }, []);

  useEffect(() => {
    // 关闭弹窗或切换账号后，丢弃旧请求返回的记录。
    let current = true;
    request('history').then(result => {
      if (!current) return;
      if (!result) return setMessage('读取失败，请关闭后重试。');
      setData(result);
      setMessage(result.rows.length ? '' : '暂无历史记录');
    });
    return () => { current = false; };
  }, [request]);

  async function clear() {
    if (!confirmation.current.open || !data?.scope || clearing) return;
    confirmation.current.close();
    setClearing(true);
    const ok = await request('clear-history', { scope: data.scope, confirmed: true });
    if (!dialog.current?.open) return;
    setClearing(false);
    if (ok !== true) return setMessage('未能清空历史记录，请重试。');
    setData({ ...data, rows: [] });
    setMessage('历史记录已清空');
    back.current.focus();
  }

  function confirmClear() {
    confirmation.current.showModal();
    cancel.current.focus();
  }

  return (
    <>
      <dialog ref={dialog} id="historyDialog" aria-labelledby="historyTitle" onCancel={onClose}>
        <div className="row">
          <h2 id="historyTitle">历史记录</h2>
          <button id="clearHistory" type="button" hidden={!data?.rows.length} disabled={clearing} onClick={confirmClear}>
            <Icon name="Trash" />清空历史
          </button>
          <button id="back" ref={back} type="button" aria-label="关闭历史记录" onClick={onClose}>
            <Icon name="Close" />
          </button>
        </div>
        <p id="historyScope">{data && (temporary
          ? '未识别到账号，仅保留本标签页最近 100 条记录。'
          : '仅在本机保存当前账号最近 100 条记录。')}</p>
        <p role="status" id="historyNotice" hidden={!message}>{message}</p>
        <ol id="records">{data?.rows.map((row, index) => <Record key={index} row={row} />)}</ol>
      </dialog>
      <dialog ref={confirmation} id="clearDialog" aria-labelledby="clearTitle" aria-describedby="clearDetails">
        <h2 id="clearTitle">确认清空历史记录？</h2>
        <div id="clearDetails">
          <p id="clearWarning">将永久删除{temporary ? '本标签页' : '当前账号在本机'}的所有历史记录，清空后无法恢复。</p>
          <p>当前任务和恢复进度会保留，平台上的已读状态、点赞和积分不受影响。</p>
        </div>
        <div className="row">
          <button id="cancelClear" ref={cancel} type="button" onClick={() => confirmation.current.close()}>取消</button>
          <button id="confirmClear" type="button" onClick={clear}>确认清空</button>
        </div>
      </dialog>
    </>
  );
}
