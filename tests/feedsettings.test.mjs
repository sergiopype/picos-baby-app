// Feed, Pump and Colostrum settings (PR 2 of the settings plan), on a simulated phone against the local emulator:
// Just tap the side, Which side is next, Minutes per side, Feeds close together, Feed again around, Bottle usually
// Formula + Just the amount, no Left over question, Usual amount, use-by line, formula scoops, daily target,
// Pump Total only, Pump again, pumps per day, wash parts, output trend, Colostrum bag reminder and sessions hint.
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
const home = () => A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = c.S.tab = 'home'; c.render(); });

await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// Feed settings page: Breast and Bottle folds hold the shared pattern.
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.featPage = 'p:feed'; c.S.view = 'feature'; c.render(); }); await sleep(200);
await A.click('[data-pgfold="breast"]'); await sleep(200);
check(await visible('.pfold[data-fold="breast"] [data-opt="breast|mode|tap"]') && await visible('.pfold[data-fold="breast"] .opt-seg'), 'Feed settings → Breast fold: Simple·Detailed and Just tap the side');
await A.click('[data-opt="breast|mode|tap"]'); await sleep(200);
await A.screenshot({ path: shots + '/feedset-breast.png', fullPage: true });

// Just tap the side: a finished feed, no timer, card closes.
await home(); await A.click('.bar [data-act="feed"]'); await sleep(300);
check((await text('#sheet [data-feed="left"] small')).includes('logs it'), `Left says "logs it" (${await text('#sheet [data-feed="left"] small')})`);
await A.click('#sheet [data-feed="left"]'); await sleep(400);
let f = (await entries()).find(e => e.type === 'feed' && e.kind === 'left');
check(f && f.end === f.start && f.manual && !f.open, 'Left logged at once: start = end, manual, not open');
check(await A.locator('#sheet:not([hidden])').count() === 0, 'The card closed');
await set('breast', 'mode', 'timer');

// Which side is next off (this phone) → no "next:" on the handoff line.
check((await text('.tile.feed')).includes('next:'), 'Handoff shows "next:" by default');
await set('breast', 'next', false); await sleep(200);
check(!(await text('.tile.feed')).includes('next:'), 'Which side is next off: gone');
await set('breast', 'next', true);

// Feeds close together: two feeds 20 min apart = 1 feed (Count as one), 2 with Keep separate.
const counts = await A.evaluate(async () => {
  const L = await import('./js/logic.js'), o = await import('./js/opts.js'), t0 = L.startOfDay(Date.now()) + 60e3;
  const list = [{ type: 'feed', kind: 'left', start: t0, end: t0 + 10 * 60e3 }, { type: 'feed', kind: 'right', start: t0 + 30 * 60e3, end: t0 + 40 * 60e3 }];
  const one = L.dayTotals(list, L.startOfDay(t0), L.nextDay(t0)).feeds;
  o.setOpt('breast', 'cluster', 'separate'); const two = L.dayTotals(list, L.startOfDay(t0), L.nextDay(t0)).feeds;
  o.setOpt('breast', 'cluster', 'one'); return [one, two];
});
check(counts.join() === '1,2', `Count as one: 1 feed; Keep separate: 2 (${counts})`);

// Feed again around: fixed 2 h 30 → "again ~" on the Feed button.
await set('breast', 'again', true); await set('breast', 'againGap', 150); await sleep(200);
check(/next ~\d/.test(await text('.bar [data-act="feed"]')), `Feed button: "next ~…" (${await text('.bar [data-act="feed"]')})`);
await A.screenshot({ path: shots + '/feedset-again.png' });
await set('breast', 'again', false);

// Bottle usually Formula + Just the amount + Usual amount 90 ml: one tap saves a finished bottle.
await set('bottle', 'milk', 'other'); await set('bottle', 'mode', 'amount'); await set('bottle', 'usual', 90);
// A saved formula (Formula used, Dec 20): 1 scoop per 30 ml, so 90 ml = 3 scoops.
await A.evaluate(async () => { const db = await import('./js/db.js'), at = Date.now(); db.saveItem('formulatypes', 't-ft1', { brand: 'Aptamil', name: '', stage: '1', form: 'powder', scoopMl: 30, kind: 'standard', openedAt: 0, hidden: false, pickedAt: at, createdAt: at, deleted: false }); }); await sleep(600);
await A.click('.bar [data-act="feed"]'); await sleep(300); await A.click('#sheet [data-act="bottle"]'); await sleep(300);
check(await visible('#sheet [data-src="other"].on') && (await text('#sheet .amount .val')).startsWith('90'), 'Bottle opens on Formula, 90 ml');
check((await text('#sheet .formula-det')).includes('3 scoops') && await visible('#sheet :text("use within 2 h of making")'), 'Formula used: about 3 scoops from its scoop size; use-by line');
check((await text('#sheet .ft-line')).includes('Aptamil · Stage 1'), 'Formula used line shows the saved formula');
check((await text('#sheet [data-act="startbottle"]')).includes('Save bottle'), 'Just the amount: "Save bottle"');
await A.screenshot({ path: shots + '/feedset-bottle.png' });
await A.click('#sheet [data-act="startbottle"]'); await sleep(400);
f = (await entries()).find(e => e.kind === 'bottle');
check(f && f.end === f.start && f.ml === 90 && f.source === 'other' && f.leftoverMl === 0, 'Saved: 90 ml formula, finished, nothing left over');
check(f && f.ftype === 't-ft1' && f.fname === 'Aptamil · Stage 1' && f.fkind === 'standard', 'The bottle keeps the formula used (id, name, kind)');

