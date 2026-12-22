import geist from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?inline';
import { createRoot } from 'react-dom/client';
import styles from '@/assets/styles/panel.css?inline';
import { PanelDialog } from '@/panel/components/panel-dialog';
import { Panel, type PanelActions } from './app';
import {
  type Connection,
  type PanelTask,
  panelView,
  type Settings,
  type Snapshot,
  type TaskState,
} from './view-model';

const defaults: Settings = { target: '', kind: 'delta', multi: false, includeRead: true };

export function createPanel(manifest: chrome.runtime.Manifest, actions: PanelActions) {
  const host = document.createElement('div');
  host.style.cssText =
    'all:initial;position:fixed;z-index:2147483646;left:min(16px,3vw);bottom:min(18px,3vh);';
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = styles;
  const container = document.createElement('div');
  const overlays = document.createElement('div');
  overlays.lang = 'zh-CN';
  overlays.className = 'dark';
  const font = new FontFace('uni-law Geist', `url(${geist})`, { weight: '100 900', display: 'swap' });
  document.fonts.add(font);
  shadow.append(style, container, overlays);
  const root = createRoot(container);
  document.body.append(host);

  let revision = 0;
  let settings = defaults;
  let lastView = '';
  return {
    draw(snapshot: Snapshot, state: TaskState, connection: Connection) {
      const view = panelView(snapshot, state, connection);
      const key = JSON.stringify([revision, view, connection.ready, connection.temporary]);
      if (lastView === key) return;
      lastView = key;
      host.style.display = 'block';
      root.render(
        <PanelDialog
          key={revision}
          container={overlays}
          version={manifest.version}
          request={actions.historyRequest}
        >
          <Panel
            manifest={manifest}
            actions={actions}
            view={view}
            connection={connection}
            initialSettings={settings}
          />
        </PanelDialog>
      );
    },
    restore(task: PanelTask) {
      revision++;
      settings = {
        target: String(task.goal?.target ?? ''),
        kind: task.goal?.kind || 'delta',
        multi: task.multi,
        includeRead: task.includeRead,
        explicitScope: true,
      };
    },
    reset() {
      revision++;
      settings = defaults;
      host.style.display = 'none';
      root.render(null);
    },
    destroy() {
      root.unmount();
      document.fonts.delete(font);
      host.remove();
    },
  };
}
