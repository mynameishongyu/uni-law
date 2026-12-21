import { createRoot } from 'react-dom/client';
import { Panel } from './app.jsx';
import { panelView } from './view-model.js';
import styles from '../../assets/styles/panel.css?inline';

const defaults = { target: '', kind: 'delta', multi: false, includeRead: true };

// 每个列表文档只挂载一次。切换账号或恢复存档时重建表单，普通轮询保留输入焦点。
export function createPanel(manifest, actions) {
  const host = document.createElement('div');
  host.style.cssText = 'all:initial;position:fixed;z-index:2147483646;left:min(16px,3vw);bottom:min(18px,3vh);';
  const shadow = host.attachShadow({ mode: 'closed' });
  const style = document.createElement('style');
  style.textContent = styles;
  const container = document.createElement('div');
  shadow.append(style, container);
  const root = createRoot(container);
  document.body.append(host);

  let revision = 0;
  let settings = defaults;
  return {
    draw(snapshot, state, connection) {
      const view = panelView(snapshot, state, connection);
      host.style.display = 'block';
      root.render(
        <Panel key={revision} manifest={manifest} actions={actions} view={view}
          connection={connection} initialSettings={settings} />
      );
    },
    restore(task) {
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
      host.remove();
    },
  };
}
