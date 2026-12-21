# UniLaw 扩展架构

UniLaw 是一个 Manifest V3 扩展。Chrome 从仓库根目录的 [manifest.json](../manifest.json) 直接加载脚本。用户操作的入口是列表页内的面板。详情页和积分页各自处理自己的网页控件。

## 代码在哪运行

| 运行环境 | 入口 | 职责 |
| --- | --- | --- |
| 网页主环境（MAIN） | [page/capture.js](../src/page/capture.js) | 从标题链接或一次打开事件获取详情地址，通过 `uni-law:` 事件返回结果。 |
| 扩展隔离环境 | [content/main.js](../src/content/main.js) | 识别路由和账号，连接后台，按页面类型挂载面板或处理网页。 |
| 后台 Service Worker | [background/worker.js](../src/background/worker.js) | 同步注册监听器，检查消息来源和文档，将请求交给对应命令。 |

[shared/platform.js](../src/shared/platform.js) 在隔离环境和后台分别创建 `globalThis.UniLaw`。二者通过扩展消息通信，内存互相独立。网页主环境无法直接操作这些对象。新增内容脚本按依赖顺序写进清单，新增后台模块在 worker 的 `importScripts` 中加载。

## 从点击开始到收到回执

1. [panel/panel.js](../src/content/panel/panel.js) 收集选项并响应按钮。[view-model.js](../src/content/panel/view-model.js) 用列表快照和任务状态计算进度、按钮、警告和读屏摘要。
2. [task/runner.js](../src/content/task/runner.js) 控制任务生命周期、定时器和进度保存。[step.js](../src/content/task/step.js) 每轮检查任务归属、积分、当前列表和在途数量，决定是否派发文章或交给 [navigation.js](../src/content/task/navigation.js) 翻页、切换栏目。
3. [pages/list.js](../src/content/pages/list.js) 读取页面和文章地址。后台的 [commands/list.js](../src/background/commands/list.js) 校验地址、任务和并发上限，先保存文章编号，再创建后台标签页。浏览器明确拒绝创建时撤销这次记录。
4. [pages/detail.js](../src/content/pages/detail.js) 向 [commands/detail.js](../src/background/commands/detail.js) 认领详情页。后台在关闭前再次核对文档和标签页状态。激活、移窗、固定或发声会触发接管，插件保留该页。
5. [session.js](../src/background/session.js) 串行处理认领、结算和清理，列表通过 `status` 获取统计。积分任务由 [commands/points.js](../src/background/commands/points.js) 找到同窗口的积分页，交给 [pages/points.js](../src/content/pages/points.js) 查询和 [goals.js](../src/content/task/goals.js) 计算。慢查询等待已有写入完成，查询期间仍可处理接管事件。

## 挂起、刷新和重启

[storage.js](../src/background/storage.js) 负责存储键和读写范围，[storage-records.d.ts](../src/background/storage-records.d.ts) 描述记录类型。[progress.js](../src/background/progress.js) 负责进度、历史与账号隔离。

| 事件 | 恢复依据 | 预期结果 |
| --- | --- | --- |
| 后台被挂起再唤醒 | `chrome.storage.session` 中的任务、列表文档和标签页归属 | 新 worker 可继续处理原详情页的回执。 |
| 列表刷新或被浏览器回收 | 同账号、同列表的任务和当前会话的在途记录 | 新文档接管，旧文档不能再更新进度。 |
| 浏览器重启 | `chrome.storage.local` 中按账号和列表摘要匹配的进度 | 已暂停的任务保持暂停。失联的文章算作未确认，保留去重记录。 |
| 未识别账号 | 当前标签页的会话存储 | 仅保留本标签页内的进度和历史，关闭后无法跨会话恢复。 |

[task/recovery.js](../src/content/task/recovery.js) 在继续前定位原栏目和页码，等待页面稳定并核对文章列表。定位失败时暂停。积分任务保留原始基线，恢复后重新查分，跨日时暂停。历史最多保留 100 条，清空历史不会删除正在进行的任务。

持久化记录保留进度所需的文章编号。账号、列表地址与文章列表用摘要匹配。原始账号、文章标题、详情链接和浏览器文档 ID 不写入本地持久化记录。

相关文档见[开发指南](development.md)和[测试指南](testing.md)。
