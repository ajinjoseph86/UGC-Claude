// End-to-end test against a running local site (npm run dev).
// Resets the LOCAL database (starts empty), then drives the admin upload, gallery and card viewer in Chromium.
// Usage: ADMIN_TOKEN=... node test/e2e.mjs
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const SITE = process.env.SITE || 'http://localhost:8788';
const TOKEN = process.env.ADMIN_TOKEN;
const FX = new URL('./fixtures/', import.meta.url).pathname;
const OUT = new URL('./out/', import.meta.url).pathname; mkdirSync(OUT, { recursive: true });
const sh = c => execSync(c, { stdio: 'pipe', cwd: new URL('..', import.meta.url).pathname }).toString();
const api = async (p, o = {}) => { const r = await fetch(SITE + p, o); return { status: r.status, body: await r.json().catch(() => null) }; };
const results = []; let failed = 0;
async function step(name, fn) {
  const t = Date.now();
  try { await fn(); results.push(`PASS ${name} (${Date.now() - t} ms)`); }
  catch (e) { failed++; results.push(`FAIL ${name}: ${e.message.split('\n').slice(0, 8).join(' | ')}`); await globalThis.admin?.screenshot({ path: OUT + 'fail-' + failed + '.png', fullPage: true }).catch(() => {}); }
  console.log(results.at(-1));
}

// ---- reset: the site starts with no cards ----
sh(`npx wrangler d1 execute cards-db --local --command "DROP TABLE IF EXISTS cards"`);
sh(`npx wrangler d1 execute cards-db --local --file schema.sql`);

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
async function newPage(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 }, ...opts });
  const p = await ctx.newPage();
  p.on('pageerror', e => errors.push(`${p.url()}: ${e.message}`));
  p.on('console', m => { if (m.type() === 'error' && !/401|404 \(Not Found\)/.test(m.text())) errors.push(`${p.url()}: ${m.text()}`); });
  return p;
}
// average brightness + spread of the middle of the canvas, from a screenshot
async function canvasStats(page) {
  const buf = await page.locator('#gl').screenshot();
  return page.evaluate(async b64 => {
    const img = new Image(); img.src = 'data:image/png;base64,' + b64; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(img.width * .4, img.height * .3, img.width * .2, img.height * .3).data;
    let s = 0, s2 = 0, red = 0, n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) { const v = (d[i] + d[i + 1] + d[i + 2]) / 3; s += v; s2 += v * v; red += d[i] - (d[i + 1] + d[i + 2]) / 2; }
    return { mean: s / n, sd: Math.sqrt(s2 / n - (s / n) ** 2), red: red / n };
  }, buf.toString('base64'));
}

const page = await newPage();
const SETS = FX + 'sets/';
const idle = p => p.waitForFunction(() => document.querySelectorAll('.qi').length && ![...document.querySelectorAll('.qi')].some(q => /waiting|processing/.test(q.className)), null, { timeout: 60000 });
const tile = (p, name) => p.locator('.qi', { has: p.locator(`.m-name[value="${name}"]`) });
const cardByName = async q => (await api('/api/cards?q=' + encodeURIComponent(q))).body.cards[0];

await step('site starts empty', async () => {
  await page.goto(SITE + '/');
  await page.locator('#empty:not([hidden])').waitFor();
  assert.match(await page.locator('#empty').textContent(), /No cards yet/);
  assert.equal((await api('/api/cards')).body.total, 0);
});
await step('admin API refuses requests without the token', async () => {
  assert.equal((await api('/api/admin/check')).status, 401);
  assert.equal((await api('/api/admin/cards', { method: 'POST', headers: { authorization: 'Bearer nope-nope-nope' }, body: new FormData() })).status, 401);
});

const admin = await newPage(); globalThis.admin = admin;
await step('admin sign-in rejects a wrong token, accepts the right one', async () => {
  await admin.goto(SITE + '/admin.html');
  await admin.fill('#token', 'wrong-token-value'); await admin.click('#loginForm button');
  await admin.locator('#loginErr', { hasText: 'not right' }).waitFor();
  await admin.fill('#token', TOKEN); await admin.click('#loginForm button');
  await admin.locator('#app:not([hidden])').waitFor();
  await admin.locator('#mStatus', { hasText: 'No cards yet' }).waitFor();
});

