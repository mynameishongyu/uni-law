import { X } from 'lucide-react';
import type { ReactNode, RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { DialogClose, DialogTitle } from '@/components/ui/dialog';

export function PanelDialogHeader({
  title,
  back,
  children,
}: {
  title: string;
  back: RefObject<HTMLButtonElement | null>;
  children?: ReactNode;
}) {
  return (
    <div className="-mr-1.5 flex items-center gap-1">
      <DialogTitle className="mr-auto text-lg font-semibold">{title}</DialogTitle>
      {children}
      <DialogClose ref={back} render={<Button variant="ghost" size="icon-sm" />} aria-label={`关闭${title}`}>
        <X />
      </DialogClose>
    </div>
  );
}
