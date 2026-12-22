import { ChevronDown } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Progress } from '@/components/ui/progress';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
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
          aria-label={display.progressLabel}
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
    outcomes,
    issueCount,
    issues,
    issuesTruncated,
    display: { hint, tone },
  } = view;
  return (
    <>
      {context && (
        <div className="flex justify-between gap-2 text-xs" aria-hidden="true">
          <strong className="truncate" title={context.text}>
            {context.text}
          </strong>
          <span className="shrink-0 text-muted-foreground">{context.detail}</span>
        </div>
      )}
      {outcomes && (
        <dl className="grid grid-cols-3 divide-x rounded-lg bg-muted py-3 text-center" aria-label="本次成果">
          {[
            { label: '新增阅读', value: outcomes.reads },
            { label: '新增点赞', value: outcomes.likes },
            { label: '新增积分', value: outcomes.points },
          ].map(({ label, value }) => (
            <div key={label} className="flex min-w-0 flex-col-reverse gap-1 px-1">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd
                title={value}
                className={cn(
                  'truncate font-semibold tabular-nums',
                  value.length > 8 ? 'text-sm' : 'text-lg',
                  'leading-none'
                )}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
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
      {issueCount > 0 && !issues.length && (
        <p className="text-xs text-muted-foreground">
          {issueCount} 篇未确认，未保留文章链接，请回原列表核对。
        </p>
      )}
      {issues.length > 0 && (
        <Collapsible className="group rounded-md bg-muted px-3 text-[13px]">
          <CollapsibleTrigger className="flex w-full items-center justify-between py-2 font-medium">
            查看未确认记录（{issueCount}）
            <ChevronDown
              className={cn(
                'size-4 transition-transform duration-250 ease-out',
                // Base UI 测量高度前就会更新 aria-expanded，跟随内容的过渡状态可让箭头同步旋转。
                'group-has-[[data-slot=collapsible-content]:not([data-starting-style],[data-ending-style])]:rotate-180'
              )}
            />
          </CollapsibleTrigger>
          <CollapsibleContent
            className={cn(
              'h-(--collapsible-panel-height) overflow-hidden transition-[height] duration-250 ease-out',
              'data-starting-style:h-0 data-ending-style:h-0'
            )}
          >
            {issuesTruncated && (
              <p className="text-xs text-muted-foreground">仅显示最近 {issues.length} 条</p>
            )}
            <ul className="divide-y pb-2">
              {issues.map(({ title, url }) => (
                <li key={url}>
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <a
                          href={url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="block truncate rounded-sm py-1.5 text-foreground/80 underline-offset-4 hover:text-foreground hover:underline focus-visible:underline"
                        >
                          {title}
                        </a>
                      }
                    />
                    <TooltipContent role="tooltip" className="max-w-[min(320px,90vw)]">
                      {title}
                    </TooltipContent>
                  </Tooltip>
                </li>
              ))}
            </ul>
          </CollapsibleContent>
        </Collapsible>
      )}
    </>
  );
}
