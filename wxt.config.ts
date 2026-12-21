import { join } from 'node:path';
import tailwindcss from '@tailwindcss/postcss';
import { defineConfig } from 'wxt';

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
  // 开发时由维护者在自己的测试配置中加载扩展。
  webExt: { disabled: true },
  manifestVersion: 3,
  hooks: {
    'entrypoints:resolved'(wxt, entries) {
      // 旧版用户会原地替换解压目录。保持已注册的 Service Worker 地址，避免升级后后台无法唤醒。
      const worker = entries.find(entry => entry.type === 'background');
      if (!worker || wxt.config.command === 'serve') return;
      worker.outputDir = join(wxt.config.outDir, 'src/background');
      worker.name = 'worker';
    },
  },
  manifest: {
    name: 'UniLaw · 法治学习助手',
    short_name: 'UniLaw',
    description:
      '按栏目验收，达到目标分数后自动停止。支持保存进度、中断恢复和查看本地任务历史。手动接管的详情页不会自动关闭。',
    icons: { ...commonIcons, 128: 'icons/icon-128.png' },
    action: {
      default_icon: { ...commonIcons, 20: 'icons/icon-20.png', 24: 'icons/icon-24.png' },
    },
    permissions: ['storage'],
  },
});
