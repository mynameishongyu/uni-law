import { HistoryIcon, Info } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogPortal,
  DialogTrigger,
} from '@/components/ui/dialog';
import type { Connection } from '@/panel/view-model';
import type { HistoryRequest } from '@/protocol';
import { cn } from '@/utils/cn';
import { PanelDialogHeader } from './dialog-header';
import { HistoryContent } from './history';

export function PanelDialogTriggers({ connection }: { connection: Connection }) {
  return (
    <>
      <DialogTrigger
        payload="version"
        render={<Button variant="ghost" size="icon-sm" />}
        aria-label="版本信息"
        title="版本信息"
      >
        <Info />
      </DialogTrigger>
      <DialogTrigger
        payload="history"
        render={<Button variant="ghost" size="icon-sm" />}
        disabled={!connection.ready}
        aria-label="历史记录"
        title={connection.temporary ? '历史记录（仅本标签页）' : '历史记录'}
      >
        <HistoryIcon />
      </DialogTrigger>
    </>
  );
}

type PanelDialogProps = {
  container: HTMLElement;
  version: string;
  request: HistoryRequest;
  children: ReactNode;
};

export function PanelDialog({ container, version, request, children }: PanelDialogProps) {
  const back = useRef<HTMLButtonElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const [revision, setRevision] = useState(0);
  return (
    <Dialog
      onOpenChange={(open, details) => {
        if (!open) return;
        trigger.current = details.trigger instanceof HTMLElement ? details.trigger : null;
        setRevision(n => n + 1);
      }}
    >
      {({ payload }) => (
        <DialogPortal container={container} keepMounted>
          {children}
          <DialogContent
            initialFocus={back}
            showCloseButton={false}
            finalFocus={trigger}
            className={cn(
              'max-h-[88dvh] w-[min(390px,92vw)] max-w-none gap-2 pt-[21px] pb-3 max-[395px]:px-4 max-[395px]:pt-4 sm:max-w-none data-[nested-dialog-open]:invisible',
              payload === 'history' && 'grid-rows-[auto_auto_minmax(0,1fr)]'
            )}
          >
            {payload === 'version' && (
              <>
                <PanelDialogHeader title="版本信息" back={back} />
                <DialogDescription className="flex items-center justify-between border-t pt-4 pb-2">
                  当前版本 <strong className="font-semibold text-foreground tabular-nums">v{version}</strong>
                </DialogDescription>
              </>
            )}
            {payload === 'history' && <HistoryContent key={revision} request={request} back={back} />}
          </DialogContent>
        </DialogPortal>
      )}
    </Dialog>
  );
}
