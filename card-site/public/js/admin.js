import { loadPhoto, detectCorners, findCard, skewOf, orientLike, warp, shineMap, backMaskFrom, toBlob, scaled, TW, TH, THW, THH, AW, AH } from './process.js';
const $ = id => document.getElementById(id);
const FIN = { gloss: 'Reflection', matte: 'Matte' };
const finishSelect = (v, auto) => {
  const s = document.createElement('select');
  if (auto) s.add(new Option('Shine from photos', 'auto'));
  for (const k in FIN) s.add(new Option(FIN[k], k));
  s.value = v; return s;
};
const yieldUI = () => new Promise(r => setTimeout(r, 0));
const MAX_SHOTS = 3;
const SHINY = 0.25;          // shine strength above this counts as a glossy card (for the finish filter)

// ---------- auth ----------
let token = '';
try { token = localStorage.getItem('adminToken') || ''; } catch {}
async function api(path, opts = {}) {
  const r = await fetch(path, { ...opts, headers: { ...(opts.headers || {}), authorization: 'Bearer ' + token } });
  let d = null; try { d = await r.json(); } catch {}
  if (r.status === 401) { signOut('Your session ended. Sign in again.'); throw new Error('Not signed in'); }
  if (!r.ok) throw new Error(d?.error || r.statusText);
  return d;
}
async function signIn(t) {
  const r = await fetch('/api/admin/check', { headers: { authorization: 'Bearer ' + t } });
  if (!r.ok) throw new Error(r.status === 401 ? 'That token is not right.' : 'Server error ' + r.status);
  token = t; try { localStorage.setItem('adminToken', t); } catch {}
  $('login').hidden = true; $('app').hidden = false; $('signOut').hidden = false;
  mLoad(true);
}
function signOut(msg = '') {
  token = ''; try { localStorage.removeItem('adminToken'); } catch {}
  $('login').hidden = false; $('app').hidden = true; $('signOut').hidden = true; $('loginErr').textContent = msg;
}
$('loginForm').onsubmit = async e => {
  e.preventDefault(); $('loginErr').textContent = '';
  try { await signIn($('token').value.trim()); } catch (err) { $('loginErr').textContent = err.message; }
};
$('signOut').onclick = () => signOut();
if (token) signIn(token).catch(() => signOut());

// ---------- file names ----------
// "BP01-012 Ultraman Geed back 2.jpg" -> { key: "BP01-012 Ultraman Geed", side: "back" }
function parseName(n) {
  let base = n.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/^\d+$/.test(base)) base = base.replace(/(?:[\s-]+\(?\d{1,2}\)?|\s*\(\d{1,2}\))$/, '').trim() || base;   // trailing photo index
  let side = 'front';
  if (/(^|[\s-])(back|rear)([\s-]|$)/i.test(base)) side = 'back';
  base = base.replace(/(^|[\s-])(back|rear|front)(?=[\s-]|$)/ig, ' ').replace(/\s+/g, ' ').replace(/^[\s-]+|[\s-]+$/g, '').trim();
  return { key: base.toLowerCase(), label: base, side };
}
// "BP01-012 Ultraman Geed" -> number BP01-012, name Ultraman Geed
function metaFromName(base) {
  const m = base.match(/^([A-Za-z]{1,6}\d{0,3}-\d{1,4}[A-Za-z]?)(?:\s*[-–— ]\s*(.+))?$/);
  if (m) return { number: m[1].toUpperCase(), name: (m[2] || '').trim() };
  if (/^(img|dsc|pxl|photo|image|whatsapp)[\s-]?\d/i.test(base) || /^\d+$/.test(base)) return { number: '', name: '' };
  return { number: '', name: base };
}

// ---------- the queue of cards ----------
// card = { id, meta, finishMode, sides:{front:[shot], back:[shot]}, pick:{front,back}, info:{front,back}, blobs, shineUrl, state }
// shot = { file, corners, found, skew, url, small }
const queue = []; let nextId = 1, working = false, uploading = false;
const qEl = $('queue');

function newCard(label) {
  const g = metaFromName(label || '');
  return {
    id: nextId++, state: 'waiting', error: '', finishMode: 'auto',
    meta: { name: g.name, number: g.number, rarity: $('dRarity').value.trim(), set_code: $('dSet').value.trim(), finish: $('dFinish').value },
    sides: { front: [], back: [] }, pick: { front: null, back: null }, info: { front: null, back: null }, blobs: {}, shineUrl: {},
  };
}
const shot = file => ({ file, corners: null, found: false, skew: 0, url: null, small: null });

