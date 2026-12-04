// Offline card viewer: everything runs in this one file. Cards are kept in this browser (IndexedDB).
import { loadPhoto, findCard, detectCorners, skewOf, orientLike, warp, shineMap, viewSet, viewDir, backMaskFrom, toBlob, scaled, TW, TH, THW, THH, AW, AH } from '../../card-site/public/js/process.js';
import { createViewer } from '../../card-site/public/js/card3d.js';
import BACK from '../../card-site/public/assets/back.jpg';
import BACKMASK from '../../card-site/public/assets/backmask.jpg';
const $ = id => document.getElementById(id);
const SHINY = 0.25;

// ---------- storage: IndexedDB, or memory if the browser blocks it ----------
const db = (() => {
  let idb = null, mem = new Map();
  const ready = new Promise(res => {
    try {
      const r = indexedDB.open('card-viewer', 1);
      r.onupgradeneeded = () => r.result.createObjectStore('cards', { keyPath: 'id' });
      r.onsuccess = () => { idb = r.result; res(); };
      r.onerror = r.onblocked = () => res();
    } catch { res(); }
  });
  const tx = (mode, fn) => new Promise((res, rej) => {
    const t = idb.transaction('cards', mode), st = t.objectStore('cards'), q = fn(st);
    t.oncomplete = () => res(q?.result); t.onerror = t.onabort = () => rej(t.error || new Error('storage error'));
  });
  return {
    ready, saved: () => !!idb,
    async all() { await ready; return idb ? tx('readonly', s => s.getAll()) : [...mem.values()]; },
    async get(id) { await ready; return idb ? tx('readonly', s => s.get(id)) : mem.get(id); },
    async put(c) { await ready; return idb ? tx('readwrite', s => s.put(c)) : mem.set(c.id, c); },
    async del(id) { await ready; return idb ? tx('readwrite', s => s.delete(id)) : mem.delete(id); },
  };
})();

// ---------- tabs ----------
function showTab(t) {
  $('tabAdd').setAttribute('aria-selected', t === 'add'); $('tabMine').setAttribute('aria-selected', t === 'mine');
  $('pageAdd').hidden = t !== 'add'; $('pageMine').hidden = t !== 'mine';
}
$('tabAdd').onclick = () => showTab('add');
$('tabMine').onclick = () => showTab('mine');

// ---------- upload: 3 front slots, 3 back slots ----------
// shot = { file, corners, found, skew, small (AW x AH), url (preview), busy }
const slots = { front: [null, null, null], back: [null, null, null] };
let saving = false;

async function finishShot(s, photo) {
  s.skew = skewOf(s.corners);
  s.small = warp(photo, s.corners, AW, AH);
  if (s.url) URL.revokeObjectURL(s.url);
  s.url = URL.createObjectURL(await toBlob(scaled(s.small, 260, 363), 0.8));
}
async function fillSlot(side, i, file) {
  const s = { file, busy: true }; slots[side][i] = s; drawSlots();
  try {
    const photo = await loadPhoto(file);
    const r = findCard(photo);
    s.found = r.sure; s.knownBack = side === 'back' && !!r.knownBack;
    s.corners = r.corners || [[photo.width * .15, photo.height * .15], [photo.width * .85, photo.height * .15], [photo.width * .85, photo.height * .85], [photo.width * .15, photo.height * .85]];
    await finishShot(s, photo);
  } catch (e) { slots[side][i] = null; setStatus(e.message); }
  s.busy = false; drawSlots();
}
function drawSlots() {
  for (const side of ['front', 'back']) {
    const box = document.querySelector(`.slots[data-side="${side}"]`);
    box.replaceChildren(...slots[side].map((s, i) => {
      const el = document.createElement('label'); el.className = 'slot';
      if (!s) {
        el.innerHTML = `<input type="file" accept="image/*" class="sr" multiple><span>+ Photo ${i + 1}</span>`;
        el.querySelector('input').onchange = e => {
          // several photos chosen at once fill the empty slots in order
          const files = [...e.target.files].filter(f => f.type.startsWith('image/'));
          const free = slots[side].map((x, j) => x ? -1 : j).filter(j => j >= i).concat(slots[side].map((x, j) => x ? -1 : j).filter(j => j >= 0 && j < i));
          files.slice(0, free.length).forEach((f, k) => fillSlot(side, free[k], f));
        };
        return el;
      }
      el.classList.add('filled'); if (s.corners && !s.found) el.classList.add('bad');
      if (s.url) { const img = new Image(); img.src = s.url; img.alt = `${side} photo ${i + 1}`; el.append(img); }
      if (s.busy) { const b = document.createElement('span'); b.className = 'busy'; b.textContent = 'Reading…'; el.append(b); return el; }
      const x = document.createElement('button'); x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove photo');
      x.onclick = e => { e.preventDefault(); if (s.url) URL.revokeObjectURL(s.url); slots[side][i] = null; drawSlots(); };
      const fix = document.createElement('button'); fix.className = 'fix'; fix.textContent = s.found ? 'Corners' : 'Fix corners';
      fix.onclick = e => { e.preventDefault(); openEditor(s); };
      el.append(x, fix); el.onclick = e => e.preventDefault();
      return el;
    }));
  }
  const busy = [...slots.front, ...slots.back].some(s => s?.busy);
  $('save').disabled = saving || busy || !slots.front.some(Boolean) || !$('cname').value.trim();
  if (!saving) setStatus(!slots.front.some(Boolean) ? 'Add at least one front photo.' : !$('cname').value.trim() ? 'Type a name.' : busy ? 'Reading photos…' : '');
}
const setStatus = t => $('status').textContent = t;
$('cname').oninput = drawSlots;

