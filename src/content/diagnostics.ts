import { skippedCount, unresolvedReads } from '@/task/receipts';
import type { HistoryRow } from '@/types/storage';
import { version } from '../../package.json';
import type { Task } from './types';

type Step =
  | '开始'
  | '定位原页'
  | '继续'
  | '查询积分'
  | '积分查询失败'
  | '重连积分页'
  | '重连任务后台'
  | '重试文章'
  | '跳过异常文章'
  | '核对开页结果'
  | '释放超时详情'
  | '延后核对已读'
  | '打开详情'
  | '已派发'
  | '收到回执'
  | '等待详情回执'
  | '等待输入结束'
  | '等待列表加载'
  | '等待已读标记'
  | '刷新列表'
  | '重新查询'
  | '恢复栏目'
  | '恢复页码'
  | '确认原列表'
  | '重试翻页'
  | '重试切栏'
  | '重新加载列表'
  | '跳过异常栏目'
  | '待处理文章移出本页'
  | '按文章编号重新核对'
  | '翻页'
  | '切换栏目'
  | '列表就绪'
  | '未取得后台状态'
  | '回执校验失败'
  | '保存进度失败'
  | '检查延迟'
  | '页面离开'
  | '自动暂停'
  | '停止';

const seconds = (ms: number) => Math.max(0, Math.floor(ms / 1000));

// 只接受固定步骤和计数，禁止传入 hint、文章标题、链接、账号或原始异常。
export function trace(t: Task, step: Step) {
  t.trace ??= [];
  const delay = step === '检查延迟' ? ` ${seconds(t.tickGap ?? 0)} 秒` : '';
  const text = `${globalThis.document?.hidden ? '后台' : '前台'} P${t.page} ${t.cursor}/${t.size} ${step}${delay} · 在途 ${t.stats.pending}`;
  if (t.trace.at(-1)?.text === text) return;
  t.trace.push({ at: Date.now(), text });
  if (t.trace.length > 12) t.trace.shift();
}

export function diagnostic(t: Task) {
  if (!globalThis.document) return;
  const parts = [document.hidden ? '列表在后台' : '列表在前台'];
  const p = t.position;
  const now = Date.now();
  if (t.mode === 'paused') parts.push('此前已暂停');
  else if (p.kind === 'locate') parts.push(`定位原页已等待 ${seconds(now - p.since)} 秒`);
  else if (p.kind !== 'ready') {
    const action =
      p.kind === 'flip' ? `翻到第 ${p.target} 页` : p.kind === 'switch' ? '切换栏目' : '刷新列表';
    parts.push(`${action}已等待 ${seconds(now - p.at)} 秒`);
  } else if (t.invalidAt) parts.push(`等待列表加载 ${seconds(now - t.invalidAt)} 秒`);
  else if (t.waitRead) parts.push(`已等待 ${seconds(now - t.waitRead)} 秒，查询 ${t.readQueries ?? 0} 次`);
  else if (t.stats.pending) {
    parts.push(`${t.stats.pending} 篇未返回`);
    if (now - t.lastProgress >= 5000) parts.push(`${seconds(now - t.lastProgress)} 秒无进展`);
  }
  if (t.tickGap !== undefined) parts.push(`检查间隔 ${seconds(t.tickGap)} 秒`);
  if (t.verification && (p.kind === 'query' || p.kind === 'locate')) parts.push(t.verification);
  if (p.kind === 'query') parts.push(`查询 ${t.readQueries ?? 0} 次，跳页 ${p.tries} 次`);
  if (p.kind === 'locate') parts.push(`跳页 ${p.jumped ? 1 : 0} 次`);
  const { confirmed, missed, pending, outcomes } = t.stats;
  const clock = (at: number) => new Date(at).toTimeString().slice(0, 8);
  return [
    `uni-law v${version} · ${new Date(now).toLocaleString('zh-CN')} · 第 ${t.page} 页 · 游标 ${t.cursor}/${t.size}`,
    [
      t.goal?.target ? '有积分目标' : '不限分',
      t.multi ? '跨栏目' : '单栏目',
      t.includeRead ? '含已读' : '仅未读',
    ].join(' · '),
    parts.join(' · '),
    `在途 ${pending} · 已确认 ${confirmed} · 未确认 ${missed + skippedCount(t)} · 待核对已读 ${unresolvedReads(outcomes)} · 跳过栏目 ${t.skippedColumns ?? 0}`,
    ...(t.trace ?? []).map(({ at, text }) => `${clock(at)} ${text}`),
  ]
    .join('\n')
    .slice(0, 2048);
}

// 栏目名称可能来自页面，分享时省略。
function safeReason(reason: string) {
  return reason.replace(/「.*」/gs, '该项').replace(/https?:\/\/\S+/gi, '[链接]');
}

export function withEvents(log: string, row?: HistoryRow) {
  if (!row?.events?.length) return log;
  const events = row.events.map(({ at, page, status, reason }) =>
    [new Date(at).toLocaleString('zh-CN'), `P${page}`, status, safeReason(reason)].filter(Boolean).join(' · ')
  );
  return [log, '最近的状态变化', ...events].join('\n');
}

export function report(status: string, detail: string, reason = '') {
  return [status, safeReason(reason), detail].filter(Boolean).join('\n');
}