function addFiles(files) {
  const imgs = [...files].filter(f => f.type.startsWith('image/')).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (!imgs.length) return setQ('No image files in that drop.');
  const mode = $('mode').value, made = [], notes = [];
  if (mode === 'name') {
    const by = new Map();
    for (const f of imgs) {
      const p = parseName(f.name);
      if (!by.has(p.key)) { const c = newCard(p.label); by.set(p.key, c); made.push(c); }
      by.get(p.key).sides[p.side].push(shot(f));
    }
  } else if (mode === 'all') {
    const c = newCard(parseName(imgs[0].name).label); made.push(c);
    for (const f of imgs) c.sides[parseName(f.name).side].push(shot(f));
  } else {
    const n = mode === 'three' ? 3 : 1;
    for (let i = 0; i < imgs.length; i += n) {
      const c = newCard(parseName(imgs[i].name).label); made.push(c);
      for (const f of imgs.slice(i, i + n)) c.sides.front.push(shot(f));
    }
    if (n === 3 && imgs.length % 3) notes.push(`${imgs.length} photos is not a multiple of 3; the last card has ${imgs.length % 3}.`);
  }
  for (const c of made) {
    for (const side of ['front', 'back']) if (c.sides[side].length > MAX_SHOTS) {
      notes.push(`“${c.meta.name || c.meta.number || 'A card'}” had ${c.sides[side].length} ${side} photos; only the first ${MAX_SHOTS} are used.`);
      c.sides[side].length = MAX_SHOTS;
    }
    if (!c.sides.front.length) { c.state = 'error'; c.error = 'No front photo. Add one below.'; }
    queue.push(c); render(c);
  }
  if (notes.length) setTimeout(() => setQ(notes.join(' ')), 0);
  process();
}

// Find the card in each new photo, pick the straightest as the main picture, build the shine map.
async function prepareShot(s) {
  const photo = await loadPhoto(s.file);
  if (!s.corners) {
    const r = findCard(photo);
    s.found = r.sure; s.knownBack = !!r.knownBack;
    s.corners = r.corners || [[photo.width * .15, photo.height * .15], [photo.width * .85, photo.height * .15], [photo.width * .85, photo.height * .85], [photo.width * .15, photo.height * .85]];
  }
  s.skew = skewOf(s.corners);
  s.small = warp(photo, s.corners, AW, AH);
  if (s.url) URL.revokeObjectURL(s.url);
  s.url = URL.createObjectURL(await toBlob(scaled(s.small, 140, 196), 0.8));
  return photo;
}
const mainIndex = (c, side) => {
  const list = c.sides[side];
  if (c.pick[side] != null && c.pick[side] < list.length) return c.pick[side];
  return list.reduce((best, s, i) => s.skew < list[best].skew ? i : best, 0);
};
async function buildSide(c, side) {
  const list = c.sides[side];
  for (const k of side === 'front' ? ['front', 'thumb', 'shine'] : ['back', 'backmask', 'backshine']) delete c.blobs[k];
  if (c.shineUrl[side]) { URL.revokeObjectURL(c.shineUrl[side]); c.shineUrl[side] = null; }
  c.info[side] = null;
  if (!list.length) return;
  for (const s of list) if (!s.small) { await prepareShot(s); await yieldUI(); }
  // photos of the standard back: keep the clean built-in back (no room shadow, no glare)
  if (side === 'back' && list.every(s => s.knownBack)) { c.info.back = { standard: true }; return; }
  const mi = mainIndex(c, side), main = list[mi];
  for (const s of list) if (s !== main) {          // turn the angled photos the same way up as the main one
    const ph = await loadPhoto(s.file), cr = orientLike(main.small, ph, s.corners);
    if (cr !== s.corners) { s.corners = cr; s.small = warp(ph, cr, AW, AH); }
  }
  const full = warp(await loadPhoto(main.file), main.corners, TW, TH);
  if (side === 'front') { c.blobs.front = await toBlob(full, 0.88); c.blobs.thumb = await toBlob(scaled(full, THW, THH), 0.8); }
  else { c.blobs.back = await toBlob(full, 0.88); c.blobs.backmask = await toBlob(backMaskFrom(full), 0.85); }
  await yieldUI();
  if (list.length >= 2) {
    const sh = shineMap(main.small, list.filter((_, i) => i !== mi).map(s => s.small));
    if (sh) {
      c.blobs[side === 'front' ? 'shine' : 'backshine'] = await toBlob(sh.canvas, 0.9);
      c.shineUrl[side] = URL.createObjectURL(await toBlob(scaled(sh.canvas, 140, 196), 0.8));
      c.info[side] = { strength: sh.strength, coverage: sh.coverage };
    }
  }
}
async function buildCard(c) {
  c.state = 'processing'; c.error = ''; render(c); await yieldUI();
  try {
    if (!c.sides.front.length) throw new Error('No front photo. Add one below.');
    await buildSide(c, 'front'); await buildSide(c, 'back');
    c.state = [...c.sides.front, ...c.sides.back].every(s => s.found) ? 'ready' : 'check';
  } catch (e) { c.state = 'error'; c.error = e.message; }
  // the analysis copies are only needed while building
  for (const s of [...c.sides.front, ...c.sides.back]) s.small = null;
  render(c); updateButtons();
}
async function process() {
  if (working) return; working = true;
  try {
    for (let c; (c = queue.find(q => q.state === 'waiting'));) await buildCard(c);
  } finally { working = false; updateButtons(); }
}
const rebuild = c => { c.state = 'waiting'; render(c); updateButtons(); process(); };

