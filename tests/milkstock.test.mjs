// Milk stock refresh (Dec 17): Fridge / Freezer bands that fold, "Amount first" rows, Colostrum tab in the same style,
// Milk stock settings in Sergio's order (Row size, How it works, Freezer list, Show on each bag, Bag codes, Extras),
// own bag codes (start, side, place letter), one bag's code from the bag card, time of day as coloured words.
// Run: emulator + `node scripts/serve.mjs` must be running.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, colorScheme: 'light' };
const browser = await chromium.launch();
const A = await (await browser.newContext(phone)).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).first().isVisible().catch(() => false);
const count = sel => A.locator(sel).count();
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const set = (fid, id, v) => A.evaluate(async ([f, i, x]) => { (await import('./js/opts.js')).setOpt(f, i, x); (await import('./js/core.js')).render(); }, [fid, id, v]);
const page = id => A.evaluate(async id => { const c = await import('./js/core.js'); c.S.featPage = id; c.S.view = 'feature'; c.render(); window.scrollTo(0, 0); }, id);
const view = v => A.evaluate(async v => { const c = await import('./js/core.js'); c.S.view = v; c.render(); window.scrollTo(0, 0); }, v);
const ymd = days => { const d = new Date(); d.setDate(d.getDate() + days); return d.toLocaleDateString('en-CA'); };
const milk = () => A.evaluate(async () => (await import('./js/core.js')).S.milk);

await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', ymd(-60)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.evaluate(async () => { const f = await import('./js/features.js'); f.setOn?.('pumping', true); });

// ── Bags: fridge (one use soon, one partly used, one expired), defrosted, freezer ──
await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'); const now = Date.now(), H = 36e5, D = 24 * H;
  const bag = (id, f) => db.saveMilk(id, { side: 'left', container: 'bag', note: '', deleted: false, discarded: false, thawedAt: null, by: c.S.me, createdAt: now, ...f });
  bag('ms1', { code: 'L-059-B', place: 'fridge', ml: 65, left: 50, pumpedAt: now - 3.6 * D });
  bag('ms2', { code: 'R-060-B', side: 'right', place: 'fridge', ml: 70, left: 70, pumpedAt: now - 1 * D, note: 'Before the doctor' });
  bag('ms3', { code: 'R-052-B', side: 'right', place: 'fridge', ml: 60, left: 60, pumpedAt: now - 4.5 * D });
  bag('ms4', { code: 'L-044-C', place: 'thawed', ml: 90, left: 90, pumpedAt: now - 12 * D, thawedAt: now - 13 * H });
  bag('ms5', { code: 'LR-041-C', side: 'both', place: 'freezer', ml: 150, left: 150, pumpedAt: now - 15 * D });
  bag('ms6', { code: 'R-045-C', side: 'right', place: 'freezer', ml: 100, left: 100, pumpedAt: now - 11 * D, container: 'bottle' }); });
await sleep(800); await view('stock'); await sleep(400);

// ── Bands and rows ──
check(await visible('.sband.fr:has-text("Fridge")') && await visible('.sband.fz:has-text("Freezer")'), 'Fridge (grey) and Freezer (icy blue) bands');
check((await text('.sband.fr')).includes('4 bags') && (await text('.sband.fr')).includes('use soon') && (await text('.sband.fr')).includes('1 expired'), `Fridge band: bag count, use soon, expired (${await text('.sband.fr')})`);
check((await text('.sband.fz')).includes('250 ml') && (await text('.sband.fz')).includes('2 bags'), `Freezer band: total and count (${await text('.sband.fz')})`);
check(await A.evaluate(() => getComputedStyle(document.querySelector('.sband.fr')).backgroundColor) === 'rgb(238, 240, 242)', 'Fridge band = the Colostrum button grey #eef0f2');
check(await A.evaluate(() => getComputedStyle(document.querySelector('.sband.fz')).backgroundColor) === 'rgb(225, 235, 243)', 'Freezer band = very light icy blue #e1ebf3');
check(!(await visible('[data-milk="ms5"]')) && (await A.locator('.sband.fz').getAttribute('aria-expanded')) === 'false', 'Freezer starts folded (Freezer list: Folded)');
await A.screenshot({ path: shots + '/ms-1-stock.png', fullPage: true });
await A.click('.sband.fz'); await sleep(200);
check(await visible('[data-milk="ms5"]') && await visible('[data-milk="ms6"]'), 'Tap the Freezer band: it opens');
check(await A.evaluate(() => getComputedStyle(document.querySelector('[data-milk="ms5"]')).backgroundColor) === 'rgb(242, 247, 251)', 'Freezer rows a lighter icy blue');
check(await A.evaluate(() => getComputedStyle(document.querySelector('[data-milk="ms2"]')).backgroundColor) === 'rgb(251, 251, 252)', 'Fridge rows off-white (no green)');
await A.click('.sband.fr'); await sleep(200);
check(!(await visible('[data-milk="ms1"]')), 'The Fridge band folds the same way');
await A.click('.sband.fr'); await sleep(200);
const r1 = await text('[data-milk="ms1"]');
check(/^50\s*of 65 ml/.test(r1), `Amount first: "50 of 65 ml" on the left (${r1})`);
check(await A.evaluate(() => { const r = document.querySelector('[data-milk="ms1"]'), a = r.querySelector('.amt').getBoundingClientRect(), c = r.querySelector('.top1 .code').getBoundingClientRect(), rr = r.getBoundingClientRect();
  return a.left < c.left && c.right > rr.right - 60 && c.top - rr.top < 20; }), 'Code at the top right');
