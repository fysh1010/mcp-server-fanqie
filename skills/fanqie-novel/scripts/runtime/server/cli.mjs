#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { readingAction } from './reading.mjs';
import { ApiError, dispatch, integer } from './core.mjs';
import { createLocalClient } from './client.mjs';
import { dispatchAccount } from './accounts.mjs';

const help = `番茄小说 CLI（Node.js 22+，无需启动 HTTP/MCP 服务）
用法：fanqie <命令> [参数]
  search <关键词> [--type novel|audiobook|manga|drama] [--offset 0] [--cursor 分类搜索游标]
  comments <book_id> [--count 20] [--cursor 游标] [--offset 0]  书评正文
  detail <book_id>                   书籍详情
  directory <book_id> [--query 标题] [--chapter-number 章号] [--offset 0] [--limit 50]  分页显示目录
  chapter <item_id>                  网站可见正文
  raw <item_id>                      原始章节数据与正文
  batch <book_id> <item_id,...>       最多20章
  index-import <book_id>             录入本地元数据索引
  index-refresh                     刷新首页元数据索引
  login-start [--account default]   获取本人登录二维码
  login-poll <login_id> [--account default]  扫码后检查登录结果
  account-status [--account default] 检查本人账号登录状态
  bookshelf [--account default] [--offset 0] [--limit 20]  本人书架及进度
  reading-progress [book_id] [--account default] [--offset 0] [--limit 20]  已同步的阅读位置
  highlight-books [--account default] [--offset 0] [--limit 20]  有收藏的书及数量
  highlights <book_id> [--account default] [--limit 20] [--cursor 游标]  本人收藏划线原文
  export-highlights <book_id> [--account default] [--format markdown|json]  导出本人收藏划线
  logout [--account default]        清除该账号的本地登录凭据
  notes-list [--query 关键词] [--book_id ID] [--kind bookmark|highlight|note]
  notes-add --book_id ID --item_id ID --kind note --thought 想法 [--text 原文]
  notes-update --note_id ID [--thought 想法] [--text 原文]
  notes-delete --note_id ID           删除一条本地笔记
  notes-export [--book_id ID]         导出本地笔记 Markdown
  stats [--start_date YYYY-MM-DD] [--end_date YYYY-MM-DD] [--book_id ID]
  activity --book_id ID --item_id ID --seconds 15 --event_id 唯一ID
  backup-export                     输出本地资料备份 JSON content
  backup-preview --file 文件路径     预览合并结果，不写入
  backup-restore --file 文件路径     合并恢复，保留现有较新资料
  recommend [--query 题材] [--book_id 本地书架ID] [--limit 10]
  updates-check --book_id ID         查询目录变化与续读之后的章节数
  local-list / local-get ID / local-save ID [--status want|reading|finished]
  capabilities                      当前服务能力与限制
  help                              显示说明
所有查询输出单个 JSON 对象。失败时 code 非200且进程退出码为1。`;