// ---------- card tiles ----------
const CHIP = { waiting: ['Waiting', ''], processing: ['Processing…', ''], ready: ['Ready', 'ok'], check: ['Check corners', 'check'], uploading: ['Uploading…', ''], done: ['Uploaded', 'ok'], error: ['Needs a photo', 'error'] };
function shineText(c, side) {
  const n = c.sides[side].length, inf = c.info[side];
  if (!n) return side === 'back' ? 'Standard back' : '';
  if (inf?.standard) return 'Standard back found: uses the clean built-in back';
  if (n < 2) return 'One photo: uses the finish you pick';
  if (!inf) return '';
  if (inf.strength < 0.08) return 'No glare seen: matte';
  return `Shine ${Math.round(inf.strength * 100)}% · glare seen on ${Math.round(inf.coverage * 100)}% of the card`;
}
function render(c) {
  let el = qEl.querySelector(`[data-id="${c.id}"]`);
  if (!el) {
    el = document.createElement('div'); el.className = 'qi'; el.dataset.id = c.id;
    el.innerHTML = `<div class="qhead"><span class="chip"></span><span class="small er err"></span></div>
      <input type="text" class="m-name" placeholder="Card name (required)" aria-label="Card name">
      <div class="two"><input type="text" class="m-number" placeholder="Number" aria-label="Card number"><input type="text" class="m-rarity" placeholder="Rarity" aria-label="Rarity"></div>
      <div class="two"><input type="text" class="m-set" placeholder="Set" aria-label="Set"><span class="fin"></span></div>
      <div class="strip" data-side="front"><div class="lab">Front <span class="note"></span></div><div class="shots"></div></div>
      <div class="strip" data-side="back"><div class="lab">Back <span class="note"></span></div><div class="shots"></div></div>
      <div class="btns"><button class="rm">Remove card</button><a class="btn view" target="_blank" hidden>View</a></div>`;
    const fs = finishSelect(c.finishMode, true); fs.setAttribute('aria-label', 'Finish'); fs.className = 'm-finish'; el.querySelector('.fin').replaceWith(fs);
    fs.onchange = () => { c.finishMode = fs.value; if (fs.value !== 'auto') c.meta.finish = fs.value; };
    const bind = (cls, key) => { const i = el.querySelector(cls); i.value = c.meta[key]; i.oninput = () => { c.meta[key] = i.value; updateButtons(); }; };
    bind('.m-name', 'name'); bind('.m-number', 'number'); bind('.m-rarity', 'rarity'); bind('.m-set', 'set_code');
    el.querySelector('.rm').onclick = () => {
      queue.splice(queue.indexOf(c), 1); freeCard(c); el.remove(); updateButtons();
    };
    qEl.append(el);
  }
  el.className = 'qi ' + c.state;
  const [txt, cls] = CHIP[c.state]; const chip = el.querySelector('.chip'); chip.textContent = txt; chip.className = 'chip ' + cls;
  el.querySelector('.er').textContent = c.error;
  const busy = ['waiting', 'processing', 'uploading', 'done'].includes(c.state);
  for (const side of ['front', 'back']) renderStrip(c, el.querySelector(`.strip[data-side="${side}"]`), side, busy);
  el.querySelectorAll('.qhead~input,.two input,.two select').forEach(i => i.disabled = c.state === 'uploading' || c.state === 'done');
  el.querySelector('.rm').hidden = c.state === 'done' || c.state === 'uploading';
  const view = el.querySelector('.view'); view.hidden = c.state !== 'done'; if (c.cardId) view.href = '/card.html?id=' + encodeURIComponent(c.cardId);
}
function renderStrip(c, strip, side, busy) {
  const list = c.sides[side], box = strip.querySelector('.shots'), mi = list.length ? mainIndex(c, side) : -1;
  strip.querySelector('.note').textContent = shineText(c, side);
  box.replaceChildren();
  list.forEach((s, i) => {
    const d = document.createElement('div'); d.className = 'shot' + (s.corners && !s.found ? ' bad' : '');
    d.innerHTML = `<div class="im"><img alt=""><span class="badge"></span><button class="x" aria-label="Remove photo" title="Remove photo">×</button></div>
      <div class="acts"><button class="corners" title="Adjust corners">Corners</button><button class="main" title="Use as the main picture">Main</button></div>`;
    const img = d.querySelector('img'); if (s.url) img.src = s.url; img.alt = `${side} photo ${i + 1}`; img.title = s.file.name;
    const badge = d.querySelector('.badge'); badge.textContent = i === mi ? 'Main' : 'Angle'; badge.classList.toggle('main', i === mi);
    const bx = d.querySelector('button.x'), bc = d.querySelector('button.corners'), bm = d.querySelector('button.main');
    bx.disabled = bc.disabled = bm.disabled = busy || !s.corners;
    bm.hidden = i === mi; bx.hidden = side === 'front' && list.length === 1;
    bx.onclick = () => {
      list.splice(i, 1); if (s.url) URL.revokeObjectURL(s.url);
      if (c.pick[side] === i) c.pick[side] = null; else if (c.pick[side] > i) c.pick[side]--;
      rebuild(c);
    };
    bm.onclick = () => { c.pick[side] = i; rebuild(c); };
    bc.onclick = () => openEditor(c, side, i);
    box.append(d);
  });
  if (c.shineUrl[side]) {
    const d = document.createElement('div'); d.className = 'shot shine';
    d.innerHTML = `<div class="im"><img alt="${side} shine map"><span class="badge">Shine</span></div>`;
    d.querySelector('img').src = c.shineUrl[side]; d.title = 'Shine map: white = shiny, black = matte';
    box.append(d);
  }
  if (list.length < MAX_SHOTS && c.state !== 'done' && c.state !== 'uploading') {
    const add = document.createElement('label'); add.className = 'add';
    add.innerHTML = `<input type="file" accept="image/*" multiple class="sr"><span>+ ${side === 'back' && !list.length ? 'Back photo' : 'Photo'}</span>`;
    add.querySelector('input').onchange = e => {
      const fs = [...e.target.files].filter(f => f.type.startsWith('image/')).slice(0, MAX_SHOTS - list.length);
      if (!fs.length) return;
      list.push(...fs.map(shot)); rebuild(c);
    };
    box.append(add);
  }
}
function freeCard(c) {
  for (const s of [...c.sides.front, ...c.sides.back]) if (s.url) URL.revokeObjectURL(s.url);
  for (const u of Object.values(c.shineUrl)) if (u) URL.revokeObjectURL(u);
}

