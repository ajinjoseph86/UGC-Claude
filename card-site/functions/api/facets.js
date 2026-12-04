import { json } from '../../lib/api.js';

// Filter options for the gallery: rarities and finishes with counts.
export async function onRequestGet({ env }) {
  const [r, f] = await env.DB.batch([
    env.DB.prepare(`SELECT rarity AS v, COUNT(*) AS n FROM cards WHERE rarity <> '' GROUP BY rarity ORDER BY rarity`),
    env.DB.prepare(`SELECT finish AS v, COUNT(*) AS n FROM cards GROUP BY finish`),
  ]);
  return json({ rarities: r.results, finishes: f.results }, 200, { 'cache-control': 'public, max-age=30' });
}
