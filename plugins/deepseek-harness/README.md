# 番茄阅读 · DeepSeek Harness 插件

在 DeepSeek Harness 桌面端右侧栏提供「番茄阅读」页面：搜索番茄小说（含听书/漫画/短剧元数据）、
浏览封面与书籍详情、分页查看目录、阅读官网可见章节、浏览书评；本人扫码登录后可查看书架、
已同步阅读位置与收藏划线。插件还提供本地书架、书签/划线/想法、阅读统计、备份恢复、追更和候选找书；这些本地记录与番茄官方账号资料分开保存。

插件复用本仓库 `server/` 核心（搜索、详情、目录、正文解密、账号协议），不重复实现业务；
原有 MCP、独立 Skill、本地 HTTP API 全部保持不变。

## 目录结构

```
plugins/deepseek-harness/
├── package.json         # bundle 声明（dsh.bundle.patch + dsh.client）
├── cordis.patch.yml     # Loader 插件行：id= fanqie-reader
├── index.js             # Host 半：注册 /api/fanqie/* 通道，调用 vendor/ 业务核心
├── client.js            # 浏览器半：右侧栏 tab 类型 + 页面 UI（纯 JS，无构建）
├── icon.svg             # 插件包图标（番茄+书页）；开始页入口使用匹配的书页图标
├── locale/zh.json       # 插件管理器显示文案
├── locale/en.json
├── scripts/vendor.mjs   # 把仓库核心同步到 vendor/（打包策略）
└── vendor/              # 核心源码同步副本（零依赖 ESM），使插件包可独立安装
```

## 安装

前置：DeepSeek Harness 桌面端 `0.2.1-rc.5`（已在该版本实测；`engines.dsh` 下限为 0.2.0-rc.0）。

1. 同步业务核心（仅当 `server/` 有改动时需要）：

   ```powershell
   node plugins/deepseek-harness/scripts/vendor.mjs
   ```

2. 安装 bundle（任选其一）：
   - npm 发布后，在插件管理页按包名 `dsh-fanqie-reader` 安装；
   - 插件管理页（设置 → 插件）选择本目录安装；
   - 会话中让智能体执行 `plugin_manager install_bundle`，目标为本目录绝对路径。
   - 安装器（pnpm）把本目录以本地链接方式装入当前 profile 的 `node_modules`。

3. 重开或刷新 Harness 页面后：会话标题栏右侧展开**右侧栏** → 「+」进入**开始**页 →
   点「番茄阅读」胶囊即可（首次展开后也可直接从标签页进入）。

卸载：插件管理页卸载 `dsh-fanqie-reader`，或在会话中执行 `plugin_manager remove_bundle`。
卸载会撤销 Host 路由与右侧栏注册，不影响原有 MCP / Skill / HTTP API。

## 技术通道

- **页面 ↔ Host**：Harness 连接层的共享 `/api` FetchHandler（`ctx.connection.fetch.register`），
  浏览器用文档相对地址 `api/fanqie/{ping,capabilities,dispatch,account}` 访问。通道随插件
  生命周期注册/释放，不新开监听端口；外部进程与跨源请求被连接层信任机制拒绝（实测 401）。
- **右侧栏**：`ctx.sidebarRightTabs.register()` 注册 `fanqie-reader` 页类型（含开始页入口胶囊），
  正文注册在 `sidebar.right.pane.tab` 席位（key = 包名），标题注册在 `sidebar.right.pane.tab.title`。
- **业务**：Host 半通过 `vendor/server/client.mjs` 的 `createLocalClient()` 复用
  `dispatch()` / `dispatchAccount()`，与 MCP、Skill、HTTP API 同源；上游队列、冷却、
  超时、重试与错误语义原样生效。

## 明确的能力边界

- 正文是**番茄小说官网可见内容**（`completeness: website_visible_content`）。付费/锁定章节返回
  403 `ACCESS_REQUIRED`，空正文、未知字体返回 502，界面如实显示，不编造正文。
- 听书、漫画、短剧只展示官方搜索元数据，不支持播放或阅读。
- 搜索分页按接口区分：小说用 `offset/next_offset`，听书/漫画/短剧用官方不透明 `cursor`，
  划线用绑定账号与书的 `cursor`；`book_id`/`item_id` 全程按字符串传递。
- `read_progress` 为官方原始值（`progress_unit: upstream_unspecified`），未换算百分比。
- 最近打开/阅读位置是**本机记录**（localStorage），与官方账号进度无关；项目未实现向官方写进度。
- 番茄官方独立笔记/想法正文接口未提供；官方收藏页展示划线、书签和想法数量，插件提供本地笔记中心与阅读页批注，两类数据不会混淆。
- 封面图仅渲染 `https:` 且域名在可信来源清单内的 URL，其余显示占位图。

## 隐私

- 账号状态和数据在用户打开「我的」、官方书架、番茄收藏页面或调用本人账号对话工具时读取；扫码二维码经受控通道直达界面展示，
  不由插件主动发送到 AI 模型上下文与对话日志。
- 登录凭据沿用核心的本机存储（`%LOCALAPPDATA%/fanqie-mcp/accounts`，0700/0600），
  「退出登录」只清除本机凭据，不注销官方侧会话。
- 插件注册下文列出的9个对话工具；调用账号工具时，相应结果会进入当前 AI 对话上下文。插件代码未包含遥测采集逻辑。

