const $ = id => document.getElementById(id);
const grid = $('grid'), empty = $('empty'), count = $('count');
const f = { q: $('q'), rarity: $('rarity'), finish: $('finish'), sort: $('sort') };
const FIN = { holo: 'Holo foil', light: 'Light foil', gloss: 'Gloss', matte: 'Matte' };
let next = 0, loading = false, seq = 0;

// restore filters from the URL so a filtered view can be shared
const params = new URLSearchParams(location.search);
for (const k in f) if (params.get(k)) f[k].value = params.get(k);

async function loadFacets() {
  try {
    const r = await fetch('/api/facets'); if (!r.ok) return;
    const { rarities } = await r.json();
    for (const { v, n } of rarities) f.rarity.add(new Option(`${v} (${n})`, v));
    if (params.get('rarity')) f.rarity.value = params.get('rarity');
  } catch {}
}

function query(offset) {
  const p = new URLSearchParams();
  for (const k in f) if (f[k].value && !(k === 'sort' && f[k].value === 'new')) p.set(k, f[k].value.trim());
  const shown = p.toString();
  p.set('offset', offset); p.set('limit', 48);
  return { api: '/api/cards?' + p, shown };
}

function tile(c) {
  const a = document.createElement('a'); a.className = 'tile'; a.href = '/card.html?id=' + encodeURIComponent(c.id);
  const img = new Image(240, 335); img.loading = 'lazy'; img.decoding = 'async'; img.src = c.thumb; img.alt = c.name;
  const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = c.name;
  const meta = document.createElement('div'); meta.className = 'meta';
  meta.textContent = [c.number, c.rarity, FIN[c.finish]].filter(Boolean).join(' · ');
  a.append(img, nm, meta); return a;
}

async function load(reset) {
  if (reset) { seq++; next = 0; grid.replaceChildren(); empty.hidden = true; loading = false; }
  if (loading || next === null) return;
  loading = true; const my = seq;
  const { api, shown } = query(next);
  if (reset) history.replaceState(null, '', shown ? '?' + shown : location.pathname);
  try {
    const r = await fetch(api); const d = await r.json();
    if (my !== seq) return;
    if (!r.ok) throw new Error(d.error || r.statusText);
    grid.append(...d.cards.map(tile));
    next = d.next;
    count.textContent = `${d.total.toLocaleString()} card${d.total === 1 ? '' : 's'}`;
    if (!d.total) { empty.hidden = false; empty.textContent = f.q.value || f.rarity.value || f.finish.value ? 'No cards match these filters.' : 'No cards yet. Add some from the Admin page.'; }
  } catch (e) {
    if (my !== seq) return;
    empty.hidden = false; empty.textContent = 'Could not load cards: ' + e.message; next = null;
  } finally {
    if (my === seq) { loading = false; if (next !== null && isNear()) load(false); }
  }
}
const isNear = () => $('sentinel').getBoundingClientRect().top < innerHeight + 800;
new IntersectionObserver(es => { if (es[0].isIntersecting) load(false); }, { rootMargin: '800px' }).observe($('sentinel'));

let t; f.q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => load(true), 250); });
for (const k of ['rarity', 'finish', 'sort']) f[k].addEventListener('change', () => load(true));
loadFacets(); load(true);
