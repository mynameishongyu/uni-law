import { defineConfig } from 'vitest/config';
import { WxtVitest } from 'wxt/testing/vitest-plugin';

export default defineConfig({
  // 测试不启动开发服务器，跳过 WXT 在初始化时探测空闲端口。
  plugins: [WxtVitest({ dev: { server: { port: 3000, strictPort: true } } })],
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
    setupFiles: ['./tests/setup.ts'],
    restoreMocks: true,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/types/storage.ts'],
      reporter: ['text', 'html', 'json-summary'],
    },
  },
});
