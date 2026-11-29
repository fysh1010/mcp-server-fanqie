# 功能与方法清单：MCP、Skill 与 Harness 插件

MCP、独立 Skill、Harness 插件、CLI 和 HTTP API 复用同一数据核心。当前 MCP 注册24个工具，Harness 注册9个对话工具；其中4个 MCP 兼容工具明确返回501，表示未实现。安装与登录流程见 [使用指南](USAGE.md)，HTTP 参数见 [接口文档](../server/README.md)。

## MCP 工具完整清单

以下名称以 MCP `tools/list` 实际注册结果为准。`local_reading` 是一个 MCP 工具，内部提供15种本地阅读操作。

| 分组 | MCP 工具 | 能力与边界 |
| --- | --- | --- |
| 搜索与阅读 | `search_books` | 搜索小说、听书、漫画、短剧元数据 |
| 搜索与阅读 | `get_book_detail` | 书籍详情 |
| 搜索与阅读 | `get_book_directory` | 分卷目录、分页、标题查询、章号跳转 |
| 搜索与阅读 | `get_simple_directory` | 简化目录、分页、标题查询、章号跳转 |
| 搜索与阅读 | `get_chapter_content` | 官网可见单章正文 |
| 搜索与阅读 | `get_content` | 小说单章或同书批量正文；旧媒体及整本下载模式未实现 |
| 搜索与阅读 | `get_raw_content` | 原始章节数据与解析后正文 |
| 搜索与阅读 | `get_comments` | 整本书公开书评及游标分页，不含章评、段评 |
| 本人账号 | `get_account_status` | 查看本地账号授权状态 |
| 本人账号 | `start_account_login` | 发起官方扫码登录 |
| 本人账号 | `poll_account_login` | 查询扫码登录结果 |
| 本人账号 | `get_my_bookshelf` | 读取官方书架 |
| 本人账号 | `get_my_reading_progress` | 读取上游可用阅读位置 |
| 本人账号 | `get_my_highlight_books` | 查看有收藏记录的书及数量 |
| 本人账号 | `get_my_highlights` | 读取官方收藏划线原文及游标分页；不含独立想法正文 |
| 本人账号 | `export_my_highlights` | 完整导出单本书的官方划线为 Markdown/JSON |
| 本人账号 | `logout_account` | 清除本机账号凭据和待登录状态 |
| 本地阅读 | `local_reading` | 书架 list/get/save；笔记 notes-list/add/update/delete/export；stats/activity；backup-export/preview/restore；updates-check；recommend |
| 兼容状态 | `get_device_pool_status` | 报告本机网页模式，不检查真实 App 设备池 |
| 兼容状态 | `get_device_status` | 报告网页模式状态，不验证真实设备 |
| 未实现（501） | `register_device` | App 设备注册未实现 |
| 未实现（501） | `get_ios_content` | iOS 专用协议未实现 |
| 未实现（501） | `register_ios_device` | iOS 设备注册未实现 |
| 未实现（501） | `get_manga_progress` | 漫画下载任务进度未实现 |

## DeepSeek Harness 插件

插件右侧栏提供四类搜索、封面、书籍详情、目录、网站可见正文、书评，以及本人扫码后的书架、已同步阅读位置和收藏划线。以下是其9个对话工具；它们不是 MCP 工具的逐项映射。

| Harness 工具 | 功能 |
| --- | --- |
| `fanqie_search_books` | 小说、听书、漫画和短剧元数据搜索 |
| `fanqie_book_detail` | 查看书籍详情 |
| `fanqie_book_directory` | 分页查看目录 |
| `fanqie_read_chapter` | 读取网站可见章节正文片段 |
| `fanqie_book_comments` | 获取书评 |
| `fanqie_my_bookshelf` | 查看本人书架及已同步位置 |
| `fanqie_my_highlights` | 查看本人收藏划线 |
| `fanqie_local_reading` | 本地书架、笔记、统计、备份、追更和候选找书 |
| `fanqie_export_highlights` | 完整导出本人收藏划线 |

