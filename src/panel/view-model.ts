import type { Stats } from '@/protocol';
import { goals } from '@/task/goals';
import { skippedCount, unresolvedReads } from '@/task/receipts';
import { elapsedTime, type Mode, remainingArticles, type TaskClock, type TaskOptions } from '@/task/state';
import type { Goal, HistoryRow, OutcomeCounts, ProgressSnapshot } from '@/types/storage';

export type Settings = Required<TaskOptions> & { explicitScope?: boolean };
export type Connection = { ready: boolean; temporary?: boolean; message?: string };
export type PanelTask = TaskClock &
  Pick<
    ProgressSnapshot,
    | 'page'
    | 'columnLabel'
    | 'pageChecks'
    | 'cursor'
    | 'size'
    | 'includeRead'
    | 'multi'
    | 'missingIds'
    | 'skipped'
    | 'skippedColumns'
  > & {
    mode: Exclude<Mode, 'idle'>;
    stats: Stats;
    goal?: Goal | null;
    reached?: boolean;
    hint: string;
    saveMessage?: string;
    visited: Set<string>;
    place?: { section: string; label: string } | null;
  };
export type Snapshot = {
  page: string;
  columnLabel: string;
  list: unknown[];
  count: number;
  valid: boolean;
  empty: boolean;
  readFlags: boolean[];
};
export type TaskState = { task: PanelTask | null; notice: string; inputError: boolean; ending?: boolean };
export type PanelView = ReturnType<typeof panelView>;

export const goalModes = {
  delta: { label: '新增', help: '从任务启动时的分数起算。' },
  total: { label: '总分', help: '按所选日期内的全部积分计算，结束日期选今天。' },
} satisfies Record<Goal['kind'], { label: string; help: string }>;

const pointsPerArticle = 10;
const secondsPerArticle = 10;

export function estimateDuration({ kind, target }: Settings) {
  if (kind !== 'delta') return '';
  const points = goals.parseTarget(target);
  if (!points) return '';
  const seconds = Math.ceil(points / pointsPerArticle) * secondsPerArticle;
  const duration =
    seconds < 60
      ? `${seconds} 秒`
      : seconds < 3600
        ? `${Math.round(seconds / 60)} 分钟`
        : seconds < 86400
          ? `${Math.round(seconds / 360) / 10} 小时`
          : '1 天以上';
  return `预计 ${duration}`;
}

const fmt = (n: number) => n.toLocaleString('zh-CN');
function goalView(g: Goal & { target: number }) {
  const progress = goals.progress(g),
    remaining = goals.remaining(g);
  const type = goalModes[g.kind].label,
    ready = g.base !== null,
    limit = fmt(g.target);
  const gap = !ready ? '等待起始分数' : remaining ? `还差 ${fmt(remaining)} 分` : '已达标';
  const start = g.range?.start ?? g.date;
  const when = ready && start !== g.date ? `${start} 至 ${g.date}` : g.date;
  const totals =
    g.base !== null && g.total !== null ? `起始 ${fmt(g.base)} 分 · 当前 ${fmt(g.total)} 分` : '';
  const scoreText = ready
    ? `${type} ${fmt(progress)} / ${limit} 分 · ${gap}\n${when}\n${totals}`
    : `${type}目标 ${limit} 分 · ${gap}`;
  const short = (date: string) => date.slice(5).replace('-', '/');
  const period =
    !ready || start === g.date || start.slice(0, 4) !== g.date.slice(0, 4)
      ? when
      : `${short(start)} – ${short(g.date)}`;
  return {
    scoreText,
    caption: type,
    progressLabel: type,
    position: '',
    phrase: false,
    segmented: false,
    gap: ready && !remaining ? (progress > g.target ? `超出 ${fmt(progress - g.target)} 分` : '') : gap,
    value: ready ? fmt(progress) : '—',
    unit: `/ ${limit} 分`,
    done: ready ? progress : 0,
    total: g.target,
    subline: totals,
    period,
    periodTitle: when,
  };
}

