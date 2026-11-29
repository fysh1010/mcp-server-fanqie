import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readingAction } from './reading.mjs';
import { AccountStore, dispatchAccount } from './accounts.mjs';
import { dispatch } from './core.mjs';
import { discoverBooks } from './reading-discovery.mjs';
test('local shelf persists string IDs and isolates profiles', async () => {
 const root = await mkdtemp(join(tmpdir(),'fanqie-reading-'));
 try {
 const store = new AccountStore(root), call = (action,p) => readingAction(action,new URLSearchParams(p),store);
 await call('save',{book_id:'1234567890123456789',book_name:'测试',status:'reading',item_id:'22',scroll_top:'456'});
 assert.equal((await call('get',{book_id:'1234567890123456789'})).book.scroll_top,456);
 assert.equal((await call('list',{profile:'other'})).total,0);
 await assert.rejects(call('save',{book_id:'1',status:'bad'}));
 } finally { await rm(root,{recursive:true,force:true}); }
});
test('highlight export follows empty intermediate pages and deduplicates', async () => {
 let calls=0;
 const client={ highlights: async () => ++calls===1 ? {highlights:[],has_more:true,cursor:'next'} : {highlights:[{highlight_id:'1',text:'完整原文',chapter_title:'章节',item_id:'2'}],has_more:false} };
 const result=await dispatchAccount(client,'export-highlights',new URLSearchParams({book_id:'1'}));
 assert.equal(calls,2); assert.equal(result.complete,true); assert.match(result.content,/完整原文/);
});
test('directory filtering and numbered lookup operate across the full directory', async () => {
 const client={directory:async()=>({total:3,chapters:[{title:'甲'},{title:'乙'},{title:'甲乙'}]})};
 assert.equal((await dispatch(client,'/api/book',new URLSearchParams({book_id:'1',query:'乙'}))).total,2);
 assert.equal((await dispatch(client,'/api/book',new URLSearchParams({book_id:'1',chapter_number:'3'}))).chapters[0].title,'甲乙');
});

test('notes reject invalid data, paginate and preserve reading records', async () => {
 const root = await mkdtemp(join(tmpdir(),'fanqie-notes-'));
 try {
  const store = new AccountStore(root), call=(action,p)=>readingAction(action,new URLSearchParams(p),store);
  await call('save',{book_id:'1',tags:'保留'});
  await assert.rejects(call('notes-add',{book_id:'1',item_id:'2',kind:'highlight',text:''}));
  await assert.rejects(call('notes-add',{book_id:'1',item_id:'2',kind:'note',thought:'x'.repeat(20001)}));
  await assert.rejects(call('notes-list',{kind:'wrong'}));
  const first=(await call('notes-add',{book_id:'1',item_id:'2',kind:'bookmark'})).note;
  await call('notes-add',{book_id:'2',item_id:'3',kind:'note',thought:'想法'});
  assert.equal((await call('notes-list',{limit:'1'})).has_more,true);
  assert.equal((await call('notes-list',{limit:'1',offset:'1'})).notes.length,1);
  await call('notes-update',{note_id:first.note_id,thought:'书签备注'});
  assert.equal((await call('get',{book_id:'1'})).book.tags,'保留');
  await assert.rejects(call('notes-update',{note_id:'missing',thought:'x'}));
  const deleted=await call('notes-delete',{note_id:first.note_id});
  assert.deepEqual({deleted:deleted.deleted,note_id:deleted.note_id},{deleted:true,note_id:first.note_id});
  assert.equal((await call('notes-list')).total,1);
  assert.equal((await call('get',{book_id:'1'})).book.tags,'保留');
  await assert.rejects(call('notes-delete',{note_id:first.note_id}),e=>e.code===404);
 } finally { await rm(root,{recursive:true,force:true}); }
});

