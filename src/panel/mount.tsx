import geist from '@fontsource-variable/geist/files/geist-latin-wght-normal.woff2?inline';
import { createRoot } from 'react-dom/client';
import styles from '@/assets/styles/panel.css?inline';
import { HistoryDialog } from '@/panel/components/history';
import type { PanelActions } from './app';
import { Panel } from './app';
import type { Connection, PanelTask, Settings, Snapshot, TaskState } from './view-model';
import { panelView } from './view-model';

const defaults: Settings = { target: '', kind: 'delta', multi: false, includeRead: true };

// 每个列表文档只挂载一次。切换账号或恢复存档时重建表单，普通轮询保留输入焦点。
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
  // 使用扩展内的 Geist，不向网页或字体服务请求资源。
  const font = new FontFace('UniLaw Geist', `url(${geist})`, { weight: '100 900', display: 'swap' });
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
      // 只比较面板展示数据，不缓存页面节点或用户输入。
      const key = JSON.stringify([revision, view, connection.ready, connection.temporary]);
      if (lastView === key) return;
      lastView = key;
      host.style.display = 'block';
      root.render(
        <HistoryDialog key={revision} container={overlays} request={actions.historyRequest}>
          <Panel
            manifest={manifest}
            actions={actions}
            view={view}
            connection={connection}
            initialSettings={settings}
          />
        </HistoryDialog>
      );
    },
    restore(task: PanelTask) {
      revision++;
      settings = {
        target: task.goal ? String(task.goal.target) : '',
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