function formatElapsed(ms: number) {
  const seconds = Math.floor(ms / 1000);
  return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map(value => String(value).padStart(2, '0'))
    .join(':');
}

function taskLabel(task: PanelTask) {
  if (task.mode === 'paused') return '已暂停';
  if (task.mode !== 'done') return '运行中';
  if (goals.hasTarget(task.goal)) return task.reached ? '已达标' : '未达标';
  return task.stats.missed ||
    skippedCount(task) ||
    task.skippedColumns ||
    unresolvedReads(task.stats.outcomes)
    ? '待核对'
    : '已完成';
}

function formatOutcomes(outcomes: OutcomeCounts | undefined, gain: number | null, missing = '未获取') {
  return {
    reads: outcomes ? fmt(outcomes.reads) : '—',
    likes: outcomes ? fmt(outcomes.likes) : '—',
    points: gain === null ? missing : gain > 0 ? `+${fmt(gain)}` : fmt(gain),
  };
}

function historyTime(at: number, now: Date) {
  const date = new Date(at);
  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const pad = (n: number) => String(n).padStart(2, '0');
  const clock = [date.getHours(), date.getMinutes(), date.getSeconds()].map(pad).join(':');
  const day = `${pad(date.getMonth() + 1)}/${pad(date.getDate())}`;
  const full = `${date.getFullYear()}/${day}`;
  const label =
    date.toDateString() === now.toDateString()
      ? '今天'
      : date.toDateString() === yesterday.toDateString()
        ? '昨天'
        : date.getFullYear() === now.getFullYear()
          ? day
          : full;
  return { short: `${label} ${clock}`, title: `${full} ${clock}`, iso: date.toISOString() };
}

function pauseLabel({ pauseKind, reason }: HistoryRow) {
  if (pauseKind) return pauseKind === 'manual' ? '手动暂停' : '自动暂停';
  // 仅旧历史需要通过提示文字兼容暂停来源。
  if (!reason || reason === '任务已暂停。') return '已暂停';
  return reason.startsWith('手动暂停') ? '手动暂停' : '自动暂停';
}

export function historyView(row: HistoryRow, now: Date) {
  const { column, page, reason, missed, outcomes } = row;
  const status = row.status === '已暂停' ? pauseLabel(row) : row.status;
  const showReason =
    !['手动暂停', '运行中', '已达标', '已完成'].includes(status) &&
    reason !== '任务已暂停。' &&
    reason !== '任务已停止。';
  const review = outcomes && missed ? `有 ${fmt(missed)} 篇文章待核对。` : '';
  const reads = row.unverifiedReads ? `有 ${fmt(row.unverifiedReads)} 篇阅读待核对。` : '';
  return {
    position: `${column ? `${column} · ` : ''}第 ${page} 页`,
    status,
    time: historyTime(row.at, now),
    outcomes: outcomes && formatOutcomes(outcomes, outcomes.points),
    note: [showReason && reason, review, reads, row.skippedColumns && `跳过 ${row.skippedColumns} 个栏目。`]
      .filter(Boolean)
      .join(' '),
  };
}

function articleView(s: Snapshot, t: PanelTask | null) {
  const active = t?.pageChecks && !goals.hasTarget(t.goal) && t.mode !== 'done' ? t : null;
  const column = t?.place?.label || active?.columnLabel || s.columnLabel;
  const number = active?.page ?? s.page;
  const page = number ? `第 ${number} 页` : '读取中';
  const position = column ? `${column} · ${page}` : page;
  // 翻页加载时，列表里可能还留着上一页的文章。
  const total = active?.pageChecks?.total ?? (s.valid ? s.list.length : 0);
  const count = active?.pageChecks ? active.stats.confirmed - active.pageChecks.confirmedBefore : s.count;
  const done = Math.min(total, Math.max(0, count));
  const status = active ? '已核对' : '已读';
  const progressLabel = `本页${status}`;
  const empty = active?.size ? '本页无需核对' : s.valid && s.empty ? '暂无文章' : '正在读取列表';
  const summary = !total
    ? `${page} · ${empty}`
    : active
      ? `${page} · ${progressLabel} ${done} / ${total} 篇`
      : `${page} · 当前页 ${total} 篇 · 已读 ${done} 篇`;
  return {
    summary,
    position,
    progressLabel,
    value: total ? done : empty,
    unit: total ? `/ ${total} 篇${status}` : '',
    done,
    total,
    phrase: !total,
    segmented: !!total,
  };
}

