# UniLaw 测试指南

在仓库根目录使用 Node.js 24（24.2 及以上）和 pnpm 10.5.2。首次运行或锁文件更新后执行 `pnpm install --frozen-lockfile`。加载解压后的扩展无需安装这些开发依赖。

## 按改动选择测试

| 改动 | 检查命令 | 重点 |
| --- | --- | --- |
| JS 接口、React 组件和 WXT 配置 | `pnpm typecheck` | 先执行 `wxt prepare` 生成类型，再用 `tsc --noEmit` 检查 [src](../src/) 和 [wxt.config.ts](../wxt.config.ts)。 |
| 计分和面板状态 | `pnpm test:unit` | [单元测试](../tests/unit/) 在没有 DOM 和 Chrome API 的环境中验证基线、日期、待办数量和面板文案。 |
| 消息、任务、页面切换和打包 | `pnpm test:integration` | [集成测试](../tests/integration/) 验证脚本加载、详情页归属、进度恢复、导航和 ZIP 内容。 |
| 安装包、面板交互和持久化 | `pnpm build` 后运行 `pnpm test:e2e` | [清单测试](../tests/e2e/manifest.e2e.cjs)核对版本、权限、站点范围和脚本入口。Chromium 加载解压后的生产包，验证[面板操作](../tests/e2e/panel.e2e.cjs)和[重启恢复](../tests/e2e/restart.e2e.cjs)。 |

`pnpm test` 一次运行单元和集成测试。[测试辅助代码](../tests/helpers/extension.cjs)用 `fake-indexeddb` 为每个浏览器配置提供独立的 IndexedDB，并运行真实的 Dexie 表结构、查询和事务。模拟 worker 重启时保留会话和数据库，模拟浏览器重启时丢弃会话。[存储测试](../tests/integration/storage.test.cjs)还覆盖旧版导入、事务回滚、清理失败重试和停止后不再恢复。

## 本地复现 PR 检查

首次使用或 Playwright 版本变化后，执行 `pnpm exec playwright install --no-shell chromium`。Linux 环境缺少系统库时可加 `--with-deps`。下面的测试使用本地模拟数据，运行时无需登录平台。

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm test:e2e
```

[打包脚本](../scripts/package.mjs)将 WXT 生产构建和许可写入 `dist/uni-law-<版本号>.zip`，校验后替换同名文件。改动源码后要重新运行 `pnpm build`。浏览器测试将 ZIP 内的文件逐一与 `.output/chrome-mv3/` 和项目许可证比对。

## 面板交互

测试通过 Chromium 无障碍树定位封闭 Shadow DOM 中的按钮，用键盘操作面板。用例覆盖折叠与展开、无效积分目标、手动选择栏目范围、跳过已读文章，以及取消和确认清空历史。另一条用例模拟平台阻止点击冒泡，验证手动翻页后任务停止，已打开的详情页仍然保留。

样式隔离用例把网页根字号改为 9px、隐藏网页按钮并指定浅色模式。它检查面板仍显示深色主题、输入框可见、开关滑块能移动，还会悬停折叠按钮，逐层按 Esc 关闭确认框和历史框并检查键盘焦点。

## 浏览器重启测试验证了什么

1. 在临时浏览器配置中加载安装包，用[模拟列表](../tests/e2e/fixtures/list.html)响应列表页。进入第 2 页并启动任务。详情页保持离线，模拟还没收到回执的情况。
2. 在面板上暂停，从扩展的 IndexedDB 读取第 2 页的游标、文章编号和暂停历史，确认旧存储没有新增数据，再关闭整个浏览器。
3. 使用同一份配置重启 Chromium，重新打开列表。页面默认在第 1 页，面板仍显示「已暂停」。
4. 点击「继续任务」，确认回到第 2 页、显示一篇未确认、没有重复打开详情页。

测试结束后删除临时浏览器配置。用例失败时，查看 `test-results/` 下同名的日志和截图，例如 `after-restart.log` 和 `after-restart.png`。PR 运行页的 **Artifacts** 会保留 `browser-diagnostics` 7 天。浏览器启动前失败时可能只有日志。

## 旧版本升级回归

改动后台入口或进度格式时，在单独的测试配置中用旧安装包保存第 2 页的暂停进度和历史。保留浏览器配置和安装路径，将新包解压到原路径，按[更新扩展](usage.md#更新扩展)重新加载，确认后台脚本来自新包。打开原列表，检查扩展的 IndexedDB 中 `UniLaw` 数据库已有进度和历史，旧版 `chrome.storage.local` 中对应的键已清理，再按第 3、4 步核对暂停位置和未确认篇数。

## 需要在授权测试环境复查的情况

- **平台页面变动**　检查真实分页器、栏目切换、已读状态刷新和积分入账。浏览器用例使用模拟列表，无法覆盖平台接口和真实计分。
- **详情页接管**　手动激活、移窗或固定任务创建的详情页，确认扩展保留页面。
- **积分与历史**　检查暂停后沿用原基线，切换账号后历史互相隔离，取消或确认清空不会影响当前任务。

公开反馈请使用模拟数据，移除账号、内部文章、完整链接和凭据。更多背景见[架构说明](architecture.md)。