Harness 账号登录和退出在插件界面操作；漫画、听书和短剧只支持搜索元数据。安装方式见 [插件文档](../plugins/deepseek-harness/README.md)。

## 公开查询：无需账号登录

| 能做什么 | MCP工具 | Skill/CLI命令 | HTTP路径（GET） |
| --- | --- | --- | --- |
| 按书名、作者或关键词搜索小说 | `search_books`，tab_type=3 | `search "关键词"` | `/api/search` |
| 搜索听书 | `search_books`，tab_type=2 | `search "关键词" --type audiobook` | `/api/search` |
| 搜索漫画 | `search_books`，tab_type=8 | `search "关键词" --type manga` | `/api/search` |
| 搜索短剧 | `search_books`，tab_type=11 | `search "关键词" --type drama` | `/api/search` |
| 查看小说详情、简介、作者、字数等 | `get_book_detail` | `detail <book_id>` | `/api/detail` |
| 按页查看含分卷信息的小说目录 | `get_book_directory` | `directory <book_id>` | `/api/book` |
| 获取只有标题和ID的简化目录 | `get_simple_directory` | 无独立命令，使用directory | `/api/directory` |
| 读取网站可见的单章正文 | `get_chapter_content` | `chapter <item_id>` | `/api/chapter` |
| 通过统一入口读取单章或批量正文 | `get_content` | `chapter`或`batch` | `/api/content` |
| 获取原始章节数据及解析正文 | `get_raw_content` | `raw <item_id>` | `/api/raw_full` |
| 获取书评正文、评分、点赞、回复数并翻页 | `get_comments` | `comments <book_id>` | `/api/comment` |

目录在MCP/Skill中默认50章一页，上限200；HTTP不传分页参数时仍返回全目录。批量正文上限20章，要求章节属于指定书籍。网站可见正文不保证与App完整正文一致；锁定或需要授权的章节明确报错。评论是整本书的书评，不含章评、段评和楼中楼正文。

## 本人账号：扫码授权后使用

| 能做什么 | MCP工具 | Skill/CLI命令 | HTTP方法与路径 |
| --- | --- | --- | --- |
| 生成官方登录二维码 | `start_account_login` | `login-start` | POST `/api/account/login/start` |
| 检查扫码和确认结果 | `poll_account_login` | `login-poll <login_id>` | POST `/api/account/login/poll` |
| 检查登录状态是否有效 | `get_account_status` | `account-status` | GET `/api/account/status` |
| 查看当前书架及已同步的阅读位置 | `get_my_bookshelf` | `bookshelf` | GET `/api/account/bookshelf` |
| 查看云端阅读记录、书名和当前章节 | `get_my_reading_progress` | `reading-progress [book_id]` | GET `/api/account/progress` |
| 列出有收藏的书及划线、书签、笔记数量 | `get_my_highlight_books` | `highlight-books` | GET `/api/account/highlight-books` |
| 读取收藏划线原文、所在章节、位置和修改时间 | `get_my_highlights` | `highlights <book_id>` | GET `/api/account/highlights` |
| 清除本机保存的凭据和待登录请求 | `logout_account` | `logout` | POST `/api/account/logout` |

默认本地配置名为default。每种入口均支持account，另一账号须单独扫码。配置名不是番茄用户ID，只读取当前已授权账号的数据。书架、进度、有收藏的书籍列表为不同数据集合；进度只代表上游可用记录，不能当作完整历史阅读记录。

划线原文位于 `highlights[].text`。后续页必须使用返回的cursor；上游同时计算其他记录，因此一页没有划线也可能仍有下一页。划线正文不截断。官方独立笔记/想法正文接口尚未接入；MCP/Skill/插件提供 profile 隔离的本地笔记，数据不会写回官方账号。

## 辅助命令与兼容入口

