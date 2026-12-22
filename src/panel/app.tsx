import { ChevronDown, Pause, Play, RotateCcw, Settings2, Square } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { Owl } from '@/panel/components/owl';
import { PanelDialogTriggers } from '@/panel/components/panel-dialog';
import { ProgressHeader, TaskSummary } from '@/panel/components/progress';
import { TaskSettings } from '@/panel/components/settings';
import type { HistoryRequest } from '@/protocol';
import { cn } from '@/utils/cn';
import { type Connection, estimateDuration, type PanelView, type Settings } from './view-model';

export interface PanelActions {
  controlTask: (mode: PanelView['mode'], settings: Settings) => void;
  stopTask: () => void;
  clearInputError: () => void;
  historyRequest: HistoryRequest;
}

type PanelProps = {
  manifest: chrome.runtime.Manifest;
  actions: PanelActions;
  view: PanelView;
  connection: Connection;
  initialSettings: Settings;
};

const icons = { Play, Pause, RotateCcw };

function TaskStatus({ display }: { display: PanelView['display'] }) {
  const { action, label, elapsed, tone } = display;
  if (!action) return <Badge variant={tone === 'good' ? 'default' : 'secondary'}>{label}</Badge>;
  return (
    <Badge
      variant="secondary"
      title={label}
      className="h-[22px] gap-[7px] border-0 bg-[#242424] pr-[9px] pl-2.5 font-[550] text-foreground tabular-nums"
    >
      {action === 'running' ? (
        <span aria-hidden="true" className="task-pulse size-[7px] rounded-full bg-[#43da85]" />
      ) : (
        <span className="text-[11px] font-medium text-foreground/75">{label}</span>
      )}
      <span role="timer" aria-label={`${label}，已用时间`} aria-live="off">
        {elapsed}
      </span>
    </Badge>
  );
}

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
  const estimate = showOptions ? estimateDuration(settings) : '';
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
          'grid grid-cols-1 content-start overflow-clip [--card-spacing:0px] [--panel-width:min(354px,94vw)] shadow-lg',
          'transition-[width,grid-template-rows] duration-250 ease-out',
          folded ? 'grid-rows-[auto_0fr]' : 'w-(--panel-width) grid-rows-[auto_1fr]',
          folded && (display.action ? 'w-[min(252px,94vw)]' : 'w-[min(156px,94vw)]')
        )}
      >
        <div className="sr-only whitespace-pre-line" role="status">
          {folded ? display.label : display.summary}
        </div>
        <div className="sr-only whitespace-pre-line" role="status">
          {!folded && display.scoreText}
        </div>
        <header
          className={cn(
            'flex items-center transition-[padding] duration-250 ease-out',
            folded ? 'gap-2 px-3 py-2 max-[360px]:gap-1' : 'gap-1 px-4.5 pt-3 max-[380px]:px-3'
          )}
        >
          <div
            className="mr-auto flex shrink-0 items-center gap-2"
            title={`${manifest.name} v${manifest.version}`}
          >
            <Owl />
            <strong
              className={cn(
                'overflow-hidden text-[15px] font-semibold whitespace-nowrap transition-[max-width,margin,opacity] duration-250 ease-out',
                folded ? '-mr-2 max-w-0 opacity-0' : 'max-w-16',
                display.action && 'max-[360px]:hidden'
              )}
            >
              {manifest.short_name || manifest.name}
            </strong>
            <span className="sr-only">{manifest.version}</span>
            <TaskStatus display={display} />
          </div>
          {!folded && <PanelDialogTriggers connection={connection} />}
          {folded && display.action && (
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
          <Tooltip>
            <TooltipTrigger
              render={<Button size="icon-sm" variant="ghost" className="aria-expanded:bg-transparent" />}
              aria-expanded={!folded}
              aria-controls="panel-body"
              aria-label={toggle}
              onClick={() => setFolded(value => !value)}
            >
              <ChevronDown
                className={cn('transition-transform duration-250 ease-out', folded && 'rotate-180')}
              />
            </TooltipTrigger>
            <TooltipContent role="tooltip">{toggle}</TooltipContent>
          </Tooltip>
        </header>
        <div
          id="panel-body"
          inert={folded}
          aria-hidden={folded}
          className={cn(
            'flex max-h-[calc(92dvh-44px)] min-h-0 w-(--panel-width) flex-col self-start overflow-hidden transition-opacity duration-150',
            folded ? 'opacity-0' : 'delay-75'
          )}
        >
          <div className="shrink-0 border-b px-4.5 pb-4">
            <ProgressHeader display={display} />
          </div>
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
          <footer className="flex shrink-0 gap-2.5 px-4.5 pb-4 max-[360px]:[&>button]:px-2 max-[360px]:[&>button]:text-[13px]">
            {display.action && (
              <Button variant="outline" size="lg" className="grow" onClick={actions.stopTask}>
                <Square className="size-3.5 fill-current" />
                停止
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
              className={cn(
                'grow-[1.45] shadow-sm',
                estimate && configuring && 'min-w-0 shrink flex-wrap content-center gap-y-0'
              )}
              disabled={view.disabled}
              aria-label={label}
              aria-describedby={estimate ? 'task-estimate' : undefined}
              onClick={control}
            >
              <ActionIcon className={cn(glyph !== 'RotateCcw' && 'size-3.5 fill-current')} />
              {label}
              {estimate && (
                <span
                  id="task-estimate"
                  className={cn(
                    'text-xs font-normal tabular-nums opacity-75',
                    configuring ? 'basis-full max-[360px]:text-[11px]' : 'border-l border-current/25 pl-2'
                  )}
                >
                  {estimate}
                </span>
              )}
            </Button>
          </footer>
        </div>
      </Card>
    </TooltipProvider>
  );
}