// Timer + no Left over question: Stop saves straight away.
await set('bottle', 'mode', 'timer'); await set('bottle', 'leftover', false);
await A.click('.bar [data-act="feed"]'); await sleep(300); await A.click('#sheet [data-act="bottle"]'); await sleep(200);
await A.click('#sheet [data-act="startbottle"]'); await sleep(500);
check(await visible('#sheet .formula-safe'), 'Running formula bottle shows the use-by line');
await A.click('#sheet [data-act="stopbottle"]'); await sleep(500);
const bottles = (await entries()).filter(e => e.kind === 'bottle');
check(bottles.length === 2 && bottles.every(b => b.end != null) && await A.locator('#sheet:not([hidden])').count() === 0, 'No Left over question: Stop saved it, card closed');
await set('bottle', 'useby', false); await set('bottle', 'leftover', true); await set('bottle', 'milk', 'ask');
await A.click('.bar [data-act="feed"]'); await sleep(300); await A.click('#sheet [data-act="bottle"]'); await sleep(200);
check(!(await visible('#sheet .chip.on[data-src]')) && await visible('#sheet :text("Pick Breast milk or Formula.")'), 'Ask each time: nothing picked');
await close();

// Daily total target from the last weight.
await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'); c.S.growth = [{ id: 'g', type: 'growth', start: Date.now(), weightG: 4300 }]; });
await set('bottle', 'target', true); await sleep(200);
check((await text('.today-grid')).includes('of ~650'), `Today: "of ~650 ml" (${await text('.today-grid')})`);

// Pump: Total only → one amount, saved as one record for both sides.
await set('pumping', 'amounts', 'total');
await A.click('.bar [data-act="pump"]'); await sleep(300); await A.click('.bar [data-act="pump"]'); await sleep(400);
check(await visible('#sheet .pside .label:text("Total")') && !(await visible('#sheet [data-pin="right.ml"]')), 'Total only: one "Total" amount');
await A.fill('[data-pin="left.ml"]', '120'); await A.press('[data-pin="left.ml"]', 'Tab'); await sleep(300);
await A.click('[data-pstore="left"]'); await sleep(200); await A.click('#sheet [data-act="savepump"]'); await sleep(1500);
const pumps = (await entries()).filter(e => e.type === 'pump');
check(pumps.length === 1 && pumps[0].kind === 'both' && pumps[0].ml === 120 && /^LR/.test(pumps[0].code || 'LR'), `Saved one record, Left + Right, 120 ml (${pumps.map(p => p.kind + ' ' + p.code)})`);
await close();
await set('pumping', 'goal', true); await set('pumping', 'goalN', 8); await set('pumping', 'again', true); await set('pumping', 'againGap', 180); await set('pumping', 'wash', true); await set('pumping', 'trend', true); await sleep(200);
check((await text('.today-grid')).includes('1 of 8'), 'Pumps per day: "1 of 8"');
check(/next ~\d/.test(await text('.bar [data-act="pump"]')), 'Pump button: "next ~…"');
check(await visible('.washcard'), 'Wash parts card on Today');
await A.click('.washcard'); await sleep(400);
check(await visible('.washcard.done'), 'Tapped: ✓ Done for today');
await A.screenshot({ path: shots + '/feedset-pump-today.png' });
await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]'); await sleep(300);
check(await visible('[data-nav="pumptrend"]'), 'Pump output row on Reports');
await A.click('[data-nav="pumptrend"]'); await sleep(300);
check(await A.locator('.pumptrend .pt-row').count() === 7, 'Pump output page: 7 days');
await home();

// Colostrum: hospital bag reminder from today, sessions hint.
await A.evaluate(async () => { const f = await import('./js/features.js'); f.setOn('colostrum', true); });
await set('colostrum', 'bag', true); await set('colostrum', 'bagFrom', new Date().toLocaleDateString('en-CA')); await set('colostrum', 'sessions', true); await sleep(300);
check(await visible('.colobag'), 'Pack the colostrum card on Today');
check((await text('.bar [data-act="colo"]')).includes('0 of 3 today'), 'Colostrum button: "0 of 3 today"');
await A.click('[data-act="colobagbuy"]'); await sleep(600);
check(await A.evaluate(async () => (await import('./js/core.js')).S.supplies?.some(x => x.name === 'Cool bag and ice packs' && !x.bought)), 'Cool bag goes on the Supplies list');
await A.click('[data-act="colobagdone"]'); await sleep(300);
check(!(await visible('.colobag')), 'Packed: the card is gone');
await page('colostrum'); await sleep(200);
check(await visible('[data-optin="colostrum|bagFrom"]') && await visible('#app :text("Good to know")'), 'Colostrum settings: From date, Good to know still there');
await page('pumping'); await sleep(200);
await A.screenshot({ path: shots + '/feedset-pump.png', fullPage: true });

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