| 功能 | MCP工具 | Skill/CLI命令 | HTTP方法与路径 |
| --- | --- | --- | --- |
| 查询能力清单 | 无 | `capabilities` | GET `/health` |
| 将指定书籍元数据录入本地索引 | 无 | `index-import <book_id>` | POST `/api/index/import` |
| 刷新官网首页可发现的书籍元数据索引 | 无 | `index-refresh` | POST `/api/index/refresh` |
| 显示命令帮助 | 无 | `help` | 无 |
| 查询设备池兼容信息 | `get_device_pool_status` | 无 | GET `/api/device/pool` |
| 查询网页模式状态 | `get_device_status` | 无 | GET `/api/device/status` |

最后两个接口只说明当前网页模式，不创建、验证或管理真实App设备池。本地索引只在小说官方搜索故障时作为有限后备，不代表全站收录。

## 保留名称但未实现的方法

| MCP工具 | HTTP路径 | 实际行为 |
| --- | --- | --- |
| `register_device` | `/api/device/register` | 返回501 |
| `get_ios_content` | `/api/ios/content` | 返回501 |
| `register_ios_device` | `/api/ios/register` | 返回501 |
| `get_manga_progress` | `/api/manga/progress/:taskId` | 返回501 |

`get_content`的听书、漫画、短剧内容模式以及整本下载模式同样未实现，返回501。Skill不为这些未实现功能提供命令。

账号能力为只读，不修改官方书架、阅读进度或收藏。支持本人划线 JSON/Markdown 与本地阅读资料备份；不提供整本 EPUB 导出。新增本地能力通过 local_reading 统一分发，命令以 CLI help 为准。

## 可以直接对AI说的话

- “搜索《三体》，核对作者，列出前20章。”
- “读取这本书第三章，概括主要内容。”
- “取这本书20条书评，整理读者评价。”
- “搜索带‘重生’的短剧，给我下一页结果。”
- “连接我的番茄账号，让我扫码。”
- “查看我的书架，告诉我每本书读到哪一章。”
- “列出我有划线的书，读取其中一本的全部收藏划线并按章节整理。”
- “断开我的番茄账号，只清除本机登录。”

## 新增阅读增强
- 目录支持 query 标题检索和 chapter_number 从1开始的目录位置跳转。CLI：directory <book_id> --query 关键词 或 --chapter-number 10。
- 本地书架与位置：MCP local_reading、Harness fanqie_local_reading；action=list/get/save。CLI local-list/local-get/local-save。
- 完整划线导出：MCP export_my_highlights、Harness fanqie_export_highlights、CLI export-highlights <book_id> --format markdown|json。返回 content，由调用端保存；最多100页，异常不返回完整导出成功。
- 插件续读优先恢复共享的 paragraph_index 段落序号与 paragraph_offset 段内偏移，兼容旧浏览器像素位置；官网正文变动可能影响定位。这不是官方云同步。
- 插件首页本地书架与 MCP/Skill 共用资料；支持书名/标签搜索、阅读状态与标签编辑。

插件划线页支持下载完整 Markdown/JSON，分页失败时显示错误。段落位置参数 paragraph_index 从0开始，paragraph_offset 为段落内像素偏移；MCP、插件工具及 Skill local-save 均支持。

## 本地书签、划线与想法
MCP 使用 local_reading，插件对话工具使用 fanqie_local_reading，action 支持：
- notes-add：book_id、item_id 必填，kind 为 bookmark/highlight/note。highlight 要求 text 原文非空；note 要求 thought 想法非空。可传 book_name、chapter_title、tags、paragraph_index。
- notes-update：note_id 必填，支持编辑 text、thought、tags。保留原记录的书籍、章节与类型。
- notes-delete：note_id 必填，仅删除当前 profile 的一条本地笔记；不会删除书架、阅读统计或官方数据。
- notes-list：query 跨书搜索原文/想法/书名/章节/标签；可传 book_id、kind、offset、limit（默认50，最大200），使用 next_offset 翻页。
- notes-export：按 query/book_id/kind 筛选后返回全部匹配笔记的 Markdown content。
独立 Skill 使用同名命令，通过 --book_id、--item_id、--kind、--text、--thought、--note_id 等命名参数传入。例：
node "<技能绝对路径>/scripts/fanqie.mjs" notes-add --book_id "1" --item_id "2" --kind note --thought "我的理解"
node "<技能绝对路径>/scripts/fanqie.mjs" notes-delete --note_id "笔记ID"
node "<技能绝对路径>/scripts/fanqie.mjs" notes-list --query "关键词"
所有本地笔记使用 profile 隔离，source=local_notes；不代表官方账号笔记，也不会写回官方。仅按用户意图新增或编辑，原文和想法应分开存储，不将 AI 推断伪装成用户想法。
插件首页笔记中心支持搜索、类型筛选、分页、编辑想法和删除单条本地笔记（操作前二次确认）；阅读页可保存书签、选中原文或当前段落、补充想法。跳转按段落序号定位，上游正文变化可能导致偏移。


