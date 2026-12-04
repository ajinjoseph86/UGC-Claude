// Offline card viewer: everything runs in this one file. Cards are kept in this browser (IndexedDB).
import { loadPhoto, findCard, detectCorners, skewOf, orientLike, warp, shineMap, foilSet, viewDir, videoShots, pickAngles, upsideDown, rot180, backMaskFrom, toBlob, scaled, TW, TH, THW, THH, AW, AH } from '../../card-site/public/js/process.js';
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
const slots = { front: [null, null, null], back: [null, null, null] };
// or per side one video (slowly tilt the card): video = { file, busy, msg, shots: [{can, corners, dir, skew, sharp, knownBack}], url }
const videos = { front: null, back: null }, useVideo = { front: false, back: false };
let saving = false, err = '';

async function finishShot(s, photo) {
  s.pw = photo.width; s.ph = photo.height;
  s.skew = skewOf(s.corners);
  s.small = warp(photo, s.corners, AW, AH);
  if (s.url) URL.revokeObjectURL(s.url);
  s.url = URL.createObjectURL(await toBlob(scaled(s.small, 260, 363), 0.8));
}
async function fillSlot(side, i, file) {
  const s = { file, busy: true }; slots[side][i] = s; err = ''; drawSlots();
  try {
    const photo = await loadPhoto(file);
    const r = findCard(photo);
    s.found = r.sure; s.knownBack = side === 'back' && !!r.knownBack;
    if (!r.corners) throw new Error("Couldn't find the card in that photo. Retake it on a plain table with the whole card in view.");
    s.corners = r.corners;
    await finishShot(s, photo);
  } catch (e) { slots[side][i] = null; err = e.message; }
  s.busy = false; drawSlots();
}
async function fillVideo(side, file) {
  const v = { file, busy: true, msg: 'Reading video…', shots: [] }; videos[side] = v; err = ''; drawSlots();
  try {
    v.shots = await videoShots(file, 28, (i, n) => { v.msg = `Reading video… ${i}/${n}`; drawSlots(); });
    if (videos[side] !== v) return;                       // removed while reading
    if (v.shots.length < 2) throw new Error("Couldn't find the card in the video. Film it on a plain table with the whole card in view.");
    v.url = URL.createObjectURL(await toBlob(scaled(v.shots.best.can, 260, 363), 0.8));
  } catch (e) { if (videos[side] === v) videos[side] = null; err = e.message; }
  v.busy = false; drawSlots();
}
function videoTile(side) {
  const v = videos[side];
  if (!v) {
    const el = tile('+ Video<small>start straight above, then slowly tilt the card left, right, up and down</small>', 'vid');
    el.prepend(pickFiles('video/*', false, files => files[0] && fillVideo(side, files[0])));
    return el;
  }
  const el = tile('', 'filled vid'); el.querySelector('span').remove(); el.onclick = e => e.preventDefault();
  if (v.url) { const img = new Image(); img.src = v.url; img.alt = `${side} video`; el.append(img); }
  const b = document.createElement('span'); b.className = v.busy ? 'busy' : 'fix'; b.textContent = v.busy ? v.msg : `▶ ${v.shots.length} angles`; el.append(b);
  if (!v.busy) el.append(removeBtn(() => { if (v.url) URL.revokeObjectURL(v.url); videos[side] = null; }));
  return el;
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
    const el = tile(['+ Straight<small>phone flat above the card</small>', '+ Tilted left<small>card tilted ~30°, foil shining</small>', '+ Tilted right<small>card tilted ~30°, foil shining</small>'][i]);
    el.prepend(pickFiles('image/*', true, files => {
      // several photos chosen at once fill the empty photo slots in order
      files = files.filter(f => f.type.startsWith('image/'));
      const free = [0, 1, 2].filter(j => !slots[side][j]).sort((a, b) => (a < i) - (b < i));
      files.slice(0, free.length).forEach((f, k) => fillSlot(side, free[k], f));
    }));
    return el;
  }
  const el = tile('', 'filled');
  el.querySelector('span').remove();
  if (s.url) { const img = new Image(); img.src = s.url; img.alt = `${side} photo ${i + 1}`; el.append(img); }
  if (s.busy) { const b = document.createElement('span'); b.className = 'busy'; b.textContent = 'Reading…'; el.append(b); return el; }
  el.append(removeBtn(() => { if (s.url) URL.revokeObjectURL(s.url); slots[side][i] = null; })); el.onclick = e => e.preventDefault();

  return el;
}
function drawSlots() {
  for (const side of ['front', 'back']) {
    document.querySelector(`.slots[data-side="${side}"]`).replaceChildren(...(useVideo[side] ? [videoTile(side)] : [0, 1, 2].map(i => photoTile(side, i))));
    const alt = document.querySelector(`.alt[data-side="${side}"]`);
    alt.textContent = useVideo[side] ? 'Use 3 photos instead' : 'Use a video instead';
    alt.onclick = () => { useVideo[side] = !useVideo[side]; err = ''; drawSlots(); };
  }
  const busy = [...slots.front, ...slots.back, videos.front, videos.back].some(s => s?.busy);
  const hasFront = useVideo.front ? !!videos.front?.shots.length : slots.front.some(Boolean), fewFront = !useVideo.front && slots.front.filter(Boolean).length < 3;
  $('save').disabled = saving || busy || !hasFront || !$('cname').value.trim();
  if (!saving) setStatus(err || (!hasFront ? 'Add the front photos.' : !$('cname').value.trim() ? 'Type a name.' : busy ? 'Reading…'
    : fewFront ? 'Tip: add both tilted photos so the foil shine matches the real card.' : ''));
}
const setStatus = t => $('status').textContent = t;
$('cname').oninput = drawSlots;

