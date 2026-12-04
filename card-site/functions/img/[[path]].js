// GET /img/<key> streams an image from R2 (used when PUBLIC_IMG_BASE is not set).
export async function onRequestGet({ request, params, env }) {
  const key = (params.path || []).join('/');
  if (!/^cards\/[a-z0-9-]+\/(front|thumb|back|backmask|shine|backshine)\.(jpg|png|webp)$/.test(key)) return new Response('Not found', { status: 404 });
  const obj = await env.IMAGES.get(key, { onlyIf: request.headers });
  if (!obj) return new Response('Not found', { status: 404 });
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set('etag', obj.httpEtag);
  h.set('cache-control', 'public, max-age=31536000, immutable');
  if (!('body' in obj) || !obj.body) return new Response(null, { status: 304, headers: h });
  return new Response(obj.body, { headers: h });
}