## 本地统计、备份恢复与追更

MCP `local_reading`、Harness `fanqie_local_reading` 与独立 Skill 使用以下同名 action/命令，均支持 profile：

| action / CLI命令 | 参数与行为 |
| --- | --- |
| stats | start_date/end_date（YYYY-MM-DD，可选）、book_id（可选）；返回 seconds、reading_days、books_read、chapters_visited、daily 与 books 排名 |
| activity | book_id、item_id、seconds（1–60）、event_id；相同事件重试不重复计时，事件ID不可复用于另一段时间 |
| backup-export | 返回 JSON content，仅含本地书架、笔记、活跃阅读记录，不含登录凭据 |
| backup-preview | content；校验后返回新增、更新、保留数量，不写入 |
| backup-restore | content；原子合并恢复，按 updated_at 保留较新版本；相同计时事件不重复导入，不删除已有资料 |
| updates-check | book_id；查询官方目录并记录基线，返回 new_chapters、unread_after_position 与 next_item_id |

Skill 参数前加 --，备份预览/恢复也可用 --file "备份绝对路径"，避免长JSON命令行。恢复仅按用户明确要求执行；先展示 preview 的合并结果。备份上限5MB，非法记录会拒绝整个恢复。HTTP写操作与预览使用POST JSON请求体，避免把备份放进URL。

统计以 Asia/Shanghai 日期分组，不能推断成官方统计或读完书数。插件每15秒上报可见、聚焦且最近90秒内有交互的阅读时段，休眠/后台不计；不足一个时段可能不记录。CLI/MCP只有主动上报的时间，不推测历史时长。

追更首次检查仅建立基线；后续根据上一条末章ID定位新增章数。旧末章或续读章节不在新目录时返回 null（未知），不猜测。目录失败不改基线。续读之后的章节数不包括当前章，不代表精确未读量。该功能为手动检查，不创建后台通知。

插件首页新增阅读足迹、日期筛选、阅读时长排行、备份下载/恢复预览，以及书架逐本检查更新与下一章入口。插件视觉与实际交互仍需在 Harness 客户端验收。


## 候选找书与接口边界

`recommend` / `local_reading(action="recommend")`：query 可明确给出题材关键词，留空时采用本地书架里最常用的最多3个标签；book_id 可指定书架里的种子书，无标签时使用公开详情里的作者找同作者书。limit 默认10，最大20。

只在公开书名、作者、简介中确实匹配的候选里排序，排除当前 profile 已收藏书籍，逐本返回 reasons，保留 upstream_sources 与 warnings。只查询每个词首屏；这是透明的元数据发现，不等于官方个性化推荐或内容相似度模型。不向搜索服务发送笔记原文或想法。

```powershell
node "<技能绝对路径>/scripts/fanqie.mjs" recommend --query "科幻" --limit 5
node "<技能绝对路径>/scripts/fanqie.mjs" recommend --book_id "书架书籍ID"
```

尚未接入：番茄官方独立想法正文、热门划线、章评/段评。当前收藏接口仅提供划线正文与笔记数量；不能把数量、整书书评或本地笔记当成这些能力。微信读书相应API属于另一个平台，不能直接移植。

设计参考：[微信读书推荐能力](https://github.com/Tencent/WeChatReading/blob/main/skills/discover.md)、[笔记与热门划线能力](https://github.com/Tencent/WeChatReading/blob/main/skills/notes.md)。参考的是功能组织与字段说明，未复用其平台接口。