## 视觉设计「Glassroom 阅读工作台」

按“找书 → 阅读 → 归档 → 回顾”的阅读流程组织导航，以参考图中的玻璃拟态为主题：珊瑚粉、雾紫与薄荷色
渐变光场，半透明磨砂卡片、深靛色衬线标题与克制的蓝紫交互色。首页只承担搜索、分类和最近阅读入口，
书架、笔记、阅读足迹、候选发现与官方账号各自独立成页，避免把整套操作堆在一个长页面。

- 首页：编辑式渐变 hero + 胶囊搜索框 + 分类胶囊 + 书架/笔记/足迹/账号快捷卡片 + 「最近在读」时间线（本机记录）；「开始」页入口使用番茄书页图标。
- 固定主导航：找书、书架、笔记、足迹、发现、我的；书籍详情、目录、正文和书评从阅读路径进入。
- 书架页：在「本地书架」和「番茄官方」间切换；管理本地阅读状态/标签、追更和续读，也可查看云端书架并逐本加入本地。
- 笔记页：在「本地笔记」和「番茄收藏」间切换；本地笔记支持跨书搜索、筛选、编辑和删除，官方收藏可查看划线/书签/想法数量并打开划线原文。
- 足迹页：按日期查看活跃时长、阅读天数和书籍排行，按需导出或预览/合并恢复备份。
- 发现页：按题材关键词或书架标签寻找候选，并显示匹配理由。
- 我的：独立展示番茄官方扫码状态、书架、进度与收藏划线；官方数据只读，和本地资料分开保存。
- 搜索：封面网格卡片（2:3 圆角 + 投影 + 悬停抬升），骨架屏加载，空态内联插画。
  封面字段缺失的视图（书架/划线/本机记录）按需查详情补图：限并发 2、会话内缓存，
  官方字段有图时直接渲染，始终保留占位兜底。
- 详情：封面虚化背景 hero、数据小节（字数/章节/状态）、渐变主按钮、简介折叠。
- 阅读器：全幅「纸面」画布，衬线排版、首行缩进、两端对齐；日间/羊皮纸/夜间三档
  阅读主题；字号 12–28 与三档行距可调；顶部细进度条 + 底部悬浮工具舱。
- 书评/划线/笔记：引用卡（品牌左边条 + 引号符 + 头像）；笔记中心支持搜索、筛选、分页、编辑与删除。
- 账号：渐变身份卡 + 状态徽标 + 胶囊分段；本地与官方数据源有清晰分区，官方页支持刷新、错误重试和空状态引导。
- 全局：玻璃卡片与柔彩光场、视图切换淡入、hover 抬升、focus-visible 焦点环；阅读画布自持日间/羊皮纸/夜间主题。

## AI 问答工具（MCP/Skill 能力在 Harness 内的等价物）

插件 Host 半向 Agent 注册 9 个工具（与界面走同一业务通道，随插件卸载释放）：

| 工具 | 用途 |
| --- | --- |
| `fanqie_search_books` | 四分类搜索，返回 ID/书名/作者/简介摘要 |
| `fanqie_book_detail` | 书详情（简介、字数、状态、最新章节） |
| `fanqie_book_directory` | 分页目录（章节 item_id 定位） |
| `fanqie_read_chapter` | 官网可见正文片段（`preview_chars` 有界返回，截断明确标注） |
| `fanqie_my_bookshelf` | 本人书架与官方已同步阅读位置（`read_progress` 原值） |
| `fanqie_my_highlights` | 本人收藏划线原文与所属章节（cursor 翻页） |
| `fanqie_book_comments` | 书评分页 |
| `fanqie_local_reading` | 本地书架、笔记、阅读统计、备份恢复、追更与候选找书 |
| `fanqie_export_highlights` | 完整翻页导出本人收藏划线为 Markdown/JSON |

因此在对话里直接问「我书架上有什么书」「把某本书的划线读给我」即可，无需先打开界面；
账号数据只在工具被调用时读取。工具输出有界（列表每页≤条目上限、正文可限字数），
续读方式写在结果里。



## 已验证（0.2.1-rc.5 桌面端）

- `plugin_manager install_bundle` 安装 → `application: applied`，Host 半 `fiberPhase: active`；
- 9 个 `fanqie_*` 工具经 `cordis_inspect` 工具表实测可见（AI 问答可用）；
- Host 通道注册于连接层，非信任请求统一 401（与官方插件同通道）；
- 干净目录复制后 `node --check` + 动态导入 `index.js` 成功（vendor/ 自包含）；
- 本仓库离线回归：`npm test` 48项通过，插件 Host 测试4项通过；
- 开发交付记录称已在桌面端验证右侧栏、上游查询及本人扫码；不同环境和后续上游变更仍需重新验证。

## 本地开发

```powershell
node --check plugins/deepseek-harness/index.js     # 语法
node --check plugins/deepseek-harness/client.js
node plugins/deepseek-harness/scripts/vendor.mjs --check   # vendor 与源码一致性
node --test plugins/deepseek-harness/test/host.test.mjs    # Host 半离线自测（通道/校验/错误信封）
```

修改 `client.js` / `index.js` 后由 Harness 的插件 HMR 机制热替换；若未生效，重载页面或重启桌面端。