test('activity is idempotent and backup restore validates before any write', async () => {
 const root=await mkdtemp(join(tmpdir(),'fanqie-backup-'));
 try {
  const store=new AccountStore(root), call=(a,p={})=>readingAction(a,new URLSearchParams(p),store);
  await call('save',{book_id:'1',book_name:'测试书'});
  const event={book_id:'1',item_id:'2',seconds:'30',event_id:'a'};
  await call('activity',event);await call('activity',event);
  await assert.rejects(call('activity',{...event,seconds:'40'}));
  await assert.rejects(call('activity',{book_id:'1',item_id:'2',event_id:'missing-seconds'}));
  const stats=await call('stats');assert.equal(stats.seconds,30);assert.equal(stats.reading_days,1);assert.equal(stats.chapters_visited,1);
  assert.equal((await call('stats',{start_date:'2000-01-01',end_date:'2000-01-02'})).seconds,0);
  await assert.rejects(call('stats',{start_date:'2026-02-30'}));
  const backup=JSON.parse((await call('backup-export')).content);
  assert.equal((await call('backup-preview',{profile:'copy',content:JSON.stringify(backup)})).counts.books.added,1);
  assert.equal((await call('list',{profile:'copy'})).total,0);
  await call('backup-restore',{profile:'copy',content:JSON.stringify(backup)});
  assert.equal((await call('stats',{profile:'copy'})).seconds,30);
  backup.data.books['1'].book_name='旧备份';backup.data.books['1'].updated_at='2000-01-01T00:00:00Z';
  await call('backup-restore',{content:JSON.stringify(backup)});
  assert.equal((await call('get',{book_id:'1'})).book.book_name,'测试书');
  backup.data.notes={bad:{note_id:'bad',book_id:'1',item_id:'2',kind:'note',thought:'',updated_at:new Date().toISOString()}};
  await assert.rejects(call('backup-restore',{content:JSON.stringify(backup)}));
  assert.equal((await call('stats')).seconds,30);
  await assert.rejects(call('backup-restore',{content:'{"format":"fanqie-reading","version":1,"data":{"books":{"__proto__":{}}}}'}));
 } finally {await rm(root,{recursive:true,force:true});}
});

test('update checks use chapter identity, preserve concurrent progress and do not advance baseline on failure', async () => {
 const root=await mkdtemp(join(tmpdir(),'fanqie-updates-'));
 try {
  const store=new AccountStore(root);let chapters=[{item_id:'2',title:'第一章'},{item_id:'3',title:'第二章'}];
  const client={directory:async()=>({chapters,total:chapters.length})};
  const call=(a,p={})=>readingAction(a,new URLSearchParams({book_id:'1',...p}),store,client);
  await call('save',{item_id:'2'});
  const baseline=await call('updates-check');assert.equal(baseline.first_check,true);assert.equal(baseline.new_chapters,null);assert.equal(baseline.unread_after_position,1);
  chapters.push({item_id:'4',title:'第三章'});
  const updated=await call('updates-check');assert.equal(updated.new_chapters,1);assert.equal(updated.next_item_id,'3');
  const checked=(await call('get')).book.watch.checked_at;
  client.directory=async()=>{throw new Error('unavailable');};
  await assert.rejects(call('updates-check'));assert.equal((await call('get')).book.watch.checked_at,checked);
  client.directory=async()=>{await call('save',{item_id:'3'});return {total:1,chapters:[{item_id:'8',title:'改版目录'}]};};
  const changed=await call('updates-check');assert.equal(changed.new_chapters,null);assert.equal(changed.unread_after_position,null);
  assert.equal((await call('get')).book.item_id,'3');
 } finally {await rm(root,{recursive:true,force:true});}
});

test('discovery explains matches, excludes existing books and rejects unrelated recommendations', async () => {
 const seen=[];
 const client={search:async query=>{
  seen.push(query);
  return {source:'official_search',results:[{book_id:'1',book_name:'科幻旧书'}, {book_id:'2',book_name:'科幻新书'}, {book_id:'3',book_name:'玄幻新书'},{book_id:'4',book_name:'其他',author:'测试作者'},{book_id:5,book_name:'科幻不安全ID'}]};
 }, detail:async()=>({author:'测试作者'})};
 const books=[{book_id:'1',tags:'科幻,玄幻'}];
 const result=await discoverBooks(books,new URLSearchParams(),client);
 assert.deepEqual(seen,['科幻','玄幻']);assert.deepEqual(result.results.map(b=>b.book_id),['2','3']);assert.match(result.results[0].reasons[0],/科幻/);
 assert.deepEqual((await discoverBooks([{book_id:'1'}],new URLSearchParams({book_id:'1'}),client)).results.map(b=>b.book_id),['4']);
 await assert.rejects(discoverBooks([],new URLSearchParams(),client));
 await assert.rejects(discoverBooks(books,new URLSearchParams({book_id:'9'}),client));
});
