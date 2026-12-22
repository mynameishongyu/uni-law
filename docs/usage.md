# uni-law 使用指南

**[下载 PDF 版使用指南 ↓](uni-law-guide.pdf?raw=true)**　适合离线阅读和微信分享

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
    <img src="screenshots/scope-guide.png" width="820" alt="先确认起始页。开启「自动切换栏目」后，到达末页时从下一栏目第 1 页继续。关闭「已读文章补赞」后，只打开未读文章。">
  </picture>
</p>

按图中默认设置，任务会从当前页核对到本栏目末页。不限分时，直接[启动任务](#启动与暂停)。

## 设置积分目标

选「新增」或「总分」。留空也会自动查分。想达标后停止，填入目标分数即可，默认开启自动切换栏目。

<p align="center">
  <picture>
    <source media="(max-width: 680px)" srcset="screenshots/points-guide-mobile.png">
    <img src="screenshots/points-guide.png" width="820" alt="本次新增 25 分的设置示例。我的积分查询示意图中，12 月 1 日至 19 日的起始总分为 90 分，总分达到或超过 115 分时停止。">
  </picture>
</p>

| 计分方式 | 当前 90 分，想达到 115 分 | 达标依据 |
| --- | --- | --- |
| 新增 | 填 25 | 任务启动后增加的分数 |
| 总分 | 填 115 | 所选日期内的全部积分 |

开始后，扩展会使用同一窗口的「我的积分」标签页，没有时自动打开。只保留一个积分页，选择「全部积分」，结束日期选今天。运行中请保持日期不变。

仅「新增」模式的启动按钮显示预计用时，按每篇 10 分、约 10 秒估算。实际用时受页面加载和积分到账速度影响。

## 启动与暂停

回到列表页，点 **开始**。绿点旁显示已用时间。收起面板也能暂停和继续，暂停期间不计时。

<p align="center">
  <img src="screenshots/running.png" width="370" align="middle" alt="任务已运行 14 秒，右下角可点「暂停」">
  <img src="screenshots/paused.png" width="370" align="middle" alt="计时停在 14 秒，右下角可点「继续任务」">
</p>

- 暂停后，等面板提示已保留进度再刷新。若保存失败，保留页面等待自动重试。
- 切到文章详情页后，该页由你手动操作。点 **停止**、手动翻页或切换栏目都会结束本轮。

## 中断后自动恢复

刷新后回到原标签页即可。手动暂停的任务需要点 **继续任务**。

<p align="center">
  <img src="screenshots/recovery.png" width="370" align="middle" alt="任务已恢复到工作动态第 3 页，从上次进度继续核对">
  <img src="screenshots/temporary.png" width="370" align="middle" alt="面板提示暂未识别账号，进度仅保留在本标签页">
</p>

- **已识别账号**　当天重启 Chrome 后，用同一账号打开原列表，运行中的任务会自动恢复。
- **未识别账号**　请保留原标签页。识别到账号后，临时任务会暂停，临时进度和历史与账号记录分开保存，关闭原标签页时清除。
- **积分任务跨天**　先停止旧任务，再按新日期查询积分并重新启动。

## 核对结果

不限分时，进度条显示本页已核对的篇数，翻页后重新计数。下方三项成果跨页、跨栏目累计，恢复任务后接着算。

- **新增阅读**　只计本次核对成功、从未读变为已读的文章。暂停或停止时，原列表还没显示已读的文章会在历史中提示「阅读待核对」。
- **新增点赞**　只计本次补赞并确认成功的文章。
- **新增积分**　两种模式都显示当前积分减去起始积分。没有增加时显示「0」。查分失败时，不限分任务显示「未获取」并继续阅读，有目标的任务会暂停。

<p align="center">
  <img src="screenshots/done.png" width="370" align="middle" alt="已达标，起始 90 分，当前 120 分，实际新增 30 分，超出目标 5 分">
  <img src="screenshots/unconfirmed.png" width="370" align="middle" alt="展开「查看未确认记录」后，每行显示一个可点击的文章标题">
</p>

- **已达标**　上例从 90 分开始，目标新增 25 分。每篇 10 分，第 3 篇结算后才达标，所以停在 **120 分**。
- **待核对**　展开 **查看未确认记录**，鼠标悬停可看完整标题，点击标题可在新标签页打开文章。恢复任务时不会重复打开这些文章。

复查积分时，按原日期重新查询「全部积分」。同一账号的其他积分变化也会计入。

## 查看和清空历史

点面板右上角的时钟图标，查看最近 100 条历史记录。每条显示本次任务截至当时的累计成果，同一任务的多条记录无需相加。

自动暂停时会显示原因。有待核对的文章时，会提示篇数。标有 **旧版记录** 的条目保留原来的已确认、未确认篇数。

<p align="center">
  <img src="screenshots/history.png" width="370" align="middle" alt="历史记录中的手动暂停、自动暂停、待核对提示和旧版记录">
  <img src="screenshots/confirmation.png" width="370" align="middle" alt="清空历史前可以取消，点击红色「确认清空」按钮才会删除">
</p>

点 **清空历史**，再点 **确认清空**。**清空后无法恢复。** 任务进度和平台上的已读状态、点赞、积分不受影响。

---

[返回首页](../README.md) · [反馈问题](https://github.com/mynameishongyu/uni-law/issues/new/choose)
