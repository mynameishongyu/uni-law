# UniLaw 开发指南

提交 PR 前，请阅读[贡献指南](../CONTRIBUTING.md)，了解标题和正文的英文写作要求。

## 反馈问题

提交 Issue 时，请写明 Chrome 和扩展版本、复现步骤、预期结果和实际结果。扩展版本可以在 `chrome://extensions/` 查看。

如果问题涉及翻页或任务中断，请补充起始页码、当前页已读篇数、两个开关的状态，以及「历史」中的时间、页码和中断原因。涉及积分时，再写明计分方式和查询日期。截图或日志请隐去姓名、账号、内部文章内容、完整链接和登录凭据。

## 本地开发

1. 在包含本次改动所需代码的分支上新建工作分支。尽量让一个 PR 解决一个问题。
2. 按[安装说明](usage.md#安装扩展)加载仓库根目录。直接加载源码无需安装开发依赖或构建。
3. 参照[代码索引](#按改动查找代码)定位模块。修改后，在 Chrome 扩展管理页点击「重新加载」，再刷新已打开的测试页面。

### 开发约定

- **命名**　[uni-law](https://github.com/mynameishongyu/uni-law) 是仓库和安装包目录名。后台与隔离脚本各自使用 `globalThis.UniLaw`，主页面脚本通过 `uni-law:` 前缀的事件与隔离脚本通信。
- **脚本加载**　文章地址解析脚本在网页主环境执行。其余内容脚本在隔离环境执行。新增内容脚本时，在 [manifest.json](../manifest.json) 中把它放在依赖之后、调用方之前。后台模块由 [worker.js](../src/background/worker.js) 通过 `importScripts` 加载。
- **面板与任务**　面板收集选项并展示状态，任务由 [runner.js](../src/content/task/runner.js) 调度。新增启动选项时，检查暂停、继续和切换栏目后是否仍沿用本次选择。
- **页面数据**　面板使用 Shadow DOM，网页标题和提示通过文本节点展示。详情页和积分页不创建面板，积分计算统一交给 [goals.js](../src/content/task/goals.js)。
- **标签页归属**　后台用 `chrome.storage.session` 记录标签页与文档归属。只管理当前任务创建的后台详情页。保留用户手动打开或已接管的页面，避免切走其他窗口的输入焦点。
- **进度与历史**　后台串行写入。能识别账号时，在 `chrome.storage.local` 中按账号摘要分开保存当前进度和最多 100 条历史。账号、列表地址和文章列表用摘要匹配。未识别账号时只使用本标签的会话存储。清空操作校验文档、账号范围和明确确认标记，只删除历史键。
- **恢复顺序**　先核对文档和列表归属，再定位栏目与页码，验证文章列表后才允许派发。打开文章前先记下文章编号，浏览器明确拒绝创建时撤销记录。重载时保留仍在处理的详情页，失联条目计入未确认。积分任务复用原始基线，恢复后和在途文章返回后都要重新查分。

## 按改动查找代码

| 要改什么 | 文件 |
| --- | --- |
| 域名、权限、脚本顺序、图标 | [manifest.json](../manifest.json) 和 [icons/](../icons/) |
| 路由、文章 ID 校验和并发上限 | [src/shared/platform.js](../src/shared/platform.js) |
| 文章链接及页面打开事件 | [src/page/capture.js](../src/page/capture.js) |
| 页面切换、事件监听和消息分发 | [content/main.js](../src/content/main.js) |
| 公共 DOM 操作与后台通信 | [content/runtime.js](../src/content/runtime.js) |
| 列表、栏目、详情与积分页的控件 | [content/pages/](../src/content/pages/) |
| 任务启动、去重、暂停和结束 | [task/runner.js](../src/content/task/runner.js) |
| 保存字段、跨日暂停和恢复定位 | [task/recovery.js](../src/content/task/recovery.js) |
| 刷新、恢复页码、自动翻页和切换栏目 | [task/navigation.js](../src/content/task/navigation.js) |
| 计分方式、日期、基线与目标差额 | [task/goals.js](../src/content/task/goals.js) |
| 面板布局、样式与交互 | [template.js](../src/content/panel/template.js)、[styles.js](../src/content/panel/styles.js)、[panel.js](../src/content/panel/panel.js) |
| 历史记录和清空确认弹窗 | [panel/history.js](../src/content/panel/history.js) |
| 后台消息和标签页管理 | [background/worker.js](../src/background/worker.js) |
| 任务归属、统计与清理 | [background/session.js](../src/background/session.js) |
| 进度存储、账号隔离、派发和历史归档 | [background/progress.js](../src/background/progress.js) |
| 同一窗口的积分页匹配和查询 | [background/points.js](../src/background/points.js) |

## 验证改动

本地和持续集成都使用 Node.js 24（24.2 及以上）和 pnpm 10.5.2。首次开发或锁文件更新后，在仓库根目录运行 `pnpm install`。修复缺陷时，建议先补一个能复现问题的用例，再运行全套离线测试。

```sh
pnpm test
```

| 修改范围 | 对应测试 | 建议在测试环境复查 |
| --- | --- | --- |
| 文章筛选 | [scope.test.cjs](../tests/scope.test.cjs) | 同页混排已读和未读，分别测试开关两种状态。关闭时，整页已读应直接翻页，跳过的文章不计入确认数。 |
| 任务和标签页 | [extension.test.cjs](../tests/extension.test.cjs) | 暂停后继续，确认进度保留。手动接管详情页，确认插件不会将其关闭。 |
| 中断与恢复 | [progress.test.cjs](../tests/progress.test.cjs) | 刷新列表、回收列表和积分标签、重启 Chrome。检查起始分数、页码和在途详情。换账号后验证进度隔离，分别取消和确认清空历史，再继续暂停的任务。 |
| 翻页和切栏 | [navigation.test.cjs](../tests/navigation.test.cjs) | 模拟导航和分页器短暂缺失，延迟检查已成功的翻页、刷新与切栏，确认不会误停。 |
| 积分计算 | [goals.test.cjs](../tests/goals.test.cjs) | 检查查询日期和起始分数，确认暂停后继续沿用原基线，达标后停止。 |
| 扩展打包 | [package.test.cjs](../tests/package.test.cjs) | 解压后加载 `uni-law` 文件夹，检查图标、面板和后台服务。 |

[tests/support.cjs](../tests/support.cjs) 提供本地页面和后台测试环境。离线测试不会连接平台。需要验证浏览器交互时，请使用授权的测试账号和测试数据。

## 打包与提交前检查

改动涉及清单、脚本或图标时，运行以下命令生成并校验安装包。

```sh
pnpm build
```

[打包脚本](../scripts/package.mjs) 按清单版本生成 `dist/uni-law-<版本号>.zip`，逐个文件校验 CRC32 后才替换已有安装包。JSZip 仅用于开发，不会打入扩展。解压后，选择其中的 `uni-law` 文件夹试装。

`dist/` 和 `node_modules/` 已由 Git 忽略。界面变化时，请同步更新 [README](../README.md)、[使用指南](usage.md)和[界面截图](screenshots/)。所有示例均使用模拟数据。

提交前，运行 `git status --short` 核对改动范围。若新增权限或扩大域名范围，请在 PR 的 `Summary` 中说明原因。在 `How did you test this change?` 中分别说明离线测试和浏览器实测结果，注明未验证的场景。

## GitHub 自动检查与发布

[UniLaw CI/CD](https://github.com/mynameishongyu/uni-law/actions/workflows/checks.yml) 使用同一套离线测试和打包脚本。浏览器交互仍需单独验证。

| 触发方式 | 检查通过后 |
| --- | --- |
| 向 `main` 提交或更新 PR | `PR checks passed` 通过。新提交会取消同一 PR 的旧检查。 |
| 合入 `main`，或手动运行时留空版本号 | 在本次运行的 **Artifacts** 中下载 `uni-law-<版本号>.zip`，保留 7 天。 |
| 在 `main` 手动填写版本号 | 保存 ZIP，校验后将同一个文件附到 Release 草稿。 |

### 准备新版本

1. 通过 PR 更新 [manifest.json](../manifest.json) 的 `version`，合入 `main` 后确认检查通过。
2. 打开 [Actions](https://github.com/mynameishongyu/uni-law/actions/workflows/checks.yml) → **Run workflow**，选择 `main`，填写清单中的版本号（不含 `v`）。分支或版本不符、构建期间 `main` 有新提交时，工作流会停止。已有同名标签或 Release（含草稿）时会跳过创建。
3. 从运行摘要或 [Releases](https://github.com/mynameishongyu/uni-law/releases) 打开草稿，补充中文更新说明，核对目标提交和附件，下载试装。确认无误后由维护者点击 **Publish release**。正式发布后，标签和附件会锁定。
