import { HistoryIcon, Trash2, X } from 'lucide-react';
import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import type { PanelActions } from '@/panel/app';
import type { Connection } from '@/panel/view-model';
import type { HistoryRow } from '@/types/storage';

type RequestProps = { request: PanelActions['historyRequest'] };

function Record({ row }: { row: HistoryRow }) {
  return (
    <li className="space-y-1 py-3 text-xs leading-relaxed text-muted-foreground">
      <div className="flex items-center justify-between gap-2">
        <strong className="text-foreground">{row.status}</strong>
        <time>{new Date(row.at).toLocaleString('zh-CN', { hour12: false })}</time>
      </div>
      <p className="font-semibold text-foreground">
        {`${row.column ? `${row.column} · ` : ''}第 ${row.page} 页`}
      </p>
      <p>{row.reason}</p>
      <p>{`已确认 ${row.confirmed} 篇 · 未确认 ${row.missed} 篇`}</p>
    </li>
  );
}

function HistoryContent({ request, back }: RequestProps & { back: RefObject<HTMLButtonElement | null> }) {
  const cancel = useRef<HTMLButtonElement>(null);
  const [data, setData] = useState<{ scope: string; rows: HistoryRow[] } | null>(null);
  const [message, setMessage] = useState('正在读取历史记录…');
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);
  const temporary = data?.scope.startsWith('tab:');

  useEffect(() => {
    let current = true;
    request('history').then(result => {
      if (!current) return;
      if (!result) return setMessage('读取失败，请关闭后重试。');
      setData(result);
      setMessage(result.rows.length ? '' : '暂无历史记录');
    });
    return () => {
      current = false;
    };
  }, [request]);

  async function clear() {
    if (!confirming || !data?.scope || clearing) return;
    setClearing(true);
    const ok = await request('clear-history', { scope: data.scope, confirmed: true });
    setConfirming(false);
    setClearing(false);
    if (!ok) return setMessage('未能清空历史记录，请重试。');
    setData({ ...data, rows: [] });
    setMessage('历史记录已清空');
  }

  return (
    <>
      <div className="flex items-center gap-2">
        <DialogTitle className="mr-auto text-lg font-semibold">历史记录</DialogTitle>
        {!!data?.rows.length && (
          <AlertDialog open={confirming} onOpenChange={setConfirming}>
            <AlertDialogTrigger render={<Button variant="ghost" size="sm" />}>
              <Trash2 />
              清空历史
            </AlertDialogTrigger>
            <AlertDialogContent
              initialFocus={cancel}
              finalFocus={back}
              className="max-h-[90dvh] w-[min(356px,92vw)] gap-4 overflow-auto"
            >
              <AlertDialogTitle>确认清空历史记录？</AlertDialogTitle>
              <AlertDialogDescription className="leading-relaxed">
                将永久删除{temporary ? '本标签页' : '当前账号在本机'}的所有历史记录，清空后无法恢复。
                当前任务和恢复进度会保留，平台上的已读状态、点赞和积分不受影响。
              </AlertDialogDescription>
              <div className="flex justify-end gap-2">
                <AlertDialogCancel ref={cancel} disabled={clearing}>
                  取消
                </AlertDialogCancel>
                <AlertDialogAction variant="destructive" disabled={clearing} onClick={clear}>
                  确认清空
                </AlertDialogAction>
              </div>
            </AlertDialogContent>
          </AlertDialog>
        )}
        <DialogClose ref={back} render={<Button variant="ghost" size="icon-sm" />} aria-label="关闭历史记录">
          <X />
        </DialogClose>
      </div>
      <DialogDescription className="text-xs">
        {data &&
          (temporary
            ? '未识别到账号，仅保留本标签页最近 100 条记录。'
            : '仅在本机保存当前账号最近 100 条记录。')}
      </DialogDescription>
      <div className="min-h-0 overflow-auto overscroll-contain border-t">
        <p role="status" className="py-6 text-center text-muted-foreground empty:hidden">
          {message}
        </p>
        <ol className="divide-y">
          {data?.rows.map((row, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 弹窗展示不可变快照，记录允许时间和内容完全重复，仅支持整批清空。
            <Record key={index} row={row} />
          ))}
        </ol>
      </div>
    </>
  );
}

export function HistoryTrigger({ connection }: { connection: Connection }) {
  return (
    <DialogTrigger
      id="history-trigger"
      render={<Button variant="ghost" size="sm" className="ml-auto px-1.5 text-xs" />}
      disabled={!connection.ready}
      aria-label="历史记录"
      title={connection.temporary ? '历史记录（仅本标签页）' : '历史记录'}
    >
      <HistoryIcon />
      历史
    </DialogTrigger>
  );
}

// Base UI 的嵌套 Portal 沿用父容器，让历史、确认框和提示都留在面板的 Shadow DOM 内。
export function HistoryDialog({
  request,
  container,
  children,
}: RequestProps & {
  container: HTMLElement;
  children: ReactNode;
}) {
  const back = useRef<HTMLButtonElement>(null);
  // 退出动画尚未结束就再次打开时，也重新读取当前账号的历史。
  const [revision, setRevision] = useState(0);
  return (
    <Dialog
      onOpenChange={open => {
        if (open) setRevision(n => n + 1);
      }}
    >
      <DialogPortal container={container} keepMounted>
        {children}
        <DialogContent
          initialFocus={back}
          showCloseButton={false}
          finalFocus={() => container.querySelector<HTMLButtonElement>('#history-trigger')}
          className="max-h-[88dvh] w-[min(390px,92vw)] grid-rows-[auto_auto_minmax(0,1fr)] gap-2 data-[nested-dialog-open]:invisible"
        >
          <HistoryContent key={revision} request={request} back={back} />
        </DialogContent>
      </DialogPortal>
    </Dialog>
  );
}
