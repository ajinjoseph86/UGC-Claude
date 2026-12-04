import { json, fail, toCard } from '../../../lib/api.js';

// GET /api/cards?q=&rarity=&finish=&sort=new|name|number&offset=0&limit=48
export async function onRequestGet({ request, env }) {
  const u = new URL(request.url);
  const q = (u.searchParams.get('q') || '').trim().slice(0, 80);
  const rarity = u.searchParams.get('rarity') || '';
  const finish = u.searchParams.get('finish') || '';
  const sort = u.searchParams.get('sort') || 'new';
  const offset = Math.max(0, Math.min(1e6, parseInt(u.searchParams.get('offset') || '0', 10) || 0));
  const limit = Math.max(1, Math.min(100, parseInt(u.searchParams.get('limit') || '48', 10) || 48));

  const where = [], args = [];
  if (q) {
    const like = '%' + q.replace(/[\\%_]/g, m => '\\' + m) + '%';
    where.push(`(name LIKE ?1 ESCAPE '\\' OR number LIKE ?1 ESCAPE '\\' OR character LIKE ?1 ESCAPE '\\' OR set_code LIKE ?1 ESCAPE '\\')`);
    args.push(like);
  }
  if (rarity) { args.push(rarity); where.push(`rarity = ?${args.length}`); }
  if (finish) { args.push(finish); where.push(`finish = ?${args.length}`); }
  const w = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const order = { new: 'created_at DESC, id', name: 'name COLLATE NOCASE, id', number: 'number COLLATE NOCASE, id' }[sort];
  if (!order) return fail(400, 'sort must be new, name or number');

  try {
    const [rows, count] = await env.DB.batch([
      env.DB.prepare(`SELECT * FROM cards ${w} ORDER BY ${order} LIMIT ${limit} OFFSET ${offset}`).bind(...args),
      env.DB.prepare(`SELECT COUNT(*) AS n FROM cards ${w}`).bind(...args),
    ]);
    const total = count.results[0].n;
    const next = offset + rows.results.length < total ? offset + rows.results.length : null;
    return json({ total, next, cards: rows.results.map(r => toCard(env, r)) });
  } catch (e) {
    return fail(500, 'Database error: ' + e.message);
  }
}
