// Sleep, Diaper, Tummy, Play and Solids settings (PR 3 of the settings plan), on a simulated phone against the
// local emulator: Sleep details to log + your own Places/Covers/Sounds (folds, add, rename, hide, order) + wake
// window hint; Diaper colour Always/In a fold/Never, pale poo → Ask the doctor, Simple hides the extras, wet diaper
// check, cloth diapers; Tummy quick minutes, ring look, floor play; Play own activities + ideas for this age;
// Solids style, wait between new foods, allergen tracker.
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
const visible = sel => A.locator(sel).count().then(n => n > 0);
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const set = (fid, id, v) => A.evaluate(async ([f, i, x]) => { (await import('./js/opts.js')).setOpt(f, i, x); (await import('./js/core.js')).render(); }, [fid, id, v]);
const entries = () => A.evaluate(async () => (await import('./js/core.js')).all().filter(e => !e.deleted));
const close = async () => { if (await visible('#sheet:not([hidden]) [data-act="close"]')) await A.click('#sheet [data-act="close"]'); await sleep(200); };
const page = id => A.evaluate(async id => { const c = await import('./js/core.js'); c.S.featPage = id; c.S.view = 'feature'; c.render(); }, id);
const view = v => A.evaluate(async v => { const c = await import('./js/core.js'); c.S.view = v; c.render(); }, v);
const home = () => A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = c.S.tab = 'home'; c.render(); });
const ymd = days => { const d = new Date(); d.setDate(d.getDate() + days); return d.toLocaleDateString('en-CA'); };

await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', ymd(-20)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.evaluate(async () => { const f = await import('./js/features.js'); for (const id of ['play', 'solid']) f.setOn(id, true); });
await sleep(300);

// ── Sleep: details to log (Place only at first) ──
await A.click('.bar [data-act="sleep"]'); await sleep(400); await A.click('.bar [data-act="sleep"]'); await sleep(300);
check(await visible('#sheet [data-slfold="location"]') && !(await visible('#sheet [data-slfold="cover"]')) && !(await visible('#sheet [data-slfold="sound"]')), 'Sleep card: Place only by default');
await close();
await set('sleep', 'd_cover', true);
await A.click('.bar [data-act="sleep"]'); await sleep(300);
check(await visible('#sheet [data-slfold="cover"]'), 'Tick Cover: the Cover fold shows');
await close();

