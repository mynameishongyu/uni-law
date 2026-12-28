import { ChevronDown } from 'lucide-react';
import type { ReactNode } from 'react';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/utils/cn';
import { Owl } from './owl';

type FrameProps = {
  manifest: chrome.runtime.Manifest;
  folded: boolean;
  onToggle: () => void;
  status?: ReactNode;
  compactAction?: boolean;
  controls?: ReactNode;
  announcements?: ReactNode;
  children: ReactNode;
};

export function PanelFrame({
  manifest,
  folded,
  onToggle,
  status,
  compactAction,
  controls,
  announcements,
  children,
}: FrameProps) {
  const toggle = folded ? '展开' : '收起';
  return (
    <TooltipProvider delay={450}>
      <Card
        role="region"
        aria-label={manifest.name}
        lang="zh-CN"
        className={cn(
          'grid grid-cols-1 content-start overflow-clip [--card-spacing:0px] shadow-lg',
          status ? '[--panel-width:min(354px,94vw)]' : '[--panel-width:min(292px,94vw)]',
          'transition-[width,grid-template-rows] duration-250 ease-out',
          folded ? 'grid-rows-[auto_0fr]' : 'w-(--panel-width) grid-rows-[auto_1fr]',
          folded && (compactAction ? 'w-[min(252px,94vw)]' : 'w-[min(156px,94vw)]')
        )}
      >
        {announcements}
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
                folded && status ? '-mr-2 max-w-0 opacity-0' : 'max-w-16',
                compactAction && 'max-[360px]:hidden'
              )}
            >
              {manifest.short_name || manifest.name}
            </strong>
            <span className="sr-only">{manifest.version}</span>
            {status}
          </div>
          {controls}
          <Tooltip>
            <TooltipTrigger
              render={<Button size="icon-sm" variant="ghost" className="aria-expanded:bg-transparent" />}
              aria-expanded={!folded}
              aria-controls="panel-body"
              aria-label={toggle}
              onClick={onToggle}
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
          {children}
        </div>
      </Card>
    </TooltipProvider>
  );
}
