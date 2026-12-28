import { ArrowRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { PanelFrame } from './panel-frame';

type Props = { manifest: chrome.runtime.Manifest; enter: () => Promise<boolean> };

export function EntryPanel({ manifest, enter }: Props) {
  const [folded, setFolded] = useState<boolean>();
  const [state, setState] = useState<'idle' | 'opening' | 'error'>('idle');

  useEffect(() => {
    chrome.storage.local.get('guideFolded').then(
      data => setFolded(data.guideFolded === true),
      () => setFolded(false)
    );
  }, []);

  function toggle() {
    setFolded(!folded);
    void chrome.storage.local.set({ guideFolded: !folded }).catch(() => {});
  }

  async function open() {
    setState('opening');
    if (!(await enter().catch(() => false))) setState('error');
  }

  if (folded === undefined) return null;
  return (
    <PanelFrame manifest={manifest} folded={folded} onToggle={toggle}>
      <div className="space-y-3.5 overflow-y-auto px-4.5 pt-2 pb-4">
        <p role="status" className="text-sm leading-relaxed text-muted-foreground">
          {state === 'error' ? '无法进入文章列表，请刷新后重试。' : '进入文章列表，开始法治学习。'}
        </p>
        <Button size="lg" className="w-full" disabled={state === 'opening'} onClick={open}>
          {state === 'opening' ? '正在进入…' : '进入文章列表'}
          <ArrowRight aria-hidden="true" />
        </Button>
      </div>
    </PanelFrame>
  );
}
