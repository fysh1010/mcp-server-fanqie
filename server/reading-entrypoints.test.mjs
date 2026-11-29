import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { CallToolResultSchema } from '@modelcontextprotocol/sdk/types.js';
const exec = promisify(execFile);
test('real stdio MCP and standalone Skill share shelf, filters and paragraph positions', async () => {
 const root=await mkdtemp(join(tmpdir(),'fanqie-entry-'));
 const env={...process.env,FANQIE_READING_DIR:root}; delete env.FANQIE_API_BASE;
 const client=new Client({name:'reading-entry-test',version:'1'},{capabilities:{}});
 try {
  await client.connect(new StdioClientTransport({command:process.execPath,args:[resolve('server/mcp-local.mjs')],env,stderr:'pipe'}));
  const call=async args=>{
   const result=await client.request({method:'tools/call',params:{name:'local_reading',arguments:args}},CallToolResultSchema);
   assert.ok(!result.isError,JSON.stringify(result));return JSON.parse(result.content[0].text);
  };
  const skill=async args=>JSON.parse((await exec(process.execPath,[resolve('skills/fanqie-novel/scripts/fanqie.mjs'),...args],{env,cwd:root})).stdout).data;
  await call({action:'save',book_id:'1234567890123456789',book_name:'入口验证',status:'want',tags:'科幻'});
  assert.equal((await skill(['local-list','--query','科幻'])).books[0].status,'want');
  await skill(['local-save','1234567890123456789','--status','reading','--item_id','22','--paragraph_index','7','--paragraph_offset','12']);
  const book=(await call({action:'get',book_id:'1234567890123456789'})).book;
  assert.equal(book.paragraph_index,7);assert.equal(book.paragraph_offset,12);
  assert.equal((await call({action:'list',status:'finished'})).total,0);
  const note = (await call({action:'notes-add',book_id:'1234567890123456789',item_id:'22',kind:'highlight',text:'跨书检索原文',thought:'我的理解',paragraph_index:7})).note;
  const skillNotes = await skill(['notes-list','--query','跨书检索']);
  assert.equal(skillNotes.total,1);assert.equal(skillNotes.notes[0].note_id,note.note_id);
  await skill(['notes-update','--note_id',note.note_id,'--thought','修订后的想法']);
  assert.equal((await call({action:'notes-list',book_id:'1234567890123456789'})).notes[0].thought,'修订后的想法');
  assert.match((await skill(['notes-export'])).content,/跨书检索原文/);
  const bookmark=(await skill(['notes-add','--book_id','2','--item_id','23','--kind','bookmark']));
  assert.equal((await call({action:'notes-list',kind:'bookmark'})).total,1);
  assert.equal((await skill(['notes-delete','--note_id',note.note_id])).deleted,true);
  assert.equal((await call({action:'notes-list'})).total,1);
  assert.equal((await call({action:'notes-delete',note_id:bookmark.note.note_id})).deleted,true);
  assert.equal((await call({action:'notes-list'})).total,0);
  assert.equal((await skill(['notes-add','--book_id','2','--item_id','24','--kind','bookmark'])).note.kind,'bookmark');
  assert.equal((await call({action:'notes-list',profile:'other'})).total,0);
  const activity={action:'activity',book_id:'1234567890123456789',item_id:'22',seconds:15,event_id:'entry-event'};
  assert.equal((await call(activity)).recorded,true);
  assert.equal((await skill(['activity','--book_id',activity.book_id,'--item_id','22','--seconds','15','--event_id','entry-event'])).recorded,false);
  assert.equal((await skill(['stats'])).seconds,15);
  const backup=(await call({action:'backup-export'})).content;
  const file=join(root,'backup.json');await writeFile(file,backup);
  assert.equal((await skill(['backup-preview','--file',file,'--profile','restored'])).counts.books.added,1);
  assert.equal((await call({action:'list',profile:'restored'})).total,0);
  await skill(['backup-restore','--file',file,'--profile','restored']);
  assert.equal((await call({action:'stats',profile:'restored'})).seconds,15);
  assert.equal((await call({action:'notes-list',profile:'restored'})).total,1);
  assert.equal((await call({action:'backup-preview',profile:'restored',content:backup})).counts.activity.kept,1);
  assert.equal(JSON.parse((await skill(['backup-export','--profile','restored'])).content).format,'fanqie-reading');


 } finally {await client.close();await rm(root,{recursive:true,force:true});}
});