function uploadable() { return queue.filter(c => (c.state === 'ready' || c.state === 'check') && c.meta.name.trim()); }
function updateButtons() {
  const up = uploadable(), pending = queue.filter(c => ['ready', 'check'].includes(c.state));
  const noName = pending.filter(c => !c.meta.name.trim()).length;
  const checking = pending.filter(c => c.state === 'check').length;
  const busy = queue.filter(c => ['waiting', 'processing'].includes(c.state)).length;
  $('uploadAll').disabled = !up.length || uploading || busy > 0;
  $('uploadAll').textContent = up.length ? `Upload ${up.length} card${up.length === 1 ? '' : 's'}` : 'Upload cards';
  $('clearDone').hidden = !queue.some(c => c.state === 'done');
  if (!uploading) setQ([
    busy && `Processing ${busy} card${busy === 1 ? '' : 's'}…`,
    noName && `${noName} need a name`,
    checking && `${checking} to check (photos with a yellow outline: corners not found for sure)`,
  ].filter(Boolean).join(' · '));
}
const setQ = t => $('qStatus').textContent = t;

function finishFor(c) {
  if (c.finishMode !== 'auto') return c.finishMode;
  if (c.info.front) return c.info.front.strength > SHINY ? 'gloss' : 'matte';
  return c.meta.finish;
}
$('uploadAll').onclick = async () => {
  const list = uploadable(); if (!list.length) return;
  uploading = true; updateButtons(); let ok = 0, bad = 0;
  for (const c of list) {
    const was = c.state;
    c.state = 'uploading'; c.error = ''; render(c); setQ(`Uploading ${ok + bad + 1} of ${list.length}…`);
    const fd = new FormData(), auto = c.finishMode === 'auto';
    fd.append('meta', JSON.stringify({ ...c.meta, finish: finishFor(c) }));
    fd.append('front', c.blobs.front, 'front.jpg'); fd.append('thumb', c.blobs.thumb, 'thumb.jpg');
    if (auto && c.blobs.shine) fd.append('shine', c.blobs.shine, 'shine.jpg');
    if (c.blobs.back) {
      fd.append('back', c.blobs.back, 'back.jpg'); fd.append('backmask', c.blobs.backmask, 'backmask.jpg');
      if (auto && c.blobs.backshine) fd.append('backshine', c.blobs.backshine, 'backshine.jpg');
    }
    try { const r = await api('/api/admin/cards', { method: 'POST', body: fd }); c.state = 'done'; c.cardId = r.id; c.blobs = {}; ok++; }
    catch (e) { c.state = was; c.error = e.message; bad++; if (!token) break; }
    render(c);
  }
  uploading = false; updateButtons();
  setQ(`Uploaded ${ok} card${ok === 1 ? '' : 's'}${bad ? ` · ${bad} failed (see the red message on each)` : ''}.`);
  if (ok) mLoad(true);
};
$('clearDone').onclick = () => {
  for (const c of queue.filter(c => c.state === 'done')) { freeCard(c); qEl.querySelector(`[data-id="${c.id}"]`)?.remove(); queue.splice(queue.indexOf(c), 1); }
  updateButtons();
};