const setFiles = ['TST-001 Glossy', 'TST-001 Glossy back', 'TST-002 Spot', 'TST-003 Matte'].flatMap(n => [1, 2, 3].map(i => `${SETS}${n} ${i}.jpg`));
await step('3-photo sets: grouped by file name, main photo picked, shine measured', async () => {
  await admin.setInputFiles('#files', setFiles.slice().reverse());      // order shuffled on purpose
  await idle(admin);
  assert.equal(await admin.locator('.qi').count(), 3, 'expected 3 cards from 12 photos');
  for (const [num, name, nb] of [['TST-001', 'Glossy', 3], ['TST-002', 'Spot', 0], ['TST-003', 'Matte', 0]]) {
    const q = admin.locator('.qi').filter({ has: admin.locator(`.m-number`) }).nth(Number(num.slice(-1)) - 1);
    assert.equal(await q.locator('.m-number').inputValue(), num);
    assert.equal(await q.locator('.m-name').inputValue(), name);
    assert.equal(await q.locator('.chip').textContent(), 'Ready', `${name}: ${await q.locator('.er').textContent()}`);
    assert.equal(await q.locator('.strip[data-side=front] .shot:not(.shine)').count(), 3);
    assert.equal(await q.locator('.strip[data-side=back] .shot:not(.shine)').count(), nb);
    // the straight-down photo (file "… 1.jpg") must be the main one
    assert.match(await q.locator('.strip[data-side=front] .shot', { has: admin.locator('.badge.main') }).locator('img').getAttribute('title'), / 1\.jpg$/);
    assert.equal(await q.locator('.strip[data-side=front] .shot.shine').count(), 1);
    assert.equal(await q.locator('.strip[data-side=front] .badge.main:visible').count(), 1, 'Main badge not shown');
    assert.equal(await q.locator('.strip[data-side=front] button.main:visible').count(), 2, 'only the angled photos get a Main button');
  }
  const notes = await admin.locator('.strip[data-side=front] .note').allTextContents();
  assert.match(notes[0], /^Shine \d+%/); assert.match(notes[1], /^Shine \d+%/); assert.match(notes[2], /matte/);
  assert.match(await admin.locator('.qi').nth(0).locator('.strip[data-side=back] .note').textContent(), /^Shine/);
  assert.equal(await admin.locator('.qi').nth(1).locator('.strip[data-side=back] .note').textContent(), 'Standard back');
  await admin.screenshot({ path: OUT + 'admin-sets.png', fullPage: true });
});
await step('upload the 3 sets: shine maps stored, finish set from the photos', async () => {
  assert.equal(await admin.locator('#uploadAll').textContent(), 'Upload 3 cards');
  await admin.click('#uploadAll');
  await admin.locator('#qStatus', { hasText: 'Uploaded 3 cards.' }).waitFor({ timeout: 30000 });
  const g = await cardByName('Glossy'), s = await cardByName('Spot'), m = await cardByName('Matte');
  assert.equal(g.finish, 'gloss'); assert.equal(s.finish, 'gloss'); assert.equal(m.finish, 'matte');
  assert.ok(g.shine && g.back && g.backMask && g.backShine, 'Glossy should have front shine and its own back with shine');
  assert.ok(s.shine && !s.back && !s.backShine, 'Spot uses the standard back');
  for (const u of [g.shine, g.backShine, s.shine, m.shine]) assert.equal((await fetch(SITE + u)).status, 200);
});
let spotId;
await step('shine maps match the real shiny areas', async () => {
  const report = [];
  for (const [name, set] of [['Glossy', 'TST-001 Glossy'], ['Spot', 'TST-002 Spot'], ['Matte', 'TST-003 Matte']]) {
    const c = await cardByName(name); if (name === 'Spot') spotId = c.id;
    const truth = readFileSync(SETS + 'truth/' + set + '.png').toString('base64');
    const r = await page.evaluate(async ([url, t]) => {
      const load = async src => { const i = new Image(); i.src = src; await i.decode(); const c = document.createElement('canvas'); c.width = 450; c.height = 629; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 450, 629); return g.getImageData(0, 0, 450, 629).data; };
      const S = await load(url), T = await load('data:image/png;base64,' + t);
      let hi = 0, nh = 0, lo = 0, nl = 0;
      for (let i = 0; i < 450 * 629; i++) { const x = i % 450, y = (i / 450) | 0; if (x < 25 || y < 25 || x > 425 || y > 604) continue;
        if (T[i * 4] > 128) { hi += S[i * 4] / 255; nh++; } else { lo += S[i * 4] / 255; nl++; } }
      return { shiny: nh ? hi / nh : null, matte: nl ? lo / nl : null };
    }, [SITE + c.shine, truth]);
    report.push(`${name}: shiny areas ${r.shiny?.toFixed(2) ?? '-'}, matte areas ${r.matte?.toFixed(2) ?? '-'}`);
    if (r.shiny !== null) assert.ok(r.shiny > 0.5, `${name}: shiny areas read only ${r.shiny.toFixed(2)}`);
    if (r.matte !== null) assert.ok(r.matte < 0.2, `${name}: matte areas read ${r.matte.toFixed(2)}`);
  }
  results.push('     ' + report.join(' · '));
});
await step('card page renders a card with its own shine map', async () => {
  await page.goto(SITE + '/');
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 3);
  await page.screenshot({ path: OUT + 'gallery.png' });
  await page.locator('.tile', { hasText: 'Spot' }).click();
  await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 30000 });
  assert.match(await page.locator('#meta').textContent(), /TST-002 · Shine from photos/);
  await page.waitForTimeout(1200);
  const s = await canvasStats(page);
  assert.ok(s.mean > 30 && s.sd > 10, `card area looks blank (mean ${s.mean.toFixed(1)}, spread ${s.sd.toFixed(1)})`);
  await page.screenshot({ path: OUT + 'card-front.png' });
});
await step('card page controls change the render', async () => {
  await page.click('#sway'); await page.waitForTimeout(800);
  const a = await canvasStats(page);
  await page.locator('#light').fill('120'); await page.waitForTimeout(600);
  const b = await canvasStats(page);
  assert.ok(Math.abs(a.mean - b.mean) > 0.5 || Math.abs(a.sd - b.sd) > 0.5, 'moving the light changed nothing');
  await page.click('#flip'); await page.waitForTimeout(1500);
  await page.screenshot({ path: OUT + 'card-back.png' });
  const c = await canvasStats(page);
  assert.ok(c.red > 60 && c.red > b.red + 20, `flip did not show the red back (redness ${b.red.toFixed(0)} -> ${c.red.toFixed(0)})`);
  await page.locator('#spin').fill('60'); await page.waitForTimeout(700);
  assert.notEqual(await page.locator('#turnV').textContent(), '0°');
  await page.click('#reset');
  assert.equal(await page.locator('#spinV').textContent(), 'Off');
});
await step('own back with its shine map shows when flipped', async () => {
  const g = await cardByName('Glossy');
  await page.goto(SITE + '/card.html?id=' + g.id);
  await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 30000 });
  await page.click('#flip'); await page.waitForTimeout(1500);
  const s = await canvasStats(page);
  assert.ok(s.mean > 30, 'back looks blank');
  await page.screenshot({ path: OUT + 'own-back.png' });
});
await step('missing card shows a message, not a crash', async () => {
  await page.goto(SITE + '/card.html?id=does-not-exist');
  await page.waitForFunction(() => document.body.dataset.ready === 'error');
  assert.match(await page.locator('#msg').textContent(), /not found/i);
});

