import { json, fail, cleanMeta, readImage, newId, toCard } from '../../../lib/api.js';

// POST /api/admin/cards  (multipart/form-data)
//   meta: JSON {name, number, set_code, character, rarity, finish}
//   front, thumb: required images; back, backmask: optional (standard back used if missing)
export async function onRequestPost({ request, env }) {
  let form, meta, imgs;
  try {
    form = await request.formData();
    meta = cleanMeta(JSON.parse(form.get('meta') || '{}'));
    imgs = {
      front: await readImage(form.get('front'), 'Front'),
      thumb: await readImage(form.get('thumb'), 'Thumbnail'),
      back: await readImage(form.get('back'), 'Back', false),
      backmask: await readImage(form.get('backmask'), 'Back gloss map', false),
    };
    if (!!imgs.back !== !!imgs.backmask) throw new Error('back and backmask must be sent together');
  } catch (e) {
    return fail(400, e.message);
  }

  const id = newId(meta);
  const keys = {};
  const put = [];
  for (const [k, im] of Object.entries(imgs)) {
    if (!im) continue;
    keys[k] = `cards/${id}/${k}.${im.ext}`;
    put.push(env.IMAGES.put(keys[k], im.buf, { httpMetadata: { contentType: im.type, cacheControl: 'public, max-age=31536000, immutable' } }));
  }
  try {
    await Promise.all(put);
    const row = { id, ...meta, front_key: keys.front, thumb_key: keys.thumb, back_key: keys.back || null, backmask_key: keys.backmask || null, created_at: Date.now() };
    await env.DB.prepare(`INSERT INTO cards (id,name,number,set_code,character,rarity,finish,front_key,thumb_key,back_key,backmask_key,created_at)
      VALUES (?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12)`)
      .bind(row.id, row.name, row.number, row.set_code, row.character, row.rarity, row.finish, row.front_key, row.thumb_key, row.back_key, row.backmask_key, row.created_at)
      .run();
    return json(toCard(env, row), 201);
  } catch (e) {
    await env.IMAGES.delete(Object.values(keys)).catch(() => {});
    return fail(500, 'Could not save the card: ' + e.message);
  }
}