// One side: the straight photo is the sharp picture; the tilted photos add the real foil light as the card turns.
async function buildSide(list, side, vid) {
  if (vid) return buildFromVideo(vid, side);
  const mi = list.reduce((best, s, i) => s.skew < list[best].skew ? i : best, 0), main = list[mi];
  for (const s of list) if (s !== main) {          // turn the tilted photos the same way up as the main one
    const ph = await loadPhoto(s.file), c = orientLike(main.small, ph, s.corners);
    if (c !== s.corners) { s.corners = c; s.small = warp(ph, c, AW, AH); }
  }
  const full = warp(await loadPhoto(main.file), main.corners, TW, TH);
  const others = list.filter(s => s !== main);
  const standard = side === 'back' && list.every(s => s.knownBack);
  let foil = null, shine = null;
  if (others.length) {
    setStatus('Lining up the tilted photos…'); await new Promise(r => setTimeout(r, 0));
    foil = foilSet(main.small, others.map(s => ({ can: s.small, dir: viewDir(s.corners, s.pw, s.ph) })), viewDir(main.corners, main.pw, main.ph));
    shine = shineMap(main.small, others.map(s => s.small));
  }
  return { full, shine, foil, standard };
}
// From a video alone: the straightest sharp frame is the picture, well-spread tilted frames are the foil layers.
async function buildFromVideo(vid, side) {
  const best = vid.shots.best, flip = f => ({ ...f, can: rot180(f.can), dir: [-f.dir[0], -f.dir[1]] });
  const frames = vid.shots.filter(f => f !== best).map(f => upsideDown(best.can, f.can) ? flip(f) : f);   // a turned phone can flip frames
  const picked = pickAngles(frames, 4, [best.dir]);
  const standard = side === 'back' && vid.shots.filter(f => f.knownBack).length * 2 >= vid.shots.length;
  let foil = null, shine = null;
  if (picked.length) {
    setStatus(`Lining up ${picked.length} angles from the video…`); await new Promise(r => setTimeout(r, 0));
    foil = foilSet(best.can, picked.map(f => ({ can: f.can, dir: f.dir })), best.dir);
    shine = shineMap(best.can, picked.map(f => f.can));
  }
  return { full: best.full, shine, foil, standard };
}
$('save').onclick = async () => {
  saving = true; $('save').disabled = true; setStatus('Making the 3D card…');
  try {
    const fr = await buildSide(slots.front.filter(Boolean), 'front', useVideo.front && videos.front);
    const bvid = useVideo.back && videos.back?.shots.length ? videos.back : null, backs = useVideo.back ? [] : slots.back.filter(Boolean);
    const bk = bvid || backs.length ? await buildSide(backs, 'back', bvid) : null;
    // photos of the standard back use the clean built-in back (no room shadow); the angles still add the real glare
    const own = bk && !bk.standard;
    const rec = {
      id: 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), created_at: Date.now(),
      name: $('cname').value.trim(), folder: $('cfolder').value.trim() || null,
      order: cards.reduce((m, c) => Math.min(m, ord(c)), 0) - 1,   // new cards go first in "My order"
      finish: fr.shine ? (fr.shine.strength > SHINY ? 'gloss' : 'matte') : 'gloss',
      front: await toBlob(fr.full, 0.88), thumb: await toBlob(scaled(fr.full, THW, THH), 0.8),
      shine: fr.shine ? await toBlob(fr.shine.canvas, 0.9) : null,
      foil: fr.foil ? await toBlob(fr.foil.canvas, 0.92) : null, foilDirs: fr.foil?.dirs || null, foilScale: fr.foil?.scale || 1,
      back: own ? await toBlob(bk.full, 0.88) : null, backmask: own ? await toBlob(backMaskFrom(bk.full), 0.85) : null,
      backshine: own && bk.shine ? await toBlob(bk.shine.canvas, 0.9) : null,
      backFoil: bk?.foil ? await toBlob(bk.foil.canvas, 0.92) : null, backFoilDirs: bk?.foil?.dirs || null, backFoilScale: bk?.foil?.scale || 1,
    };
    await db.put(rec);
    for (const s of [...slots.front, ...slots.back, videos.front, videos.back]) if (s?.url) URL.revokeObjectURL(s.url);
    slots.front = [null, null, null]; slots.back = [null, null, null]; videos.front = videos.back = null;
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
// ---------- organizing: folders, sort, search, select, drag to reorder ----------
const org = { folder: '', sort: 'mine', q: '', on: false, sel: new Set() };
const NOF = '\u0000none';   // the "No folder" filter
const ls = { get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} } };
org.sort = ls.get('cv-sort', 'mine');
const ord = c => c.order ?? -c.created_at;   // older cards (saved before ordering existed) keep newest-first
const folderNames = () => [...new Set([...cards.map(c => c.folder).filter(Boolean), ...ls.get('cv-folders', [])])].sort((a, b) => a.localeCompare(b));
function saveEmptyFolders(extra) { ls.set('cv-folders', [...new Set([...ls.get('cv-folders', []), ...(extra ? [extra] : [])])]); }

