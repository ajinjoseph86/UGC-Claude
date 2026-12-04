import { json, fail, toCard } from '../../../lib/api.js';

export async function onRequestGet({ params, env }) {
  const r = await env.DB.prepare('SELECT * FROM cards WHERE id = ?1').bind(params.id).first();
  return r ? json(toCard(env, r)) : fail(404, 'Card not found');
}
