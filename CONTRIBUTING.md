# 参与 UniLaw 开发

感谢你帮助改进 UniLaw。使用问题请先查阅[常见问题](docs/faq.md)。发现安全或隐私问题时，请通过[安全策略](SECURITY.md)中的私密渠道报告。

## 提交反馈

- [报告问题](https://github.com/mynameishongyu/uni-law/issues/new?template=bug-report.yml)时，写明环境、重现步骤和实际结果。
- [建议功能](https://github.com/mynameishongyu/uni-law/issues/new?template=feature-request.yml)时，描述使用场景和希望获得的效果。

公开内容请使用模拟数据，移除账号、内部文章标题、完整链接和凭据。

## 开发与验证

1. 从最新的 `main` 创建工作分支。每个 PR 尽量只解决一个问题。
2. 按[开发指南](docs/development.md#本地开发)启动 `pnpm dev`，在 Chrome 中加载 `.output/chrome-mv3-dev/`。参照[架构说明](docs/architecture.md)定位模块。
3. 使用 Node.js 24（24.2 及以上）和 pnpm 10.5.2，在项目根目录运行检查。首次运行或 Playwright 版本变化时，按[测试指南](docs/testing.md)安装 Chromium。

```sh
pnpm install --frozen-lockfile
pnpm check
pnpm typecheck
pnpm test:coverage
pnpm build
pnpm test:package
pnpm test:e2e
```

## 修改约定

- 使用严格 TypeScript。提交前运行 [Biome 检查](biome.json)，可用 `pnpm format` 格式化并应用安全修复。生成的 shadcn 组件继续由官方 CLI 管理。
- 任务规则放在 `src/task/`，将时间、列表状态作为参数传入。网页操作放在 `src/content/`，后台独占任务归属与数据库写入。跨环境消息先更新 [协议](src/protocol.ts)。
- 修复缺陷时补一条能复现原问题的测试。变更存档格式时，用旧记录验证升级、中断重试和清空历史后的恢复。调整目录或行为时同步更新相关文档。

## 提交拉取请求

PR 标题和正文使用英文。标题遵循 [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/)，格式为 `type: description` 或 `type(scope): description`。说明以动词原形开头。

- `feat(panel): add a filter for unread articles`
- `fix(tabs): keep a detail tab open when the user takes over`
- `docs: clarify how to install the extension`

请保留[PR 模板](.github/pull_request_template.md)中的两个标题。

- **Summary** 说明改动原因、做法和影响。涉及新增权限或扩大站点范围时，请解释必要性。界面变化可附使用模拟数据的截图。
- **How did you test this change?** 分别写明自动化测试与浏览器实测结果，列出未验证的场景及原因。

合并前请解决评审对话，确认检查通过。主分支只接受 Squash 合并。
