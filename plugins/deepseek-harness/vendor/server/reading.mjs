import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { AccountStore } from './accounts.mjs';
import { ApiError, id, integer, WebsiteClient } from './core.mjs';
import { dayOf, statistics, validateBackup } from './reading-data.mjs';
import { discoverBooks } from './reading-discovery.mjs';

// Reuse atomic writes and cross-process profile locks; separate from credentials.
export async function readingAction(action, p, store = new AccountStore(process.env.FANQIE_READING_DIR || join(new AccountStore().root, '..', 'reading')), client) {
  const profile = 'reading_' + (p.get('profile') || 'default');
  if (!/^reading_[a-z0-9][a-z0-9_-]{0,23}$/.test(profile)) throw new ApiError(400, '阅读配置名无效');
  if (action === 'recommend') {
    if (p.get('book_id')) id(p.get('book_id'));
    const snapshot = await readingAction('list', new URLSearchParams({profile:p.get('profile') || 'default'}), store);
    return discoverBooks(snapshot.books, p, client || new WebsiteClient());
  }
  // Network work must not hold the shared profile lock.
  let directory;
  if (action === 'updates-check') directory = await (client || new WebsiteClient()).directory(id(p.get('book_id')));
  const release = await store.lock(profile);
  try {
    const data = await store.read(profile);
    data.version = 1; data.books ||= {};
    if (action === 'stats') {
      if (p.get('book_id')) id(p.get('book_id'));
      return statistics(data, p);
    }
    if (action === 'activity') {
      const eventId = p.get('event_id');
      if (!/^[a-zA-Z0-9_-]{1,80}$/.test(eventId || '')) throw new ApiError(400, 'event_id 必须是稳定的唯一标识');
      const book_id = id(p.get('book_id')), item_id = id(p.get('item_id'));
      const seconds = integer(p.get('seconds'), 0, 1, 60);
      if (seconds < 1) throw new ApiError(400, 'seconds 必须为1-60秒');
      data.activity ||= {};
      if (data.activity[eventId]) {
        const old = data.activity[eventId];
        if (old.book_id !== book_id || old.item_id !== item_id || old.seconds !== seconds) throw new ApiError(409, 'event_id 已用于另一条记录');
        return { source: 'local_activity', recorded: false };
      }
      const updated_at = new Date().toISOString();
      data.activity[eventId] = { event_id: eventId, book_id, item_id, seconds, updated_at, day: dayOf(updated_at) };
      await store.write(profile, data);
      return { source: 'local_activity', recorded: true };
    }
    if (action === 'backup-export') {
      const content = JSON.stringify({ format: 'fanqie-reading', version: 1, exported_at: new Date().toISOString(), data: { books: data.books, notes: data.notes || {}, activity: data.activity || {} } }, null, 2);
      validateBackup(content);
      return { source: 'local_reading', content, bytes: Buffer.byteLength(content) };
    }
    if (action === 'backup-preview' || action === 'backup-restore') {
      const incoming = validateBackup(p.get('content'));
      const counts = {};
      for (const section of ['books','notes','activity']) {
        data[section] ||= {};
        counts[section] = { added: 0, updated: 0, kept: 0 };
        for (const [key,row] of Object.entries(incoming[section])) {
          const old = data[section][key];
          // Activity IDs are immutable; merging backups can never double-count time.
          if (old && (section === 'activity' || Date.parse(old.updated_at) >= Date.parse(row.updated_at))) { counts[section].kept++; continue; }
          counts[section][old ? 'updated' : 'added']++;
          data[section][key] = row;
        }
      }
      if (action === 'backup-restore') await store.write(profile, data);
      return { source: 'local_reading', restored: action === 'backup-restore', counts, policy: '合并记录，保留较新版本；不删除现有资料，不导入账号凭据。' };
    }
    if (action === 'list') {
      const query = (p.get('query') || '').toLowerCase();
      const books = Object.values(data.books).filter(b => [b.book_name, b.tags].join(' ').toLowerCase().includes(query) && (!p.get('status') || b.status === p.get('status'))).sort((a,b) => b.updated_at.localeCompare(a.updated_at));
      return { source: 'local_reading', books, total: books.length };
    }
    if (['notes-list', 'notes-add', 'notes-update', 'notes-delete', 'notes-export'].includes(action)) {
      data.notes ||= {};
      if (action === 'notes-list' || action === 'notes-export') {
        if (p.get('book_id')) id(p.get('book_id'));
        if (p.get('kind') && !['bookmark','highlight','note'].includes(p.get('kind'))) throw new ApiError(400, '笔记类型无效');
        const query = (p.get('query') || '').trim().toLowerCase();
        const notes = Object.values(data.notes).filter(note =>
          (!p.get('book_id') || note.book_id === id(p.get('book_id'))) &&
          (!p.get('kind') || note.kind === p.get('kind')) &&
          (!query || [note.book_name, note.chapter_title, note.text, note.thought, note.tags].join(' ').toLowerCase().includes(query)))
          .sort((a,b) => b.updated_at.localeCompare(a.updated_at));
        if (action === 'notes-export') return { source: 'local_notes', total: notes.length, content: '# 本地阅读笔记\n\n' + notes.map(note =>
          '## ' + (note.book_name || note.book_id) + ' · ' + (note.chapter_title || note.item_id) + '\n\n' +
          note.text + (note.thought ? '\n\n想法：' + note.thought : '') + '\n\n来源：https://fanqienovel.com/reader/' + note.item_id).join('\n\n') };
        const offset = integer(p.get('offset'), 0, 0, 1000000), limit = integer(p.get('limit'), 50, 1, 200);
        return { source: 'local_notes', notes: notes.slice(offset, offset + limit), total: notes.length, has_more: offset + limit < notes.length, next_offset: offset + limit < notes.length ? offset + limit : null };
      }
      if (action === 'notes-delete') {
        const noteId = p.get('note_id');
        if (!noteId || noteId.length > 128) throw new ApiError(400, 'note_id 无效');
        if (!Object.hasOwn(data.notes, noteId)) throw new ApiError(404, '本地笔记不存在');
        delete data.notes[noteId];
        await store.write(profile, data);
        return { source: 'local_notes', deleted: true, note_id: noteId };
      }
      const old = action === 'notes-update' ? data.notes[p.get('note_id')] : null;
      if (action === 'notes-update' && !old) throw new ApiError(404, '本地笔记不存在');
      const note = old ? { ...old } : { note_id: randomUUID(), book_id: id(p.get('book_id')), item_id: id(p.get('item_id')), kind: p.get('kind') || 'note', created_at: new Date().toISOString(), text: '', thought: '' };
      for (const key of ['text','thought','tags','book_name','chapter_title']) if (p.has(key)) {
        const value = p.get(key);
        if (typeof value !== 'string' || value.length > (['text','thought'].includes(key) ? 20000 : 1000)) throw new ApiError(400, '笔记字段过长或格式错误');
        note[key] = value;
      }
      if (!['bookmark','highlight','note'].includes(note.kind)) throw new ApiError(400, '笔记类型必须是 bookmark/highlight/note');
      if (note.kind === 'highlight' && !note.text.trim() || note.kind === 'note' && !note.thought.trim()) throw new ApiError(400, '划线原文或想法不能为空');
      if (p.has('paragraph_index')) note.paragraph_index = integer(p.get('paragraph_index'), 0, 0, 1000000);
      note.updated_at = new Date().toISOString(); data.notes[note.note_id] = note;
      await store.write(profile, data);
      return { source: 'local_notes', note };
    }
    const bookId = id(p.get('book_id'));
    if (action === 'updates-check') {
      const book = data.books[bookId];
      if (!book) throw new ApiError(404, '请先将书加入本地书架');
      const chapters = directory.chapters;
      if (!Array.isArray(chapters) || directory.total !== chapters.length) throw new ApiError(502, '目录不完整，未更新追更记录');
      const previous = book.watch;
      const previousIndex = previous?.latest_item_id ? chapters.findIndex(ch => ch.item_id === previous.latest_item_id) : -1;
      const readIndex = book.item_id ? chapters.findIndex(ch => ch.item_id === book.item_id) : -1;
      const watch = { checked_at: new Date().toISOString(), total: chapters.length, latest_item_id: chapters.at(-1)?.item_id || null, latest_title: chapters.at(-1)?.title || '' };
      book.watch = watch; book.updated_at = watch.checked_at;
      await store.write(profile, data);
      return { source: 'website_directory', book_id: bookId, ...watch, first_check: !previous,
        new_chapters: previous ? (previous.total === 0 ? chapters.length : previousIndex >= 0 ? chapters.length - previousIndex - 1 : null) : null,
        unread_after_position: readIndex >= 0 ? chapters.length - readIndex - 1 : null,
        next_item_id: readIndex >= 0 ? chapters[readIndex + 1]?.item_id || null : null,
        notice: '首次检查建立基线；目录中找不到旧位置时返回未知。未读数不含当前章节，未判断是否已读完。' };
    }
    if (action === 'get') return { source: 'local_reading', book: data.books[bookId] || null };
    if (action !== 'save') throw new ApiError(404, '阅读操作不存在');
    const book = { ...data.books[bookId], book_id: bookId };
    for (const key of ['book_name', 'tags', 'status']) if (p.has(key)) {
      const value = p.get(key);
      if (value.length > 1000 || key === 'status' && !['want','reading','finished'].includes(value)) throw new ApiError(400, '阅读字段无效');
      book[key] = value;
    }
    if (p.has('item_id')) { const item = id(p.get('item_id')); if (book.item_id !== item) { book.scroll_top = 0; book.paragraph_index = 0; book.paragraph_offset = 0; } book.item_id = item; }
    if (p.has('paragraph_index')) book.paragraph_index = integer(p.get('paragraph_index'), 0, 0, 1000000);
    if (p.has('paragraph_offset')) book.paragraph_offset = integer(p.get('paragraph_offset'), 0, 0, 1000000);
    if (p.has('scroll_top')) book.scroll_top = integer(p.get('scroll_top'), 0, 0, 10000000);
    book.updated_at = new Date().toISOString(); data.books[bookId] = book;
    await store.write(profile, data);
    return { source: 'local_reading', book };
  } finally { await release(); }
}
