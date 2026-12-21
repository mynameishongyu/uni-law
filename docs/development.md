# UniLaw 开发指南

提交 PR 前，请阅读[贡献指南](../CONTRIBUTING.md)，了解标题和正文的英文写作要求。

## 反馈问题

提交 Issue 时，请写明 Chrome 和扩展版本、复现步骤、预期结果和实际结果。扩展版本可以在 `chrome://extensions/` 查看。

如果问题涉及翻页或任务中断，请补充起始页码、当前页已读篇数、两个开关的状态，以及「历史」中的时间、页码和中断原因。涉及积分时，再写明计分方式和查询日期。截图或日志请隐去姓名、账号、内部文章内容、完整链接和登录凭据。

## 本地开发

在工作分支上使用 Node.js 24（24.2 及以上）和 pnpm 10.5.2。在仓库根目录运行以下命令。

```sh
pnpm install --frozen-lockfile
pnpm dev
```

保持终端运行，在测试用的 Chrome 配置中打开 `chrome://extensions/`，启用开发者模式，选择「加载未打包的扩展程序」。WXT 通过 Vite 构建清单和脚本，项目已关闭自动启动浏览器。

| 用途 | 命令 | Chrome 加载的目录 |
| --- | --- | --- |
| 开发和热更新 | `pnpm dev` | `.output/chrome-mv3-dev/` |
| 试装生产版 | `pnpm build` | `.output/chrome-mv3/` 或 ZIP 解压出的 `uni-law/` |

开发版需要 `tabs`、`scripting` 和本地开发服务器访问权限。生产版只申请 `storage`，内容脚本仅匹配智慧法治平台。请在同一浏览器配置中只启用一份 UniLaw。修改清单或入口后，可在扩展管理页点击「重新加载」并刷新测试页。

## 按改动查找代码

| 需要修改 | 从这里开始 |
| --- | --- |
| 扩展名称、权限、图标和版本 | [wxt.config.ts](../wxt.config.ts)、[public/icons](../public/icons/) 和 [package.json](../package.json) |
| 注入环境、加载时机和后台入口 | [entrypoints](../src/entrypoints/) |
| 域名、页面路由和文章编号 | [platform.ts](../src/platform.ts) |
| 网页主环境中的标题点击与链接捕获 | [capture.ts](../src/content/capture.ts) |
| 页面入口、账号识别和消息通信 | [controller.ts](../src/content/controller.ts) 和 [runtime.ts](../src/content/runtime.ts) |
| 列表、详情与积分页的网页控件 | [content/pages](../src/content/pages/) |
| 派发、并发、翻页和积分决策 | [任务规则](../src/task/) |
| 任务调度、恢复定位和页面操作 | [runner.ts](../src/content/runner.ts)、[recovery.ts](../src/content/recovery.ts) |
| 跨环境通信和存档格式 | [消息协议](../src/protocol.ts)、[存档校验](../src/types/archive.ts) |
| React 面板、表单和历史弹窗 | [app.tsx](../src/panel/app.tsx)、[settings.tsx](../src/panel/components/settings.tsx) 和 [history.tsx](../src/panel/components/history.tsx) |
| shadcn/ui 组件、主题和页面样式隔离 | [components/ui](../src/components/ui/)、[theme.css](../src/assets/styles/theme.css) 和 [panel.css](../src/assets/styles/panel.css) |
| 后台消息分发与三类命令 | [background/worker.ts](../src/background/worker.ts) 和 [commands](../src/background/commands/) |
| 会话、存储范围和历史归档 | [session.ts](../src/background/session.ts)、[storage.ts](../src/background/storage.ts) 和 [progress.ts](../src/background/progress.ts) |
| Dexie 表结构、索引和旧数据迁移 | [database.ts](../src/background/database.ts) 和 [存储测试](../tests/integration/storage.test.ts) |

新增脚本前请查看[架构说明](architecture.md)，核对运行环境、模块依赖和恢复流程。新增选项时，检查暂停、继续和切换栏目后能否保留本次选择。

## 更新界面和主题

