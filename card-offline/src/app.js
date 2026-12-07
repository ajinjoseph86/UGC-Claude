// Offline card viewer: everything runs in this one file. Cards are kept in this browser (IndexedDB).
import { loadPhoto, findCard, detectCorners, skewOf, matchUpDown, frontUpsideDown, warp, shineMap, photoSet, SW_, SH_, viewDir, logoUpsideDown, backMaskFrom, toBlob, scaled, TW, TH, THW, THH, AW, AH } from '../../card-site/public/js/process.js';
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
    async putMany(list) { await ready; if (!idb) { list.forEach(c => mem.set(c.id, c)); return; } return tx('readwrite', s => { list.forEach(c => s.put(c)); }); },
    async delMany(ids) { await ready; if (!idb) { ids.forEach(id => mem.delete(id)); return; } return tx('readwrite', s => { ids.forEach(id => s.delete(id)); }); },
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

// ---------- upload: per side 3 photos: straight, tilted left, tilted right ----------
// shot = { file, corners, found, skew, small (AW x AH), url (preview), busy }
const N_SLOTS = { front: 5, back: 3 };   // front: straight, left, right + optional up, down
const emptySlots = () => ({ front: Array(N_SLOTS.front).fill(null), back: Array(N_SLOTS.back).fill(null) });
const slots = emptySlots();
let saving = false, err = '';

