import { useState } from 'react';
import { Icon, Owl } from './components/Icon.jsx';
import { History } from './components/History.jsx';
import { Progress, TaskSummary } from './components/Progress.jsx';
import { Settings } from './components/Settings.jsx';

export function Panel({ manifest, actions, view, connection, initialSettings }) {
  const [folded, setFolded] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [configure, setConfigure] = useState(false);
  const [settings, setSettings] = useState(initialSettings);
  const { mode, button: [glyph, label], display } = view;
  const configuring = mode === 'done' && configure;
  const showOptions = mode === 'idle' || configuring;
  const toggle = folded ? '展开' : '收起';

  function control() {
    setConfigure(false);
    actions.controlTask(mode, settings);
  }

  return (
    <>
      <section lang="zh-CN" aria-label={manifest.name} className={folded ? 'folded' : ''}
        data-tone={display.tone} data-action={display.action}>
        <div className="sr" role="status" id="out">{display.summary}</div>
        <div className="sr" id="score" role="status" hidden={!display.scoreText}>{display.scoreText}</div>
        <div className="top">
          <header>
            <span className="brand" title={manifest.name + ' v' + manifest.version}>
              <Owl />
              <b id="heading">
                <span id="label">{manifest.short_name || manifest.name}</span>
                <span className="sr" id="version"> · {manifest.version} · </span>
                <span id="state">{display.label}</span>
              </b>
            </span>
            <span id="mini" className="truncate" title={display.mini}>{display.mini}</span>
            <button type="button" id="history" aria-haspopup="dialog" aria-label="历史记录"
              title={connection?.temporary ? '历史记录（仅本标签页）' : '历史记录'}
              disabled={!!connection && !connection.ready} onClick={() => setHistoryOpen(true)}>
              <Icon name="History" />历史
            </button>
            <button type="button" id="quick" data-icon={glyph} hidden={!folded || !display.action}
              aria-label={label} title={label} onClick={control}><Icon name={glyph} /></button>
            <button type="button" id="toggle" aria-controls="hero body" aria-expanded={!folded}
              aria-label={toggle} title={toggle} onClick={() => setFolded(!folded)}>
              <Icon name="ChevronDown" />
            </button>
          </header>
          <Progress display={display} />
        </div>
        <footer id="body">
          <div className="content">
            <TaskSummary view={view} />
            <Settings settings={settings} update={setSettings} visible={showOptions} configuring={configuring}
              view={view} clearInputError={actions.clearInputError} />
            {view.hasIssues && (
              <details id="issues">
                <summary>查看未确认记录</summary><div>{view.issues}</div>
              </details>
            )}
          </div>
          <div className="actions">
            <button type="button" hidden={!display.action} id="end" data-icon="Square" onClick={actions.stopTask}>
              <Icon name="Square" />停止任务
            </button>
            <button type="button" hidden={mode !== 'done'} id="configure" aria-expanded={configuring}
              aria-controls="options" onClick={() => setConfigure(!configuring)}>
              <Icon name="Settings2" />调整设置
            </button>
            <button type="button" id="auto" className="primary" data-icon={glyph} disabled={view.disabled}
              aria-describedby={showOptions ? 'scopeNote' : undefined} onClick={control}>
              <Icon name={glyph} /><span>{label}</span>
            </button>
          </div>
          <div id="scopeNote" hidden={!showOptions}>{settings.includeRead
            ? '从本页起打开所有文章，未点赞时自动补赞。'
            : '从本页起只打开未读文章，未点赞时自动补赞。'}</div>
        </footer>
      </section>
      {historyOpen && <History request={actions.historyRequest} onClose={() => setHistoryOpen(false)} />}
    </>
  );
}
