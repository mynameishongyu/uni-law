# uni-law 使用指南

[安装](#安装扩展) · [选文章](#选择文章范围) · [设目标](#设置积分目标) · [启动与暂停](#启动与暂停) · [中断恢复](#中断后自动恢复) · [查结果](#核对结果) · [管理历史](#查看和清空历史)

请使用已获授权的测试账号。扩展会在后台打开文章，未点赞时自动补赞。图中使用模拟数据。

## 安装扩展

1. 从 [GitHub Releases](https://github.com/mynameishongyu/uni-law/releases/latest) 下载 `uni-law-版本号.zip`，解压并保留 `uni-law/` 文件夹。
2. 打开 `chrome://extensions/`，开启右上角的「开发者模式」。
3. 点击左上角的「加载未打包的扩展程序」，选择 `uni-law/` 文件夹。

![Chrome 扩展程序页右上角的开发者模式已开启，左上角显示加载未打包的扩展程序](screenshots/install.png)

## 选择文章范围

登录智慧法治平台，打开文章列表，在[左下角的 uni-law 面板](assets/uni-law.png)确认起始页。没看到面板时，先刷新页面。

<p align="center">
  <picture>
    <source media="(max-width: 680px)" srcset="screenshots/scope-guide-mobile.png">
    <img src="screenshots/scope-guide.png" width="820" alt="先确认起始页。开启自动切换后，从下一栏目第 1 页继续。关闭「已读文章也核对点赞」后，只打开未读文章。">
  </picture>
</p>

按图中默认设置，任务会从当前页核对到本栏目末页。不限分时，直接[启动任务](#启动与暂停)。

## 设置积分目标

选择计分方式，填入目标分数（正整数），再点「我的积分」。填分后默认开启自动切换栏目，只查当前栏目时请关闭此开关。

<p align="center">
  <picture>
    <source media="(max-width: 680px)" srcset="screenshots/points-guide-mobile.png">
    <img src="screenshots/points-guide.png" width="820" alt="本次新增 25 分的设置示例。我的积分查询示意图中，12 月 1 日至 19 日的起始总分为 90 分，总分达到或超过 115 分时停止。">
  </picture>
</p>

| 计分方式 | 达标依据 | 查询日期 |
| --- | --- | --- |
| 本次新增 | 启动后新增 | 起始日到今天 |
| 当日总分 | 今天的总分 | 起止都选今天 |
| 区间总分 | 区间内总分 | 起始日到今天 |

同一窗口只留一个「我的积分」标签页。选好日期和「全部积分」，点击「查询」。运行中请保持日期不变。

## 启动与暂停

回到列表页，点 **开启自动化**。需要中断时点 **暂停自动化**，回来后点 **继续任务**。

<p align="center">
  <img src="screenshots/running.png" width="370" align="middle" alt="运行中，已新增 10 分，右下角可点「暂停自动化」">
  <img src="screenshots/paused.png" width="370" align="middle" alt="已暂停并保留第 1 页的进度，右下角可点「继续任务」">
</p>

- 暂停后，等面板提示已保留进度再刷新。若保存失败，保留页面等待自动重试。
- 切到文章详情页后，该页由你手动操作。点 **停止任务**、手动翻页或切换栏目都会结束本轮。

## 中断后自动恢复

刷新后回到原标签页即可。手动暂停的任务需要点 **继续任务**。

<p align="center">
  <img src="screenshots/recovery.png" width="370" align="middle" alt="任务已恢复到工作动态第 3 页，从上次进度继续核对">
  <img src="screenshots/temporary.png" width="370" align="middle" alt="面板提示暂未识别账号，进度仅保留在本标签页">
</p>

- **已识别账号**　当天重启 Chrome 后，用同一账号打开原列表，运行中的任务会自动恢复。
- **未识别账号**　请保留原标签页。关闭后，临时进度和历史会丢失。
- **积分任务跨天**　先停止旧任务，再按新日期查询积分并重新启动。

## 核对结果

<p align="center">
  <img src="screenshots/done.png" width="370" align="middle" alt="已达标，起始 90 分，当前 120 分，实际新增 30 分，超出目标 5 分">
  <img src="screenshots/unconfirmed.png" width="370" align="middle" alt="待核对，展开「查看未确认记录」可看到文章所在栏目、页码、标题和未确认原因">
</p>

- **已达标**　上例从 90 分开始，目标新增 25 分。每篇 10 分，第 3 篇结算后才达标，所以停在 **120 分**。
- **待核对**　已读的文章也可能尚未确认点赞状态。展开 **查看未确认记录**，手动核对列出的文章。恢复任务时不会重复打开这些文章。

复查积分时，按原日期重新查询「全部积分」。同一账号的其他积分变化也会计入。

## 查看和清空历史

点面板右上角的 **历史** 查看最近 100 条记录。要删除时，点 **清空历史**，再点 **确认清空**。

<p align="center">
  <img src="screenshots/history.png" width="370" align="middle" alt="历史记录列出任务时间、栏目、页码和篇数，右上角有「清空历史」按钮">
  <img src="screenshots/confirmation.png" width="370" align="middle" alt="清空历史前可以取消，点击红色「确认清空」按钮才会删除">
</p>

**当前账号的本地历史清空后无法恢复。** 任务进度和平台上的已读状态、点赞、积分不受影响。

---

[返回首页](../README.md) · [反馈问题](https://github.com/mynameishongyu/uni-law/issues/new/choose)
