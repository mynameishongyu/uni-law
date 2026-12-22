import { ChevronDown } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Progress } from '@/components/ui/progress';
import type { PanelView } from '@/panel/view-model';
import { cn } from '@/utils/cn';

export function ProgressHeader({ display }: { display: PanelView['display'] }) {
  const {
    caption,
    gap,
    value,
    phrase,
    unit,
    position,
    subline,
    period,
    periodTitle,
    done,
    total,
    segmented,
  } = display;
  const segments = segmented && total > 1 && total <= 20;
  return (
    <div className="mt-3 space-y-3" aria-hidden="true">
      {caption && (
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>{caption}</span>
          <span className="font-medium text-foreground">{gap}</span>
        </div>
      )}
      <div className="flex items-baseline gap-1">
        <strong
          className={cn(
            'leading-none font-semibold tracking-tight',
            phrase || String(value).length > 9 ? 'text-lg' : 'text-[30px]'
          )}
        >
          {value}
        </strong>
        <span className="text-xs text-muted-foreground">{unit}</span>
        {position && (
          <span className="ml-auto max-w-1/2 truncate text-xs text-muted-foreground" title={position}>
            {position}
          </span>
        )}
      </div>
      {total > 0 && (
        <Progress
          value={Math.min(total, Math.max(0, done))}
          max={total}
          aria-label={caption || '本页已读'}
          style={
            segments
              ? {
                  maskImage: 'linear-gradient(to right,black calc(100% - 3px),transparent 0)',
                  maskSize: `${100 / total}% 100%`,
                }
              : undefined
          }
        />
      )}
      {subline && (
        <div className="flex flex-wrap justify-between gap-1 text-xs text-muted-foreground">
          <span>{subline}</span>
          <span title={periodTitle}>{period}</span>
        </div>
      )}
    </div>
  );
}

export function TaskSummary({ view }: { view: PanelView }) {
  const {
    context,
    stats,
    hasIssues,
    display: { hint, tone },
  } = view;
  return (
    <>
      {context && (
        <div className="flex justify-between gap-2 text-xs" aria-hidden="true">
          <strong className="truncate" title={context.title}>
            {context.text}
          </strong>
          <span className="shrink-0 text-muted-foreground">{context.detail}</span>
        </div>
      )}
      {stats && (
        <div className="grid grid-cols-4 divide-x rounded-lg bg-muted py-3 text-center" aria-hidden="true">
          {[
            [stats.leftLabel, stats.left],
            ['后台处理', stats.pending],
            ['已确认', stats.confirmed],
            ['未确认', stats.missed],
          ].map(([label, value]) => (
            <div key={label} className="text-xs text-muted-foreground">
              <b
                className={cn(
                  'mb-1 block text-lg leading-none font-semibold text-foreground',
                  label === '未确认' && hasIssues && 'font-bold text-foreground'
                )}
              >
                {value}
              </b>
              {label}
            </div>
          ))}
        </div>
      )}
      {hint && (
        <div
          className={cn(
            'text-[13px] leading-relaxed text-muted-foreground',
            tone === 'warn' && 'rounded-md bg-muted px-3 py-2 text-foreground'
          )}
        >
          {hint}
        </div>
      )}
      {hasIssues && (
        <Collapsible className="rounded-md bg-muted px-3 text-[13px]">
          <CollapsibleTrigger className="group flex w-full items-center justify-between py-2 font-medium">
            查看未确认记录
            <ChevronDown className="size-4 group-aria-expanded:rotate-180" />
          </CollapsibleTrigger>
          <CollapsibleContent className="pb-3 whitespace-pre-line text-muted-foreground">
            {view.issues}
          </CollapsibleContent>
        </Collapsible>
      )}
    </>
  );
}
