# UniLaw 开发指南

提交 PR 前，请阅读[贡献指南](../CONTRIBUTING.md)，了解标题和正文的英文写作要求。

## 反馈问题

提交 Issue 时，请写明 Chrome 和扩展版本、复现步骤、预期结果和实际结果。扩展版本可以在 `chrome://extensions/` 查看。

如果问题涉及翻页或任务中断，请补充起始页码、当前页已读篇数、两个开关的状态，以及「历史」中的时间、页码和中断原因。涉及积分时，再写明计分方式和查询日期。截图或日志请隐去姓名、账号、内部文章内容、完整链接和登录凭据。

## 本地开发

1. 在包含本次改动所需代码的分支上新建工作分支。尽量让一个 PR 解决一个问题。
2. 按[安装说明](usage.md#安装扩展)加载仓库根目录。直接加载源码无需安装开发依赖或构建。
3. 参照[代码索引](#按改动查找代码)定位模块。修改后，在 Chrome 扩展管理页点击「重新加载」，再刷新已打开的测试页面。

## 按改动查找代码

| 需要修改 | 从这里开始 |
| --- | --- |
| 域名、权限、脚本顺序和图标 | [清单](../manifest.json) 和 [icons](../icons/) |
| 页面路由、文章编号和并发上限 | [shared/platform.js](../src/shared/platform.js) |
| 网页主环境中的标题点击与链接捕获 | [page/capture.js](../src/page/capture.js) |
| 页面入口、账号识别和消息通信 | [content/main.js](../src/content/main.js) 和 [runtime.js](../src/content/runtime.js) |
| 列表、详情与积分页的网页控件 | [content/pages](../src/content/pages/) |
| 任务启动与暂停、派发、积分和恢复 | [content/task](../src/content/task/) |
| 面板显示、交互和历史弹窗 | [content/panel](../src/content/panel/) |
| 后台消息分发与三类命令 | [background/worker.js](../src/background/worker.js) 和 [commands](../src/background/commands/) |
| 会话、持久化与历史归档 | [session.js](../src/background/session.js)、[storage.js](../src/background/storage.js) 和 [progress.js](../src/background/progress.js) |

新增脚本前请查看[架构说明](architecture.md)，核对运行环境、依赖顺序和恢复流程。新增选项时，检查暂停、继续和切换栏目后能否保留本次选择。

## 验证改动

使用 Node.js 24（24.2 及以上）和 pnpm 10.5.2。首次开发或锁文件更新后运行 `pnpm install --frozen-lockfile`。日常检查运行以下命令。

```sh
pnpm typecheck
pnpm test
```

[测试指南](testing.md) 说明了各层覆盖范围、Chromium 安装方式、重启回归步骤和失败日志位置。

## 打包与提交前检查

改动涉及清单、脚本或图标时，生成安装包并用 Chromium 验证重启恢复。

```sh
pnpm build
pnpm test:e2e
```

[打包脚本](../scripts/package.mjs) 按清单版本生成 `dist/uni-law-<版本号>.zip`，逐个文件校验 CRC32 后才替换已有安装包。JSZip 仅用于开发，不会打入扩展。解压后，选择其中的 `uni-law` 文件夹试装。

`dist/` 和 `node_modules/` 已由 Git 忽略。界面变化时，请同步更新 [README](../README.md)、[使用指南](usage.md)和[界面截图](screenshots/)。所有示例均使用模拟数据。

提交前，运行 `git status --short` 核对改动范围。若新增权限或扩大域名范围，请在 PR 的 `Summary` 中说明原因。在 `How did you test this change?` 中分别说明离线测试和浏览器实测结果，注明未验证的场景。

## GitHub 自动检查与发布

[UniLaw CI/CD](https://github.com/mynameishongyu/uni-law/actions/workflows/checks.yml) 依次执行类型检查、单元测试、集成测试、打包和 Chromium 重启测试。任一步失败都会阻止后续发布。浏览器测试失败时可在运行页下载截图和日志。

| 触发方式 | 检查通过后 |
| --- | --- |
| 向 `main` 提交或更新 PR | `PR checks passed` 通过。新提交会取消同一 PR 的旧检查。 |
| 合入 `main`，或手动运行时留空版本号 | 在本次运行的 **Artifacts** 中下载 `uni-law-<版本号>.zip`，保留 7 天。 |
| 在 `main` 手动填写版本号 | 保存 ZIP，校验后将同一个文件附到 Release 草稿。 |

### 准备新版本

1. 通过 PR 更新 [manifest.json](../manifest.json) 的 `version`，合入 `main` 后确认检查通过。
2. 打开 [Actions](https://github.com/mynameishongyu/uni-law/actions/workflows/checks.yml) → **Run workflow**，选择 `main`，填写清单中的版本号（不含 `v`）。分支或版本不符、构建期间 `main` 有新提交时，工作流会停止。已有同名标签或 Release（含草稿）时会跳过创建。
3. 从运行摘要或 [Releases](https://github.com/mynameishongyu/uni-law/releases) 打开草稿，补充中文更新说明，核对目标提交和附件，下载试装。确认无误后由维护者点击 **Publish release**。正式发布后，标签和附件会锁定。