check(await visible('[data-milk="ms1"] .ut.soon') && /Pumped \w{3},? (\d{1,2} \w{3}|\w{3} \d{1,2}), \d{1,2}:\d{2}\s?(AM|PM)/.test(r1), `Use within in amber, "Pumped Mon 14 Dec, 7:51 AM" (${r1})`);
check((await text('[data-milk="ms3"] .ut')).includes('Expired · check first') && await A.locator('[data-milk="ms3"].expired').count() === 1, 'Expired: "Expired · check first", red border');
check((await text('[data-milk="ms4"] .ut')).startsWith('Defrosted · use within') && await A.locator('[data-milk="ms4"].defrosted').count() === 1, 'Defrosted bag: light blue, "Defrosted · use within"');
check((await text('[data-milk="ms6"] .l2')).startsWith('Bottle') && /Use by (\d{1,2} \w{3}|\w{3} \d{1,2})/.test(await text('[data-milk="ms6"] .ut')), `Freezer bag: Bottle, "Use by 5 Jun" (${await text('[data-milk="ms6"]')})`);
check(await visible('[data-milk="ms1"] .tod') && /^(Morning|Afternoon|Night)$/.test(await text('[data-milk="ms1"] .tod')), 'Time of day as a coloured word');
check(!(await text('#app')).includes('Evening'), 'Evening is now Night');
check(!(await visible('[data-milk="ms2"] .note')) && !(await visible('[data-milk="ms2"] .by')), 'Note and Who pumped off by default');
await A.screenshot({ path: shots + '/ms-2-rows.png', fullPage: true });

// ── Show on each bag (this phone) ──
await set('milkstock', 'code', false); await sleep(200);
check(await count('.srow .code') === 0, 'Code unticked: rows lose the code');
await set('milkstock', 'code', true); await set('milkstock', 'note', true); await set('milkstock', 'who', true); await sleep(200);
check((await text('[data-milk="ms2"] .note')).includes('Before the doctor') && (await text('[data-milk="ms2"] .by')) === 'S', 'Note and Who pumped (S) when ticked');
await set('milkstock', 'note', false); await set('milkstock', 'who', false);
await set('milkstock', 'use', false); await sleep(200);
check(!(await visible('[data-milk="ms2"] .ut:not(:empty)')) && (await text('[data-milk="ms3"] .ut')).includes('Expired'), 'Use by unticked: gone, but Expired still says so (safety)');
await set('milkstock', 'use', true);
await set('milkstock', 'rowSize', 'compact'); await sleep(200);
check(await count('.srow.compact') >= 4 && /left$/.test(await text('[data-milk="ms2"] .ut')), `Compact: one line, "36 h left" (${await text('[data-milk="ms2"]')})`);
await A.screenshot({ path: shots + '/ms-3-compact.png', fullPage: true });
await set('milkstock', 'rowSize', 'comfortable');

// ── Settings page order ──
await page('milkstock'); await sleep(300);
const secs = await A.locator('#app .opt-sec h3').allTextContents();
check(JSON.stringify(secs) === JSON.stringify(['Row size', 'How it works', 'Freezer list', 'Show on each bag', 'Bag codes', 'Extras']), `Settings order: ${secs.join(' · ')}`);
check(!(await visible('[data-optin="milkstock|prefix"]')), 'Bag codes starts folded');
await A.click('[data-optfold="milkstock|codes"]'); await sleep(200);
check((await text('.code-prev b')) === 'L-059-B', `Bag codes open: preview L-059-B (${await text('.code-prev b')})`);
await A.fill('[data-optin="milkstock|prefix"]', 'sm'); await A.press('[data-optin="milkstock|prefix"]', 'Enter'); await sleep(300);
check((await text('.code-prev b')) === 'SM-L-059-B', `Own start SM: preview SM-L-059-B (${await text('.code-prev b')})`);
await A.screenshot({ path: shots + '/ms-4-settings.png', fullPage: true });
await A.click('[data-opt="milkstock|cside|!"]'); await sleep(200);
check((await text('.code-prev b')) === 'SM-059-B', 'Side off: SM-059-B');
await A.click('[data-opt="milkstock|cplace|!"]'); await sleep(200);
check((await text('.code-prev b')) === 'SM-059', 'Place letter off: SM-059');