async function finishShot(s, photo) {
  s.pw = photo.width; s.ph = photo.height;
  s.skew = skewOf(s.corners);
  s.small = warp(photo, s.corners, AW, AH);
  const old = s.url;                       // make the new preview first: a redraw meanwhile still has a working picture
  s.url = URL.createObjectURL(await toBlob(scaled(s.small, 260, 363), 0.8));
  if (old) URL.revokeObjectURL(old);
}
async function fillSlot(side, i, file) {
  const s = { file, busy: true }; slots[side][i] = s; err = ''; drawSlots();
  try {
    const photo = await loadPhoto(file);
    const r = findCard(photo, { trim: side === 'front' ? true : 'even' });
    s.found = r.sure; s.knownBack = side === 'back' && !!r.knownBack;
    if (!r.corners) throw new Error("Couldn't find the card in that photo. Retake it on a plain table with the whole card in view.");
    s.corners = r.corners;
    await finishShot(s, photo);
  } catch (e) { slots[side][i] = null; err = e.message; }
  s.busy = false; drawSlots();
  orientSide(side);
}
// turn every tilted photo the same way up as the Straight one (or the first photo), so the previews match what gets saved
const orienting = { front: Promise.resolve(), back: Promise.resolve() };
let stdBackCan = null;
const stdBack = () => stdBackCan ? Promise.resolve(stdBackCan) : new Promise((res, rej) => {
  const im = new Image(); im.onload = () => { const c = document.createElement('canvas'); c.width = AW; c.height = AH; c.getContext('2d').drawImage(im, 0, 0, AW, AH); res(stdBackCan = c); };
  im.onerror = () => rej(new Error('built-in back missing')); im.src = BACK;
});
const turn180 = c => [c[2], c[3], c[0], c[1]];
function orientSide(side) {
  orienting[side] = orienting[side].then(async () => {
    // standard back: every photo (the Straight one too) by the logo of the clean built-in back
    if (side === 'back') for (const s of slots.back) {
      if (!s || s.busy || !s.small || !s.knownBack || s.logoChecked) continue;
      if (logoUpsideDown(s.small, await stdBack())) { const photo = await loadPhoto(s.file); s.corners = turn180(s.corners); await finishShot(s, photo); }
      s.logoChecked = true;
    }
    const list = slots[side], ref = list[0] && !list[0].busy && list[0].small ? list[0] : list.find(x => x && !x.busy && x.small);
    if (!ref) return;
    // the picture itself the right way up (fronts: the coloured type band belongs at the bottom)
    if (side === 'front' && !ref.upChecked) {
      ref.upChecked = true;
      if (frontUpsideDown(ref.small)) {
        const photo = await loadPhoto(ref.file); ref.corners = turn180(ref.corners); await finishShot(ref, photo);
        for (const s of list) if (s) s.orientedTo = null;
      }
    }
    for (const s of list) {
      if (!s || s === ref || s.busy || !s.small || s.orientedTo === ref || s.logoChecked) continue;
      await orientTo(ref, s);
    }
    drawSlots();
  }).catch(() => {});
}
// Same way up as the reference photo, judged by the printed lines and text (glare and foil change brightness, not those).
// s.match: how well it lines up at all; a photo that doesn't (wrong crop, a different card) isn't used for the shine.
async function orientTo(ref, s) {
  const m = matchUpDown(ref.small, s.small);
  if (m.down > m.up + 0.03) { const photo = await loadPhoto(s.file); s.corners = turn180(s.corners); await finishShot(s, photo); }
  s.match = Math.max(m.up, m.down); s.orientedTo = ref;
}
const pickFiles = (accept, multiple, fn) => {
  const inp = document.createElement('input'); inp.type = 'file'; inp.accept = accept; inp.multiple = multiple; inp.className = 'sr';
  inp.onchange = e => fn([...e.target.files]); return inp;
};
function tile(label, cls) { const el = document.createElement('label'); el.className = 'slot ' + (cls || ''); el.innerHTML = `<span>${label}</span>`; return el; }
function removeBtn(fn) {
  const x = document.createElement('button'); x.className = 'x'; x.textContent = '×'; x.setAttribute('aria-label', 'Remove');
  x.onclick = e => { e.preventDefault(); fn(); drawSlots(); }; return x;
}
function photoTile(side, i) {
  const s = slots[side][i];
  if (!s) {
    // the first empty one of the 3 main front photos is highlighted: that's where to click next
    const next = side === 'front' && i < 3 && slots.front.slice(0, 3).findIndex(x => !x) === i;
    const el = tile('<b class="plus" aria-hidden="true">+</b>' + ['Straight<small>phone flat above the card</small>', 'Tilted left<small>card tilted ~30°, shine showing</small>', 'Tilted right<small>card tilted ~30°, shine showing</small>',
      'Tilted up<small>optional · top edge lifted</small>', 'Tilted down<small>optional · bottom edge lifted</small>'][i], (i > 2 ? 'opt' : '') + (next ? ' next' : ''));
    if (next) { const h = document.createElement('span'); h.className = 'here'; h.textContent = (matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click') + (slots.front.some(Boolean) ? ' here next' : ' here to add'); el.append(h); }
    el.prepend(pickFiles('image/*', true, files => {
      // several photos chosen at once fill the empty photo slots in order
      files = files.filter(f => f.type.startsWith('image/'));
      const free = slots[side].map((_, j) => j).filter(j => !slots[side][j]).sort((a, b) => (a < i) - (b < i));
      files.slice(0, free.length).forEach((f, k) => fillSlot(side, free[k], f));
    }));
    return el;
  }
  const el = tile('', 'filled');
  el.querySelector('span').remove();
  if (s.url) { const img = new Image(); img.src = s.url; img.alt = `${side} photo ${i + 1}`; el.append(img); }
  const cap = document.createElement('span'); cap.className = 'cap'; cap.textContent = ['Straight', 'Left', 'Right', 'Up', 'Down'][i]; el.append(cap);
  if (s.busy) { const b = document.createElement('span'); b.className = 'busy'; b.textContent = 'Reading…'; el.append(b); return el; }
  el.append(removeBtn(() => { if (s.url) URL.revokeObjectURL(s.url); slots[side][i] = null; })); el.onclick = e => e.preventDefault();

  return el;
}
function drawSlots() {
  for (const side of ['front', 'back']) {
    document.querySelector(`.slots[data-side="${side}"]`).replaceChildren(...slots[side].map((_, i) => photoTile(side, i)));
  }
  // step progress: counters and a check on each finished step
  const nF = slots.front.slice(0, 3).filter(Boolean).length, extraF = slots.front.slice(3).filter(Boolean).length, nB = slots.back.filter(Boolean).length;
  const step = (id, done, label) => { const n = $(id); n.classList.toggle('done', done); n.textContent = done ? '✓' : label; };
  step('numName', !!$('cname').value.trim(), '1'); step('numFront', nF === 3, '2'); step('numBack', nB === 3, '3');
  $('progFront').textContent = `${nF} / 3` + (extraF ? ` +${extraF}` : ''); $('progFront').classList.toggle('done', nF === 3);
  $('progBack').textContent = nB ? `${nB} / 3` : 'Standard'; $('progBack').classList.toggle('done', nB === 3);
  const busy = [...slots.front, ...slots.back].some(s => s?.busy);
  const hasFront = slots.front.some(Boolean), fewFront = slots.front.filter(Boolean).length < 3;
  $('save').disabled = saving || busy || !hasFront || !$('cname').value.trim();
  if (!saving) setStatus(err || (!hasFront ? 'Add the front photos.' : !$('cname').value.trim() ? 'Type a name.' : busy ? 'Reading…'
    : fewFront ? 'Tip: add both tilted photos so turning the card and the light shows its real shine.' : ''));
}
const setStatus = t => $('status').textContent = t;
$('cname').oninput = drawSlots;

// One side: the straight photo is the sharp picture; the viewer crossfades to the tilted photos as the card turns or the light moves.
const MIN_MATCH = 0.2;   // below this a tilted photo doesn't line up with the straight one: leave it out rather than show it wrong
async function buildSide(slotList, side) {
  // the photo in the Straight slot is the picture; if that slot is empty, the least skewed photo
  const list = slotList.filter(Boolean);
  const main = slotList[0] || list.reduce((a, b) => b.skew < a.skew ? b : a);
  for (const s of list) if (s !== main && !s.logoChecked && s.orientedTo !== main) await orientTo(main, s);   // same way up as the main one
  const full = warp(await loadPhoto(main.file), main.corners, TW, TH);
  // tilted photos to swap to; ones taken from (almost) the same angle as the picture or as each other add nothing new
  const md = viewDir(main.corners, main.pw, main.ph), others = [], taken = [md];
  for (const s of list) if (s !== main && !(s.match < MIN_MATCH)) {
    s.dir = viewDir(s.corners, s.pw, s.ph);
    if (taken.every(t => Math.hypot(s.dir[0] - t[0], s.dir[1] - t[1]) >= 0.12)) { others.push(s); taken.push(s.dir); }
  }
  const standard = side === 'back' && list.every(s => s.knownBack);
  let photos = null, shine = null;
  if (others.length) {
    setStatus('Lining up the tilted photos…'); await new Promise(r => setTimeout(r, 0));
    shine = shineMap(main.small, others.map(s => s.small));
    // the standard back is shown as the clean built-in picture (no room shadows), so it doesn't swap to the real photos
    if (!standard) {
      const shots = [];
      for (const s of others) shots.push({ small: s.small, big: warp(await loadPhoto(s.file), s.corners, SW_, SH_), dir: s.dir });
      photos = photoSet(main.small, shots, md);
    }
  }
  return { full, shine, photos, standard };
}
$('save').onclick = async () => {
  saving = true; $('save').disabled = true; setStatus('Making the 3D card…');
  try {
    await orienting.front; await orienting.back;
    const fr = await buildSide(slots.front, 'front');
    const bk = slots.back.some(Boolean) ? await buildSide(slots.back, 'back') : null;
    // photos of the standard back use the clean built-in back (no room shadow); the angles still add the real glare
    const own = bk && !bk.standard;
    const rec = {
      id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), created_at: Date.now(),
      name: $('cname').value.trim(), folder: null,
      order: cards.reduce((m, c) => Math.min(m, ord(c)), 0) - 1,   // new cards go first in "My order"
      finish: fr.shine ? (fr.shine.strength > SHINY ? 'gloss' : 'matte') : 'gloss',
      front: await toBlob(fr.full, 0.88), thumb: await toBlob(scaled(fr.full, THW, THH), 0.8),
      shine: fr.shine ? await toBlob(fr.shine.canvas, 0.9) : null,
      photos: fr.photos ? await toBlob(fr.photos.canvas, 0.9) : null, photoDirs: fr.photos?.dirs || null, photoGrid: fr.photos ? [fr.photos.cols, fr.photos.rows] : null,
      back: own ? await toBlob(bk.full, 0.88) : null, backmask: own ? await toBlob(backMaskFrom(bk.full), 0.85) : null,
      backshine: own && bk.shine ? await toBlob(bk.shine.canvas, 0.9) : null,
      backPhotos: bk?.photos ? await toBlob(bk.photos.canvas, 0.9) : null, backPhotoDirs: bk?.photos?.dirs || null, backPhotoGrid: bk?.photos ? [bk.photos.cols, bk.photos.rows] : null,
    };
    await db.put(rec);
    for (const s of [...slots.front, ...slots.back]) if (s?.url) URL.revokeObjectURL(s.url);
    Object.assign(slots, emptySlots());
    $('cname').value = '';
    saving = false; drawSlots(); setStatus('');
    await loadGallery(); showTab('mine');
  } catch (e) { saving = false; err = 'Could not save: ' + e.message; drawSlots(); }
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
// ---------- My cards: folders, sort, search, select, drag to rearrange ----------
const org = { folder: '', sort: 'mine', q: '', sel: new Set() };
const NOF = '\u0000none';   // the "No folder" filter
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
org.sort = ls.get('cv-sort', 'mine');
const ord = c => c.order ?? -c.created_at;   // older cards (saved before ordering existed) keep newest-first
const folderNames = () => [...new Set([...cards.map(c => c.folder).filter(Boolean), ...ls.get('cv-folders', [])])].sort((a, b) => a.localeCompare(b));
const rememberFolder = f => { if (f) ls.set('cv-folders', [...new Set([...ls.get('cv-folders', []), f])]); };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// small dialog in the app's style (instead of the browser's prompt/confirm)
function ask({ title, text = '', value = null, ok = 'OK', danger = false }) {
  return new Promise(res => {
    const d = $('ask'), inp = $('askI');
    $('askT').textContent = title; $('askP').textContent = text; $('askOk').textContent = ok;
    $('askOk').className = danger ? 'danger' : 'primary';
    inp.hidden = value === null; inp.value = value ?? '';
    d.onclose = () => res(d.returnValue === 'ok' ? (value === null ? true : inp.value.trim() || null) : null);
    d.returnValue = ''; d.showModal(); if (value !== null) { inp.focus(); inp.select(); } else $('askOk').focus();
  });
}
const askFolderName = (value = '') => ask({ title: value ? 'Rename folder' : 'New folder', value, ok: value ? 'Rename' : 'Create' });

async function loadGallery() {
  try { cards = await db.all(); }
  catch (e) { cards = []; $('empty').hidden = false; $('empty').textContent = 'Could not read saved cards: ' + e.message; return; }
  if (org.folder && org.folder !== NOF && !folderNames().includes(org.folder)) org.folder = '';
  for (const id of [...org.sel]) if (!cards.some(c => c.id === id)) org.sel.delete(id);
  drawGallery();
}
function visible() {
  const q = org.q.toLowerCase();
  const list = cards.filter(c => (!org.folder || (org.folder === NOF ? !c.folder : c.folder === org.folder)) && (!q || c.name.toLowerCase().includes(q) || (c.folder || '').toLowerCase().includes(q)));
  const by = { mine: (a, b) => ord(a) - ord(b), new: (a, b) => b.created_at - a.created_at, old: (a, b) => a.created_at - b.created_at,
    az: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }), za: (a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }) }[org.sort];
  return list.sort(by);
}
const canRearrange = () => org.sort === 'mine' && !org.q;