function taskSummary(
  s: Snapshot,
  { task: t, notice }: TaskState,
  connection: Connection,
  pageSummary: string
) {
  let label = '未运行',
    hint: string;
  const lines = [pageSummary];
  if (t) {
    const { pending, confirmed, missed } = t.stats;
    const left = remainingArticles(t, s.readFlags);
    label = taskLabel(t);
    if (t.place) lines.unshift(t.place.label);
    if (t.mode === 'done' && t.reached) {
      if (left) lines.push(`已停止，本页剩余 ${left} 篇未处理。`);
    } else lines.push(`本页待处理 ${left} 篇 · 后台 ${pending} 篇`);
    hint = t.saveMessage || t.hint;
    lines.push(`累计确认 ${confirmed} 篇 · 未确认 ${missed + skippedCount(t)} 篇`, hint);
  } else {
    hint =
      connection.message ||
      notice ||
      (!s.valid
        ? '等待文章和页码加载'
        : s.empty
          ? '本栏目暂无文章，可开启自动切换栏目。'
          : connection.temporary
            ? '暂未识别账号，进度仅保留在本标签页。'
            : '');
    if (hint) lines.push(hint);
  }
  return { label, hint, summary: lines.join('\n') };
}

const buttons = {
  idle: ['Play', '开始'],
  running: ['Pause', '暂停'],
  paused: ['Play', '继续任务'],
  done: ['RotateCcw', '从当前页重新开始'],
} as const;

export function panelView(s: Snapshot, state: TaskState, connection: Connection) {
  const { task: t, notice, inputError } = state;
  const mode = t?.mode || 'idle';
  const action = mode === 'running' || mode === 'paused' ? mode : '';
  const issueCount = t ? t.stats.missed + skippedCount(t) : 0;
  const warn = t
    ? Boolean(issueCount || t.skippedColumns || t.mode === 'paused' || t.reached === false)
    : Boolean(notice);
  const { summary: pageSummary, ...articles } = articleView(s, t);
  const { label, summary, hint } = taskSummary(s, state, connection, pageSummary);
  const context = goals.hasTarget(t?.goal)
    ? { text: articles.position, detail: s.valid ? `已读 ${s.count}/${s.list.length}` : '正在读取列表' }
    : null;
  const issues = t?.stats.records ?? [];
  const checking = t?.goal && !t.goal.unavailable && mode === 'running';
  return {
    mode,
    button: buttons[mode],
    disabled: !!state.ending || (!action && !s.valid) || (!t && !connection.ready),
    inputError: !t && inputError,
    issueCount,
    issues,
    issuesTruncated: issueCount > issues.length,
    context,
    outcomes: t && formatOutcomes(t.stats.outcomes, goals.gain(t.goal), checking ? '查询中' : '未获取'),
    display: {
      caption: '',
      gap: '',
      period: '',
      periodTitle: '',
      subline: '',
      scoreText: '',
      label,
      elapsed: t && action ? formatElapsed(elapsedTime(t, Date.now())) : '',
      summary,
      action,
      tone: warn ? 'warn' : t ? 'good' : '',
      hint,
      ...(goals.hasTarget(t?.goal) ? goalView(t.goal) : articles),
    },
  } as const;
}
