// End-to-end test against a running local site (npm run dev).
// Resets the LOCAL database, seeds 2 cards, then drives the gallery, card viewer and admin in Chromium.
// Usage: ADMIN_TOKEN=... node test/e2e.mjs
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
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
  catch (e) { failed++; results.push(`FAIL ${name}: ${e.message.split('\n')[0]}`); }
  console.log(results.at(-1));
}

// ---- reset + seed ----
sh(`npx wrangler d1 execute cards-db --local --command "DROP TABLE IF EXISTS cards"`);
sh(`npx wrangler d1 execute cards-db --local --file schema.sql`);
sh(`ADMIN_TOKEN=${TOKEN} SITE=${SITE} node scripts/seed.mjs`);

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

await step('gallery lists the 2 seeded cards', async () => {
  await page.goto(SITE + '/');
  await page.locator('.tile').nth(1).waitFor();
  assert.equal(await page.locator('.tile').count(), 2);
  assert.match(await page.locator('#count').textContent(), /^2 cards$/);
  await page.waitForFunction(() => [...document.querySelectorAll('.tile img')].every(i => i.complete && i.naturalWidth > 0));
  await page.screenshot({ path: OUT + 'gallery.png' });
});
await step('gallery search, filters and shareable URL', async () => {
  await page.fill('#q', 'zero');
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 1);
  assert.match(await page.locator('.tile .nm').textContent(), /Zero/);
  assert.match(page.url(), /q=zero/);
  await page.fill('#q', '');
  await page.selectOption('#finish', 'gloss');
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 2);
  await page.selectOption('#finish', 'matte');
  await page.locator('#empty:not([hidden])').waitFor();
  await page.selectOption('#finish', '');
  assert.ok((await page.locator('#rarity option').allTextContents()).includes('RRR (1)'));
  await page.selectOption('#rarity', 'C');
  await page.waitForFunction(() => document.querySelectorAll('.tile').length === 1 && /Zero/.test(document.querySelector('.tile .nm').textContent));
  await page.goto(SITE + '/?q=nothing-matches');
  await page.locator('#empty:not([hidden])').waitFor();
  assert.match(await page.locator('#empty').textContent(), /No cards match/);
});

