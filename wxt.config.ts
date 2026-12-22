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
    name: `${name} · 法治学习助手`,
    short_name: name,
    description:
      '按栏目验收，达到目标分数后自动停止。支持保存进度、中断恢复和查看本地任务历史。手动接管的详情页不会自动关闭。',
    icons: { ...commonIcons, 128: 'icons/icon-128.png' },
    action: {
      default_icon: { ...commonIcons, 20: 'icons/icon-20.png', 24: 'icons/icon-24.png' },
    },
    permissions: ['storage'],
  },
});
