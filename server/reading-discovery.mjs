import { ApiError, integer } from './core.mjs';

// Explainable candidate discovery using public metadata, never private note text.
export async function discoverBooks(books, p, client) {
  const limit = integer(p.get('limit'), 10, 1, 20);
  const seed = p.get('book_id') ? books.find(book => book.book_id === p.get('book_id')) : null;
  if (p.get('book_id') && !seed) throw new ApiError(404, '相似推荐的书籍不在本地书架');
  const explicit = (p.get('query') || '').trim();
  if (explicit.length > 100) throw new ApiError(400, '推荐关键词最多100字');
  const terms = new Map();
  if (explicit) terms.set(explicit, 1);
  else for (const book of seed ? [seed] : books) for (const tag of (book.tags || '').split(/[,，、;；\n]/).map(s=>s.trim()).filter(s=>s && s.length <= 100)) terms.set(tag,(terms.get(tag) || 0)+1);
  let author;
  if (!terms.size && seed) {
    author = (await client.detail(seed.book_id)).author;
    if (typeof author === 'string' && author.trim() && author.length <= 100) terms.set(author.trim(),1);
  }
  const queries = [...terms].sort((a,b)=>b[1]-a[1]).slice(0,3).map(([term])=>term);
  if (!queries.length) throw new ApiError(400, '请提供推荐关键词，或先给书架里的书添加题材标签');
  const known = new Set(books.map(book=>book.book_id)), candidates = new Map(), sources = new Set(), warnings = [];
  for (const query of queries) {
    let result;
    try { result = await client.search(query,3,0); }
    catch (error) { if (!(error instanceof ApiError)) throw error; warnings.push({query,message:error.message}); continue; }
    sources.add(result.source || 'unknown');
    if (result.warning) warnings.push({query,message:result.warning});
    for (const book of result.results || []) {
      if (typeof book.book_id !== 'string' || !/^\d{1,24}$/.test(book.book_id || '') || known.has(book.book_id)) continue;
      const metadata = [book.book_name,book.author,book.abstract].join(' ').toLowerCase();
      if (author ? book.author !== author : !metadata.includes(query.toLowerCase())) continue;
      const candidate = candidates.get(book.book_id) || {...book,reasons:[]};
      const reason = author ? '同作者：'+author : '公开元数据匹配：'+query;
      if (!candidate.reasons.includes(reason)) candidate.reasons.push(reason);
      candidates.set(book.book_id,candidate);
    }
  }
  return { source: 'metadata_discovery', upstream_sources: [...sources], queries, warnings,
    results: [...candidates.values()].sort((a,b)=>b.reasons.length-a.reasons.length || a.book_id.localeCompare(b.book_id)).slice(0,limit),
    notice: '基于标签、关键词或同作者的候选书单；排除本地书架已有书，仅检查每个关键词首屏，不代表官方个性化推荐或全站排序。' };
}
