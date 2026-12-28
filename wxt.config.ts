import tailwindcss from '@tailwindcss/postcss';
import { defineConfig } from 'wxt';
import { name } from './package.json';

const commonIcons = {
  16: 'icons/icon-16.png',
  32: 'icons/icon-32.png',
  48: 'icons/icon-48.png',
};

export default defineConfig({
  srcDir: 'src',
  imports: false,
  modules: ['@wxt-dev/module-react'],
  vite: () => ({
    css: { postcss: { plugins: [tailwindcss()] } },
    dev: { sourcemap: { css: true } },
  }),
  webExt: { disabled: true },
  manifestVersion: 3,
  manifest: {
    name: `${name} | 法治学习助手`,
    short_name: name,
    description:
      '从智慧法治平台首页进入文章列表，按栏目核对阅读和点赞，跟踪积分目标。自动保存进度，中断后尝试恢复，可在历史记录中查看任务成果和复制诊断日志。',
    icons: { ...commonIcons, 128: 'icons/icon-128.png' },
    action: {
      default_icon: { ...commonIcons, 20: 'icons/icon-20.png', 24: 'icons/icon-24.png' },
    },
    permissions: ['storage', 'alarms'],
  },
});