async function loadGallery() {
  try { cards = await db.all(); }
  catch (e) { cards = []; $('empty').hidden = false; $('empty').textContent = 'Could not read saved cards: ' + e.message; return; }
  const names = folderNames();
  if (org.folder && org.folder !== NOF && !names.includes(org.folder)) org.folder = '';
  drawGallery();
}
function visible() {
  const q = org.q.toLowerCase();
  let list = cards.filter(c => (!org.folder || (org.folder === NOF ? !c.folder : c.folder === org.folder)) && (!q || c.name.toLowerCase().includes(q) || (c.folder || '').toLowerCase().includes(q)));
  const by = { mine: (a, b) => ord(a) - ord(b), new: (a, b) => b.created_at - a.created_at, old: (a, b) => a.created_at - b.created_at,
    az: (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }), za: (a, b) => b.name.localeCompare(a.name, undefined, { numeric: true }) }[org.sort];
  return list.sort(by);
}
function drawFolders() {
  const names = folderNames(), mk = (label, val, n) => {
    const b = document.createElement('button'); b.setAttribute('role', 'tab'); b.dataset.folder = val;
    b.setAttribute('aria-selected', org.folder === val); b.textContent = label;
    if (n != null) { const s = document.createElement('span'); s.className = 'n'; s.textContent = n; b.append(s); }
    b.onclick = () => { org.folder = val; drawGallery(); };
    return b;
  };
  const chips = [mk('All', '', cards.length), ...names.map(f => mk(f, f, cards.filter(c => c.folder === f).length))];
  if (names.length && cards.some(c => !c.folder)) chips.push(mk('No folder', NOF, cards.filter(c => !c.folder).length));
  const add = document.createElement('button'); add.textContent = '+ New folder'; add.onclick = () => newFolder(); chips.push(add);
  $('folders').replaceChildren(...chips);
  $('folderList').replaceChildren(...names.map(f => Object.assign(document.createElement('option'), { value: f })));
}
function folderOptions(sel, current, label) {
  const o = (t, v) => Object.assign(document.createElement('option'), { textContent: t, value: v });
  sel.replaceChildren(...(label ? [o(label, '')] : []), ...folderNames().map(f => o((label ? '→ ' : '') + f, 'f:' + f)), o(label ? '→ No folder' : 'No folder', 'none'), o('+ New folder…', 'new'));
  sel.value = current ?? '';
}
function newFolder() {
  const n = prompt('New folder name:')?.trim(); if (!n) return null;
  saveEmptyFolders(n); org.folder = n; drawGallery(); return n;
}
async function moveCards(ids, folder) {
  const list = cards.filter(c => ids.includes(c.id)); list.forEach(c => c.folder = folder || null);
  if (folder) saveEmptyFolders(folder);
  await db.putMany(list); drawGallery();
}
function drawGallery() {
  thumbUrls.forEach(URL.revokeObjectURL); thumbUrls = [];
  drawFolders();
  const list = visible(), dragOK = org.on && org.sort === 'mine' && !org.q;
  $('pageMine').classList.toggle('organizing', org.on);
  $('grid').replaceChildren(...list.map(c => {
    const a = document.createElement('a'); a.className = 'tile' + (org.sel.has(c.id) ? ' sel' : ''); a.href = '#'; a.dataset.id = c.id;
    a.onclick = e => { e.preventDefault(); if (a.dataset.dragged) { delete a.dataset.dragged; return; } if (org.on) toggleSel(c.id); else openCard(c.id); };
    const img = new Image(240, 335); img.alt = c.name; img.src = URL.createObjectURL(c.thumb); thumbUrls.push(img.src); img.draggable = false;
    const ck = document.createElement('span'); ck.className = 'ck'; ck.textContent = org.sel.has(c.id) ? '✓' : '';
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = c.name;
    a.append(img, ck, nm);
    if (c.folder && !org.folder) { const fd = document.createElement('div'); fd.className = 'fd'; fd.textContent = '📁 ' + c.folder; a.append(fd); }
    if (org.on) { a.draggable = false; a.ondragstart = e => e.preventDefault(); dragTile(a, dragOK); }
    return a;
  }));
  $('count').textContent = cards.length ? `(${cards.length})` : '';
  $('empty').hidden = !!list.length;
  $('empty').textContent = cards.length ? (org.q ? 'No cards match your search.' : 'No cards in this folder yet. Use Organize to move cards here.') : 'No cards yet.';
  $('sort').value = org.sort;
  $('orgBtn').setAttribute('aria-pressed', org.on); $('orgBtn').textContent = org.on ? 'Done' : 'Organize';
  $('orgBar').hidden = !org.on;
  if (org.on) {
    const n = org.sel.size;
    $('selN').textContent = n ? `${n} selected` : (dragOK ? 'Tap cards to select · drag to reorder' : 'Tap cards to select · choose "My order" to drag');
    folderOptions($('moveTo'), '', 'Move to…'); $('moveTo').disabled = $('delSel').disabled = !n;
    $('selAll').textContent = n && list.every(c => org.sel.has(c.id)) ? 'Select none' : 'Select all';
    $('fldBtns').hidden = !org.folder || org.folder === NOF;
  }
}
function toggleSel(id) { org.sel.has(id) ? org.sel.delete(id) : org.sel.add(id); drawGallery(); }