let geedId;
await step('card page renders the 3D card', async () => {
  geedId = (await api('/api/cards?q=geed')).body.cards[0].id;
  await page.goto(SITE + '/');
  await page.locator('.tile', { hasText: 'Geed' }).click();
  await page.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 30000 });
  assert.equal(await page.title(), 'Ultraman Geed — Galaxy Rising');
  assert.match(await page.locator('#meta').textContent(), /RRR · Reflection/);
  await page.waitForTimeout(1200);
  const s = await canvasStats(page);
  assert.ok(s.mean > 30 && s.sd > 15, `card area looks blank (mean ${s.mean.toFixed(1)}, spread ${s.sd.toFixed(1)})`);
  await page.screenshot({ path: OUT + 'card-front.png' });
});
await step('card page controls change the render', async () => {
  await page.click('#sway');                 // stop the sway so frames are comparable
  await page.waitForTimeout(800);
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
await step('missing card shows a message, not a crash', async () => {
  await page.goto(SITE + '/card.html?id=does-not-exist');
  await page.waitForFunction(() => document.body.dataset.ready === 'error');
  assert.match(await page.locator('#msg').textContent(), /not found/i);
});

await step('admin API refuses requests without the token', async () => {
  assert.equal((await api('/api/admin/check')).status, 401);
  assert.equal((await api('/api/admin/cards/' + geedId, { method: 'DELETE', headers: { authorization: 'Bearer nope-nope-nope' } })).status, 401);
  assert.equal((await api('/api/cards/' + geedId)).status, 200, 'card was deleted without a token');
});

const admin = await newPage();
await step('admin sign-in rejects a wrong token, accepts the right one', async () => {
  await admin.goto(SITE + '/admin.html');
  await admin.fill('#token', 'wrong-token-value'); await admin.click('#loginForm button');
  await admin.locator('#loginErr', { hasText: 'not right' }).waitFor();
  await admin.fill('#token', TOKEN); await admin.click('#loginForm button');
  await admin.locator('#app:not([hidden])').waitFor();
  await admin.locator('.mrow').nth(1).waitFor();
  assert.equal(await admin.locator('.mrow').count(), 2);
});
await step('batch: fronts only — detects card, reads number + name from file name', async () => {
  await admin.setInputFiles('#files', [FX + 'fronts/BP01-012 Ultraman Geed.jpg', FX + 'fronts/IMG_2041.jpg']);
  await admin.waitForFunction(() => document.querySelectorAll('.qi').length === 2 && ![...document.querySelectorAll('.qi')].some(q => /waiting|processing/.test(q.className)), null, { timeout: 30000 });
  const q1 = admin.locator('.qi').nth(0), q2 = admin.locator('.qi').nth(1);
  assert.equal(await q1.locator('.chip').textContent(), 'Card found');
  assert.equal(await q1.locator('.m-number').inputValue(), 'BP01-012');
  assert.equal(await q1.locator('.m-name').inputValue(), 'Ultraman Geed');
  assert.equal(await q2.locator('.m-name').inputValue(), '', 'camera file name should not become the card name');
  assert.equal(await q2.locator('.chip').textContent(), 'Check corners', 'handheld photo with a busy background should be flagged');
  assert.equal(await admin.locator('#uploadAll').textContent(), 'Upload 1 card');
  await admin.screenshot({ path: OUT + 'admin-queue.png', fullPage: true });
});
await step('corner editor: drag a corner and save', async () => {
  const q2 = admin.locator('.qi').nth(1);
  await q2.locator('.edit').click();
  await admin.locator('#editor[open]').waitFor();
  const box = await admin.locator('#edCanvas').boundingBox();
  // drag whichever corner is nearest the top-left a little
  await admin.mouse.move(box.x + box.width * 0.15, box.y + box.height * 0.15);
  await admin.mouse.down(); await admin.mouse.move(box.x + box.width * 0.12, box.y + box.height * 0.12, { steps: 4 }); await admin.mouse.up();
  await admin.screenshot({ path: OUT + 'admin-editor.png' });
  await admin.click('#edSave');
  await admin.waitForFunction(() => !document.getElementById('editor').open);
  assert.equal(await q2.locator('.chip').textContent(), 'Card found');
  await q2.locator('.m-name').fill('Ultraman Zero');
  await q2.locator('.m-finish').selectOption('gloss');
  await admin.locator('.qi').nth(0).locator('.m-finish').selectOption('matte');
  assert.equal(await admin.locator('#uploadAll').textContent(), 'Upload 2 cards');
});
await step('batch upload saves both cards', async () => {
  await admin.click('#uploadAll');
  await admin.locator('#qStatus', { hasText: 'Uploaded 2 cards.' }).waitFor({ timeout: 30000 });
  const d = (await api('/api/cards?q=BP01-012')).body;
  assert.equal(d.total, 1); assert.equal(d.cards[0].finish, 'matte'); assert.equal(d.cards[0].back, null);
  assert.equal((await api('/api/cards')).body.total, 4);
  const img = await fetch(SITE + d.cards[0].front); assert.equal(img.status, 200);
  const bytes = (await img.arrayBuffer()).byteLength; assert.ok(bytes > 50000 && bytes < 1500000, 'front size ' + bytes);
});
await step('batch: front + back pairs keep their own back', async () => {
  await admin.click('#clearDone');
  await admin.selectOption('#mode', 'pairs');
  await admin.setInputFiles('#files', [FX + 'pairs/geed-2.jpg', FX + 'pairs/geed-1.jpg']);   // order shuffled on purpose
  await admin.waitForFunction(() => document.querySelectorAll('.qi').length === 1 && /ready|check/.test(document.querySelector('.qi').className), null, { timeout: 30000 });
  assert.match(await admin.locator('.qi .fn').textContent(), /geed-1\.jpg \+ geed-2\.jpg/);
  await admin.locator('.qi .m-name').fill('Geed with own back');
  await admin.click('#uploadAll');
  await admin.locator('#qStatus', { hasText: 'Uploaded 1 card.' }).waitFor({ timeout: 30000 });
  const c = (await api('/api/cards?q=own%20back')).body.cards[0];
  assert.ok(c.back && c.backMask, 'back images missing');
  assert.equal((await fetch(SITE + c.backMask)).status, 200);
  const p = await newPage();
  await p.goto(SITE + '/card.html?id=' + c.id);
  await p.waitForFunction(() => document.body.dataset.ready === '1', null, { timeout: 30000 });
  await p.click('#flip'); await p.waitForTimeout(1500);
  await p.screenshot({ path: OUT + 'uploaded-back.png' });
  await p.context().close();
});
await step('manage: edit and delete a card (images removed too)', async () => {
  await admin.fill('#mq', 'Ultraman Zero');
  await admin.waitForFunction(() => [...document.querySelectorAll('.mrow input')].some(i => i.value === 'Ultraman Zero'));
  const idx = await admin.evaluate(() => [...document.querySelectorAll('.mrow')].findIndex(r => r.querySelector('input[aria-label=Name]').value === 'Ultraman Zero'));
  assert.ok(idx >= 0, 'row not found');
  const row = admin.locator('.mrow').nth(idx);
  await row.locator('input[aria-label=Rarity]').fill('UC');
  await row.locator('button', { hasText: 'Save' }).click();
  await row.locator('button', { hasText: 'Saved' }).waitFor();
  const before = (await api('/api/cards?q=Ultraman%20Zero&rarity=UC')).body;
  assert.equal(before.total, 1);
  const front = before.cards[0].front;
  admin.once('dialog', d => d.accept());
  await row.locator('button', { hasText: 'Delete' }).click();
  await admin.waitForFunction(() => ![...document.querySelectorAll('.mrow input')].some(i => i.value === 'Ultraman Zero'));
  assert.equal((await api('/api/cards?q=Ultraman%20Zero&rarity=UC')).body.total, 0);
  assert.equal((await fetch(SITE + front)).status, 404);
});

await step('scale: 2,000 cards — paging, search and infinite scroll', async () => {
  const keys = (await api('/api/cards?q=Wide')).body.cards[0];
  const tk = keys.thumb.replace('/img/', ''), fk = keys.front.replace('/img/', '');
  let sql = '';
  const fins = ['gloss', 'matte'], rar = ['C', 'U', 'R', 'RR', 'RRR'];
  for (let i = 0; i < 2000; i++) sql += `INSERT INTO cards VALUES ('bulk-${i}','Bulk Card ${i}','BLK-${String(i).padStart(4, '0')}','BLK','Ultraman Test','${rar[i % 5]}','${fins[i % 2]}','${fk}','${tk}',NULL,NULL,${1700000000000 + i});\n`;
  writeFileSync(OUT + 'bulk.sql', sql);
  sh(`npx wrangler d1 execute cards-db --local --file test/out/bulk.sql`);
  let t = Date.now(); const all = (await api('/api/cards?limit=48')).body; const tList = Date.now() - t;
  assert.equal(all.total, 2004); assert.equal(all.cards.length, 48); assert.equal(all.next, 48);
  t = Date.now(); const s = (await api('/api/cards?q=BLK-1234')).body; const tSearch = Date.now() - t;
  assert.equal(s.total, 1);
  const last = (await api('/api/cards?offset=2000&limit=48')).body; assert.equal(last.cards.length, 4); assert.equal(last.next, null);
  results.push(`     list ${tList} ms, search ${tSearch} ms (local)`);
  await page.goto(SITE + '/');
  await page.waitForFunction(() => document.querySelectorAll('.tile').length >= 48);
  assert.match(await page.locator('#count').textContent(), /2,004 cards/);
  for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, 20000); await page.waitForTimeout(500); }
  const n = await page.locator('.tile').count();
  assert.ok(n >= 144, 'infinite scroll loaded only ' + n);
  results.push(`     gallery loaded ${n} tiles after scrolling`);
});

await step('phone layout: no sideways scrolling', async () => {
  const p = await newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  for (const path of ['/', '/card.html?id=' + geedId, '/admin.html']) {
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