// the straightest photo is the picture; the others give the shine
async function buildSide(list) {
  const mi = list.reduce((best, s, i) => s.skew < list[best].skew ? i : best, 0), main = list[mi];
  // turn the angled photos the same way up as the main one
  for (const s of list) if (s !== main) {
    const ph = await loadPhoto(s.file), c = orientLike(main.small, ph, s.corners);
    if (c !== s.corners) { s.corners = c; s.small = warp(ph, c, AW, AH); }
  }
  const full = warp(await loadPhoto(main.file), main.corners, TW, TH);
  let shine = null;
  const others = list.filter((_, i) => i !== mi);
  if (list.length >= 2) shine = shineMap(main.small, others.map(s => s.small));
  // the real photos, for showing the card as it looked from each angle
  const views = list.length >= 2 ? viewSet(main.small, others.map(s => ({ can: s.small, dir: viewDir(s.corners) }))) : null;
  return { full, shine, views };
}
$('save').onclick = async () => {
  saving = true; $('save').disabled = true; setStatus('Making the 3D card…');
  try {
    const fr = await buildSide(slots.front.filter(Boolean));
    // photos of the standard back use the clean built-in back: no room shadow, no glare
    const backs = slots.back.filter(Boolean), bk = backs.length && !backs.every(s => s.knownBack) ? await buildSide(backs) : null;
    const rec = {
      id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), created_at: Date.now(),
      name: $('cname').value.trim(), number: $('cnum').value.trim(),
      finish: fr.shine ? (fr.shine.strength > SHINY ? 'gloss' : 'matte') : 'gloss',
      front: await toBlob(fr.full, 0.88), thumb: await toBlob(scaled(fr.full, THW, THH), 0.8),
      shine: fr.shine ? await toBlob(fr.shine.canvas, 0.9) : null,
      views: fr.views ? await toBlob(fr.views.canvas, 0.9) : null, viewDirs: fr.views?.dirs || null, viewGrid: fr.views ? [fr.views.cols, fr.views.rows] : null,
      back: bk ? await toBlob(bk.full, 0.88) : null, backmask: bk ? await toBlob(backMaskFrom(bk.full), 0.85) : null,
      backshine: bk?.shine ? await toBlob(bk.shine.canvas, 0.9) : null,
    };
    await db.put(rec);
    for (const s of [...slots.front, ...slots.back]) if (s?.url) URL.revokeObjectURL(s.url);
    slots.front = [null, null, null]; slots.back = [null, null, null]; $('cname').value = ''; $('cnum').value = '';
    saving = false; drawSlots(); setStatus('');
    await loadGallery(); showTab('mine');
  } catch (e) { saving = false; drawSlots(); setStatus('Could not save: ' + e.message); }
};
drawSlots();