function drawFolders() {
  const names = folderNames();
  const chip = (label, val, n) => {
    const b = el('button', { role: 'tab', className: 'chip' }, label);
    b.dataset.folder = val; b.setAttribute('aria-selected', org.folder === val);
    if (n != null) b.append(el('span', { className: 'n', textContent: n }));
    if (val && val !== NOF && org.folder === val) {     // the open folder: its own menu (rename / remove)
      const m = el('span', { className: 'more', textContent: '⋯', title: 'Folder options', role: 'button', tabIndex: 0 });
      m.setAttribute('aria-label', `Options for folder ${label}`);
      m.onclick = e => { e.stopPropagation(); folderMenu(m, val); };
      m.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); folderMenu(m, val); } };
      b.append(m);
    }
    b.onclick = () => { org.folder = val; org.sel.clear(); drawGallery(); };
    return b;
  };
  const chips = [chip('All', '', cards.length), ...names.map(f => chip(f, f, cards.filter(c => c.folder === f).length))];
  if (names.length && cards.some(c => !c.folder)) chips.push(chip('No folder', NOF, cards.filter(c => !c.folder).length));
  const add = el('button', { className: 'newf', textContent: '+ New folder' });
  add.onclick = async () => { const n = await askFolderName(); if (n) { rememberFolder(n); org.folder = n; drawGallery(); } };
  chips.push(add);
  $('folders').replaceChildren(...chips);
}
function folderOptions(sel, current, label) {
  const o = (t, v) => el('option', { textContent: t, value: v });
  sel.replaceChildren(...(label ? [o(label, '')] : []), ...folderNames().map(f => o((label ? '→ ' : '') + f, 'f:' + f)), o(label ? '→ No folder' : 'No folder', 'none'), o('+ New folder…', 'new'));
  sel.value = current ?? '';
}
async function folderFromChoice(v) {           // value of a folder <select> -> folder name, null (no folder) or undefined (cancelled)
  if (v === 'none') return null;
  if (v === 'new') { const n = await askFolderName(); return n || undefined; }
  return v.startsWith('f:') ? v.slice(2) : undefined;
}
async function moveCards(ids, folder) {
  const list = cards.filter(c => ids.includes(c.id)); list.forEach(c => c.folder = folder || null);
  rememberFolder(folder); await db.putMany(list); drawGallery();
}
async function deleteCards(ids) {
  const list = cards.filter(c => ids.includes(c.id)); if (!list.length) return;
  const ok = await ask({ title: list.length === 1 ? `Delete “${list[0].name}”?` : `Delete ${list.length} cards?`, text: "This can't be undone.", ok: 'Delete', danger: true });
  if (!ok) return;
  await db.delMany(list.map(c => c.id)); list.forEach(c => org.sel.delete(c.id)); await loadGallery();
}
async function renameCard(c) {
  const n = await ask({ title: 'Rename card', value: c.name, ok: 'Rename' });
  if (!n || n === c.name) return false;
  c.name = n; await db.put(c); drawGallery(); return true;
}

