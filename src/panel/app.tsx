import { ChevronDown, Pause, Play, RotateCcw, Settings2, Square } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { HistoryTrigger } from '@/panel/components/history';
import { Owl } from '@/panel/components/owl';
import { ProgressHeader, TaskSummary } from '@/panel/components/progress';
import { TaskSettings } from '@/panel/components/settings';
import type { HistoryRow } from '@/types/storage';
import { cn } from '@/utils/cn';
import type { Connection, PanelView, Settings } from './view-model';

export interface PanelActions {
  controlTask: (mode: PanelView['mode'], settings: Settings) => void;
  stopTask: () => void;
  clearInputError: () => void;
  historyRequest: {
    (kind: 'history'): Promise<{ scope: string; rows: HistoryRow[] } | false>;
    (kind: 'clear-history', data: { scope: string; confirmed: true }): Promise<boolean>;
  };
}

type PanelProps = {
  manifest: chrome.runtime.Manifest;
  actions: PanelActions;
  view: PanelView;
  connection: Connection;
  initialSettings: Settings;
};

const icons = { Play, Pause, RotateCcw };

export function Panel({ manifest, actions, view, connection, initialSettings }: PanelProps) {
  const [folded, setFolded] = useState(false);
  const [configure, setConfigure] = useState(false);
  const [settings, setSettings] = useState(initialSettings);
  const {
    mode,
    button: [glyph, label],
    display,
  } = view;
  const configuring = mode === 'done' && configure;
  const showOptions = mode === 'idle' || configuring;
  const toggle = folded ? '展开' : '收起';
  const ActionIcon = icons[glyph];

  function control() {
    setConfigure(false);
    actions.controlTask(mode, settings);
  }

  return (
    <TooltipProvider delay={450}>
      <Card
        role="region"
        aria-label={manifest.name}
        lang="zh-CN"
        className={cn(
          'max-h-[92dvh] w-[min(354px,94vw)] [--card-spacing:0px] shadow-lg',
          folded && 'w-[min(288px,94vw)] rounded-xl'
        )}
      >
        <div className="sr-only whitespace-pre-line" role="status">
          {display.summary}
        </div>
        <div className="sr-only whitespace-pre-line" role="status">
          {display.scoreText}
        </div>
        <div className={cn('shrink-0', folded ? 'px-3 py-2' : 'border-b px-4.5 pt-3 pb-4')}>
          <header className="flex items-center gap-2">
            <div className="flex shrink-0 items-center gap-2" title={`${manifest.name} v${manifest.version}`}>
              <Owl />
              <strong className={cn('text-[15px] font-semibold', folded && 'sr-only')}>
                {manifest.short_name || manifest.name}
              </strong>
              <span className="sr-only">{manifest.version}</span>
              <Badge variant={display.tone === 'good' ? 'default' : 'secondary'}>{display.label}</Badge>
            </div>
            {folded ? (
              <>
                <span className="min-w-0 flex-1 truncate text-center text-xs" title={display.mini}>
                  {display.mini}
                </span>
                {display.action && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    aria-label={label}
                    title={label}
                    className="bg-muted"
                    onClick={control}
                  >
                    <ActionIcon className="fill-current" />
                  </Button>
                )}
              </>
            ) : (
              <HistoryTrigger connection={connection} />
            )}
            <Tooltip>
              <TooltipTrigger
                render={<Button size="icon-sm" variant="ghost" className="aria-expanded:bg-transparent" />}
                aria-expanded={!folded}
                aria-controls="panel-body"
                aria-label={toggle}
                onClick={() => setFolded(!folded)}
              >
                <ChevronDown className={cn('transition-transform', folded && 'rotate-180')} />
              </TooltipTrigger>
              <TooltipContent role="tooltip">{toggle}</TooltipContent>
            </Tooltip>
          </header>
          {!folded && <ProgressHeader display={display} />}
        </div>
        <div id="panel-body" hidden={folded} className="flex min-h-0 flex-col">
          <div className="grid min-h-0 grid-cols-1 gap-3.5 overflow-y-auto overscroll-contain px-4.5 py-4">
            <TaskSummary view={view} />
            <TaskSettings
              settings={settings}
              update={setSettings}
              visible={showOptions}
              configuring={configuring}
              view={view}
              clearInputError={actions.clearInputError}
            />
          </div>
          <footer className="shrink-0 px-4.5 pb-4">
            <div className="flex gap-2.5 max-[360px]:[&>button]:px-2 max-[360px]:[&>button]:text-[13px]">
              {display.action && (
                <Button variant="outline" size="lg" className="grow" onClick={actions.stopTask}>
                  <Square className="size-3.5 fill-current" />
                  停止任务
                </Button>
              )}
              {mode === 'done' && (
                <Button
                  variant="outline"
                  size="lg"
                  className="grow aria-expanded:bg-secondary"
                  aria-expanded={configuring}
                  aria-controls="options"
                  onClick={() => setConfigure(!configuring)}
                >
                  <Settings2 />
                  调整设置
                </Button>
              )}
              <Button
                size="lg"
                className="grow-[1.45] shadow-sm"
                disabled={view.disabled}
                onClick={control}
                aria-describedby={showOptions ? 'scope-note' : undefined}
              >
                <ActionIcon className={cn(glyph !== 'RotateCcw' && 'size-3.5 fill-current')} />
                {label}
              </Button>
            </div>
            {showOptions && (
              <p id="scope-note" className="mt-2 text-center text-xs text-muted-foreground">
                {settings.includeRead
                  ? '从本页起打开所有文章，未点赞时自动补赞。'
                  : '从本页起只打开未读文章，未点赞时自动补赞。'}
              </p>
            )}
          </footer>
        </div>
      </Card>
    </TooltipProvider>
  );
}
