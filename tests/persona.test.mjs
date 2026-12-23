// Fixes from the persona test pilot (Dec 23): what three agent "parents" tripped over, on a simulated phone with the
// local emulator. Expired milk can't be moved to keep longer; the poo colours all show (two rows) and a pale, red or
// black poo puts one line on Today until Done (both phones); Pump counts from the start like Happened today; Night
// shifts has last night as a row; the supplement line says the same due time as Today; an edit card asks before
// dropping changes and won't save a time later than now; a stopped bottle reads in minutes and stops ticking.
import { chromium } from 'playwright';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light' });
const A = await ctx.newPage(); A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const URL0 = 'http://localhost:5173/?emu=1';
const visible = sel => A.locator(sel).first().isVisible();
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };
const view = v => A.evaluate(async v => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(); await new Promise(r => setTimeout(r, 150)); c.S.view = v; c.render(); }, v);
const home = () => A.evaluate(async () => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(); await new Promise(r => setTimeout(r, 150)); c.S.view = c.S.tab = 'home'; c.render(); });
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// ── Old "next ~" hints (pure) ──
{ const L = await import('../app/js/logic.js'), now = Date.now();
  check(L.againHint(now + 3e5, now) === 'next' && L.againHint(now - 3e5, now) === 'was due' && L.againHint(now - 3 * 36e5, now) === null, 'next ~ · was due ~ for 2 h · then hidden'); }

// ── Expired milk ──
await A.evaluate(async () => { const db = await import('./js/db.js'); const now = Date.now(), H = 36e5;
  const bag = (id, f) => db.saveMilk(id, { side: 'left', container: 'bag', note: '', deleted: false, discarded: false, ml: 90, left: 90, ...f });
  bag('r1', { code: 'L-1', place: 'room', pumpedAt: now - 5 * H }); bag('r2', { code: 'L-2', place: 'room', pumpedAt: now - 2 * H }); });
await until(() => A.evaluate(async () => (await import('./js/core.js')).S.milk.length === 2)); await view('stock');
await A.click('[data-milk="r1"]'); await sleep(200);
check(await visible('.expiry.expired') && !(await A.locator('[data-tofridge]').count()) && await visible('[data-act="discard"]'), 'Expired room bag: no Move to fridge, Discard stays');
await view('stock'); await A.click('[data-milk="r2"]'); await sleep(200);
check(await visible('[data-tofridge="r2"]'), 'A room bag still in time can still move to the fridge');

// ── Poo colours ──
await home(); await A.click('[data-act="diaper"]'); await sleep(300);
const chips = await A.evaluate(() => [...document.querySelectorAll('#sheet [data-color]')].map(b => { const r = b.getBoundingClientRect(); return r.right <= innerWidth && r.left >= 0; }));
check(chips.length === 6 && chips.every(Boolean), `All 6 colours on screen, none off to the side (${chips.join()})`);
await A.click('[data-color="White"]'); await A.click('[data-diaper="dirty"]'); await sleep(500);
await home();
check(await until(() => visible('.poo-warn')) && /Pale or white poo .*call your pediatrician today/.test(await text('.poo-warn')), 'Today: a calm line for the pale poo');
await A.click('.poo-warn [data-poodone]');
check(await until(async () => !(await A.locator('.poo-warn').count())), 'Done clears it');
check(await A.evaluate(async () => (await import('./js/core.js')).S.entries.find(e => e.type === 'diaper')?.colourSeen === true), 'Done is saved on the diaper (so both phones clear)');
await A.evaluate(async () => { const db = await import('./js/db.js'); const birth = Date.now() - 20 * 864e5;
  db.saveEntry('b0', { id: 'b0', type: 'diaper', kind: 'dirty', color: 'Black', start: birth + 864e5, end: birth + 864e5, by: 'Sergio', deleted: false, note: '' }); });
await sleep(400); await home();
check(!(await A.locator('.poo-warn').count()), 'Black poo in the first days (meconium) adds no line');

// ── One ago rule for Pump ──
const ago = await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'), o = await import('./js/opts.js'); const now = Date.now(), M = 6e4;
  o.setOpt('handoff', 'r_pump', true);
  db.saveEntry('p1', { id: 'p1', type: 'pump', kind: 'left', ml: 60, start: now - 50 * M, end: now - 32 * M, by: 'Sergio', deleted: false });
  await new Promise(r => setTimeout(r, 600)); c.render(); await new Promise(r => setTimeout(r, 200));
  return [document.querySelector('.act.pump .hint')?.textContent, document.querySelector('.tile.pump b')?.textContent]; });
check(ago[0] && ago[1] && ago[1].includes(ago[0]), `Pump button and Happened today say the same (${ago.join(' / ')})`);

// ── Night shifts ──
await A.evaluate(async () => { const db = await import('./js/db.js'); const d = new Date(); d.setHours(2, 0, 0, 0); if (d > Date.now()) d.setDate(d.getDate() - 1);
  const t = d.getTime() - 864e5; // the night before last too, so it isn't only the top line
  for (const x of [d.getTime(), t]) db.saveEntry(`n${x}`, { id: `n${x}`, type: 'diaper', kind: 'wet', start: x, end: x, createdAt: x, by: 'Sergio', deleted: false, note: '' }); });