test('export invoked through real MCP and standalone Skill with controlled upstream pages', async () => {
 const root=await mkdtemp(join(tmpdir(),'fanqie-export-'));
 const preload=join(root,'upstream-fixture.mjs');
 const modules=['server/accounts.mjs','skills/fanqie-novel/scripts/runtime/server/accounts.mjs'].map(p=>pathToFileURL(resolve(p)).href);
 await writeFile(preload, modules.map(url => `{ const {AccountClient}=await import(${JSON.stringify(url)}); AccountClient.prototype.highlights=async function(account,book,limit,cursor){return cursor ? {highlights:[{highlight_id:'1',text:'测试完整划线',chapter_title:'测试章节',item_id:'22'}],has_more:false} : {highlights:[],has_more:true,cursor:'next'}; }; }`).join('\n'));
 const env={...process.env,NODE_OPTIONS:'--import='+pathToFileURL(preload).href,FANQIE_READING_DIR:root};delete env.FANQIE_API_BASE;
 const client=new Client({name:'export-entry-test',version:'1'},{capabilities:{}});
 try {
  await client.connect(new StdioClientTransport({command:process.execPath,args:[resolve('server/mcp-local.mjs')],env,stderr:'pipe'}));
  const result=await client.request({method:'tools/call',params:{name:'export_my_highlights',arguments:{book_id:'1',format:'markdown'}}},CallToolResultSchema);
  assert.ok(!result.isError,JSON.stringify(result));assert.match(JSON.parse(result.content[0].text).content,/测试完整划线/);
  const skill=JSON.parse((await exec(process.execPath,[resolve('skills/fanqie-novel/scripts/fanqie.mjs'),'export-highlights','1','--format','json'],{env,cwd:root})).stdout).data;
  assert.equal(skill.complete,true);assert.equal(JSON.parse(skill.content)[0].text,'测试完整划线');
 } finally {await client.close();await rm(root,{recursive:true,force:true});}
});

test('real MCP and Skill share update baselines and metadata discovery with controlled upstream', async () => {
 const root=await mkdtemp(join(tmpdir(),'fanqie-updates-entry-'));
 const fixture=join(root,'directory.json'), preload=join(root,'directory-preload.mjs');
 const modules=['server/core.mjs','skills/fanqie-novel/scripts/runtime/server/core.mjs'].map(p=>pathToFileURL(resolve(p)).href);
 await writeFile(preload,`import {readFile} from 'node:fs/promises';\n`+modules.map(url=>`{const {WebsiteClient}=await import(${JSON.stringify(url)});WebsiteClient.prototype.directory=async()=>JSON.parse(await readFile(process.env.FANQIE_TEST_DIRECTORY,'utf8'));WebsiteClient.prototype.search=async()=>({source:'controlled_search',results:[{book_id:'9',book_name:'科幻新书'},{book_id:'1',book_name:'科幻旧书'},{book_id:'8',book_name:'无关推荐'}]});}`).join('\n'));
 const env={...process.env,FANQIE_READING_DIR:root,FANQIE_TEST_DIRECTORY:fixture,NODE_OPTIONS:'--import='+pathToFileURL(preload).href};delete env.FANQIE_API_BASE;
 const client=new Client({name:'updates-entry-test',version:'1'},{capabilities:{}});
 try {
  await client.connect(new StdioClientTransport({command:process.execPath,args:[resolve('server/mcp-local.mjs')],env,stderr:'pipe'}));
  const call=async args=>{
   const result=await client.request({method:'tools/call',params:{name:'local_reading',arguments:args}},CallToolResultSchema);
   assert.ok(!result.isError,JSON.stringify(result));return JSON.parse(result.content[0].text);
  };
  const skill=async args=>JSON.parse((await exec(process.execPath,[resolve('skills/fanqie-novel/scripts/fanqie.mjs'),...args],{env,cwd:root})).stdout).data;
  await call({action:'save',book_id:'1',item_id:'2',tags:'科幻'});
  assert.deepEqual((await skill(['recommend'])).results.map(b=>b.book_id),['9']);
  assert.equal((await call({action:'recommend',query:'科幻'})).results[0].reasons[0],'公开元数据匹配：科幻');
  await writeFile(fixture,JSON.stringify({total:1,chapters:[{item_id:'2',title:'第一章'}]}));
  assert.equal((await call({action:'updates-check',book_id:'1'})).first_check,true);
  await writeFile(fixture,JSON.stringify({total:2,chapters:[{item_id:'2',title:'第一章'},{item_id:'3',title:'新章'}]}));
  const update=await skill(['updates-check','--book_id','1']);assert.equal(update.new_chapters,1);assert.equal(update.unread_after_position,1);
  assert.equal((await call({action:'updates-check',book_id:'1'})).new_chapters,0);
  assert.equal((await skill(['local-get','1'])).book.watch.latest_title,'新章');
 } finally {await client.close();await rm(root,{recursive:true,force:true});}
});