export async function executeCLI(args, { createClient = createLocalClient } = {}) {
  const [command = 'help', ...rest] = args;
  if (['help', '--help', '-h'].includes(command)) return { code: 200, message: 'success', data: { help } };
  const positions = []; const options = {};
  for (let i = 0; i < rest.length; i++) {
    const arg = rest[i];
    if (arg.startsWith('--')) {
      if (!['--offset', '--limit', '--type', '--count', '--cursor', '--account', '--query', '--chapter-number', '--profile', '--status', '--tags', '--book_name', '--item_id', '--paragraph_index', '--paragraph_offset', '--scroll_top', '--format', '--kind', '--text', '--thought', '--chapter_title', '--note_id', '--book_id', '--start_date', '--end_date', '--seconds', '--event_id', '--content', '--file'].includes(arg) || options[arg] !== undefined || rest[i + 1] === undefined || rest[i + 1].startsWith('--'))
        throw new ApiError(400, `不支持或缺少值的参数：${arg}`, 'INVALID_ARGUMENT');
      options[arg] = rest[++i];
    } else positions.push(arg);
  }
  if (['local-list', 'local-get', 'local-save'].includes(command)) {
    if (positions.length !== (command === 'local-list' ? 0 : 1)) throw new ApiError(400, '位置参数数量错误');
    const p = new URLSearchParams(Object.entries(options).map(([key,value]) => [key.slice(2),value]));
    if (positions[0]) p.set('book_id', positions[0]);
    return { code: 200, message: 'success', data: await readingAction(command.slice(6),p) };
  }
  if (['notes-list','notes-add','notes-update','notes-delete','notes-export','stats','activity','backup-export','backup-preview','backup-restore','updates-check','recommend'].includes(command)) {
    if (positions.length) throw new ApiError(400, '笔记命令使用命名参数');
    const p = new URLSearchParams(Object.entries(options).map(([key,value]) => [key.slice(2),value]));
    if (options['--file']) {
      if (!['backup-preview','backup-restore'].includes(command) || options['--content']) throw new ApiError(400, '--file 仅用于恢复或预览备份，且不能同时传 --content');
      p.set('content', await readFile(options['--file'], 'utf8'));
    }
    return { code: 200, message: 'success', data: await readingAction(command,p) };
  }
  const accountRoutes = { 'export-highlights': 'export-highlights', 'login-start': 'login/start', 'login-poll': 'login/poll', 'account-status': 'status', bookshelf: 'bookshelf', 'reading-progress': 'progress', 'highlight-books': 'highlight-books', highlights: 'highlights', logout: 'logout' };
  if (accountRoutes[command]) {
    const count = ['login-poll', 'highlights', 'export-highlights'].includes(command) ? 1 : 0;
    if (command === 'reading-progress' ? positions.length > 1 : positions.length !== count)
      throw new ApiError(400, '账号命令的位置参数数量不正确', 'INVALID_ARGUMENT');
    for (const option of Object.keys(options)) if (option !== '--account'
      && !(['bookshelf', 'reading-progress', 'highlight-books'].includes(command) && ['--offset', '--limit'].includes(option))
      && !(command === 'export-highlights' && option === '--format')
      && !(command === 'highlights' && ['--limit', '--cursor'].includes(option)))
      throw new ApiError(400, '此账号命令不支持该参数', 'INVALID_ARGUMENT');
    const p = new URLSearchParams({ account: options['--account'] || 'default' });
    if (command === 'login-poll') p.set('login_id', positions[0]);
    if (command === 'reading-progress' && positions[0]) p.set('book_id', positions[0]);
    if (options['--format']) p.set('format', options['--format']);
    if (['highlights','export-highlights'].includes(command)) p.set('book_id', positions[0]);
    if (options['--cursor'] !== undefined) p.set('cursor', options['--cursor']);
    if (options['--offset'] !== undefined) p.set('offset', options['--offset']);
    if (options['--limit'] !== undefined) p.set('limit', options['--limit']);
    const { accounts } = await createClient();
    return { code: 200, message: 'success', data: await dispatchAccount(accounts, accountRoutes[command], p) };
  }
  if (options['--account'] !== undefined) throw new ApiError(400, '公开查询不使用 --account', 'INVALID_ARGUMENT');
  const routes = { search: ['/api/search', 'key'], detail: ['/api/detail', 'book_id'],
    directory: ['/api/book', 'book_id'], chapter: ['/api/chapter', 'item_id'], raw: ['/api/raw_full', 'item_id'],
    batch: ['/api/content', 'book_id'], comments: ['/api/comment', 'book_id'], capabilities: ['/health'] };
  if (!routes[command] && !['index-import', 'index-refresh'].includes(command))
    throw new ApiError(400, `未知命令：${command}，使用 help 查看帮助`, 'INVALID_ARGUMENT');
  const required = command === 'batch' ? 2 : ['capabilities', 'index-refresh'].includes(command) ? 0 : 1;
  if (positions.length !== required) throw new ApiError(400, `${command} 需要 ${required} 个位置参数`, 'INVALID_ARGUMENT');
  if (options['--offset'] !== undefined && !['search', 'directory', 'comments'].includes(command) || options['--limit'] !== undefined && command !== 'directory'
    || options['--type'] !== undefined && command !== 'search' || options['--count'] !== undefined && command !== 'comments'
    || options['--cursor'] !== undefined && !['search', 'comments'].includes(command))
    throw new ApiError(400, '此命令不接受该分页参数', 'INVALID_ARGUMENT');
  if ((options['--query'] !== undefined || options['--chapter-number'] !== undefined) && command !== 'directory') throw new ApiError(400, '目录检索参数只用于 directory');
  const { client, index } = await createClient();
  let data;
  if (command === 'index-import') data = await index.add(await client.detail(positions[0]));
  else if (command === 'index-refresh') data = await index.refresh(client);
  else {
    const [route, field] = routes[command]; const params = new URLSearchParams();
    if (field) params.set(field, positions[0]);
    if (command === 'search') {
      params.set('offset', String(integer(options['--offset'], 0, 0, 10000)));
      const type = { novel: 3, audiobook: 2, manga: 8, drama: 11 }[options['--type'] || 'novel'];
      if (!type) throw new ApiError(400, '--type 支持 novel、audiobook、manga、drama', 'INVALID_ARGUMENT');
      params.set('tab_type', String(type));
      if (options['--cursor']) params.set('cursor', options['--cursor']);
    }
    if (command === 'comments') {
      params.set('count', String(integer(options['--count'], 20, 1, 100)));
      params.set('offset', String(integer(options['--offset'], 0, 0, 100000)));
      if (options['--cursor']) params.set('cursor', options['--cursor']);
    }
    if (command === 'batch') { params.set('tab', 'batch'); params.set('item_ids', positions[1]); }
    if (command === 'directory') {
      if (options['--query'] !== undefined) params.set('query', options['--query']);
      if (options['--chapter-number'] !== undefined) params.set('chapter_number', options['--chapter-number']);
      params.set('offset', String(integer(options['--offset'], 0, 0, 100000)));
      params.set('limit', String(integer(options['--limit'], 50, 1, 200)));
    }
    data = await dispatch(client, route, params);
  }
  return { code: 200, message: 'success', data };
}

export async function main(args = process.argv.slice(2)) {
  try { console.log(JSON.stringify(await executeCLI(args))); }
  catch (error) {
    console.log(JSON.stringify({ code: error instanceof ApiError ? error.code : 500,
      message: error instanceof ApiError ? error.message : '本地查询失败', error: error.kind || 'INTERNAL_ERROR',
      ...(error.retry_after !== undefined ? { retry_after: error.retry_after } : {}), data: null }));
    if (!(error instanceof ApiError)) console.error(error.message);
    process.exitCode = 1;
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
