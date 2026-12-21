// Reports, Milk stock, Supplies and the always-on blocks' settings (PR 6 of the settings plan), on a simulated phone
// against the local emulator: Stats buttons + This week, Daily rhythm pump marks, Night shifts Who was up, Pediatrician
// report usual period + sections, Milk stock card / bag size / warn / stash goal, Supplies keep bought + add by itself,
// Handoff rows / times / totals / Last 24 h, Coming up extra rows, Health handoff rows, Activity opens on.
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
const page = id => A.evaluate(async id => { const c = await import('./js/core.js'); c.S.featPage = id; c.S.view = 'feature'; c.render(); }, id);
const view = v => A.evaluate(async v => { const c = await import('./js/core.js'); c.S.view = v; c.render(); }, v);
const home = () => A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = c.S.tab = 'home'; c.render(); });
const ymd = days => { const d = new Date(); d.setDate(d.getDate() + days); return d.toLocaleDateString('en-CA'); };
const log = (e, ago) => A.evaluate(async ([e, ago]) => { const c = await import('./js/core.js'); const t = Date.now() - ago; c.logEntry({ ...e, start: t, end: t }, { toastText: 'x', extra: () => [] }); }, [e, ago]);

await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', ymd(-60)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.evaluate(async () => { const f = await import('./js/features.js'); for (const id of ['pumping', 'solid']) f.setOn?.(id, true); });

// ── Records to show ──
await log({ type: 'diaper', kind: 'wet' }, 3 * 3600e3);
await log({ type: 'diaper', kind: 'dirty' }, 2 * 3600e3);
await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'); const t = Date.now() - 3600e3;
  for (const k of ['left', 'right']) { const id = db.newId(); db.saveEntry(id, { id, type: 'pump', kind: k, start: t, end: t + 900e3, ml: 60, by: c.S.me, deleted: false, createdAt: Date.now() }); } });
await sleep(800); await home(); await sleep(300);

// ── Handoff ──
check(await visible('.handoff .tile.pump') && (await text('.handoff .tile.pump')).includes('120 ml'), 'Handoff: Last pump row in Detailed, both sides added up');
await set('handoff', 'r_pump', false); await sleep(200);
check(!(await visible('.handoff .tile.pump')), 'Last pump unticked: row gone');
await set('handoff', 'times', 'clock'); await sleep(200);
check(/Last diaper at \d{1,2}:\d{2}/.test(await text('.handoff .tile.diaper')), `Times Clock: "at 14:05" (${await text('.handoff .tile.diaper')})`);
await set('handoff', 'times', 'both'); await sleep(200);
check(/Last diaper \d{1,2}:\d{2}( [AP]M)? · .*ago/.test(await text('.handoff .tile.diaper')), 'Times Both: clock and ago');
await set('handoff', 't_wet', false); await sleep(200);
const tot = await text('.handoff .today-grid');
check(/1\s*dirty/.test(tot) && !/wet/.test(tot), `Totals: Wet unticked leaves Dirty only (${tot})`);
await set('handoff', 'span', '24h'); await sleep(200);
check((await text('.handoff .tile.today .label')) === 'Last 24 h', 'Totals count Last 24 h: the label says so');
await A.screenshot({ path: shots + '/set6-handoff.png' });
await page('p:handoff'); await sleep(200);
check((await text('#app')).includes('Times') && await visible('[data-opt="handoff|span|midnight"]'), 'Handoff settings page has its options');
await A.screenshot({ path: shots + '/set6-handoff-settings.png', fullPage: true });

// ── Coming up ──
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveItem('supplies', 'sx1', { name: 'Wipes', cat: 'Diapers', bought: false, boughtAt: null, addedAt: Date.now(), deleted: false }); });
await sleep(500); await home(); await sleep(200);
check(!(await visible('.remind[data-nav="supplies"]')), 'Coming up: Supplies low off by default (Maybe)');
await set('soon', 'supplies', true); await sleep(200);
check(await visible('.remind[data-nav="supplies"]') && (await text('.remind[data-nav="supplies"]')).includes('1 thing to buy'), 'Supplies low on: "1 thing to buy"');
const ah = await A.evaluate(async () => { const b = await import('./js/blocks.js'), o = await import('./js/opts.js'); const a = b.aheadDays(); o.setOpt('soon', 'ahead', '30'); return [a, b.aheadDays()]; });
check(ah.join() === '14,30', `How far ahead: 14, then 30 (${ah})`);

// ── Health handoff ──
const hh = await A.evaluate(async () => { const b = await import('./js/blocks.js'), o = await import('./js/opts.js');
  const r = [b.hhandShown({ id: 'illness', order: 20 })]; o.setOpt('hhand', 'temp', false); r.push(b.hhandShown({ id: 'illness', order: 20 }), b.hhandShown({ id: 'illness', order: 21 })); return r; });
check(hh.join() === 'true,false,true', `Health handoff: Temperature unticked hides only the temperature row (${hh})`);

// ── Activity ──
await set('activity', 'open', 'diaper');
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = 'more'; c.render(); }); await sleep(200);
await A.evaluate(() => { const b = document.createElement('button'); b.dataset.nav = 'activity'; b.id = 'go-act'; document.body.append(b); });
await A.click('#go-act'); await sleep(300);
const af = await A.evaluate(async () => (await import('./js/core.js')).S.af?.types);
check(JSON.stringify(af) === '["diaper"]', `Activity opens on Diaper (${JSON.stringify(af)})`);
await set('activity', 'open', 'all');

