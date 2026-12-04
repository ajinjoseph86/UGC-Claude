// Uploads the two starter cards through the admin API.
// Usage: SITE=http://localhost:8788 ADMIN_TOKEN=... node scripts/seed.mjs
import { readFile } from 'node:fs/promises';
const SITE = (process.env.SITE || 'http://localhost:8788').replace(/\/$/, '');
const TOKEN = process.env.ADMIN_TOKEN;
if (!TOKEN) { console.error('Set ADMIN_TOKEN'); process.exit(1); }
const dir = new URL('./seed/', import.meta.url);
const cards = [
  { file: 'geed', meta: { name: 'Ultraman Geed — Galaxy Rising', character: 'Ultraman Geed', rarity: 'RRR', finish: 'gloss' } },
  { file: 'zero', meta: { name: 'Ultraman Zero — Wide Zero Shot', character: 'Ultraman Zero', rarity: 'C', finish: 'gloss' } },
];
for (const c of cards) {
  const fd = new FormData();
  fd.append('meta', JSON.stringify(c.meta));
  fd.append('front', new Blob([await readFile(new URL(c.file + '_front.jpg', dir))], { type: 'image/jpeg' }), 'front.jpg');
  fd.append('thumb', new Blob([await readFile(new URL(c.file + '_thumb.jpg', dir))], { type: 'image/jpeg' }), 'thumb.jpg');
  const r = await fetch(SITE + '/api/admin/cards', { method: 'POST', headers: { authorization: 'Bearer ' + TOKEN }, body: fd });
  const d = await r.json();
  if (!r.ok) { console.error('Failed:', c.meta.name, d.error); process.exit(1); }
  console.log('Added', d.id, '-', d.name);
}