// drag a tile to a new place (or onto a folder chip); works with mouse and touch
function dragTile(tile, canReorder) {
  tile.onpointerdown = e => {
    if (e.button) return;
    const sx = e.clientX, sy = e.clientY; let ghost = null, moved = false, over = null;
    const ids = org.sel.has(tile.dataset.id) ? [...org.sel] : [tile.dataset.id];
    const move = ev => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 8) return;
      if (!moved) {
        moved = true; tile.classList.add('dragging');
        ghost = tile.querySelector('img').cloneNode(); ghost.className = 'ghost'; document.body.append(ghost);
      }
      ghost.style.left = ev.clientX - 55 + 'px'; ghost.style.top = ev.clientY - 70 + 'px';
      const el = document.elementFromPoint(ev.clientX, ev.clientY);
      document.querySelectorAll('.chips .drop-on').forEach(b => b.classList.remove('drop-on'));
      const chip = el?.closest('.chips button[data-folder]');
      if (chip && chip.dataset.folder !== '') { chip.classList.add('drop-on'); over = { chip }; return; }
      const t = el?.closest('.tile');
      over = null;
      if (canReorder && t && t !== tile) {
        const r = t.getBoundingClientRect(), after = ev.clientX > r.left + r.width / 2;
        t.parentNode.insertBefore(tile, after ? t.nextSibling : t);
      }
      if (ev.clientY < 60) scrollBy(0, -12); else if (ev.clientY > innerHeight - 60) scrollBy(0, 12);
    };
    const up = async () => {
      removeEventListener('pointermove', move); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
      ghost?.remove(); tile.classList.remove('dragging');
      document.querySelectorAll('.chips .drop-on').forEach(b => b.classList.remove('drop-on'));
      if (!moved) return;
      tile.dataset.dragged = '1'; setTimeout(() => delete tile.dataset.dragged, 50);
      if (over?.chip) { const f = over.chip.dataset.folder; await moveCards(ids, f === NOF ? null : f); return; }
      if (canReorder) await saveOrder();
    };
    addEventListener('pointermove', move); addEventListener('pointerup', up); addEventListener('pointercancel', up);
  };
}
// write "My order" from the grid as it is now; cards hidden by the folder filter keep their places
async function saveOrder() {
  const shownIds = [...$('grid').children].map(t => t.dataset.id);
  const all = [...cards].sort((a, b) => ord(a) - ord(b));
  const slots = all.map((c, i) => shownIds.includes(c.id) ? i : -1).filter(i => i >= 0);
  const byId = Object.fromEntries(cards.map(c => [c.id, c]));
  shownIds.forEach((id, k) => { all[slots[k]] = byId[id]; });
  all.forEach((c, i) => c.order = i);
  await db.putMany(all); drawGallery();
}