await sleep(400); await view('nights'); await sleep(300);
check(await A.locator('.nt-tab tbody tr').count() === 7 && /between 8 PM – 7 AM/.test(await text('.screen')), 'Night shifts: 7 rows (last night too) and the night hours from Sleep settings');

// ── Supplement due time ──
const sup = await A.evaluate(async () => { const S = await import('./js/features/supplement.js'), L = await import('./js/logic.js');
  const now = new Date(2026, 11, 10, 19, 30).getTime(), s = { id: 's', perDay: 2, times: ['18:39', '21:00'] };
  return S.statusText(s, [], now); });
check(sup === 'not given today · was due 6:39 PM · next 9:00 PM', `Missed dose comes first: "${sup}"`);

// ── Edit card ──
await A.evaluate(async () => { const db = await import('./js/db.js'); const now = Date.now(), M = 6e4;
  db.saveEntry('f1', { id: 'f1', type: 'sleep', start: now - 40 * M, end: now - 25 * M, by: 'Sergio', deleted: false, note: '' }); });
await sleep(400); await view('activity'); await sleep(300);
await A.click('[data-edit="f1"]'); await sleep(300);
await A.evaluate(() => { const i = document.querySelector('#ed-end'), d = new Date(Date.now() + 20 * 6e4); i.value = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); });
await A.click('[data-act="saveedit"]'); await sleep(200);
check(/later than now/.test(await text('#toast')) && await visible('#ed-end'), 'An end later than now is not saved');
await A.click('#sheet .navback, #sheet [data-act="close"]'); await sleep(200);
check(await visible('.confirm:has-text("Leave without saving")'), 'Leaving with changes asks first');
await A.click('.confirm [data-cf="no"]'); await sleep(150);
check(await visible('#ed-end'), 'Keep editing stays on the card');
await A.click('#sheet .navback, #sheet [data-act="close"]'); await A.click('.confirm [data-cf="yes"]'); await sleep(200);
check(!(await visible('#ed-end')), 'Leave closes it');
await A.click('[data-edit="f1"]'); await sleep(300); await A.click('#sheet .navback, #sheet [data-act="close"]'); await sleep(200);
check(!(await A.locator('.confirm').count()) && !(await visible('#ed-end')), 'No changes: closes at once');
await A.click('[data-edit="f1"]'); await sleep(300); await A.click('[data-act="delete"]'); await A.click('[data-act="delete"]'); await sleep(200);
check(await visible('[data-act="delete"].sure'), 'A quick double tap on Delete does not delete');

// ── Stopped bottle ──
await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'); const now = Date.now(), M = 6e4; c.closeSheet();
  db.saveEntry('f1', { deleted: true });
  db.saveEntry('b1', { id: 'b1', type: 'feed', kind: 'bottle', milk: 'formula', preparedMl: 150, ml: 150, start: now - 40 * M, stoppedAt: now - 22 * M, end: null, by: 'Sergio', deleted: false, note: '' }); });
await sleep(500); await home(); await A.click('[data-act="feed"]'); await sleep(300);
const st1 = await text('#sheet .feed-status'); await sleep(1500); const st2 = await text('#sheet .feed-status');
check(/18 min/.test(await text('#sheet .clock')) && st1 === st2 && /^Fed /.test(st1), `Stopped bottle: "18 min" and the line stops counting (${st1})`);

// ── A breast timer left running for 21 hours (Sergio, Dec 23) ──
await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'), o = await import('./js/opts.js'); const now = Date.now(), H = 36e5; c.closeSheet();
  db.saveEntry('b1', { deleted: true }); o.setOpt('breast', 'again', true);
  db.saveEntry('lf', { id: 'lf', type: 'feed', kind: 'left', start: now - 21 * H, end: null, by: 'Ana Rita', deleted: false, note: '' }); });
await sleep(600); await home();
check(/Feed not stopped .*started .*tap to fix/.test(await text('.tile.feed.hrow')) && !/Feeding now/.test(await text('.screen')), `Happened today: "${await text('.tile.feed.hrow')}"`);
check(!/next ~/.test(await text('.act.feed')), `No old "next ~" time on Feed (${await text('.act.feed')})`);
await A.click('.tile.feed.hrow'); await sleep(300);
check(await visible('#ed-end') && (await A.inputValue('#ed-end')) === '' && /left running/.test(await text('#sheet .forgot-note')), 'Tap: the edit card asks when it ended, nothing filled in');
await A.click('[data-act="saveedit"]'); await sleep(200);
check(/Pick when it ended/.test(await text('#toast')), 'Save without an end: asks for it');
await A.evaluate(() => { const i = document.querySelector('#ed-end'), d = new Date(Date.now() - 20.5 * 36e5); i.value = new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16); });
await A.click('[data-act="saveedit"]'); await sleep(500); await home();
check(!/not stopped/.test(await text('.screen')) && await A.evaluate(async () => (await import('./js/core.js')).S.entries.find(e => e.id === 'lf')?.end > 0), 'Saved with its end: the line is gone');

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PERSONA FIX TESTS PASSED'); process.exit(fails ? 1 : 0);
