import { loadPhoto, detectCorners, findCard, warp, backMaskFrom, toBlob, scaled, TW, TH, THW, THH } from './process.js';
const $ = id => document.getElementById(id);
const FIN = { gloss: 'Gloss', holo: 'Holo foil', light: 'Light foil', matte: 'Matte' };
const finishSelect = v => { const s = document.createElement('select'); for (const k in FIN) s.add(new Option(FIN[k], k)); s.value = v; return s; };
const yieldUI = () => new Promise(r => setTimeout(r, 0));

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

// ---------- batch queue ----------
const queue = []; let nextId = 1, working = false;
const qEl = $('queue');

// "BP01-012 Ultraman Geed.jpg" -> number BP01-012, name Ultraman Geed
function fromFileName(n) {
  const base = n.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ').trim();
  const m = base.match(/^([A-Za-z]{1,6}\d{0,3}-\d{1,4}[A-Za-z]?)\s*[-–— ]\s*(.+)$/);
  if (m) return { number: m[1].toUpperCase(), name: m[2].trim() };
  if (/^(img|dsc|pxl|photo|image|whatsapp)[\s\-]?\d/i.test(base) || /^\d+$/.test(base)) return { number: '', name: '' };
  return { number: '', name: base };
}

function addFiles(files) {
  const imgs = [...files].filter(f => f.type.startsWith('image/')).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  if (!imgs.length) return setQ('No image files in that drop.');
  const pairs = $('mode').value === 'pairs';
  if (pairs && imgs.length % 2) setQ(`Odd number of photos (${imgs.length}) — the last one has no back and will use the standard back.`);
  for (let i = 0; i < imgs.length; i += pairs ? 2 : 1) {
    const front = imgs[i], back = pairs ? imgs[i + 1] || null : null;
    const guess = fromFileName(front.name);
    const it = {
      id: nextId++, frontFile: front, backFile: back, state: 'waiting', error: '',
      meta: { name: guess.name, number: guess.number, rarity: $('dRarity').value.trim(), set_code: $('dSet').value.trim(), finish: $('dFinish').value },
      sides: { front: null, back: null }, blobs: {}, urls: {},
    };
    queue.push(it); render(it);
  }
  process();
}

async function processSide(file) {
  const photo = await loadPhoto(file);
  const r = findCard(photo), found = r.sure;
  const corners = r.corners || [[photo.width * .15, photo.height * .15], [photo.width * .85, photo.height * .15], [photo.width * .85, photo.height * .85], [photo.width * .15, photo.height * .85]];
  return { photo, corners, found };
}
async function makeBlobs(it, side, photo) {
  const c = warp(photo, it.sides[side].corners, TW, TH);
  const small = await toBlob(scaled(c, THW, THH), 0.8);
  if (side === 'front') { it.blobs.front = await toBlob(c, 0.88); it.blobs.thumb = small; }
  else { it.blobs.back = await toBlob(c, 0.88); it.blobs.backmask = await toBlob(backMaskFrom(c), 0.85); }
  if (it.urls[side]) URL.revokeObjectURL(it.urls[side]);
  it.urls[side] = URL.createObjectURL(small);
}

