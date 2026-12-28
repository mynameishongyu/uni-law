import { Copy, Trash2 } from 'lucide-react';
import { type RefObject, useEffect, useRef, useState } from 'react';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { DialogDescription } from '@/components/ui/dialog';
import type { PanelActions } from '@/panel/app';
import { PanelDialogHeader } from '@/panel/components/dialog-header';
import { historyView } from '@/panel/view-model';
import type { HistoryData } from '@/protocol';
import { type HistoryRow, historyLimit } from '@/types/storage';

function HistoryItem({ row, now }: { row: HistoryRow; now: Date }) {
  const { position, status, time, outcomes, note } = historyView(row, now);

  return (
    <li className="pt-3.5 pb-[15px] text-xs leading-5 text-muted-foreground tabular-nums">
      <div className="flex items-center gap-2 max-[395px]:gap-1.5 max-[345px]:flex-wrap">
        <strong
          title={position}
          className="flex min-w-0 items-center whitespace-pre text-[13px] font-semibold text-foreground max-[345px]:text-xs"
        >
          {row.column && <span className="truncate">{row.column}</span>}
          <span className="shrink-0">{`${row.column ? ' · ' : ''}第 ${row.page} 页`}</span>
        </strong>
        <Badge variant="secondary" className="rounded-sm px-1.5 text-[11px] font-normal text-foreground/90">
          {status}
        </Badge>
        <time
          className="ml-auto shrink-0 whitespace-nowrap max-[395px]:text-[11px]"
          dateTime={time.iso}
          title={time.title}
        >
          {time.short}
        </time>
      </div>
      {outcomes ? (
        <div className="mt-2 grid grid-cols-3 gap-1 max-[345px]:text-center">
          {[
            ['新增阅读', `${outcomes.reads} 篇`],
            ['新增点赞', `${outcomes.likes} 次`],
            ['新增积分', outcomes.points],
          ].map(([label, value]) => (
            <span key={label} className="min-w-0 even:text-center min-[346px]:last:text-right">
              {label}{' '}
              <b className="inline-block max-w-full text-[13px] font-semibold text-foreground max-[345px]:block">
                {value}
              </b>
            </span>
          ))}
        </div>
      ) : (
        <p className="mt-1.5 flex flex-wrap gap-x-3.5 max-[345px]:gap-x-2">
          <span>已确认 {row.confirmed} 篇</span>
          <span>未确认 {row.missed} 篇</span>
          <span className="ml-auto">旧版记录</span>
        </p>
      )}
      {note && <p className="mt-1.5">{note}</p>}
    </li>
  );
}

function CopyLog({ read }: { read: PanelActions['diagnosticLog'] }) {
  const [label, setLabel] = useState('复制诊断日志');
  const [fallback, setFallback] = useState('');

  async function copy() {
    setFallback('');
    const log = await read();
    if (!log) return setLabel('暂无诊断日志');
    try {
      await navigator.clipboard.writeText(log);
      setLabel('已复制');
    } catch {
      setLabel('请手动复制');
      setFallback(log);
    }
  }

  return (
    <>
      <div className="flex items-center justify-between gap-1">
        <DialogDescription className="text-xs leading-[18px] max-[345px]:text-[11px]">
          仅保留最近{historyLimit}条记录
        </DialogDescription>
        <Button
          variant="ghost"
          size="xs"
          className="-mr-2"
          onClick={copy}
          onBlur={() => setLabel('复制诊断日志')}
          title="复制当前或最近一次任务的状态变化，不包含账号、文章标题和链接"
        >
          <Copy />
          <span aria-live="polite">{label}</span>
        </Button>
      </div>
      {fallback && (
        <textarea
          aria-label="诊断日志"
          className="h-24 w-full rounded-md border p-2 text-xs"
          readOnly
          value={fallback}
          onFocus={event => event.currentTarget.select()}
        />
      )}
    </>
  );
}

export function HistoryContent({
  actions: { historyRequest: request, diagnosticLog },
  back,
}: {
  actions: PanelActions;
  back: RefObject<HTMLButtonElement | null>;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const [data, setData] = useState<HistoryData | null>(null);
  const [message, setMessage] = useState('正在读取历史记录…');
  const [confirming, setConfirming] = useState(false);
  const [clearing, setClearing] = useState(false);
  const temporary = data?.scope.startsWith('tab:');
  const now = new Date();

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
      <PanelDialogHeader title="历史记录" back={back}>
        {!!data?.rows.length && (
          <AlertDialog open={confirming} onOpenChange={setConfirming}>
            <AlertDialogTrigger render={<Button variant="ghost" size="sm" className="gap-1.5 text-[13px]" />}>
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
      </PanelDialogHeader>
      <div>
        <CopyLog key={data?.rows.length} read={diagnosticLog} />
      </div>
      <div className="min-h-0 min-w-0 overflow-auto overscroll-contain border-t">
        <p role="status" className="py-6 text-center text-muted-foreground empty:hidden">
          {message}
        </p>
        <ol className="divide-y">
          {data?.rows.map((row, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: 弹窗展示不可变快照，记录允许时间和内容完全重复，仅支持整批清空。
            <HistoryItem key={index} row={row} now={now} />
          ))}
        </ol>
      </div>
    </>
  );
}
