// Shared helpers for the Pages Functions API.
export const FINISHES = ['matte', 'gloss'];   // gloss = "Reflection" in the UI
const MAX_IMG = 4 * 1024 * 1024;        // per uploaded image
const TEXT_LIMITS = { name: 120, number: 40, set_code: 40, character: 80, rarity: 20 };

export const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
export const fail = (status, message) => json({ error: message }, status);

// Admin check: "Authorization: Bearer <ADMIN_TOKEN>". Fails closed when no token is configured.
export async function isAdmin(request, env) {
  const want = env.ADMIN_TOKEN;
  if (!want || want.length < 12) return false;
  const got = (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest('SHA-256', enc.encode(got)), crypto.subtle.digest('SHA-256', enc.encode(want))]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0; for (let i = 0; i < x.length; i++) diff |= x[i] ^ y[i];
  return diff === 0;
}

export function cleanMeta(input, partial = false) {
  const out = {};
  for (const [k, max] of Object.entries(TEXT_LIMITS)) {
    if (input[k] === undefined) { if (!partial) out[k] = ''; continue; }
    out[k] = String(input[k]).replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
  }
  if (input.finish !== undefined || !partial) {
    const f = input.finish ?? 'gloss';
    if (!FINISHES.includes(f)) throw new Error('finish must be one of ' + FINISHES.join(', '));
    out.finish = f;
  }
  if (!partial && !out.name) throw new Error('name is required');
  if (partial && out.name === '') throw new Error('name cannot be empty');
  return out;
}

// Accept only real JPEG/PNG/WebP bytes under the size limit.
export async function readImage(file, label, required = true) {
  if (!file || typeof file === 'string') { if (required) throw new Error(`${label} image is missing`); return null; }
  if (file.size > MAX_IMG) throw new Error(`${label} image is larger than 4 MB`);
  const buf = await file.arrayBuffer();
  const b = new Uint8Array(buf.slice(0, 12));
  let type = null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) type = 'image/jpeg';
  else if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) type = 'image/png';
  else if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) type = 'image/webp';
  if (!type) throw new Error(`${label} must be a JPEG, PNG or WebP image`);
  return { buf, type, ext: type.split('/')[1].replace('jpeg', 'jpg') };
}

export function imgUrl(env, key) {
  if (!key) return null;
  const base = (env.PUBLIC_IMG_BASE || '').replace(/\/$/, '');
  return (base || '/img') + '/' + key;
}

export function toCard(env, r) {
  return {
    id: r.id, name: r.name, number: r.number, set_code: r.set_code, character: r.character,
    rarity: r.rarity, finish: r.finish, created_at: r.created_at,
    thumb: imgUrl(env, r.thumb_key), front: imgUrl(env, r.front_key),
    back: imgUrl(env, r.back_key), backMask: imgUrl(env, r.backmask_key),
    shine: imgUrl(env, r.shine_key), backShine: imgUrl(env, r.back_shine_key),
  };
}

export function newId(meta) {
  const slug = (meta.number || meta.name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'card';
  const rand = [...crypto.getRandomValues(new Uint8Array(4))].map(x => x.toString(16).padStart(2, '0')).join('');
  return `${slug}-${rand}`;
}

export const objectKeys = r => [r.front_key, r.thumb_key, r.back_key, r.backmask_key, r.shine_key, r.back_shine_key].filter(Boolean);