async function process() {
  if (working) return; working = true;
  try {
    for (const it of queue) {
      if (it.state !== 'waiting') continue;
      it.state = 'processing'; render(it); await yieldUI();
      try {
        for (const side of ['front', 'back']) {
          const file = side === 'front' ? it.frontFile : it.backFile; if (!file) continue;
          const { photo, corners, found } = await processSide(file);
          it.sides[side] = { corners, found };
          await makeBlobs(it, side, photo);
          await yieldUI();
        }
        it.state = Object.values(it.sides).every(s => !s || s.found) ? 'ready' : 'check';
      } catch (e) { it.state = 'error'; it.error = e.message; }
      render(it); updateButtons();
    }
  } finally { working = false; updateButtons(); }
}
const CHIP = { waiting: ['Waiting', ''], processing: ['Processing…', ''], ready: ['Card found', 'ok'], check: ['Check corners', 'check'], uploading: ['Uploading…', ''], done: ['Uploaded', 'ok'], error: ['Error', 'error'] };
function render(it) {
  let el = qEl.querySelector(`[data-id="${it.id}"]`);
  if (!el) {
    el = document.createElement('div'); el.className = 'qi'; el.dataset.id = it.id;
    el.innerHTML = `<div class="pics"><img class="pf" alt="Front preview"><img class="pb" alt="Back preview"><div class="side"><span class="chip"></span><span class="small fn"></span><span class="small er err"></span></div></div>
      <input type="text" class="m-name" placeholder="Card name (required)" aria-label="Card name">
      <div class="two"><input type="text" class="m-number" placeholder="Number" aria-label="Card number"><input type="text" class="m-rarity" placeholder="Rarity" aria-label="Rarity"></div>
      <div class="two"><input type="text" class="m-set" placeholder="Set" aria-label="Set"><span class="fin"></span></div>
      <div class="btns"><button class="edit">Adjust corners</button><button class="rm">Remove</button><a class="btn view" target="_blank" hidden>View</a></div>`;
    const fs = finishSelect(it.meta.finish); fs.setAttribute('aria-label', 'Finish'); fs.className = 'm-finish'; el.querySelector('.fin').replaceWith(fs);
    const bind = (cls, key) => { const i = el.querySelector(cls); i.value = it.meta[key]; i.oninput = () => { it.meta[key] = i.value; updateButtons(); }; };
    bind('.m-name', 'name'); bind('.m-number', 'number'); bind('.m-rarity', 'rarity'); bind('.m-set', 'set_code'); bind('.m-finish', 'finish');
    el.querySelector('.edit').onclick = () => openEditor(it);
    el.querySelector('.rm').onclick = () => { queue.splice(queue.indexOf(it), 1); Object.values(it.urls).forEach(URL.revokeObjectURL); el.remove(); updateButtons(); };
    el.querySelector('.fn').textContent = it.frontFile.name + (it.backFile ? ' + ' + it.backFile.name : '');
    qEl.append(el);
  }
  el.className = 'qi ' + it.state;
  const [txt, cls] = CHIP[it.state]; const chip = el.querySelector('.chip'); chip.textContent = txt; chip.className = 'chip ' + cls;
  el.querySelector('.er').textContent = it.error;
  const pf = el.querySelector('.pf'), pb = el.querySelector('.pb');
  if (it.urls.front) pf.src = it.urls.front;
  pb.hidden = !it.backFile; if (it.urls.back) pb.src = it.urls.back;
  const busy = ['waiting', 'processing', 'uploading', 'done'].includes(it.state);
  el.querySelector('.edit').disabled = busy || it.state === 'error';
  el.querySelectorAll('input,select').forEach(i => i.disabled = it.state === 'uploading' || it.state === 'done');
  el.querySelector('.rm').hidden = it.state === 'done' || it.state === 'uploading';
  const view = el.querySelector('.view'); view.hidden = it.state !== 'done'; if (it.cardId) view.href = '/card.html?id=' + encodeURIComponent(it.cardId);
}

function uploadable() { return queue.filter(it => (it.state === 'ready' || it.state === 'check') && it.meta.name.trim()); }
function updateButtons() {
  const up = uploadable(), pending = queue.filter(it => ['ready', 'check'].includes(it.state));
  const noName = pending.filter(it => !it.meta.name.trim()).length;
  const checking = pending.filter(it => it.state === 'check').length;
  $('uploadAll').disabled = !up.length || uploading;
  $('uploadAll').textContent = up.length ? `Upload ${up.length} card${up.length === 1 ? '' : 's'}` : 'Upload cards';
  $('clearDone').hidden = !queue.some(it => it.state === 'done');
  if (!uploading) setQ([
    queue.some(it => ['waiting', 'processing'].includes(it.state)) && `Processing ${queue.filter(it => ['waiting', 'processing'].includes(it.state)).length} photo(s)…`,
    noName && `${noName} need a name`,
    checking && `${checking} to check (corners not found — the upload will use what's shown)`,
  ].filter(Boolean).join(' · '));
}
const setQ = t => $('qStatus').textContent = t;

let uploading = false;
$('uploadAll').onclick = async () => {
  const list = uploadable(); if (!list.length) return;
  uploading = true; updateButtons(); let ok = 0, bad = 0;
  for (const it of list) {
    it.state = 'uploading'; it.error = ''; render(it); setQ(`Uploading ${ok + bad + 1} of ${list.length}…`);
    const fd = new FormData();
    fd.append('meta', JSON.stringify(it.meta));
    fd.append('front', it.blobs.front, 'front.jpg'); fd.append('thumb', it.blobs.thumb, 'thumb.jpg');
    if (it.blobs.back) { fd.append('back', it.blobs.back, 'back.jpg'); fd.append('backmask', it.blobs.backmask, 'backmask.jpg'); }
    try { const c = await api('/api/admin/cards', { method: 'POST', body: fd }); it.state = 'done'; it.cardId = c.id; it.blobs = {}; ok++; }
    catch (e) { it.state = it.sides.front?.found ? 'ready' : 'check'; it.error = e.message; bad++; if (!token) break; }
    render(it);
  }
  uploading = false; updateButtons();
  setQ(`Uploaded ${ok} card${ok === 1 ? '' : 's'}${bad ? ` · ${bad} failed (see the red message on each)` : ''}.`);
  if (ok) mLoad(true);
};
$('clearDone').onclick = () => { for (const it of queue.filter(it => it.state === 'done')) { Object.values(it.urls).forEach(URL.revokeObjectURL); qEl.querySelector(`[data-id="${it.id}"]`)?.remove(); queue.splice(queue.indexOf(it), 1); } updateButtons(); };

