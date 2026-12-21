# UniLaw 测试指南

在仓库根目录使用 Node.js 24（24.2 及以上）和 pnpm 10.5.2。首次运行或锁文件更新后执行 `pnpm install --frozen-lockfile`。加载解压后的扩展无需安装开发依赖。

## 按改动选择测试

日常开发用 `pnpm test` 一次运行单元、集成和组件测试，无需先打包。持续修改时用 `pnpm test:watch`。生产 ZIP 和浏览器测试单独运行。

| 改动 | 检查命令 | 重点 |
| --- | --- | --- |
| 代码风格与任务模块依赖 | `pnpm check` | Biome 检查格式、导入和代码质量。用 `pnpm format` 应用安全修复，检查差异后再提交。 |
| 扩展、脚本、测试或配置的类型 | `pnpm typecheck` | 先执行 `wxt prepare` 生成类型，再用 `tsc --noEmit` 严格检查源码、打包脚本、测试和构建配置。 |
| 计分和面板状态 | `pnpm test:unit` | [Vitest 单元测试](../tests/unit/)验证积分基线、北京时间跨日、待办数量和面板文案。 |
| 消息、任务、导航、存储和打包逻辑 | `pnpm test:integration` | [集成测试](../tests/integration/)验证标签页归属、任务恢复、Dexie 事务和打包脚本。[积分页测试](../tests/integration/points.test.ts)用模拟时钟区分结果未刷新和积分未增加。 |
| React 面板交互 | `pnpm test:components` | [组件测试](../tests/components/panel.test.tsx)在 jsdom 中通过 Testing Library 和 user-event 操作 shadcn 组件，检查按钮状态、表单选择、折叠操作和清空历史的确认与失败处理。 |
| 生产 ZIP | `pnpm test:package` | 构建后用 [Vitest 清单测试](../tests/package/manifest.test.ts)核对文件清单、版本、权限、站点范围、脚本入口和图标。 |
| 真实 Chromium | `pnpm test:e2e` | Playwright Test 从生产 ZIP 加载扩展，验证[面板交互](../tests/e2e/panel.spec.ts)和[重启恢复](../tests/e2e/restart.spec.ts)。用 `pnpm test:e2e:ui` 打开交互模式。 |

[Vitest 配置](../vitest.config.ts)使用 WXT 插件解析项目路径并提供模拟扩展 API。[测试辅助代码](../tests/helpers/extension.ts)用 `fake-indexeddb` 为每个浏览器配置提供独立的 IndexedDB，运行真实的 Dexie 表结构、查询和事务。模拟 worker 重启时保留会话和数据库，模拟浏览器重启时丢弃会话。[存储测试](../tests/integration/storage.test.ts)还覆盖旧版导入、事务回滚、清理失败重试和停止后不再恢复。

`pnpm test:coverage` 运行与 `pnpm test` 相同的用例，用 V8 统计 `src/` 下的 TS 和 TSX，包含存档校验逻辑，排除纯类型声明。打开 `coverage/index.html` 查看未覆盖的行和分支。生产包检查和 Playwright 测试单独计数。CI 的 `vitest-coverage` 附件保留 7 天。

## 本地复现 PR 检查

首次使用或 Playwright 版本变化后，执行 `pnpm exec playwright install --no-shell chromium`。Linux 环境缺少系统库时可加 `--with-deps`。以下命令使用本地模拟数据，无需登录平台。

```sh
pnpm check
pnpm typecheck
pnpm test:coverage
pnpm build
pnpm test:package
pnpm test:e2e
```

[打包脚本](../scripts/package.ts)将 WXT 生产构建和许可写入 `dist/uni-law-<版本号>.zip`，校验后替换同名文件。改动源码后要重新运行 `pnpm build`。[浏览器测试](../tests/e2e/extension.ts)将 ZIP 内的文件逐一与 `.output/chrome-mv3/` 和项目许可证比对。每条用例使用独立的临时浏览器配置，结束后自动清理。

## 面板交互

[Playwright 辅助代码](../tests/e2e/panel.ts)通过 Chromium 无障碍树定位封闭 Shadow DOM 中的按钮，用键盘操作面板。用例覆盖折叠与展开、无效积分目标、手动选择栏目范围、跳过已读文章，以及取消和确认清空历史。另一条用例模拟平台阻止点击冒泡，验证手动翻页后任务停止，已打开的详情页仍然保留。