[shadcn CLI](https://ui.shadcn.com/docs/cli) 已初始化，使用 Base UI 的 Vega 风格、Lucide 图标和 Tailwind CSS 4。配置见 [components.json](../components.json)。克隆后直接安装锁文件中的依赖即可。新增组件时先运行 `pnpm exec shadcn info` 核对目标目录，再运行 `pnpm exec shadcn add 组件名`。

以下命令用于重新获取当前组件和 [tweakcn 的 Vercel 主题](https://tweakcn.com/r/themes/vercel.json)。执行前保存本地改动，执行后检查生成的差异。日常构建使用仓库内的代码，无需访问组件或主题注册表。

```sh
pnpm exec shadcn add button badge card input label native-select switch progress collapsible tooltip dialog alert-dialog
pnpm exec shadcn add https://tweakcn.com/r/themes/vercel.json
```

面板在自己的容器上启用 `.dark`。主题颜色和圆角定义来自 Vercel，Geist 拉丁字形随扩展打包，中文使用系统字体。将业务组合放在 `assistant.content/components/`，将 Shadow DOM 的尺寸换算和辅助功能样式放在 `panel.css`，便于独立更新生成的组件。

## 验证改动

[Biome 配置](../biome.json)检查项目维护的 TypeScript 和 TSX。任务规则禁止导入 UI、扩展入口和存储实现。可用 `pnpm format` 执行安全修复，提交前检查差异。官方 shadcn 组件目录保持 CLI 生成的格式。

锁文件更新后重新执行 `pnpm install --frozen-lockfile`。日常检查运行以下命令。

```sh
pnpm check
pnpm typecheck
pnpm test
```

`pnpm test` 用 Vitest 运行单元、集成和 React 组件测试。`pnpm test:watch` 监听改动，`pnpm test:coverage` 生成覆盖率报告。[测试指南](testing.md)说明了各层覆盖范围、Chromium 安装方式、重启回归步骤和失败日志位置。

## 打包与提交前检查

改动涉及清单、脚本或图标时，生成安装包并用 Chromium 验证面板交互和重启恢复。

```sh
pnpm build
pnpm test:package
pnpm test:e2e
```

WXT 从 `package.json` 读取版本并生成 `.output/chrome-mv3/manifest.json`。[打包脚本](../scripts/package.ts) 根据生成的清单收集脚本、图标和许可，写入 `dist/uni-law-<版本号>.zip`，逐个文件校验 CRC32 后才替换同名安装包。JSZip 仅用于开发。

`.wxt/`、`.output/`、`dist/` 和 `node_modules/` 已由 Git 忽略。界面变化时，请同步更新 [README](../README.md)、[使用指南](usage.md)和[界面截图](screenshots/)。所有示例均使用模拟数据。

提交前，运行 `git status --short` 核对改动范围。若新增权限或扩大域名范围，请在 PR 的 `Summary` 中说明原因。在 `How did you test this change?` 中分别说明离线测试和浏览器实测结果，注明未验证的场景。

## GitHub 自动检查与发布

[UniLaw CI/CD](https://github.com/mynameishongyu/uni-law/actions/workflows/checks.yml) 依次执行 Biome 检查、严格类型检查、Vitest 测试与覆盖率统计、WXT 生产构建、ZIP 校验和 Playwright 端到端测试。任一步失败都会阻止后续发布。在运行页可下载覆盖率报告，浏览器测试失败时还会保存 HTML 报告、截图、日志和 Trace。

| 触发方式 | 检查通过后 |
| --- | --- |
| 向 `main` 提交或更新 PR | `PR checks passed` 通过。新提交会取消同一 PR 的旧检查。 |
| 合入 `main`，或手动运行时留空版本号 | 在本次运行的 **Artifacts** 中下载 `uni-law-<版本号>.zip`，保留 7 天。 |
| 在 `main` 手动填写版本号 | 保存 ZIP，校验后将同一个文件附到 Release 草稿。 |

### 准备新版本

1. 通过 PR 更新 [package.json](../package.json) 的 `version`，合入 `main` 后确认检查通过。
2. 打开 [Actions](https://github.com/mynameishongyu/uni-law/actions/workflows/checks.yml) → **Run workflow**，选择 `main`，填写相同版本号（不含 `v`）。分支或版本不符、构建期间 `main` 有新提交时，工作流会停止。已有同名标签或 Release（含草稿）时会跳过创建。
3. 从运行摘要或 [Releases](https://github.com/mynameishongyu/uni-law/releases) 打开草稿，补充中文更新说明，核对目标提交和附件，下载试装。确认无误后由维护者点击 **Publish release**。正式发布后，标签和附件会锁定。
