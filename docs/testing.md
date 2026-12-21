# UniLaw 测试指南

在仓库根目录使用 Node.js 24（24.2 及以上）和 pnpm 10.5.2。首次运行或锁文件更新后执行 `pnpm install --frozen-lockfile`。加载解压后的扩展无需安装这些开发依赖。

## 按改动选择测试

| 改动 | 检查命令 | 重点 |
| --- | --- | --- |
| JS 接口、DOM 和存储结构 | `pnpm typecheck` | 用 TypeScript 检查 [src](../src/) 下的 JavaScript 和类型声明，不生成运行文件。 |
| 计分和面板状态 | `pnpm test:unit` | [单元测试](../tests/unit/) 在没有 DOM 和 Chrome API 的环境中验证基线、日期、待办数量和面板文案。 |
| 消息、任务、页面切换和打包 | `pnpm test:integration` | [集成测试](../tests/integration/) 验证脚本加载、详情页归属、进度恢复、导航和 ZIP 内容。 |
| 浏览器重启和持久化 | `pnpm build` 后运行 `pnpm test:e2e` | [浏览器测试](../tests/e2e/restart.e2e.cjs) 在真实 Chromium 中加载解压后的安装包。 |

`pnpm test` 一次运行单元和集成测试。[测试辅助代码](../tests/helpers/extension.cjs) 按清单顺序加载隔离脚本，按 `importScripts` 加载后台模块。模拟 worker 重启时保留会话和本地存储，模拟浏览器重启时只保留本地存储。修复缺陷时，优先在能复现问题的最小范围内补测试。

## 本地复现 PR 检查

首次使用或 Playwright 版本变化后，执行 `pnpm exec playwright install --no-shell chromium`。Linux 环境缺少系统库时可加 `--with-deps`。下面的测试使用本地模拟数据，运行时无需登录平台。

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```

[打包脚本](../scripts/package.mjs) 将运行文件写入 `dist/uni-law-<版本号>.zip`，校验后替换同名文件。改动源码后要重新打包，浏览器测试会检查包内文件与当前源码是否一致。

## 浏览器重启测试验证了什么

1. 在临时浏览器配置中加载安装包，用[模拟列表](../tests/e2e/fixtures/list.html)响应列表页。进入第 2 页并启动任务。详情页保持离线，模拟还没收到回执的情况。
2. 在面板上暂停，确认后台已写入第 2 页的游标和文章编号，再关闭整个浏览器。
3. 使用同一份配置重启 Chromium，重新打开列表。页面默认在第 1 页，面板仍显示「已暂停」。
4. 点击「继续任务」，确认回到第 2 页、显示一篇未确认、没有重复打开详情页。

测试通过无障碍树定位封闭 Shadow DOM 中的按钮，用键盘操作面板。测试结束后删除临时浏览器配置。若浏览器用例失败，查看 `test-results/browser.log` 和对应阶段的截图。PR 运行页的 **Artifacts** 会保留 `browser-diagnostics` 7 天。浏览器启动前失败时可能只有日志。

## 需要在授权测试环境复查的情况

- **平台页面变动**　检查真实分页器、栏目切换、已读状态刷新和积分入账。浏览器用例使用模拟列表，无法覆盖平台接口和真实计分。
- **详情页接管**　手动激活、移窗或固定任务创建的详情页，确认扩展保留页面。
- **积分与历史**　检查暂停后沿用原基线，切换账号后历史互相隔离，取消或确认清空不会影响当前任务。

公开反馈请使用模拟数据，移除账号、内部文章、完整链接和凭据。更多背景见[架构说明](architecture.md)。
