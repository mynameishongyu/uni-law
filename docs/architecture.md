# UniLaw 扩展架构

UniLaw 是一个 Chrome Manifest V3 扩展。WXT 读取 [wxt.config.ts](../wxt.config.ts)、[package.json](../package.json) 和三个入口，使用 Vite 打包并生成清单。React 负责列表页内的面板，任务执行、平台网页操作和后台存储各自独立。

## 代码在哪运行

| 运行环境 | 入口 | 职责 |
| --- | --- | --- |
| 网页主环境（MAIN） | [capture.content.ts](../src/entrypoints/capture.content.ts) | 在 `document_start` 注册[标题点击监听](../src/entrypoints/capture.content.ts)，从链接或一次打开事件获取详情地址，通过 `uni-law:` 事件返回结果。 |
| 扩展隔离环境（ISOLATED） | [assistant.content/index.tsx](../src/entrypoints/assistant.content/index.tsx) | 在 `document_idle` 启动[页面控制器](../src/entrypoints/assistant.content/controller.js)，识别路由和账号，连接后台，按页面类型挂载面板或操作网页控件。 |
| 后台 Service Worker | [background/index.ts](../src/entrypoints/background/index.ts) | [worker.ts](../src/entrypoints/background/worker.ts) 同步注册监听器，检查消息来源和文档，将请求交给对应命令。 |

入口通过 ES 模块显式导入依赖。[utils/platform.ts](../src/utils/platform.ts) 定义站点范围、路由判断和并发规则。隔离环境和后台各有独立内存，通过扩展消息通信。生产构建保留旧版后台脚本地址 `src/background/worker.js`，兼容原目录升级。

[mount.tsx](../src/entrypoints/assistant.content/mount.tsx) 在封闭的 Shadow DOM 内挂载 React 和样式。[历史弹窗](../src/entrypoints/assistant.content/components/history.tsx) 通过 Base UI 的 `DialogPortal` 指定容器。面板、悬浮提示和两层弹窗共用这个容器，避免把深色主题应用到平台页面。轮询时保留表单输入，切换账号或恢复存档时重建表单。离开列表后隐藏面板，扩展失效时卸载组件、字体和监听器。

## 从点击开始到收到回执

1. [app.tsx](../src/entrypoints/assistant.content/app.tsx) 组合[通用组件](../src/components/ui/)和[业务组件](../src/entrypoints/assistant.content/components/)，将用户操作交给页面控制器。[view-model.ts](../src/entrypoints/assistant.content/view-model.ts) 用列表快照和任务状态计算进度、按钮、警告和读屏摘要。
2. [task/runner.js](../src/entrypoints/assistant.content/task/runner.js) 控制任务生命周期、定时器和进度保存。[step.js](../src/entrypoints/assistant.content/task/step.js) 每轮检查任务归属、积分、当前列表和在途数量，决定是否派发文章或交给 [navigation.js](../src/entrypoints/assistant.content/task/navigation.js) 翻页、切换栏目。
3. [pages/list.js](../src/entrypoints/assistant.content/pages/list.js) 读取页面和文章地址。后台的 [commands/list.js](../src/entrypoints/background/commands/list.js) 校验地址、任务和并发上限，先保存文章编号，再创建后台标签页。浏览器明确拒绝创建时撤销这次记录。
4. [pages/detail.js](../src/entrypoints/assistant.content/pages/detail.js) 向 [commands/detail.js](../src/entrypoints/background/commands/detail.js) 认领详情页。绑定账号的任务在认领、点赞和关闭前都核对详情页账号。身份未加载时等待，账号不符时交还用户并记为未确认。激活、移窗、固定或发声也会触发接管。
5. [session.ts](../src/entrypoints/background/session.ts) 串行处理认领、结算和清理，列表通过 `status` 获取统计。积分任务由 [commands/points.js](../src/entrypoints/background/commands/points.js) 找到同窗口的积分页，交给 [pages/points.js](../src/entrypoints/assistant.content/pages/points.js) 查询和 [goals.js](../src/entrypoints/assistant.content/task/goals.js) 计算。慢查询等待已有写入完成，查询期间仍可处理接管事件。

## 挂起、刷新和重启

单页应用更换栏目时，消息来源地址可能仍指向文档初次加载的页面。内容脚本随请求发送当前 `location.hash`，后台只用它更新浏览器提供的地址片段，保留来源站点、路径、标签页和文档校验。启动、恢复和换栏都在后台写队列中核对列表归属。目标列表已被占用时，后来者暂停，保留上一栏目的进度。

整个文档离开后，新标签页申请接管时，后台检查原标签页是否已经完成导航，并询问当前顶层页面是否仍是列表。原标签页正在加载、被回收或归属不明确时，继续保留原任务。

[storage.ts](../src/entrypoints/background/storage.ts) 按账号状态选择存储位置。[database.ts](../src/entrypoints/background/database.ts) 用 [Dexie](https://dexie.org/docs/Tutorial/Getting-started) 管理扩展自己的 IndexedDB，只有后台会打开数据库。[progress.ts](../src/entrypoints/background/progress.ts) 负责进度、历史与账号隔离，[types/storage.ts](../src/types/storage.ts) 描述记录类型。

| 事件 | 恢复依据 | 预期结果 |
| --- | --- | --- |
| 后台被挂起再唤醒 | `chrome.storage.session` 中的任务、列表文档和标签页归属 | 新 worker 可继续处理原详情页的回执。 |
| 列表刷新或被浏览器回收 | 同账号、同列表的任务和当前会话的在途记录 | 新文档接管，旧文档不能再更新进度。 |
| 浏览器重启 | Dexie 的 `progress` 表中按账号和列表摘要匹配的进度 | 已暂停的任务保持暂停。失联的文章算作未确认，保留去重记录。 |
| 未识别账号 | 当前标签页的会话存储 | 仅保留本标签页内的进度和历史，关闭后无法跨会话恢复。 |

[task/recovery.js](../src/entrypoints/assistant.content/task/recovery.js) 在继续前定位原栏目和页码，等待页面稳定并核对文章列表。定位失败时暂停。积分任务保留原始基线，恢复后重新查分，跨日时暂停。历史最多保留 100 条，清空历史不会删除正在进行的任务。

持久化记录保留进度所需的文章编号。账号、列表地址与文章列表用摘要匹配。原始账号、文章标题、详情链接和浏览器文档 ID 不写入本地持久化记录。

### 数据库与旧版升级

- `progress` 以账号和任务编号为主键，另建账号与列表摘要的联合索引。任务翻页或切换栏目时更新同一条记录。
- `history` 按账号查询，按自增编号倒序保留最近 100 条。进度与对应的历史记录优先在同一事务内提交。暂停归档失败时单独写入暂停状态，仍失败时面板提示风险并每隔 5 秒重试。主动停止时若归档失败，后台单独尝试删除进度，避免误恢复。
- 升级后首次打开数据库时，后台从 `chrome.storage.local` 导入旧版账号进度和历史，并在同一事务内把待清理的键记入 `migrations` 表。提交后才删除旧键。若清理中断，下次只重试删除，避免重新导入已经清空的历史。

相关文档见[开发指南](development.md)和[测试指南](testing.md)。
