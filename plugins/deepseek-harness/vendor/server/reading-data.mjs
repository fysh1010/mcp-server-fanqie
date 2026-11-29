import { ApiError, id } from './core.mjs';

export const dayOf = date => new Date(date).toLocaleDateString('en-CA', { timeZone: 'Asia/Shanghai' });
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const fail = () => { throw new ApiError(400, '备份格式或记录字段无效'); };
const timestamp = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value));
const safeId = value => { if (typeof value !== 'string') fail(); return id(value); };
const text = (value, max = 1000) => typeof value === 'string' && value.length <= max;

// Whitelist portable reading data. Never restore credentials or arbitrary fields.
export function validateBackup(raw) {
  if (typeof raw !== 'string' || Buffer.byteLength(raw) > 5 * 1024 * 1024) fail();
  let backup;
  try { backup = JSON.parse(raw); } catch { fail(); }
  if (!object(backup) || backup.format !== 'fanqie-reading' || backup.version !== 1 || !object(backup.data)) fail();
  const result = { books: {}, notes: {}, activity: {} };
  for (const section of Object.keys(result)) {
    const rows = backup.data[section] || {};
    if (!object(rows) || Object.keys(rows).length > 20000) fail();
    for (const [key, row] of Object.entries(rows)) {
      if (['__proto__','constructor','prototype'].includes(key) || !object(row) || !timestamp(row.updated_at)) fail();
      const clean = { updated_at: row.updated_at };
      clean.book_id = safeId(row.book_id);
      if (section === 'books') {
        if (key !== row.book_id) fail();
        for (const field of ['book_name','tags']) if (row[field] !== undefined) { if (!text(row[field])) fail(); clean[field] = row[field]; }
        if (row.status !== undefined) { if (!['want','reading','finished'].includes(row.status)) fail(); clean.status = row.status; }
        if (row.item_id !== undefined) clean.item_id = safeId(row.item_id);
        for (const field of ['scroll_top','paragraph_index','paragraph_offset']) if (row[field] !== undefined) {
          if (!Number.isSafeInteger(row[field]) || row[field] < 0 || row[field] > (field === 'scroll_top' ? 10000000 : 1000000)) fail();
          clean[field] = row[field];
        }
        if (row.watch !== undefined) {
          if (!object(row.watch) || !timestamp(row.watch.checked_at) || !Number.isSafeInteger(row.watch.total) || row.watch.total < 0 || !text(row.watch.latest_title)) fail();
          clean.watch = { checked_at: row.watch.checked_at, total: row.watch.total, latest_title: row.watch.latest_title, latest_item_id: row.watch.latest_item_id === null ? null : safeId(row.watch.latest_item_id) };
        }
      } else {
        const identity = section === 'notes' ? 'note_id' : 'event_id';
        if (key !== row[identity] || !/^[a-zA-Z0-9_-]{1,80}$/.test(key)) fail();
        clean[identity] = key; clean.item_id = safeId(row.item_id);
        if (section === 'notes') {
          if (!['bookmark','highlight','note'].includes(row.kind) || !timestamp(row.created_at)) fail();
          clean.kind = row.kind; clean.created_at = row.created_at;
          for (const field of ['text','thought','tags','book_name','chapter_title']) if (row[field] !== undefined) {
            if (!text(row[field], ['text','thought'].includes(field) ? 20000 : 1000)) fail(); clean[field] = row[field];
          }
          clean.text ||= ''; clean.thought ||= '';
          if (clean.kind === 'highlight' && !clean.text.trim() || clean.kind === 'note' && !clean.thought.trim()) fail();
          if (row.paragraph_index !== undefined) {
            if (!Number.isSafeInteger(row.paragraph_index) || row.paragraph_index < 0 || row.paragraph_index > 1000000) fail();
            clean.paragraph_index = row.paragraph_index;
          }
        } else {
          if (!Number.isSafeInteger(row.seconds) || row.seconds < 1 || row.seconds > 60 || row.day !== dayOf(row.updated_at)) fail();
          clean.seconds = row.seconds; clean.day = row.day;
        }
      }
      Object.defineProperty(result[section], key, { value: clean, enumerable: true, writable: true, configurable: true });
    }
  }
  return result;
}

export function statistics(data, p) {
  const start = p.get('start_date') || '0001-01-01', end = p.get('end_date') || '9999-12-31';
  for (const date of [start,end]) if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0,10) !== date) throw new ApiError(400, '日期必须是有效 YYYY-MM-DD');
  if (start > end) throw new ApiError(400, '开始日期不能晚于结束日期');
  const days = new Map(), books = new Map(), chapters = new Set();
  for (const row of Object.values(data.activity || {})) {
    if (row.day < start || row.day > end || p.get('book_id') && row.book_id !== id(p.get('book_id'))) continue;
    days.set(row.day, (days.get(row.day) || 0) + row.seconds);
    books.set(row.book_id, (books.get(row.book_id) || 0) + row.seconds);
    chapters.add(row.book_id + ':' + row.item_id);
  }
  return { source: 'local_activity', timezone: 'Asia/Shanghai', start_date: start, end_date: end,
    seconds: [...days.values()].reduce((a,b)=>a+b,0), reading_days: days.size, books_read: books.size, chapters_visited: chapters.size,
    daily: [...days].sort(([a],[b])=>a.localeCompare(b)).map(([date,seconds])=>({date,seconds})),
    books: [...books].sort((a,b)=>b[1]-a[1]).map(([book_id,seconds])=>({book_id,book_name:data.books[book_id]?.book_name || book_id,seconds})),
    notice: '仅统计本地上报的活跃阅读时间；访问章节不代表读完，不包含官方 App 历史。' };
}
