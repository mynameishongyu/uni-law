# uni-law 提交规范

## 提交信息与 PR 标题

- Git 提交的标题和正文、PR 标题、Squash 合并的标题和正文都使用英文。即使需求和改动的文档是中文，也遵守此规则。
- 标题采用 Conventional Commits 格式 `type: summary` 或 `type(scope): summary`。类型和范围用小写，摘要以英文动词原形开头，末尾不加句号。
- PR 正文按[仓库模板](.github/pull_request_template.md)用中文填写「变更说明」和「测试结果」。不要将中文 PR 正文复制到提交信息中。

## 提交与合并检查

1. 提交前用 `git diff --cached` 核对范围。推送前用 `git log --format=%B origin/main..HEAD` 检查本次所有提交的完整信息。
2. 创建 PR 时核对英文标题。Squash 合并到 `main` 前，单独检查最终提交的标题和正文，不能只看 PR 标题。发现中文时先改成英文再合并。
3. 在 GitHub 网页中检查并编辑合并确认框的两个字段。使用 CLI 时显式指定 `--subject` 和 `--body`，使用 API 时显式填写 `commit_title` 和 `commit_message`，避免自动带入中文 PR 正文。
4. 合并后按 GitHub 返回的提交 SHA 核对远程提交信息。发现错误时先报告，未经明确授权不得改写已推送的历史。

## Squash 提交示例

```text
docs: simplify installation instructions and the user guide (#16)

Keep the latest release link and make refreshing the page a separate step.
Remove the screenshot caption and shorten the introduction to the user guide.
```