const drop = $('drop');
$('files').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); addFiles(e.dataTransfer.files); });

// ---------- corner editor (one photo) ----------
const dlg = $('editor'), edC = $('edCanvas'), edP = $('edPreview');
let ed = null;   // { c, side, i, photo, corners, scale, drag }
async function openEditor(c, side, i) {
  setQ('Opening photo…');
  const s = c.sides[side][i];
  ed = { c, side, i, photo: await loadPhoto(s.file), corners: s.corners.map(p => [...p]), scale: 1, drag: -1 };
  $('edTitle').textContent = `Adjust corners: ${side} photo ${i + 1}`;
  ed.scale = Math.min(1, 640 / ed.photo.width);
  edC.width = Math.round(ed.photo.width * ed.scale); edC.height = Math.round(ed.photo.height * ed.scale);
  draw(); preview(); updateButtons(); dlg.showModal();
}
function draw() {
  const g = edC.getContext('2d'), s = ed.scale;
  g.drawImage(ed.photo, 0, 0, edC.width, edC.height);
  const p = ed.corners.map(c => [c[0] * s, c[1] * s]);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.rect(0, 0, edC.width, edC.height);
  g.moveTo(p[0][0], p[0][1]); for (let i = 3; i >= 0; i--) g.lineTo(p[i][0], p[i][1]); g.closePath(); g.fill('evenodd');
  g.strokeStyle = '#6b7cff'; g.lineWidth = 2; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.stroke();
  p.forEach(q => { g.fillStyle = '#fff'; g.beginPath(); g.arc(q[0], q[1], 7, 0, 7); g.fill(); g.fillStyle = '#6b7cff'; g.beginPath(); g.arc(q[0], q[1], 4, 0, 7); g.fill(); });
}
const preview = () => edP.getContext('2d').drawImage(warp(ed.photo, ed.corners, 270, 377), 0, 0);
const pos = e => { const r = edC.getBoundingClientRect(); return [(e.clientX - r.left) * edC.width / r.width / ed.scale, (e.clientY - r.top) * edC.height / r.height / ed.scale]; };
edC.addEventListener('pointerdown', e => {
  const [x, y] = pos(e); let bd = 1e9; ed.drag = -1;
  ed.corners.forEach((c, i) => { const d = Math.hypot(c[0] - x, c[1] - y); if (d < bd) { bd = d; ed.drag = i; } });
  if (bd * ed.scale > 40) { ed.drag = -1; return; } edC.setPointerCapture(e.pointerId);
});
edC.addEventListener('pointermove', e => {
  if (!ed || ed.drag < 0) return; const [x, y] = pos(e);
  ed.corners[ed.drag] = [Math.max(0, Math.min(ed.photo.width, x)), Math.max(0, Math.min(ed.photo.height, y))]; draw();
});
edC.addEventListener('pointerup', () => { if (ed && ed.drag >= 0) { ed.drag = -1; preview(); } });
$('edDetect').onclick = () => {
  const r = findCard(ed.photo), c = r.corners || detectCorners(ed.photo, true);
  if (c) { ed.corners = c; draw(); preview(); } else alert('Still could not find the card edges. Drag the corners by hand.');
};
$('edCancel').onclick = () => { dlg.close(); ed = null; };
$('edSave').onclick = () => {
  const { c, side, i, corners } = ed;
  const s = c.sides[side][i]; s.corners = corners; s.found = true; s.small = null;
  dlg.close(); ed = null; rebuild(c);
};