// ---------- corner editor (one photo) ----------
const dlg = $('editor'), edC = $('edCanvas'), edP = $('edPreview');
let ed = null;   // { c, side, i, photo, corners, scale, drag }
async function openEditor(s) {
  ed = { s, photo: await loadPhoto(s.file), corners: s.corners.map(p => [...p]), scale: 1, drag: -1 };
  ed.scale = Math.min(1, 640 / ed.photo.width);
  edC.width = Math.round(ed.photo.width * ed.scale); edC.height = Math.round(ed.photo.height * ed.scale);
  draw(); preview(); dlg.showModal();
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
$('edSave').onclick = async () => {
  const { s, corners, photo } = ed; dlg.close(); ed = null;
  s.corners = corners; s.found = true; await finishShot(s, photo); drawSlots();
};


// ---------- my cards ----------
let cards = [], thumbUrls = [];
async function loadGallery() {
  try { cards = (await db.all()).sort((a, b) => b.created_at - a.created_at); }
  catch (e) { cards = []; $('empty').hidden = false; $('empty').textContent = 'Could not read saved cards: ' + e.message; return; }
  drawGallery();
}
function drawGallery() {
  thumbUrls.forEach(URL.revokeObjectURL); thumbUrls = [];
  const list = cards;
  $('grid').replaceChildren(...list.map(c => {
    const a = document.createElement('a'); a.className = 'tile'; a.href = '#'; a.onclick = e => { e.preventDefault(); openCard(c.id); };
    const img = new Image(240, 335); img.alt = c.name; img.src = URL.createObjectURL(c.thumb); thumbUrls.push(img.src);
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = c.name;
    const meta = document.createElement('div'); meta.className = 'meta';
    meta.textContent = c.number;
    a.append(img, nm, meta); return a;
  }));
  $('count').textContent = cards.length ? `(${cards.length})` : '';
  $('empty').hidden = !!list.length;
}

// ---------- 3D viewer ----------
let viewer = null, shown = null, viewUrls = [];
const turn = $('turn'), spin = $('spin'), light = $('light');
function makeViewer() {
  viewer = createViewer($('gl'), { onTurn: d => { turn.value = d; $('turnV').textContent = d + '°'; } });
  turn.oninput = () => { viewer.setTurn(+turn.value); $('turnV').textContent = turn.value + '°'; };
  spin.oninput = () => { viewer.setSpin(+spin.value); $('spinV').textContent = +spin.value ? spin.value + '%' : 'Off'; };
  light.oninput = () => { viewer.setLight(+light.value); $('lightV').textContent = light.value + '°'; };
  const sw = $('sway'); sw.onclick = () => { const on = sw.getAttribute('aria-pressed') !== 'true'; sw.setAttribute('aria-pressed', on); viewer.setSway(on); };
  $('flip').onclick = () => viewer.flip();
  $('reset').onclick = () => { viewer.reset(); spin.value = 0; spin.oninput(); turn.value = 0; $('turnV').textContent = '0°'; light.value = 320; light.oninput(); };
}
async function openCard(id) {
  const c = await db.get(id); if (!c) return;
  if (!viewer) makeViewer();
  shown = c; viewUrls.forEach(URL.revokeObjectURL); viewUrls = [];
  const url = b => { if (!b) return null; const u = URL.createObjectURL(b); viewUrls.push(u); return u; };
  $('viewer').hidden = false; document.body.classList.add('viewing'); document.body.dataset.ready = '';
  $('name').textContent = c.name; $('msg').textContent = '';
  $('meta').textContent = c.number || '';
  try {
    await viewer.show({ front: url(c.front), finish: c.finish, shine: url(c.shine),
      back: url(c.back) || BACK, backMask: url(c.backmask) || BACKMASK, backShine: c.back ? url(c.backshine) : null,
      views: url(c.views), viewDirs: c.viewDirs, viewGrid: c.viewGrid });
    document.body.dataset.ready = '1';
  } catch (e) { $('msg').textContent = e.message; document.body.dataset.ready = 'error'; }
}
function closeCard() { $('viewer').hidden = true; document.body.classList.remove('viewing'); viewer?.setSpin(0); spin.value = 0; $('spinV').textContent = 'Off'; }
$('close').onclick = closeCard;
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('viewer').hidden && !$('editor').open) closeCard(); });
$('del').onclick = async () => {
  if (!shown || !confirm(`Delete “${shown.name}”?`)) return;
  await db.del(shown.id); closeCard(); loadGallery();
};

loadGallery();
