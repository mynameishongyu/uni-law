<p align="center">
  <a href="https://github.com/mynameishongyu/uni-law">
    <img src="public/icons/icon-128.png" width="64" height="64" align="middle" alt=""><img src="docs/assets/uni-law-wordmark.svg" width="116" height="64" align="middle" alt="uni-law">
  </a>
</p>

<p align="center">
  <a href="https://github.com/mynameishongyu/uni-law/stargazers"><img src="https://img.shields.io/github/stars/mynameishongyu/uni-law?style=flat&amp;label=%E2%98%85&amp;color=1273b8" alt="GitHub 收藏数"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-00786d" alt="MIT 许可证"></a>
  <a href="#安装"><img src="https://img.shields.io/badge/Chrome-4285F4?logo=googlechrome&amp;logoColor=white" alt="适用于 Chrome"></a>
  <a href="wxt.config.ts"><img src="https://img.shields.io/badge/Manifest-V3-27465e" alt="Manifest V3"></a>
</p>

<h2 align="center">法治学习，进度尽在掌握。</h2>

<p align="center">
  uni-law 是一款为智慧法治平台设计的 Chrome 扩展。<br>
  按栏目核对文章，跟踪积分目标，自动保存任务进度，中断后继续。
</p>

<h3 align="center">
  <a href="https://github.com/mynameishongyu/uni-law/releases/latest"><ins>下载 uni-law</ins></a> &nbsp;·&nbsp;
  <a href="docs/usage.md"><ins>在线使用指南</ins></a> &nbsp;·&nbsp;
  <a href="docs/uni-law-guide.pdf?raw=true"><ins>下载 PDF ↓</ins></a>
</h3>

https://github.com/user-attachments/assets/7e26b5ef-c711-42b7-b2bb-0f43956d2727

## 功能特性

<table>
<tr>
<td width="50%" valign="middle">

### 选择起始页

先选好栏目和页码。可以只打开未读文章，也可以一起核对已读文章的点赞状态。

[选择文章范围 →](docs/usage.md#选择文章范围)

</td>
<td width="50%" align="center">
  <img src="docs/screenshots/default.png" width="100%" alt="任务设置面板，当前页 10 篇文章，已有 5 篇已读">
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 达标即停

选择「新增」或「总分」，填入目标分数后达标即停。留空时不设上限，也会自动查分。仅「新增」模式显示预计用时。

[设置积分目标 →](docs/usage.md#设置积分目标)

</td>
<td width="50%" align="center">
  <img src="docs/screenshots/goal.png" width="100%" alt="选择本次新增 25 分，只核对未读文章，允许跨栏目">
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 跨栏目核对

开启跨栏目后，当前栏目核对完毕，面板会提示下一栏目名称，再从它的第 1 页继续。

[设置核对范围 →](docs/usage.md#选择文章范围)

</td>
<td width="50%" align="center">
  <img src="docs/screenshots/switch.png" width="100%" alt="工作动态已核对完毕，即将切换至普法课堂">
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 实时进度

收起面板也能查看用时、暂停或继续任务。展开后可以查看本次新增的阅读、点赞和积分，以及未确认的文章。

[核对结果 →](docs/usage.md#核对结果)

</td>
<td width="50%" align="center">
  <img src="docs/screenshots/running.png" width="100%" alt="绿色圆点旁显示已用时间，已新增 10 分，还差 15 分">
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 中断恢复

刷新或标签页被回收后，回到原列表，uni-law 会核对栏目、页码和文章再继续。手动暂停的任务会保持暂停。

[了解恢复条件 →](docs/usage.md#中断后自动恢复)

</td>
<td width="50%" align="center">
  <img src="docs/screenshots/recovery.png" width="100%" alt="任务已恢复到工作动态第 3 页，保留原积分目标">
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 任务历史

查看最近 100 条记录中的任务状态和当时累计的阅读、点赞、积分。自动暂停时会显示原因。清空历史需再次确认，当前进度会保留。

[管理历史 →](docs/usage.md#查看和清空历史)

</td>
<td width="50%" align="center">
  <img src="docs/screenshots/history.png" width="100%" alt="历史记录显示栏目、页码、任务状态、时间和累计成果">
</td>
</tr>
</table>

## 安装

### 桌面版 Chrome — macOS、Windows、Linux

- **[从 GitHub Releases 下载最新版](https://github.com/mynameishongyu/uni-law/releases/latest)**

**升级前**，建议先结束任务并留存需要的记录。沿用原扩展存储时可读取兼容的旧版进度和历史。更换安装目录后，若 Chrome 分配了新的扩展 ID，原记录不会自动转移。

1. 解压下载的 ZIP 文件，保留 `uni-law/` 文件夹。
2. 在 Chrome 中打开 `chrome://extensions/`，开启右上角的「开发者模式」。
3. 点击「加载未打包的扩展程序」，选择 `uni-law/` 文件夹。
4. 安装后刷新已打开的智慧法治平台页面。

## 快速开始

1. 用授权测试账号登录智慧法治平台，打开文章列表，选好起始页。
2. **目标分数可留空**，默认核对到当前栏目末页。想达标后停止，可先[设置积分目标](docs/usage.md#设置积分目标)。
3. 点击左下角的 **开始**，保持列表页打开。

## 隐私与数据安全

- 扩展只在智慧法治平台运行，无需在扩展中输入账号或密码。
- 进度和历史按账号保存在本机。未识别账号时，记录仅保留在当前标签页。识别到账号后，临时任务会暂停，记录不会并入账号，关闭原标签页时清除。
- 清空本机历史不会撤销平台上的已读、点赞和积分变化。

## 反馈与支持

目前仅通过 GitHub Issues 收集反馈，暂不接受外部 PR。反馈内容公开，请隐去账号、登录信息及内部文章内容和链接。

- [报告问题](https://github.com/mynameishongyu/uni-law/issues/new?template=bug-report.yml)时，请说明操作步骤、预期结果和实际情况。使用环境选填。
- [建议功能](https://github.com/mynameishongyu/uni-law/issues/new?template=feature-request.yml)时，请描述使用场景和期望效果。

## 开源许可

uni-law 采用 [MIT 许可证](LICENSE)。安装包保留了 [Lucide 图标](public/icons/LUCIDE-LICENSE.txt)、[React 和 React DOM](public/REACT-LICENSE.txt)、[shadcn/ui、Geist 字体及其他依赖](public/THIRD-PARTY-NOTICES.txt)的许可声明。