function drawGallery() {
  thumbUrls.forEach(URL.revokeObjectURL); thumbUrls = [];
  closePop(); drawFolders();
  const list = visible();
  $('pageMine').classList.toggle('selecting', org.sel.size > 0);
  $('grid').replaceChildren(...list.map(c => {
    const a = el('a', { className: 'tile' + (org.sel.has(c.id) ? ' sel' : ''), href: '#', draggable: false });
    a.dataset.id = c.id; a.ondragstart = e => e.preventDefault();
    a.setAttribute('aria-label', c.name + (c.folder ? `, in ${c.folder}` : ''));
    a.onclick = e => { e.preventDefault(); if (a.dataset.dragged) return; if (org.sel.size) toggleSel(c.id); else openCard(c.id); };
    const img = new Image(240, 335); img.alt = ''; img.src = URL.createObjectURL(c.thumb); thumbUrls.push(img.src); img.draggable = false;
    const ck = el('button', { className: 'ck', type: 'button', textContent: org.sel.has(c.id) ? '✓' : '' });
    ck.setAttribute('aria-label', (org.sel.has(c.id) ? 'Unselect ' : 'Select ') + c.name); ck.setAttribute('aria-pressed', org.sel.has(c.id));
    ck.onclick = e => { e.preventDefault(); e.stopPropagation(); toggleSel(c.id); };
    const dots = el('button', { className: 'dots', type: 'button', textContent: '⋯' });
    dots.setAttribute('aria-label', 'Options for ' + c.name); dots.setAttribute('aria-haspopup', 'menu');
    dots.onclick = e => { e.preventDefault(); e.stopPropagation(); cardMenu(dots, c); };
    a.append(img, ck, dots, el('div', { className: 'nm', textContent: c.name }));
    if (c.folder && !org.folder) a.append(el('div', { className: 'fd', textContent: c.folder }));
    dragTile(a);
    return a;
  }));
  $('count').textContent = cards.length || '';
  const empty = $('empty'); empty.hidden = !!list.length;
  if (!list.length) {
    if (!cards.length) { empty.replaceChildren(el('div', { className: 'big', textContent: 'No cards yet' }), el('div', { textContent: 'Add your first card with 3 photos of it.' }));
      const b = el('button', { className: 'primary', textContent: 'Add card' }); b.style.marginTop = '12px'; b.onclick = () => showTab('add'); empty.append(el('div', {}, b)); }
    else if (org.q) empty.replaceChildren(el('div', { className: 'big', textContent: 'No matches' }), el('div', { textContent: `Nothing called “${org.q}”${org.folder ? ' in this folder' : ''}.` }));
    else empty.replaceChildren(el('div', { className: 'big', textContent: 'This folder is empty' }), el('div', { textContent: 'Drag cards onto the folder above, or use a card’s ⋯ menu → Move to.' }));
  }
  $('sort').value = org.sort;
  $('hint2').textContent = !list.length ? '' : canRearrange()
    ? (matchMedia('(hover:none)').matches ? 'Press and hold a card to drag it into place or onto a folder · ✓ selects several' : 'Drag cards to rearrange or drop them on a folder · ✓ selects several')
    : org.q ? 'Clear the search to rearrange by dragging.' : 'Sorted automatically · choose “My order” to rearrange by dragging.';
  const n = org.sel.size, bar = $('selbar'); bar.hidden = !n;
  if (n) {
    $('selN').textContent = `${n} selected`;
    folderOptions($('moveTo'), '', 'Move to…');
    $('selAll').hidden = list.every(c => org.sel.has(c.id));
  }
}
function toggleSel(id) { org.sel.has(id) ? org.sel.delete(id) : org.sel.add(id); drawGallery(); }

