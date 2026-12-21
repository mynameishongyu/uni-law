<h1 align="center">
  <a href="https://github.com/mynameishongyu/uni-law"><img src="public/icons/icon-128.png" width="64" height="64" valign="middle" alt="UniLaw 猫头鹰图标"></a> UniLaw
</h1>

<p align="center">
  <a href="https://github.com/mynameishongyu/uni-law/stargazers"><img src="https://img.shields.io/github/stars/mynameishongyu/uni-law?style=flat&amp;label=%E2%98%85&amp;color=1273b8" alt="GitHub 收藏数"></a>
  <a href="https://github.com/mynameishongyu/uni-law/releases"><img src="https://img.shields.io/github/downloads/mynameishongyu/uni-law/total?label=%E4%B8%8B%E8%BD%BD&amp;color=008674" alt="累计下载量"></a>
  <a href="https://github.com/mynameishongyu/uni-law/releases/latest"><img src="https://img.shields.io/github/v/release/mynameishongyu/uni-law?label=%E7%89%88%E6%9C%AC&amp;color=2276ac" alt="最新正式版"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-00786d" alt="MIT 许可证"></a>
  <a href="#安装"><img src="https://img.shields.io/badge/Chrome-4285F4?logo=googlechrome&amp;logoColor=white" alt="适用于 Chrome"></a>
  <a href="wxt.config.ts"><img src="https://img.shields.io/badge/Manifest-V3-27465e" alt="Manifest V3"></a>
</p>

<p align="center">
  <sub><a href="#功能特性">功能特性</a> · <a href="#安装">安装</a> · <a href="#快速开始">快速开始</a> · <a href="docs/faq.md">常见问题</a> · <a href="CONTRIBUTING.md">参与贡献</a></sub>
</p>

<h2 align="center">法治学习，进度尽在掌握。</h2>

<p align="center">
  UniLaw 是一款为智慧法治平台设计的 Chrome 扩展。<br>
  按栏目核对文章，跟踪积分目标，自动保存任务进度，中断后继续。
</p>

<h3 align="center"><a href="https://github.com/mynameishongyu/uni-law/releases/latest"><ins>下载 UniLaw</ins></a> &nbsp;·&nbsp; <a href="docs/usage.md"><ins>查看使用指南 →</ins></a></h3>

<p align="center">
  <img src="docs/assets/uni-law.png" width="960" alt="UniLaw 运行在模拟文章列表左下角，本次新增 10 分，距离目标还差 15 分">
  <br><sub>界面示例使用模拟数据。请仅在授权的测试账号上运行，扩展会打开文章并自动补赞。</sub>
</p>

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

按本次新增、当日总分或区间总分设置目标。达到目标后自动停止，留空则按所选范围运行。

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

还差多少分、还有几篇待处理，面板里都能看到。需要手动检查的文章会列在未确认记录里。

[核对结果 →](docs/usage.md#核对结果)

</td>
<td width="50%" align="center">
  <img src="docs/screenshots/running.png" width="100%" alt="已新增 10 分，当前页还剩 3 篇待办，后台正在处理 1 篇">
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 中断恢复

刷新或标签页被回收后，回到原列表，UniLaw 会核对栏目、页码和文章再继续。手动暂停的任务会保持暂停。

[了解恢复条件 →](docs/usage.md#中断后自动恢复)

</td>
<td width="50%" align="center">
  <img src="docs/screenshots/recovery.png" width="100%" alt="任务已恢复到工作动态第 3 页，保留原积分目标">
</td>
</tr>
<tr>
<td width="50%" valign="middle">

### 任务历史

查看最近 100 条记录中的时间、栏目、页码和中断原因。清空历史需再次确认，当前任务的进度会保留。

[管理历史 →](docs/usage.md#查看和清空历史)

</td>
<td width="50%" align="center">
  <img src="docs/screenshots/history.png" width="100%" alt="本机的历史记录，包含暂停位置、原因和已确认篇数">
</td>
</tr>
</table>

## 安装

1. 在[最新正式版](https://github.com/mynameishongyu/uni-law/releases/latest)的附件中下载 `uni-law-版本号.zip`，解压后保留 `uni-law` 文件夹。
2. 在 Chrome 地址栏输入 `chrome://extensions/`，打开右上角的「开发者模式」。
3. 点击「加载未打包的扩展程序」，选择直接包含 `manifest.json` 的 `uni-law` 文件夹。

看到「UniLaw · 法治学习助手」卡片后，刷新已打开的平台页面。[图文安装与更新指南 →](docs/usage.md#安装扩展)

## 快速开始

1. 使用授权测试账号登录智慧法治平台，打开文章列表并翻到起始页。
2. 在左下角选择文章范围。初次使用建议将目标分数留空，保持跨栏目开关关闭。
3. 点击「开启自动化」，保留列表页。需要暂时离开时点击「暂停自动化」，要结束本轮请点击「停止任务」。

需要按积分停止时，先按[计分方式](docs/usage.md#设置积分目标)设置「我的积分」的查询日期。积分按篇结算，最终分数可能超过目标。

## 常见问题

- [为什么安装后没有面板？](docs/faq.md#为什么安装后没有面板)
- [为什么目标设了 25 分，最后增加了 30 分？](docs/faq.md#为什么目标设了-25-分最后增加了-30-分)
- [刷新或重启后会从哪里继续？](docs/faq.md#刷新或重启后会从哪里继续)

[查看全部常见问题 →](docs/faq.md)

## 隐私与数据安全

- 扩展只在清单指定的智慧法治平台页面运行。打开文章和自动补赞可能改变平台上的已读、点赞和积分记录。
- 识别到账号后，扩展通过 Dexie 在本机的 IndexedDB 中按账号保存进度和历史。原地升级时会自动迁移旧记录。未识别账号时，进度和历史仅在当前标签页有效。
- 清空本地历史不会撤销平台上的操作。反馈问题时请移除账号、内部文章信息、完整链接和凭据。

## 反馈与支持

[报告问题](https://github.com/mynameishongyu/uni-law/issues/new?template=bug-report.yml) · [建议功能](https://github.com/mynameishongyu/uni-law/issues/new?template=feature-request.yml) · [私密报告安全问题](SECURITY.md) · [版本记录](https://github.com/mynameishongyu/uni-law/releases)

## 参与贡献

UniLaw 使用 WXT 和 Vite 构建扩展。页面内的面板使用 React、[shadcn/ui](https://ui.shadcn.com/) 和 [tweakcn 的 Vercel 深色主题](https://tweakcn.com/editor/theme?theme=vercel)。从源码开发时，按[开发指南](docs/development.md#本地开发)运行 `pnpm dev`，在 Chrome 中加载 `.output/chrome-mv3-dev/`。安装发布版只需解压 ZIP。

[架构说明](docs/architecture.md)介绍任务如何恢复，[测试指南](docs/testing.md)介绍如何本地复现 PR 检查。提交前请阅读[贡献指南](CONTRIBUTING.md)。

## 开源许可

UniLaw 采用 [MIT 许可证](LICENSE)。安装包保留了 [Lucide 图标](public/icons/LUCIDE-LICENSE.txt)、[React 和 React DOM](public/REACT-LICENSE.txt)、[shadcn/ui、Geist 字体及其他依赖](public/THIRD-PARTY-NOTICES.txt)的许可声明。
