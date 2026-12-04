import { json, fail, cleanMeta, toCard, objectKeys } from '../../../../lib/api.js';

// PATCH /api/admin/cards/:id  JSON with any of name, number, set_code, character, rarity, finish
export async function onRequestPatch({ request, params, env }) {
  let meta;
  try { meta = cleanMeta(await request.json(), true); } catch (e) { return fail(400, e.message); }
  const cols = Object.keys(meta);
  if (!cols.length) return fail(400, 'Nothing to change');
  const set = cols.map((c, i) => `${c} = ?${i + 2}`).join(', ');
  const res = await env.DB.prepare(`UPDATE cards SET ${set} WHERE id = ?1`).bind(params.id, ...cols.map(c => meta[c])).run();
  if (!res.meta.changes) return fail(404, 'Card not found');
  const r = await env.DB.prepare('SELECT * FROM cards WHERE id = ?1').bind(params.id).first();
  return json(toCard(env, r));
}

// DELETE /api/admin/cards/:id  removes the row and its images
export async function onRequestDelete({ params, env }) {
  const r = await env.DB.prepare('SELECT * FROM cards WHERE id = ?1').bind(params.id).first();
  if (!r) return fail(404, 'Card not found');
  await env.DB.prepare('DELETE FROM cards WHERE id = ?1').bind(params.id).run();
  await env.IMAGES.delete(objectKeys(r));
  return json({ deleted: params.id });
}