样式隔离用例把网页根字号改为 9px、隐藏网页按钮并指定浅色模式。它检查面板仍显示深色主题、输入框可见、开关滑块能移动，还会悬停折叠按钮，逐层按 Esc 关闭确认框和历史框并检查键盘焦点。

## 中断和恢复

[事件组合测试](../tests/integration/lifecycle.test.ts)用 fast-check 生成 36 组操作。每组先派发一篇，再组合 6 到 20 个事件，包含用户接管、回执、暂停、刷新、后台唤醒、浏览器重启和清空历史。每一步都比对实际开页记录、会话统计和 Dexie 进度。旧文档尝试保存或结束任务也不能改变新文档的进度。默认种子为 `20261221`，可用 `pnpm exec vitest run tests/integration/lifecycle.test.ts` 重现。

[后台终止测试](../tests/e2e/worker.spec.ts)在有未完成的详情页时暂停列表，通过 Chromium 调试协议终止扩展的 Service Worker。关闭详情页触发后台唤醒，检查内存标记已消失、任务编号不变、未确认数只增加一次。继续任务时不能重复开页。

### 整个浏览器重启

1. 在临时浏览器配置中加载安装包，用[模拟列表](../tests/fixtures/list.html)响应列表页。进入第 2 页并启动任务。详情页保持离线，模拟还没收到回执的情况。
2. 在面板上暂停，从扩展的 IndexedDB 读取第 2 页的游标、文章编号和暂停历史，确认旧存储没有新增数据，再关闭整个浏览器。
3. 使用同一份配置重启 Chromium，重新打开列表。页面默认在第 1 页，面板仍显示「已暂停」。
4. 点击「继续任务」，确认回到第 2 页、显示一篇未确认、没有重复打开详情页。

[故障测试](../tests/e2e/restart.spec.ts)在临时浏览器中模拟进度和历史均不可写，再恢复进度表。检查错误提示、自动重试以及重启后的暂停状态。

[导航测试](../tests/e2e/navigation.spec.ts)使用模拟列表和[模拟栏目](../tests/fixtures/columns.html)，覆盖自动翻页、首页进入列表、自动切栏后暂停刷新、两个任务汇合、旧标签离开和积分任务冲突解除。详情页的账号迟到、授权后换号及关闭前换号由[页面测试](../tests/integration/detail.test.ts)和[后台测试](../tests/integration/ownership.test.ts)配合验证。

## 排查浏览器测试失败

运行 `pnpm exec playwright show-report` 查看最近一次的 HTML 报告。失败用例的截图、浏览器日志和 `trace.zip` 位于 `test-results/` 下。Trace 可以回放操作，查看每一步的页面状态。浏览器启动前失败时可能只有日志。

在 GitHub Actions 运行页的 **Artifacts** 中下载 `browser-diagnostics`，解压后运行 `pnpm exec playwright show-report playwright-report`。附件保留 7 天。

## 旧版本升级回归

改动后台入口或进度格式时，在单独的测试配置中用旧安装包保存第 2 页的暂停进度和历史。保留浏览器配置和安装路径，将新包解压到原路径，按[更新扩展](usage.md#更新扩展)重新加载，确认后台脚本来自新包。打开原列表，检查扩展的 IndexedDB 中 `UniLaw` 数据库已有进度和历史，旧版 `chrome.storage.local` 中对应的键已清理，再按第 3、4 步核对暂停位置和未确认篇数。

## 需要在授权测试环境复查的情况

- **平台页面变动**　检查真实分页器、栏目切换、已读状态刷新和积分入账。浏览器用例使用模拟列表，无法覆盖平台接口和真实计分。
- **详情页接管**　手动激活、移窗或固定任务创建的详情页，确认扩展保留页面。
- **积分与历史**　检查暂停后沿用原基线，切换账号后历史互相隔离，取消或确认清空不会影响当前任务。

公开反馈请使用模拟数据，移除账号、内部文章、完整链接和凭据。更多背景见[架构说明](architecture.md)。