// ---- popover menus (card ⋯, folder ⋯) ----
let popFor = null;
function closePop() { $('pop').hidden = true; popFor = null; }
function openPop(anchor, items) {
  const pop = $('pop');
  if (popFor === anchor) { closePop(); return; }
  pop.replaceChildren(...items.map(it => {
    if (it === '-') return el('div', { className: 'sep' });
    if (it.label && !it.run) return el('div', { className: 'lbl', textContent: it.label });
    const b = el('button', { type: 'button', role: 'menuitem', textContent: it.text, className: (it.danger ? 'danger ' : '') + (it.cur ? 'cur' : '') });
    b.onclick = async e => { e.stopPropagation(); closePop(); await it.run(); };
    return b;
  }));
  pop.hidden = false; popFor = anchor;
  const r = anchor.getBoundingClientRect(), pw = pop.offsetWidth, ph = pop.offsetHeight;
  let x = r.right - pw, y = r.bottom + 6;
  x = Math.max(8, Math.min(x, innerWidth - pw - 8));
  if (y + ph > innerHeight - 8 && r.top - ph - 6 > 8) y = r.top - ph - 6;
  pop.style.left = x + scrollX + 'px'; pop.style.top = y + scrollY + 'px';
  pop.querySelector('button')?.focus();
}
addEventListener('pointerdown', e => { if (!$('pop').hidden && !$('pop').contains(e.target) && e.target !== popFor) closePop(); });
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('pop').hidden) { const a = popFor; closePop(); a?.focus(); } });
addEventListener('resize', closePop);
function cardMenu(anchor, c) {
  const list = visible(), i = list.findIndex(x => x.id === c.id), move = canRearrange();
  openPop(anchor, [
    { text: 'Open', run: () => openCard(c.id) },
    { text: 'Rename…', run: () => renameCard(c) },
    { text: org.sel.has(c.id) ? 'Unselect' : 'Select', run: () => toggleSel(c.id) },
    ...(move && list.length > 1 ? ['-', ...(i > 0 ? [{ text: '← Move earlier', run: () => nudge(c.id, -1) }, { text: '⇤ Move to start', run: () => nudge(c.id, -Infinity) }] : []),
      ...(i < list.length - 1 ? [{ text: 'Move later →', run: () => nudge(c.id, 1) }, { text: 'Move to end ⇥', run: () => nudge(c.id, Infinity) }] : [])] : []),
    '-', { label: 'Move to folder' },
    ...folderNames().map(f => ({ text: '📁 ' + f, cur: c.folder === f, run: () => moveCards([c.id], f) })),
    ...(c.folder ? [{ text: 'No folder', run: () => moveCards([c.id], null) }] : []),
    { text: '+ New folder…', run: async () => { const n = await askFolderName(); if (n) await moveCards([c.id], n); } },
    '-', { text: 'Delete', danger: true, run: () => deleteCards([c.id]) },
  ]);
}
function folderMenu(anchor, f) {
  openPop(anchor, [
    { text: 'Rename folder…', run: async () => {
      const n = await askFolderName(f); if (!n || n === f) return;
      ls.set('cv-folders', ls.get('cv-folders', []).filter(x => x !== f).concat(n));
      const list = cards.filter(c => c.folder === f); list.forEach(c => c.folder = n);
      await db.putMany(list); org.folder = n; drawGallery(); } },
    { text: 'Remove folder', danger: true, run: async () => {
      const list = cards.filter(c => c.folder === f);
      if (!await ask({ title: `Remove folder “${f}”?`, text: list.length ? `Its ${plural(list.length, 'card')} stay in All cards.` : '', ok: 'Remove', danger: true })) return;
      ls.set('cv-folders', ls.get('cv-folders', []).filter(x => x !== f));
      list.forEach(c => c.folder = null); await db.putMany(list); org.folder = ''; drawGallery(); } },
  ]);
}

