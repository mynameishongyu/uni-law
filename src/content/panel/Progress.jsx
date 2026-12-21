function Meter({ done = 0, total = 0, segmented = false }) {
  if (!total) return null;
  const count = segmented && total <= 20 ? total : 1;
  const percent = Math.min(100, Math.max(0, (100 * done) / total));
  return (
    <div id="meter" className={count === 1 ? 'single' : ''}>
      {count === 1
        ? <i style={{ width: percent + '%' }} />
        : Array.from({ length: count }, (_, i) => <i key={i} className={i < done ? 'done' : ''} />)}
    </div>
  );
}

export function Progress({ display }) {
  const { caption, gap, value, phrase, unit, position, subline, period, periodTitle } = display;
  const size = phrase ? 'phrase' : String(value).length > 9 ? 'long' : '';
  return (
    <div id="hero" aria-hidden="true">
      <div className="row" id="overline" hidden={!caption}>
        <span id="caption">{caption}</span><span id="gap">{gap}</span>
      </div>
      <div className="metric">
        <span className="value"><b id="number" className={size}>{value}</b><span id="unit">{unit}</span></span>
        <span id="position" className="truncate" title={position} hidden={!position}>{position}</span>
      </div>
      <Meter done={display.done} total={display.total} segmented={display.segmented} />
      <div id="subline" hidden={!subline}>
        <span id="totals">{subline}</span><span id="period" title={periodTitle}>{period}</span>
      </div>
    </div>
  );
}

export function TaskSummary({ view }) {
  const { context, stats, hasIssues, display: { hint, caution } } = view;
  return (
    <>
      <div id="context" className="row" hidden={!context} aria-hidden="true">
        <strong className="truncate" title={context?.title}>{context?.text}</strong>
        <span className="truncate">{context?.detail}</span>
      </div>
      <div id="stats" hidden={!stats} aria-hidden="true">
        <div><b id="left">{stats?.left}</b><span id="leftLabel">{stats?.leftLabel}</span></div>
        <div><b id="pending">{stats?.pending}</b>后台处理</div>
        <div><b id="confirmed">{stats?.confirmed}</b>已确认</div>
        <div><b id="missed" className={hasIssues ? 'hasIssues' : ''}>{stats?.missed}</b>未确认</div>
      </div>
      <div id="hint" className={caution ? 'note caution' : 'note'} title={hint} hidden={!hint}>{hint}</div>
    </>
  );
}