$('q').oninput = () => { org.q = $('q').value.trim(); drawGallery(); };
$('sort').onchange = () => { org.sort = $('sort').value; ls.set('cv-sort', org.sort); drawGallery(); };
$('orgBtn').onclick = () => { org.on = !org.on; org.sel.clear(); drawGallery(); };
$('selAll').onclick = () => { const l = visible(); if (l.length && l.every(c => org.sel.has(c.id))) org.sel.clear(); else l.forEach(c => org.sel.add(c.id)); drawGallery(); };
$('moveTo').onchange = async () => {
  const v = $('moveTo').value; if (!v) return;
  const f = v === 'new' ? prompt('New folder name:')?.trim() : v === 'none' ? null : v.slice(2);
  if (v === 'new' && !f) { drawGallery(); return; }
  await moveCards([...org.sel], f); org.sel.clear(); drawGallery();
};
$('delSel').onclick = async () => {
  const n = org.sel.size; if (!n || !confirm(`Delete ${n} card${n > 1 ? 's' : ''}? This can't be undone.`)) return;
  await db.delMany([...org.sel]); org.sel.clear(); loadGallery();
};
$('renFld').onclick = async () => {
  const old = org.folder, n = prompt('Rename folder:', old)?.trim(); if (!n || n === old) return;
  ls.set('cv-folders', ls.get('cv-folders', []).filter(f => f !== old).concat(n));
  const list = cards.filter(c => c.folder === old); list.forEach(c => c.folder = n);
  await db.putMany(list); org.folder = n; drawGallery();
};
$('delFld').onclick = async () => {
  const old = org.folder, list = cards.filter(c => c.folder === old);
  if (!confirm(`Remove folder “${old}”? Its ${list.length} card${list.length === 1 ? '' : 's'} stay in All cards.`)) return;
  ls.set('cv-folders', ls.get('cv-folders', []).filter(f => f !== old));
  list.forEach(c => c.folder = null); await db.putMany(list); org.folder = ''; drawGallery();
};

// ---------- 3D viewer ----------
let viewer = null, shown = null, viewUrls = [];
const turn = $('turn'), spin = $('spin'), light = $('light');
function makeViewer() {
  viewer = createViewer($('gl'), { onTurn: d => { turn.value = d; $('turnV').textContent = d + '°'; }, onWarn: (m, fatal) => { $(fatal ? 'msg' : 'meta').textContent = m; } });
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
      foil: url(c.foil), foilDirs: c.foilDirs, foilScale: c.foilScale,
      backFoil: url(c.backFoil), backFoilDirs: c.backFoilDirs, backFoilScale: c.backFoilScale });
    document.body.dataset.ready = '1';
  } catch (e) { console.error(e); $('msg').textContent = e.message || String(e); document.body.dataset.ready = 'error'; }
}
function closeCard() { $('viewer').hidden = true; document.body.classList.remove('viewing'); viewer?.setSpin(0); spin.value = 0; $('spinV').textContent = 'Off'; }
$('close').onclick = closeCard;
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('viewer').hidden && !$('editor').open) closeCard(); });
$('ren').onclick = async () => {
  if (!shown) return; const n = prompt('Card name:', shown.name)?.trim(); if (!n || n === shown.name) return;
  shown.name = n; await db.put(shown); $('name').textContent = n; await loadGallery();
};
$('vFolder').onchange = async () => {
  if (!shown) return; const v = $('vFolder').value;
  const f = v === 'new' ? prompt('New folder name:')?.trim() : v === 'none' ? null : v.slice(2);
  if (v === 'new' && !f) { folderOptions($('vFolder'), shown.folder ? 'f:' + shown.folder : 'none'); return; }
  shown.folder = f || null; if (f) saveEmptyFolders(f); await db.put(shown); await loadGallery();
  folderOptions($('vFolder'), f ? 'f:' + f : 'none');
};
$('del').onclick = async () => {
  if (!shown || !confirm(`Delete “${shown.name}”?`)) return;
  await db.del(shown.id); closeCard(); loadGallery();
};

loadGallery();