// Your own place: Sleep settings → Places fold → ＋ Add a place.
await page('sleep'); await sleep(200);
check(await visible('[data-olfold="sleep|location"]') && await visible('[data-olfold="sleep|cover"]') && await visible('[data-olfold="sleep|sound"]'), 'Sleep settings: Places, Covers, Sounds folds');
check(!(await visible('[data-oladd="sleep|location"]')), 'Folds start closed');
await A.click('[data-olfold="sleep|location"]'); await sleep(200);
await A.click('[data-oladd="sleep|location"]'); await sleep(200);
await A.fill('#ol-e', '👵'); await A.fill('#ol-l', 'Grandma cot'); await A.click('[data-olsave="sleep|location"]'); await sleep(300);
check((await text('.ol-fold.open')).includes('Grandma cot'), 'Own place added to the list');
await A.screenshot({ path: shots + '/set3-sleep-places.png', fullPage: true });
// Move it to the top: the first one is where a new record starts.
check(!(await A.locator('.ol-fold.open [data-olmove]').count()), 'No ↑ ↓ buttons any more');
check(!(await A.locator('.ol-fold.open .ol-row', { hasText: 'Other' }).locator('.ol-dh:not(.none)').count()), 'Other has no drag handle');
{ // Hold ≡ on Grandma cot and drag it above the first row.
  const h = await A.locator('.ol-fold.open .ol-row', { hasText: 'Grandma cot' }).locator('.ol-dh').boundingBox();
  const top = await A.locator('.ol-fold.open .ol-row').first().boundingBox();
  await A.mouse.move(h.x + h.width / 2, h.y + h.height / 2); await A.mouse.down();
  for (const y of [h.y - 40, top.y + 20, top.y + 4]) { await A.mouse.move(h.x + h.width / 2, y, { steps: 4 }); await sleep(60); }
  check(await A.locator('.ol-row.lift').count() === 1, 'Row lifts while dragging');
  await A.mouse.up(); await sleep(300);
}
check((await text('.ol-fold.open .ol-row:first-child')).includes('Grandma cot'), 'Dragged to the top with ≡');
check((await text('.ol-fold.open .ol-row:last-of-type')).includes('Other'), 'Other still last');
const st = await A.evaluate(async () => (await import('./js/features.js')).S?.features?.opt?.sleep?.list_location || (await import('./js/core.js')).S.features?.opt?.sleep?.list_location);
check(Array.isArray(st) && st[0]?.v === 'Grandma cot' && st[0].own, 'Saved in the shared features doc (opt.sleep.list_location)');
// Hide a built-in.
const hideBtn = A.locator('.ol-fold.open .ol-row').nth(1).locator('[data-olhide]'); const hiddenName = await text('.ol-fold.open .ol-row:nth-child(2) .ol-l b'); await hideBtn.click(); await sleep(200);
await home(); await A.click('.bar [data-act="sleep"]'); await sleep(300);
await A.click('#sheet [data-slfold="location"]'); await sleep(200);
check(await visible('#sheet [data-sl="location:Grandma cot"]'), 'Sleep card shows the own place');
await A.click('#sheet [data-sl="location:Grandma cot"]'); await sleep(200);
await A.click('#sheet [data-slfold="location"]'); await sleep(200);
check(!(await A.locator('#sheet [data-sl^="location:"]', { hasText: hiddenName }).count()), `Hidden place "${hiddenName}" not on the card (once another is picked)`);
await A.click('#sheet [data-act="stopsleep"]'); await sleep(500);
const s1 = (await entries()).find(e => e.type === 'sleep' && e.end);
check(s1?.location === 'Grandma cot', 'The sleep saved the own name');
await close();

// Wake window (unit): none before 3 months, a range after.
const ww = await A.evaluate(async () => { const s = await import('./js/features/sleep.js'), d = n => { const x = new Date(); x.setMonth(x.getMonth() - n); return x.toISOString().slice(0, 10); }; return [s.wakeWindow(d(1)), s.wakeWindow(d(4))]; });
check(ww[0] === null && Array.isArray(ww[1]) && ww[1][0] < ww[1][1], `Wake window: none at 1 month, a range at 4 (${JSON.stringify(ww)})`);

// ── Diaper ──
await A.click('.bar [data-act="diaper"]'); await sleep(300);
check(await visible('#sheet [data-color]') && await visible('#sheet [data-dmore]') && !(await visible('#sheet [data-dflag]')), 'Diaper card: colour, and Anything else? folded by default (Detailed, batch 1)');
await close();
await A.evaluate(async () => { (await import('./js/opts.js')).setMode('diaper', 'simple'); (await import('./js/core.js')).render(); });
await set('diaper', 'colour', 'fold');
await A.click('.bar [data-act="diaper"]'); await sleep(300);
check(!(await visible('#sheet [data-dflag]')) && await visible('#sheet [data-dmore]'), 'Simple: extras behind + More');
check(!(await visible('#sheet [data-color]')) && await visible('#sheet [data-act="dcolour"]'), 'Colour In a fold: + Colour');
await A.click('#sheet [data-act="dcolour"]'); await sleep(200);
await A.click('#sheet [data-color="White"]'); await sleep(200);
check(await visible('#sheet .pale'), 'Pale poo shows the call-the-doctor note');
await A.screenshot({ path: shots + '/set3-diaper-pale.png' });
await A.click('#sheet [data-diaper="dirty"]'); await sleep(500);
const d1 = (await entries()).find(e => e.type === 'diaper');
check(d1?.color === 'White' && d1.askDoc, 'Pale poo: saved with 🩺 Ask the doctor');
await set('diaper', 'colour', 'never');
await A.click('.bar [data-act="diaper"]'); await sleep(300);
check(!(await visible('#sheet [data-color]')) && !(await visible('#sheet [data-act="dcolour"]')), 'Colour Never: no colour at all');
await close();
await A.evaluate(async () => { (await import('./js/opts.js')).setMode('diaper', 'detailed'); (await import('./js/core.js')).render(); });
await set('diaper', 'colour', 'always');
const wet = await A.evaluate(async () => { const d = await import('./js/features/diaper.js'), b = n => { const x = new Date(); x.setDate(x.getDate() - n); return x.toISOString().slice(0, 10); }; return [d.wetGoal(b(0)), d.wetGoal(b(2)), d.wetGoal(b(10)), d.wetGoal(b(70))]; });
check(wet.join() === '1,3,6,', `Wet goal by day of life: 1, 3, 6, none after 8 weeks (${wet})`);
check(/of 6\+ wet/.test(await A.locator('#app').textContent()), 'Today totals show "of 6+ wet"');
await set('diaper', 'cloth', true); await sleep(200);
check(await visible('.clothcard'), 'Cloth diapers: the wash card on Today');
await A.click('.bar [data-act="diaper"]'); await sleep(300); await A.click('#sheet [data-diaper="wet"]'); await sleep(500);
const d2 = (await entries()).filter(e => e.type === 'diaper').sort((a, b) => b.start - a.start)[0];
check(d2?.more?.dbrand === 'Cloth' || d2?.dbrand === 'Cloth', 'A cloth change is stamped Cloth');
await set('diaper', 'cloth', false);