// ── Stats ──
await view('reports'); await sleep(300);
check(await visible('[data-smetric="dirty"]') || (await text('#app')).includes('Dirty'), 'Stats: Dirty button in Detailed');
await set('stats', 'm_dirty', false); await sleep(200);
check(!(await visible('[data-smetric="dirty"]')), 'Dirty unticked: button gone');
await set('stats', 'days', 'week'); await sleep(200);
check((await text('#app')).includes('This week'), 'Days This week: the card says This week');

// ── Daily rhythm ──
await view('rhythm'); await sleep(300);
check(await visible('.rh-pump') && await visible('.k-pump'), 'Daily rhythm: pump marks + key in Detailed');
await set('rhythm', 's_pumps', false); await sleep(200);
check(!(await visible('.rh-pump')), 'Pumping unticked: no pump marks');

// ── Night shifts ──
await page('nights'); await sleep(200);
check(await visible('[data-opt="nights|show|together"].on') && await visible('[data-opt^="nights|note"]'), 'Night shifts settings: Together only by default + Note night use');
const pg = await A.evaluate(async () => { const n = await import('./js/features/nights.js'), o = await import('./js/opts.js'); o.setOpt('nights', 'note', false); return n.ping(Date.now() + 999e6); });
check(pg === false, 'Note night use off: this phone notes nothing');
await set('nights', 'note', true);

// ── Pediatrician report ──
await view('pedreport'); await sleep(300);
check((await text('.ped-period')).startsWith('Last 7 days'), 'Usual period Since last visit, no visit yet: opens on 7 days');
check(await A.evaluate(async () => (await import('./js/features/pedreport.js')).build().sections.some(s => s.lines.some(l => l.startsWith('Diapers:')))), 'Diapers line in the report');
await set('pedreport', 'sec_diapers', false); await sleep(200);
check(!(await A.evaluate(async () => (await import('./js/features/pedreport.js')).build().sections.some(s => s.lines.some(l => l.startsWith('Diapers:'))))), 'Diapers unticked: line gone');

// ── Milk stock ──
await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'); const t = Date.now() - 3.5 * 864e5;
  db.saveMilk(db.newMilkId(), { code: 'L-001-F', pumpCode: 'L-001', side: 'left', place: 'fridge', container: 'bag', ml: 80, left: 80, pumpedAt: t, thawedAt: null, by: c.S.me, note: '', deleted: false, discarded: false, createdAt: Date.now() }); });
await sleep(600); await home(); await sleep(200);
check(await visible('.dc.milkcard') && (await text('.dc.milkcard')).includes('use soon'), `Milk stock card on Today with "use soon" (${await text('.dc.milkcard').catch(() => '')})`);
await set('milkstock', 'warn', 'off'); await sleep(200);
check(!(await text('.dc.milkcard')).includes('use soon'), 'Warn before expiry Off: no "use soon"');
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = 'arrange'; c.render(); }); await sleep(200);
await A.click('[data-blkon="milkstock"]'); await home(); await sleep(200);
check(!(await visible('.dc.milkcard')), 'Milk stock off on Arrange Today: card gone');
await set('milkstock', 'stash', true); await view('stock'); await sleep(300);
check((await text('#app')).includes('Stash goal: 3 days'), 'Stash goal on, no bottles yet: says it shows once bottles are logged');
await A.screenshot({ path: shots + '/set6-stock.png' });
const bags = await A.evaluate(async () => { const p = (await import('./js/features/pumping.js')).default, c = await import('./js/core.js');
  c.openSheet('pump', { past: true, sessionId: null, pStart: Date.now() - 900e3, pEnd: Date.now(), sides: { left: { ml: 200, min: 15, open: true, bags: [{ ml: 200, place: 'fridge', container: 'bag' }] }, right: { ml: 0, min: 15, open: false, bags: [{ ml: 0, place: 'fridge', container: 'bag' }] } }, combo: { open: false, bags: [{ ml: 0, place: 'fridge', container: 'bag' }] }, note: '' });
  p.tap({ addbag: 'left' }); const r = c.S.sheet.sides.left.bags.map(b => b.ml); c.closeSheet(); return r; });
check(bags.join() === '90,110', `+ Add bag with usual size 90: 90 + 110 (${bags})`);

// ── Supplies ──
await A.evaluate(async () => { const db = await import('./js/db.js'), f = await import('./js/features.js'); f.setOn?.('cabinet', true);
  db.saveItem('medicines', 'm-old', { name: 'Old syrup', expiry: '2025-01', form: 'syrup', usedFor: 'fever', deleted: false, createdAt: Date.now() }); });
await sleep(800);
const low = await A.evaluate(async () => (await import('./js/features/supplies.js')).autoLow(Date.now() + 120e3));
await sleep(600);
check(low.includes('Old syrup') && await A.evaluate(async () => (await import('./js/core.js')).S.supplies.some(x => x.link === 'med:m-old' && !x.bought)), `Add by itself when low: expired medicine on To buy (${low})`);
const again = await A.evaluate(async () => (await import('./js/features/supplies.js')).autoLow(Date.now() + 240e3));
check(!again.length, 'Not added twice');
await view('supplies'); await sleep(300);
await A.click('[data-supbuy="sx1"]'); await sleep(500);
check(!(await visible('.sup-got')), 'Bought items Hide (default): nothing under To buy');
await set('supplies', 'bought', 'bottom'); await sleep(300);
check(await visible('.sup-got .sup-row.got') && (await text('.sup-got')).includes('Wipes'), 'Keep at bottom: Wipes stays, faded');
await A.screenshot({ path: shots + '/set6-supplies.png', fullPage: true });

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
