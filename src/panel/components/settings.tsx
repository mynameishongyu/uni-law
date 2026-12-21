import { useLayoutEffect, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select';
import { Switch } from '@/components/ui/switch';
import type { PanelView, Settings } from '@/panel/view-model';

const conditions = {
  delta: '从启动时的区间分数起算，含同一账号的其他操作。',
  total: '起止日期都选今天，积分类型选全部积分。',
  range: '查询区间需截至今天，积分类型选全部积分。',
};

type Props = {
  settings: Settings;
  update: (settings: Settings) => void;
  visible: boolean;
  configuring: boolean;
  view: PanelView;
  clearInputError: () => void;
};

export function TaskSettings({ settings, update, visible, configuring, view, clearInputError }: Props) {
  const { target, kind, multi, includeRead, explicitScope } = settings;
  const targetRef = useRef<HTMLInputElement>(null);
  const showHelp = visible ? !!target.trim() : view.mode === 'paused' && !!view.display.scoreText;

  useLayoutEffect(() => {
    if (!configuring) return;
    const input = targetRef.current;
    input?.focus({ preventScroll: true });
    input?.scrollIntoView({ block: 'nearest' });
  }, [configuring]);

  function editTarget(value: string) {
    update({ ...settings, target: value, multi: explicitScope ? multi : !!value.trim() });
    clearInputError();
  }

  return (
    <>
      {showHelp && (
        <div className="rounded-md bg-muted px-3 py-2 text-xs leading-relaxed text-muted-foreground">
          自动核对
          <a
            href="#/work/points"
            target="_blank"
            rel="noopener"
            className="font-medium text-primary underline underline-offset-2"
          >
            我的积分
          </a>
          。{conditions[kind]}按篇结算，可能超出目标。
        </div>
      )}
      <div id="options" hidden={!visible} className="space-y-3.5">
        <div className="grid grid-cols-[1fr_1.2fr] gap-3">
          <div className="min-w-0 space-y-2">
            <Label htmlFor="kind">计分方式</Label>
            <NativeSelect
              className="w-full"
              id="kind"
              value={kind}
              onChange={e => update({ ...settings, kind: e.target.value as Settings['kind'] })}
            >
              <NativeSelectOption value="delta">本次新增</NativeSelectOption>
              <NativeSelectOption value="total">当日总分</NativeSelectOption>
              <NativeSelectOption value="range">区间总分</NativeSelectOption>
            </NativeSelect>
          </div>
          <div className="min-w-0 space-y-2">
            <Label htmlFor="target">
              目标分数<span className="text-xs font-normal text-muted-foreground">选填</span>
            </Label>
            <div className="relative">
              <Input
                id="target"
                ref={targetRef}
                inputMode="numeric"
                autoComplete="off"
                placeholder="不限制"
                className="pr-8 text-sm"
                maxLength={22}
                value={target}
                aria-invalid={view.inputError || undefined}
                onChange={e => editTarget(e.target.value)}
              />
              <span className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-xs text-muted-foreground">
                分
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="multi" id="multi-label">
            到达末页后自动切换到下一栏目
          </Label>
          <Switch
            id="multi"
            aria-labelledby="multi-label"
            checked={multi}
            onCheckedChange={value => update({ ...settings, multi: value, explicitScope: true })}
          />
        </div>
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor="include-read" id="include-label">
            已读文章也核对点赞
          </Label>
          <Switch
            id="include-read"
            aria-labelledby="include-label"
            checked={includeRead}
            aria-describedby="scope-note"
            onCheckedChange={value => update({ ...settings, includeRead: value })}
          />
        </div>
      </div>
    </>
  );
}