await step('single photos: number + name from file name, handheld photo flagged', async () => {
  await admin.click('#clearDone');
  await admin.selectOption('#mode', 'one');
  await admin.setInputFiles('#files', [FX + 'fronts/BP01-012 Ultraman Geed.jpg', FX + 'fronts/IMG_2041.jpg']);
  await idle(admin);
  const q1 = admin.locator('.qi').nth(0), q2 = admin.locator('.qi').nth(1);
  assert.equal(await q1.locator('.chip').textContent(), 'Ready');
  assert.equal(await q1.locator('.m-number').inputValue(), 'BP01-012');
  assert.equal(await q1.locator('.m-name').inputValue(), 'Ultraman Geed');
  assert.match(await q1.locator('.strip[data-side=front] .note').textContent(), /One photo/);
  assert.equal(await q2.locator('.m-name').inputValue(), '', 'camera file name should not become the card name');
  assert.equal(await q2.locator('.chip').textContent(), 'Check corners', 'handheld photo with a busy background should be flagged');
  assert.equal(await admin.locator('#uploadAll').textContent(), 'Upload 1 card');
});
await step('corner editor: drag a corner and save', async () => {
  const q2 = admin.locator('.qi').nth(1);
  await q2.locator('.shot .corners').click();
  await admin.locator('#editor[open]').waitFor();
  const box = await admin.locator('#edCanvas').boundingBox();
  await admin.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.15);
  await admin.mouse.down(); await admin.mouse.move(box.x + box.width * 0.12, box.y + box.height * 0.12, { steps: 4 }); await admin.mouse.up();
  await admin.screenshot({ path: OUT + 'admin-editor.png' });
  await admin.click('#edSave');
  await admin.waitForFunction(() => !document.getElementById('editor').open);
  await idle(admin);
  assert.equal(await q2.locator('.chip').textContent(), 'Ready');
  await q2.locator('.m-name').fill('Ultraman Zero');
  await admin.locator('.qi').nth(0).locator('.m-finish').selectOption('matte');
  await admin.click('#uploadAll');
  await admin.locator('#qStatus', { hasText: 'Uploaded 2 cards.' }).waitFor({ timeout: 30000 });
  const geed = await cardByName('Ultraman Geed'), zero = await cardByName('Ultraman Zero');
  assert.equal(geed.finish, 'matte'); assert.equal(geed.shine, null);
  assert.equal(zero.finish, 'gloss', 'a 1-photo card uses the page default (Reflection)');
  const bytes = (await (await fetch(SITE + geed.front)).arrayBuffer()).byteLength; assert.ok(bytes > 50000 && bytes < 1500000, 'front size ' + bytes);
});
await step('photo strip: add a photo, main moves to the straightest, set main, remove', async () => {
  await admin.click('#clearDone');
  await admin.selectOption('#mode', 'all');
  await admin.setInputFiles('#files', [`${SETS}TST-002 Spot 2.jpg`, `${SETS}TST-002 Spot 3.jpg`]);
  await idle(admin);
  const q = admin.locator('.qi').first(), mainTitle = () => q.locator('.strip[data-side=front] .shot', { has: admin.locator('.badge.main') }).locator('img').getAttribute('title');
  assert.equal(await q.locator('.strip[data-side=front] .shot:not(.shine)').count(), 2);
  await q.locator('.strip[data-side=front] .add input').setInputFiles(`${SETS}TST-002 Spot 1.jpg`);
  await idle(admin);
  assert.equal(await q.locator('.strip[data-side=front] .shot:not(.shine)').count(), 3);
  assert.equal(await mainTitle(), 'TST-002 Spot 1.jpg');
  assert.equal(await q.locator('.strip[data-side=front] .add').count(), 0, 'no more than 3 photos');
  await q.locator('.strip[data-side=front] .shot').nth(0).locator('button.main').click();
  await idle(admin);
  assert.equal(await mainTitle(), 'TST-002 Spot 2.jpg');
  await q.locator('.strip[data-side=front] .shot').nth(0).locator('button.x').click();
  await idle(admin);
  assert.equal(await q.locator('.strip[data-side=front] .shot:not(.shine)').count(), 2);
  assert.equal(await mainTitle(), 'TST-002 Spot 1.jpg');
  await q.locator('.strip[data-side=back] .add input').setInputFiles(`${SETS}TST-001 Glossy back 1.jpg`);
  await idle(admin);
  assert.equal(await q.locator('.strip[data-side=back] .shot:not(.shine)').count(), 1);
  // a photo of the standard red back is recognised: the clean built-in back is used instead
  await q.locator('.strip[data-side=back] .shot').nth(0).locator('button.x').click(); await idle(admin);
  await q.locator('.strip[data-side=back] .add input').setInputFiles(`${FX}back_photo.jpg`);
  await idle(admin);
  assert.equal(await q.locator('.strip[data-side=back] .note').textContent(), 'Standard back found: uses the clean built-in back');
  await admin.screenshot({ path: OUT + 'admin-strip.png', fullPage: true });
  await q.locator('.rm').click();
  assert.equal(await admin.locator('.qi').count(), 0);
});
await step('manage: edit and delete a card (images removed too)', async () => {
  await admin.fill('#mq', 'Ultraman Zero');
  await admin.waitForFunction(() => document.querySelectorAll('.mrow').length === 1 && document.querySelector('.mrow input').value === 'Ultraman Zero');
  const row = admin.locator('.mrow').first();
  await row.locator('input[aria-label=Rarity]').fill('UC');
  await row.locator('button', { hasText: 'Save' }).click();
  await row.locator('button', { hasText: 'Saved' }).waitFor();
  const before = (await api('/api/cards?q=Ultraman%20Zero&rarity=UC')).body;
  assert.equal(before.total, 1);
  const front = before.cards[0].front;
  admin.once('dialog', d => d.accept());
  await row.locator('button', { hasText: 'Delete' }).click();
  await admin.waitForFunction(() => !document.querySelectorAll('.mrow').length);
  assert.equal((await api('/api/cards?q=Ultraman%20Zero')).body.total, 0);
  assert.equal((await fetch(SITE + front)).status, 404);
  const g = await cardByName('Glossy');
  await admin.fill('#mq', 'Glossy');
  await admin.waitForFunction(() => document.querySelectorAll('.mrow').length === 1);
  admin.once('dialog', d => d.accept());
  await admin.locator('.mrow button', { hasText: 'Delete' }).click();
  await admin.waitForFunction(() => !document.querySelectorAll('.mrow').length);
  for (const u of [g.front, g.shine, g.back, g.backShine]) assert.equal((await fetch(SITE + u)).status, 404, u + ' still there');
});