// ---------- manage existing cards ----------
let mNext = 0, mSeq = 0;
async function mLoad(reset) {
  if (reset) { mNext = 0; mSeq++; $('mlist').replaceChildren(); }
  if (mNext === null) return;
  const my = mSeq, p = new URLSearchParams({ q: $('mq').value.trim(), offset: mNext, limit: 30 });
  try {
    const r = await fetch('/api/cards?' + p); const d = await r.json(); if (my !== mSeq) return;
    if (!r.ok) throw new Error(d.error);
    for (const c of d.cards) $('mlist').append(mRow(c));
    mNext = d.next; $('mMore').hidden = mNext === null;
    $('mStatus').textContent = d.total ? `${d.total.toLocaleString()} card${d.total === 1 ? '' : 's'}` : 'No cards yet.';
  } catch (e) { $('mStatus').textContent = 'Could not load cards: ' + e.message; }
}
function mRow(c) {
  const row = document.createElement('div'); row.className = 'mrow';
  const img = new Image(); img.src = c.thumb; img.alt = ''; img.loading = 'lazy';
  const inp = (v, label) => { const i = document.createElement('input'); i.type = 'text'; i.value = v; i.setAttribute('aria-label', label); return i; };
  const name = inp(c.name, 'Name'), num = inp(c.number, 'Number'), rar = inp(c.rarity, 'Rarity');
  // cards with a shine map get their reflections from it; the finish only sorts them into the filter
  const fin = finishSelect(c.finish); fin.setAttribute('aria-label', c.shine ? 'Finish (filter only: shine comes from photos)' : 'Finish');
  if (c.shine) fin.title = 'This card’s shine comes from its photos. The finish here only decides which filter it shows under.';
  const btns = document.createElement('div'); btns.className = 'btns';
  const save = document.createElement('button'); save.textContent = 'Save';
  const del = document.createElement('button'); del.textContent = 'Delete'; del.className = 'danger';
  const view = document.createElement('a'); view.className = 'btn'; view.textContent = 'View'; view.href = '/card.html?id=' + encodeURIComponent(c.id); view.target = '_blank'; view.style.cssText = 'padding:5px 11px;font-size:12px';
  save.onclick = async () => {
    save.disabled = true;
    try { await api('/api/admin/cards/' + encodeURIComponent(c.id), { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: name.value, number: num.value, rarity: rar.value, finish: fin.value }) }); save.textContent = 'Saved'; setTimeout(() => save.textContent = 'Save', 1500); }
    catch (e) { alert('Could not save: ' + e.message); } finally { save.disabled = false; }
  };
  del.onclick = async () => {
    if (!confirm(`Delete “${c.name}”? This removes its images too.`)) return;
    del.disabled = true;
    try { await api('/api/admin/cards/' + encodeURIComponent(c.id), { method: 'DELETE' }); row.remove(); }
    catch (e) { alert('Could not delete: ' + e.message); del.disabled = false; }
  };
  btns.append(view, save, del); row.append(img, name, num, rar, fin, btns); return row;
}
let mt; $('mq').oninput = () => { clearTimeout(mt); mt = setTimeout(() => mLoad(true), 250); };
$('mMore').onclick = () => mLoad(false);
