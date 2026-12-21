import { useLayoutEffect, useRef } from 'react';
import { Icon } from './Icon.jsx';

const conditions = {
  delta: '从启动时的区间分数起算，含同一账号的其他操作。',
  total: '起止日期都选今天，积分类型选全部积分。',
  range: '查询区间需截至今天，积分类型选全部积分。',
};

export function Settings({ settings, update, visible, configuring, view, clearInputError }) {
  const { target, kind, multi, includeRead, explicitScope } = settings;
  const targetRef = useRef(null);
  const optionsRef = useRef(null);
  const showHelp = visible ? !!target.trim() : view.mode === 'paused' && !!view.display.scoreText;

  useLayoutEffect(() => {
    if (!configuring) return;
    const options = optionsRef.current;
    const content = options.parentElement;
    targetRef.current.focus({ preventScroll: true });
    content.scrollTop += options.getBoundingClientRect().top - content.getBoundingClientRect().top - 10;
  }, [configuring]);

  function editTarget(value) {
    update({ ...settings, target: value, multi: explicitScope ? multi : !!value.trim() });
    clearInputError();
  }

  return (
    <>
      <div id="help" className="note" hidden={!showHelp}>
        自动核对<a href="#/work/points" target="_blank" rel="noopener">我的积分</a>。
        <span id="condition">{conditions[kind]}</span>按篇结算，可能超出目标。
      </div>
      <div id="options" ref={optionsRef} hidden={!visible}>
        <div className="fields">
          <div className="field">
            <label htmlFor="kind" className="caption">计分方式</label>
            <select id="kind" value={kind} onChange={e => update({ ...settings, kind: e.target.value })}>
              <option value="delta">本次新增</option>
              <option value="total">当日总分</option>
              <option value="range">区间总分</option>
            </select>
            <span className="suffix"><Icon name="ChevronDown" /></span>
          </div>
          <div className="field">
            <label htmlFor="target" className="caption">目标分数<small>选填</small></label>
            <input id="target" ref={targetRef} inputMode="numeric" autoComplete="off" placeholder="不限制"
              maxLength={22} value={target} aria-invalid={view.inputError || undefined}
              onChange={e => editTarget(e.target.value)} />
            <span className="suffix">分</span>
          </div>
        </div>
        <label className="scope">
          <strong>到达末页后自动切换到下一栏目</strong>
          <input id="cross" type="checkbox" role="switch" checked={multi}
            onChange={e => update({ ...settings, multi: e.target.checked, explicitScope: true })} />
        </label>
        <label className="scope">
          <strong>已读文章也核对点赞</strong>
          <input id="includeRead" type="checkbox" role="switch" checked={includeRead} aria-describedby="scopeNote"
            onChange={e => update({ ...settings, includeRead: e.target.checked })} />
        </label>
      </div>
    </>
  );
}