await step('scale: 2,000 cards — paging, search and infinite scroll', async () => {
  const keys = (await api('/api/cards?q=Spot')).body.cards[0];
  const tk = keys.thumb.replace('/img/', ''), fk = keys.front.replace('/img/', '');
  const base = (await api('/api/cards')).body.total;
  let sql = '';
  const fins = ['gloss', 'matte'], rar = ['C', 'U', 'R', 'RR', 'RRR'];
  for (let i = 0; i < 2000; i++) sql += `INSERT INTO cards VALUES ('bulk-${i}','Bulk Card ${i}','BLK-${String(i).padStart(4, '0')}','BLK','Ultraman Test','${rar[i % 5]}','${fins[i % 2]}','${fk}','${tk}',NULL,NULL,NULL,NULL,${1700000000000 + i});\n`;
  writeFileSync(OUT + 'bulk.sql', sql);
  sh(`npx wrangler d1 execute cards-db --local --file test/out/bulk.sql`);
  let t = Date.now(); const all = (await api('/api/cards?limit=48')).body; const tList = Date.now() - t;
  assert.equal(all.total, 2000 + base); assert.equal(all.cards.length, 48); assert.equal(all.next, 48);
  t = Date.now(); const s = (await api('/api/cards?q=BLK-1234')).body; const tSearch = Date.now() - t;
  assert.equal(s.total, 1);
  const last = (await api('/api/cards?offset=2000&limit=48')).body; assert.equal(last.cards.length, base); assert.equal(last.next, null);
  results.push(`     list ${tList} ms, search ${tSearch} ms (local)`);
  await page.goto(SITE + '/');
  await page.waitForFunction(() => document.querySelectorAll('.tile').length >= 48);
  assert.match(await page.locator('#count').textContent(), new RegExp((2000 + base).toLocaleString('en-US') + ' cards'));
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 20000); await page.waitForTimeout(500); }
  const n = await page.locator('.tile').count();
  assert.ok(n >= 144, 'infinite scroll loaded only ' + n);
  results.push(`     gallery loaded ${n} tiles after scrolling`);
});

await step('phone layout: no sideways scrolling', async () => {
  const p = await newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  for (const path of ['/', '/card.html?id=' + spotId, '/admin.html']) {
    await p.goto(SITE + path); await p.waitForTimeout(path.startsWith('/card') ? 2500 : 800);
    const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(over <= 0, `${path} is ${over}px too wide`);
    await p.screenshot({ path: OUT + 'phone' + path.replace(/[^a-z]/g, '_').slice(0, 12) + '.png' });
  }
  await p.context().close();
});

await step('no JavaScript errors on any page', async () => { assert.deepEqual(errors, []); });

await browser.close();
console.log('\n' + results.join('\n'));
console.log(failed ? `\n${failed} FAILED` : '\nALL PASSED');
process.exit(failed ? 1 : 0);
