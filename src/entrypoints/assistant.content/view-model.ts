import type { Goal } from '../../types/storage.ts';
import { goals } from './task/goals';

export type Settings = {
  target: string;
  kind: Goal['kind'];
  multi: boolean;
  includeRead: boolean;
  explicitScope?: boolean;
};

export type Connection = { ready: boolean; temporary?: boolean; message?: string };
type Stats = { pending: number; confirmed: number; missed: number; records?: string[] };
export type PanelTask = {
  mode: 'running' | 'paused' | 'done';
  cursor: number;
  size: number;
  stats: Stats;
  goal?: Goal|null;
  includeRead: boolean;
  multi: boolean;
  reached?: boolean;
  hint: string;
  saveMessage?: string;
  visited: Set<string>;
  place?: { section: string; label: string }|null;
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
export type TaskState = { task: PanelTask | null; notice: string; inputError: boolean };
export type PanelView = ReturnType<typeof panelView>;

// 纯计算，面板文字、读屏摘要和折叠状态共用同一份任务快照。
const types = { delta: '本次新增', total: '当日总分', range: '区间总分' };
const fmt = (n: number) => n.toLocaleString('zh-CN');
function goalView(g: Goal) {
  const progress = goals.progress(g),
    remaining = goals.remaining(g);
  const type = types[g.kind],
    ready = g.base !== null,
    limit = fmt(g.target);
  const gap = !ready ? '等待起始分数' : remaining ? '还差 ' + fmt(remaining) + ' 分' : '已达标';
  const start = g.range?.start ?? g.date;
  const when = ready && start !== g.date ? start + ' 至 ' + g.date : g.date;
  const totals = g.base!==null && g.total!==null ? '起始 ' + fmt(g.base) + ' 分 · 当前 ' + fmt(g.total) + ' 分' : '';
  const scoreText = ready
    ? type + ' ' + fmt(progress) + ' / ' + limit + ' 分 · ' + gap + '\n' + when + '\n' + totals
    : type + '目标 ' + limit + ' 分 · ' + gap;
  const short = (date: string) => date.slice(5).replace('-', '/');
  const period =
    !ready || start === g.date || start.slice(0, 4) !== g.date.slice(0, 4)
      ? when
      : short(start) + ' – ' + short(g.date);
  return {
    scoreText,
    caption: type,
    gap: ready && !remaining ? (progress > g.target ? '超出 ' + fmt(progress - g.target) + ' 分' : '') : gap,
    value: ready ? fmt(progress) : '—',
    unit: '/ ' + limit + ' 分',
    done: ready ? progress : 0,
    total: g.target,
    subline: totals,
    period,
    periodTitle: when,
    mini: !ready
      ? '查询中'
      : remaining > 999999
        ? '已完成 ' + Math.floor((100 * progress) / g.target) + '%'
        : remaining
          ? gap
          : fmt(progress) + ' 分',
  };
}

function taskLabel(task: PanelTask) {
  if (task.mode === 'paused') return '已暂停';
  if (task.mode !== 'done') return '运行中';
  if (task.goal) return task.reached ? '已达标' : '未达标';
  return task.stats.missed ? '待核对' : '已完成';
}

function taskSummary(s: Snapshot, t: PanelTask | null, connection: Connection, notice: string) {
  let left = 0, label = '未运行', hint: string;
  const lines = [
    (s.page ? '第 ' + s.page + ' 页 · ' : '') + '当前页 ' + s.list.length + ' 篇 · 已读 ' + s.count + ' 篇',
  ];
  if (t) {
    const { pending, confirmed, missed } = t.stats;
    left = t.includeRead
      ? Math.max(0, t.size - t.cursor)
      : s.readFlags.slice(t.cursor, t.size).filter(read => !read).length;
    label = taskLabel(t);
    if (t.place)
      lines.unshift(t.place.section + ' › ' + t.place.label + ' · 第 ' + t.visited.size + ' 个栏目');
    if (t.mode === 'done' && t.reached) {
      if (left) lines.push('已停止，本页剩余 ' + left + ' 篇未处理。');
    } else lines.push('本页待处理 ' + left + ' 篇 · 后台 ' + pending + ' 篇');
    hint = t.saveMessage || t.hint;
    lines.push('累计确认 ' + confirmed + ' 篇 · 未确认 ' + missed + ' 篇', hint);
  } else {
    hint =
      connection?.message ||
      notice ||
      (!s.valid
        ? '等待文章和页码加载'
        : s.empty
          ? '本栏目暂无文章，可开启自动切换栏目。'
          : connection?.temporary
            ? '暂未识别账号，进度仅保留在本标签页。'
            : '');
    if (hint) lines.push(hint);
  }
  return { left, label, hint, summary: lines.join('\n') };
}

function issueText(stats?: Stats) {
  if (!stats?.missed) return '';
  const { missed, records = [] } = stats;
  const prefix = missed > records.length ? '仅显示最近 ' + records.length + ' 条\n' : '';
  return prefix + records.join('\n');
}

const buttons = {
  idle: ['Play', '开启自动化'],
  running: ['Pause', '暂停自动化'],
  paused: ['Play', '继续任务'],
  done: ['RotateCcw', '从当前页重新开始'],
} as const;

export function panelView(s: Snapshot, { task: t, notice, inputError }: TaskState, connection: Connection) {
  const mode:import("@/task/state").Mode = t?.mode || 'idle';
  const action = mode === 'running' || mode === 'paused' ? mode : '';
  const { left, label, summary, hint } = taskSummary(s, t, connection, notice);
  const warn = t ? Boolean(t.stats.missed || t.mode === 'paused' || t.reached === false) : Boolean(notice);
  const column = t?.place?.label || s.columnLabel;
  const page = s.page ? '第 ' + s.page + ' 页' : '读取中';
  const position = column ? column + ' · ' + page : page;
  const n = s.list.length;
  const plain = n
    ? {
        value: s.count,
        unit: '/ ' + n + ' 篇已读',
        done: s.count,
        total: n,
        segmented: true,
        position,
        mini: t ? '已确认 ' + fmt(t.stats.confirmed) + ' 篇' : s.count + '/' + n + ' 已读',
      }
    : { value: s.empty ? '暂无文章' : '正在读取列表', phrase: true, position, mini: page };
  const order = t?.place && '第 ' + t.visited.size + ' 个栏目';
  const context = t?.goal || t?.place
    ? {
        text: t.goal ? position : t.place?.section,
        title: t.place ? order + ' · ' + t.place.section + ' › ' + position : position,
        detail: t.goal ? '已读 ' + s.count + '/' + n : order,
      }
    : null;
  return {
    mode: mode as import("@/task/state").Mode,
    button: buttons[mode],
    disabled: (!action && !s.valid) || Boolean(!t && connection && !connection.ready),
    inputError: !t && inputError,
    hasIssues: Boolean(t?.stats.missed),
    issues: issueText(t?.stats),
    context,
    stats: t && {
      leftLabel: mode === 'done' ? '本页剩余' : '本页待办',
      left,
      pending: fmt(t.stats.pending),
      confirmed: fmt(t.stats.confirmed),
      missed: fmt(t.stats.missed),
    },
    display: {
      caption: '', gap: '', period: '', periodTitle: '', subline: '', scoreText: '',
      phrase: false, position: '', unit: '', done: 0, total: 0, segmented: false,
      label,
      summary,
      action,
      tone: warn ? 'warn' : t ? 'good' : '',
      hint,
      caution: warn,
      ...(t?.goal ? goalView(t.goal) : plain),
    },
  };
}