const drop = $('drop');
$('files').onchange = e => { addFiles(e.target.files); e.target.value = ''; };
drop.addEventListener('dragover', e => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', e => { e.preventDefault(); drop.classList.remove('over'); addFiles(e.dataTransfer.files); });

// ---------- corner editor ----------
const dlg = $('editor'), edC = $('edCanvas'), edP = $('edPreview');
let ed = null;   // { it, side, photos:{front,back}, corners:{front,back}, scale }
async function openEditor(it) {
  setQ('Opening photo…');
  ed = { it, side: 'front', photos: {}, corners: {}, scale: 1, drag: -1 };
  for (const side of ['front', 'back']) {
    const f = side === 'front' ? it.frontFile : it.backFile; if (!f) continue;
    ed.photos[side] = await loadPhoto(f); ed.corners[side] = it.sides[side].corners.map(p => [...p]);
  }
  $('edSides').hidden = !it.backFile;
  setSide('front'); updateButtons(); dlg.showModal();
}
function setSide(side) {
  ed.side = side;
  $('edSides').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.side === side));
  const ph = ed.photos[side]; ed.scale = Math.min(1, 640 / ph.width);
  edC.width = Math.round(ph.width * ed.scale); edC.height = Math.round(ph.height * ed.scale);
  draw(); preview();
}
$('edSides').querySelectorAll('button').forEach(b => b.onclick = () => setSide(b.dataset.side));
function draw() {
  const g = edC.getContext('2d'), ph = ed.photos[ed.side], s = ed.scale;
  g.drawImage(ph, 0, 0, edC.width, edC.height);
  const p = ed.corners[ed.side].map(c => [c[0] * s, c[1] * s]);
  g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.rect(0, 0, edC.width, edC.height);
  g.moveTo(p[0][0], p[0][1]); for (let i = 3; i >= 0; i--) g.lineTo(p[i][0], p[i][1]); g.closePath(); g.fill('evenodd');
  g.strokeStyle = '#6b7cff'; g.lineWidth = 2; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); g.stroke();
  p.forEach(q => { g.fillStyle = '#fff'; g.beginPath(); g.arc(q[0], q[1], 7, 0, 7); g.fill(); g.fillStyle = '#6b7cff'; g.beginPath(); g.arc(q[0], q[1], 4, 0, 7); g.fill(); });
}
const preview = () => edP.getContext('2d').drawImage(warp(ed.photos[ed.side], ed.corners[ed.side], 270, 377), 0, 0);
const pos = e => { const r = edC.getBoundingClientRect(); return [(e.clientX - r.left) * edC.width / r.width / ed.scale, (e.clientY - r.top) * edC.height / r.height / ed.scale]; };
edC.addEventListener('pointerdown', e => {
  const [x, y] = pos(e); let bd = 1e9; ed.drag = -1;
  ed.corners[ed.side].forEach((c, i) => { const d = Math.hypot(c[0] - x, c[1] - y); if (d < bd) { bd = d; ed.drag = i; } });
  if (bd * ed.scale > 40) { ed.drag = -1; return; } edC.setPointerCapture(e.pointerId);
});
edC.addEventListener('pointermove', e => { if (ed?.drag < 0) return; const [x, y] = pos(e), ph = ed.photos[ed.side];
  ed.corners[ed.side][ed.drag] = [Math.max(0, Math.min(ph.width, x)), Math.max(0, Math.min(ph.height, y))]; draw(); });
edC.addEventListener('pointerup', () => { if (ed.drag >= 0) { ed.drag = -1; preview(); } });
$('edDetect').onclick = () => { const c = detectCorners(ed.photos[ed.side]); if (c) { ed.corners[ed.side] = c; draw(); preview(); } else alert('Still could not find the card edges. Drag the corners by hand.'); };
$('edCancel').onclick = () => { dlg.close(); ed = null; };
$('edSave').onclick = async () => {
  const { it } = ed; $('edSave').disabled = true;
  try {
    for (const side of Object.keys(ed.photos)) {
      it.sides[side] = { corners: ed.corners[side], found: true };
      await makeBlobs(it, side, ed.photos[side]);
    }
    it.state = 'ready'; it.error = ''; render(it); updateButtons();
  } finally { $('edSave').disabled = false; dlg.close(); ed = null; }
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
    $('mStatus').textContent = d.total ? `${d.total.toLocaleString()} card${d.total === 1 ? '' : 's'}` : 'No cards found.';
  } catch (e) { $('mStatus').textContent = 'Could not load cards: ' + e.message; }
}
function mRow(c) {
  const row = document.createElement('div'); row.className = 'mrow';
  const img = new Image(); img.src = c.thumb; img.alt = ''; img.loading = 'lazy';
  const inp = (v, label) => { const i = document.createElement('input'); i.type = 'text'; i.value = v; i.setAttribute('aria-label', label); return i; };
  const name = inp(c.name, 'Name'), num = inp(c.number, 'Number'), rar = inp(c.rarity, 'Rarity'), fin = finishSelect(c.finish); fin.setAttribute('aria-label', 'Finish');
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
