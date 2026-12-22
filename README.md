<h1 align="center">
  <a href="https://github.com/mynameishongyu/uni-law"><img src="public/icons/icon-128.png" width="64" height="64" valign="middle" alt="uni-law 猫头鹰图标"></a> uni-law
</h1>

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

<h3 align="center"><a href="https://github.com/mynameishongyu/uni-law/releases/latest"><ins>下载 uni-law</ins></a> &nbsp;·&nbsp; <a href="docs/usage.md"><ins>查看使用指南 →</ins></a></h3>

<p align="center">
  <img src="docs/assets/uni-law.png" width="960" alt="uni-law 运行在模拟文章列表左下角，本次新增 10 分，距离目标还差 15 分">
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

查看最近 100 条记录中的时间、栏目、页码和中断原因。清空历史需再次确认，当前任务的进度会保留。

[管理历史 →](docs/usage.md#查看和清空历史)

</td>
<td width="50%" align="center">
  <img src="docs/screenshots/history.png" width="100%" alt="本机的历史记录，包含暂停位置、原因和已确认篇数">
</td>
</tr>
</table>

## 安装

### 桌面版 Chrome — macOS、Windows、Linux

- **[从 GitHub Releases 下载最新版](https://github.com/mynameishongyu/uni-law/releases/latest)**
- [直接下载 v1.0.1（ZIP）](https://github.com/mynameishongyu/uni-law/releases/download/v1.0.1/uni-law-1.0.1.zip) · [所有版本](https://github.com/mynameishongyu/uni-law/releases) · [图文安装指南](docs/usage.md#安装扩展)

1. 解压下载的 ZIP 文件，保留 `uni-law/` 文件夹。
2. 在 Chrome 中打开 `chrome://extensions/`，开启右上角的「开发者模式」。
3. 点击「加载未打包的扩展程序」，选择 `uni-law/` 文件夹。安装后刷新已打开的智慧法治平台页面。

*也可以从源码构建，体验尚未发布的改动。*

使用 Node.js 24（24.2 及以上）和 pnpm 10.5.2 运行以下命令。

```sh
git clone https://github.com/mynameishongyu/uni-law.git
cd uni-law
pnpm install --frozen-lockfile
pnpm build
```

构建完成后，按第 2、3 步加载项目中的 `.output/chrome-mv3/` 文件夹。

## 快速开始

1. 使用授权测试账号登录智慧法治平台，打开文章列表并翻到起始页。
2. 在左下角选择文章范围。初次使用建议将目标分数留空，保持跨栏目开关关闭。
3. 点击「开启自动化」，保留列表页。需要暂时离开时点击「暂停自动化」，要结束本轮请点击「停止任务」。

需要按积分停止时，先按[计分方式](docs/usage.md#设置积分目标)设置「我的积分」的查询日期。积分按篇结算，最终分数可能超过目标。

## 常见问题

- **安装后找不到面板？** 确认扩展已启用，登录平台后刷新文章列表。面板只在列表页左下角显示。
- **怎样只检查当前栏目？** 将目标分数留空，关闭「到达末页后自动切换到下一栏目」。
- **目标新增 25 分，为什么实际新增了 30 分？** 积分按篇结算。如果每篇 10 分，第 3 篇结算后才会达标。
- **为什么一直提示核对积分？** 在列表所在窗口只保留一个「我的积分」标签页，按[计分方式](docs/usage.md#设置积分目标)选好日期，选择「全部积分」后重新查询。
- **刷新或重启后能继续吗？** 刷新后回到原标签页即可。若已识别账号，当天重启浏览器后用同一账号打开原列表可[恢复进度](docs/usage.md#中断后自动恢复)。手动暂停后需点击「继续任务」。
- **有未确认记录怎么办？** 展开「查看未确认记录」，手动核对对应文章。恢复任务时不会重复打开这些文章。
- **清空历史会停止任务吗？** 不会。清空后历史无法恢复，但任务进度会保留。要结束任务，请点击「停止任务」。

## 隐私与数据安全

- uni-law 只在智慧法治平台运行。
- 进度和历史记录按账号保存在本机。若未识别到账号，关闭当前标签页后，这些记录就会丢失。
- 打开文章和自动补赞可能影响平台上的已读状态、点赞和积分。清空本机历史不会撤销这些变化。
- 反馈内容公开，请隐去账号、登录信息、内部文章内容和链接。

## 反馈与支持

目前仅通过 GitHub Issues 收集反馈，暂不接受外部 PR。

- [报告问题](https://github.com/mynameishongyu/uni-law/issues/new?template=bug-report.yml)时，请说明操作步骤、预期结果和实际情况。使用环境选填。
- [建议功能](https://github.com/mynameishongyu/uni-law/issues/new?template=feature-request.yml)时，请描述使用场景和期望效果。

## 开源许可

uni-law 采用 [MIT 许可证](LICENSE)。安装包保留了 [Lucide 图标](public/icons/LUCIDE-LICENSE.txt)、[React 和 React DOM](public/REACT-LICENSE.txt)、[shadcn/ui、Geist 字体及其他依赖](public/THIRD-PARTY-NOTICES.txt)的许可声明。