// ---- rearranging ----
// "My order" is saved for all cards; when a folder is open, the shown cards swap places among themselves
async function saveOrder(shownIds) {
  const all = [...cards].sort((a, b) => ord(a) - ord(b));
  const slotsIdx = all.map((c, i) => shownIds.includes(c.id) ? i : -1).filter(i => i >= 0);
  const byId = Object.fromEntries(cards.map(c => [c.id, c]));
  shownIds.forEach((id, k) => { all[slotsIdx[k]] = byId[id]; });
  all.forEach((c, i) => c.order = i);
  await db.putMany(all); drawGallery();
}
function nudge(id, d) {
  const ids = visible().map(c => c.id), i = ids.indexOf(id);
  const j = Math.max(0, Math.min(ids.length - 1, d === -Infinity ? 0 : d === Infinity ? ids.length - 1 : i + d));
  ids.splice(i, 1); ids.splice(j, 0, id); return saveOrder(ids);
}
// mouse: drag right away; touch: press and hold, then drag (so the page still scrolls normally)
let dragging = false;
document.addEventListener('touchmove', e => { if (dragging) e.preventDefault(); }, { passive: false });
function dragTile(tile) {
  tile.onpointerdown = e => {
    if (e.button || e.target.closest('.ck,.dots')) return;
    const touch = e.pointerType !== 'mouse', sx = e.clientX, sy = e.clientY;
    let ghost = null, badge = null, started = false, over = null, hold = null, lx = sx, ly = sy, scrollT = null;
    const ids = org.sel.has(tile.dataset.id) ? [...org.sel] : [tile.dataset.id], reorder = canRearrange() && ids.length === 1;
    const begin = () => {
      started = dragging = true; tile.classList.remove('lift'); tile.classList.add('dragging'); closePop();
      ghost = tile.querySelector('img').cloneNode(); ghost.className = 'ghost'; document.body.append(ghost);
      if (ids.length > 1) { badge = el('div', { className: 'ghost-n', textContent: ids.length }); document.body.append(badge); }
      navigator.vibrate?.(15); place(lx, ly);
    };
    const place = (x, y) => {
      ghost.style.left = x - 55 + 'px'; ghost.style.top = y - 77 + 'px';
      if (badge) { badge.style.left = x + 40 + 'px'; badge.style.top = y - 85 + 'px'; }
      const at = document.elementFromPoint(x, y);
      document.querySelectorAll('.chips .drop-on').forEach(b => b.classList.remove('drop-on')); over = null;
      const chip = at?.closest('.chips button[data-folder]');
      if (chip && chip.dataset.folder !== '' && chip.dataset.folder !== org.folder) { chip.classList.add('drop-on'); over = chip; return; }
      const t = at?.closest('.tile');
      if (reorder && t && t !== tile && t.parentNode === tile.parentNode) {
        const r = t.getBoundingClientRect(); t.parentNode.insertBefore(tile, x > r.left + r.width / 2 ? t.nextSibling : t);
      }
      clearInterval(scrollT); const edge = y < 70 ? -1 : y > innerHeight - 70 ? 1 : 0;
      if (edge) scrollT = setInterval(() => scrollBy(0, edge * 14), 16);
    };
    if (touch) { tile.classList.add('lift'); hold = setTimeout(begin, 380); }
    const move = ev => {
      lx = ev.clientX; ly = ev.clientY;
      if (!started) {
        if (Math.hypot(lx - sx, ly - sy) < 8) return;
        if (touch) { clearTimeout(hold); tile.classList.remove('lift'); end(false); return; }   // a swipe: let the page scroll
        begin();
      }
      place(lx, ly);
    };
    const end = async drop => {
      clearTimeout(hold); clearInterval(scrollT); tile.classList.remove('lift');
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', cancel);
      if (!started) return;
      dragging = false; ghost?.remove(); badge?.remove(); tile.classList.remove('dragging');
      document.querySelectorAll('.chips .drop-on').forEach(b => b.classList.remove('drop-on'));
      tile.dataset.dragged = '1'; setTimeout(() => delete tile.dataset.dragged, 60);
      if (!drop) { drawGallery(); return; }
      if (over) { const f = over.dataset.folder; org.sel.clear(); await moveCards(ids, f === NOF ? null : f); return; }
      if (reorder) await saveOrder([...$('grid').children].map(t => t.dataset.id));
    };
    const up = () => end(true), cancel = () => end(false);
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', cancel);
  };
  tile.oncontextmenu = e => { if (matchMedia('(hover:none)').matches) e.preventDefault(); };   // long-press is for dragging
}