// ── A pump saved with those codes ──
const savePump = (leftBags, right = 0) => A.evaluate(async ([lb, r]) => { const p = (await import('./js/features/pumping.js')).default, c = await import('./js/core.js');
  const ml = lb.reduce((a, b) => a + b.ml, 0);
  c.openSheet('pump', { past: true, sessionId: null, pStart: Date.now() - 900e3, pEnd: Date.now(), sides: { left: { ml, min: 15, open: true, bags: lb }, right: { ml: r, min: 15, open: r > 0, bags: [{ ml: r, place: 'fridge', container: 'bag' }] } }, combo: { open: false, bags: [{ ml: 0, place: 'fridge', container: 'bag' }] }, note: '' });
  await p.actions.savepump(); }, [leftBags, right]);
await savePump([{ ml: 60, place: 'fridge', container: 'bag' }], 40); await sleep(2500);
let codes = (await milk()).filter(p => p.createdAt > Date.now() - 60e3 && /^SM-/.test(p.code)).map(p => p.code).sort();
check(codes.length === 2 && codes.every(c => /^SM-\d{3}$/.test(c)) && codes[0] !== codes[1], `Side and place off: SM-001, SM-002, one count for both sides (${codes})`);
await A.evaluate(async () => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(); });
await A.click('[data-opt="milkstock|cplace|!"]'); await A.click('[data-opt="milkstock|cside|!"]'); await sleep(200);
await savePump([{ ml: 60, place: 'fridge', container: 'bag' }, { ml: 50, place: 'freezer', container: 'bag' }]); await sleep(2500);
codes = (await milk()).filter(p => /^SM-L-/.test(p.code)).map(p => p.code).sort();
check(codes.length === 2 && /^SM-L-\d{3}-B$/.test(codes[0]) && /^SM-L-\d{3}-C$/.test(codes[1]), `Side and place back on: SM-L-001-B, SM-L-001-C (${codes})`);
await A.evaluate(async () => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(); });
check(await A.evaluate(async () => { const L = await import('./js/logic.js'); return L.pumpCode('left', 7) === 'L-007' && L.bagCodes('L-007', [{ place: 'fridge' }]).join() === 'L-007-B' && L.bagCodes('N-007', [{ place: 'fridge' }, { place: 'freezer' }], false).join() === 'N-007-1,N-007-2'; }), 'Default codes unchanged; several bags without place letter get -1, -2');
await set('milkstock', 'prefix', '');

// ── One bag's own code ──
await view('stock'); await sleep(300);
await A.click('[data-milk="ms2"]'); await sleep(300);
check(await visible('#sheet #mk-code'), 'Bag card: Code field');
await A.fill('#mk-code', 'R-052-B'); await A.click('[data-act="savemilk"]'); await sleep(300);
check(await visible('#toast:has-text("Codes must be different from other bags")') && await visible('#sheet #mk-code'), 'Same code as another bag: refused, card stays open');
await A.fill('#mk-code', 'sm-fav 1'); await A.click('[data-act="savemilk"]'); await sleep(800);
check((await milk()).find(p => p.id === 'ms2')?.code === 'SM-FAV-1', 'Own code saved (capitals, no spaces): SM-FAV-1');

// ── Colostrum tab, same style ──
await A.evaluate(async () => { const f = await import('./js/features.js'), db = await import('./js/db.js'), c = await import('./js/core.js'); f.setOn?.('colostrum', true); const now = Date.now(), H = 36e5;
  db.saveMilk('cs1', { code: 'CL-003-B', colostrum: true, side: 'left', place: 'fridge', container: 'syringe', ml: 1.2, left: 1.2, pumpedAt: now - 30 * H, by: c.S.me, note: '', deleted: false, discarded: false, createdAt: now });
  db.saveMilk('cs2', { code: 'CR-002-C', colostrum: true, side: 'right', place: 'freezer', container: 'collector', ml: 2.4, left: 2.4, pumpedAt: now - 50 * H, by: c.S.me, note: '', deleted: false, discarded: false, createdAt: now }); });
await sleep(800); await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.stockTab = 'colostrum'; c.S.view = 'stock'; c.render(); }); await sleep(300);
check(!(await visible('.colo-sum')) && /3\.6 ml in 2 containers/.test(await text('.topbar .sub')), `Colostrum: subtitle "3.6 ml in 2 containers", no summary box (${await text('.topbar .sub')})`);
check(await visible('.sband.fr:has-text("1 container")') && /^1\.2\s*ml/.test(await text('[data-milk="cs1"]')), 'Colostrum rows: one decimal amount first');
check((await text('[data-milk="cs1"] .l2')).includes('💉 Syringe') && /Collected /.test(await text('[data-milk="cs1"] .l3')) && (await text('[data-milk="cs1"] .code')) === 'CL-003-B', 'Container with its emoji, "Collected <date, time>", CL- code kept');
await A.click('.sband.fz'); await sleep(200);
await A.screenshot({ path: shots + '/ms-5-colostrum.png', fullPage: true });

// ── Night look ──
await A.evaluate(() => { document.documentElement.dataset.theme = 'dark'; }); await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.stockTab = 'milk'; c.render(); }); await sleep(200);
await A.screenshot({ path: shots + '/ms-6-night.png', fullPage: true });

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