// ── Tummy: quick minutes, ring, floor play ──
await set('tummy', 'log', 'quick'); await sleep(200);
await A.click('.tummycard'); await sleep(300);
check(await visible('#sheet [data-tquick="5"]'), 'Quick minutes: the card asks 3/5/10/15 min');
await A.click('#sheet [data-tquick="5"]'); await sleep(500);
const tm = await A.evaluate(async () => { const t = await import('./js/features/tummy.js'), c = await import('./js/core.js'); return t.minutesToday(c.all()); });
check(tm === 5, `5 minutes saved (${tm})`);
await set('tummy', 'look', 'ring'); await sleep(200);
check(await visible('.tt-ring'), 'Ring look on Today');
await A.screenshot({ path: shots + '/set3-tummy-ring.png' });
await set('tummy', 'floor', true);

// ── Play: own activity, floor play, ideas ──
await page('play'); await sleep(200);
await A.click('[data-olfold="play|acts"]'); await sleep(200); await A.click('[data-oladd="play|acts"]'); await sleep(200);
await A.fill('#ol-e', '🎶'); await A.fill('#ol-l', 'Song with Dad'); await A.click('[data-olsave="play|acts"]'); await sleep(300);
await set('play', 'ideas', true);
await view('play'); await sleep(300);
check(await visible('[data-play="Song with Dad"]'), 'Play page: own activity');
check(await visible('.play-ideas li'), 'Ideas for this age on the Play page');
check(await visible('[data-ptummy]'), '🧸 On the tummy shows (floor play on)');
await A.click('[data-ptummy]'); await sleep(200); await A.click('[data-play="Song with Dad"]'); await sleep(500);
await A.screenshot({ path: shots + '/set3-play.png', fullPage: true });
const pl = (await entries()).find(e => e.type === 'play');
check(pl?.kind === 'Song with Dad' && pl.onTummy, `Saved with the own name and onTummy (${JSON.stringify(pl)})`);
const tm2 = await A.evaluate(async () => { const t = await import('./js/features/tummy.js'), c = await import('./js/core.js'); return t.minutesToday(c.all()); });
check(tm2 === 10, `Floor play adds 5 min (${tm2})`);

// ── Solids: style, wait, allergens ──
const sol = await A.evaluate(async () => { const o = await import('./js/opts.js'), s = await import('./js/features/solids.js'); o.setOpt('solid', 'style', 'blw'); const a = JSON.stringify(s.AMOUNT_BY_STYLE?.blw || null); return a; });
check(sol && sol !== 'null', `Baby-led amounts defined (${sol})`);
await set('solid', 'allergens', true);
await view('solids'); await sleep(300);
check(await visible('.allergens .al-row'), 'Allergen tracker on the Foods tried page');
await A.screenshot({ path: shots + '/set3-solids.png', fullPage: true });

await browser.close();
console.log(fails ? `${fails} FAILED` : 'All passed');
process.exit(fails ? 1 : 0);