$('q').oninput = () => { org.q = $('q').value.trim(); drawGallery(); };
$('sort').onchange = () => { org.sort = $('sort').value; ls.set('cv-sort', org.sort); drawGallery(); };
$('selClear').onclick = () => { org.sel.clear(); drawGallery(); };
$('selAll').onclick = () => { visible().forEach(c => org.sel.add(c.id)); drawGallery(); };
$('moveTo').onchange = async () => {
  const f = await folderFromChoice($('moveTo').value);
  if (f === undefined) { drawGallery(); return; }
  const ids = [...org.sel]; org.sel.clear(); await moveCards(ids, f);
};
$('delSel').onclick = () => deleteCards([...org.sel]);
addEventListener('keydown', e => { if (e.key === 'Escape' && org.sel.size && $('pop').hidden && !$('pageMine').hidden && $('viewer').hidden && !$('ask').open) { org.sel.clear(); drawGallery(); } });

// ---------- 3D viewer ----------
let viewer = null, shown = null, viewUrls = [];
const turn = $('turn'), spin = $('spin'), light = $('light');
function makeViewer() {
  viewer = createViewer($('gl'), { onTurn: d => { turn.value = d; $('turnV').textContent = d + '°'; }, onWarn: (m, fatal) => { $(fatal ? 'msg' : 'meta').textContent = m; }, holo: false, transparent: true });
  turn.oninput = () => { viewer.setTurn(+turn.value); $('turnV').textContent = turn.value + '°'; };
  spin.oninput = () => { viewer.setSpin(+spin.value); $('spinV').textContent = +spin.value ? spin.value + '%' : 'Off'; };
  light.oninput = () => { viewer.setLight(+light.value); $('lightV').textContent = light.value + '°'; };
  const sw = $('sway'); sw.onclick = () => { const on = sw.getAttribute('aria-pressed') !== 'true'; sw.setAttribute('aria-pressed', on); viewer.setSway(on); };
  $('flip').onclick = () => viewer.flip();
  $('reset').onclick = () => { viewer.reset(); spin.value = 0; spin.oninput(); turn.value = 0; $('turnV').textContent = '0°'; light.value = 320; light.oninput(); };
}
async function openCard(id) {
  $('viewer').hidden = false; document.body.classList.add('viewing'); document.body.dataset.ready = '';
  $('name').textContent = ''; $('msg').textContent = 'Opening…'; $('meta').textContent = '';
  try {
    const c = await db.get(id); if (!c) throw new Error('This card could not be found in storage.');
    $('name').textContent = c.name; folderOptions($('vFolder'), c.folder ? 'f:' + c.folder : 'none');
    if (!viewer) {
      try { makeViewer(); } catch (e) { viewer = null; throw new Error('3D view could not start in this browser (' + e.message + '). Try turning on graphics acceleration in browser settings.'); }
    }
    shown = c; viewUrls.forEach(URL.revokeObjectURL); viewUrls = [];
    const url = b => { if (!b) return null; const u = URL.createObjectURL(b); viewUrls.push(u); return u; };
    $('name').textContent = c.name; $('msg').textContent = '';
    await viewer.show({ front: url(c.front), finish: c.finish, shine: url(c.shine),
      back: url(c.back) || BACK, backMask: url(c.backmask) || BACKMASK, backShine: c.back ? url(c.backshine) : null,
      photos: url(c.photos), photoDirs: c.photoDirs, photoGrid: c.photoGrid,
      backPhotos: url(c.backPhotos), backPhotoDirs: c.backPhotoDirs, backPhotoGrid: c.backPhotoGrid });
    document.body.dataset.ready = '1';
  } catch (e) { console.error(e); $('msg').textContent = e.message || String(e); document.body.dataset.ready = 'error'; }
}
function closeCard() { $('viewer').hidden = true; document.body.classList.remove('viewing'); viewer?.setSpin(0); spin.value = 0; $('spinV').textContent = 'Off'; }
$('close').onclick = closeCard;
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('viewer').hidden && !$('editor').open && !$('ask').open) closeCard(); });
$('ren').onclick = async () => {
  if (!shown) return; const c = cards.find(x => x.id === shown.id) || shown;
  if (await renameCard(c)) { shown.name = c.name; $('name').textContent = c.name; }
};
$('vFolder').onchange = async () => {
  if (!shown) return;
  const f = await folderFromChoice($('vFolder').value);
  if (f !== undefined) { const c = cards.find(x => x.id === shown.id) || shown; shown.folder = f; await moveCards([c.id], f); }
  folderOptions($('vFolder'), shown.folder ? 'f:' + shown.folder : 'none');
};
$('del').onclick = async () => {
  if (!shown) return;
  if (!await ask({ title: `Delete “${shown.name}”?`, text: "This can't be undone.", ok: 'Delete', danger: true })) return;
  await db.del(shown.id); closeCard(); loadGallery();
};

loadGallery();
