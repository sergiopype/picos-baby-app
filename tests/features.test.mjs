// V2 feature switches, on two simulated phones (local emulator, like app.test.mjs):
// Settings → Features, home and Activity follow the switches on both phones, and records survive off/on.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, colorScheme: 'light' };
const browser = await chromium.launch();
const A = await (await browser.newContext(phone)).newPage(), B = await (await browser.newContext(phone)).newPage();
for (const [n, p] of [['A', A], ['B', B]]) p.on('pageerror', e => { console.log(n, 'pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const toSettings = async p => { await p.click('[data-tab="more"]'); await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-features"]'); };
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
// Pages like Contacts are rows on the More tab.
const onMore = async (p, sel) => { await p.click('[data-tab="more"]'); await p.locator('.tab.on[data-tab="more"]').waitFor(); const v = await p.locator(sel).count() > 0; await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); return v; };
const flip = async (p, id) => { await toSettings(p); await p.click(`[data-feat="${id}"]`); await toHome(p); };
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);

// Setup: A makes the family, B joins with the invite link.
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await toSettings(A);
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor();

// Settings → Features lists every feature, all on but Solid food, Play and Colostrum (turned on before birth).
const rows = await A.locator('[data-feat]').evaluateAll(els => els.map(e => [e.dataset.feat, e.getAttribute('aria-checked')]));
check(JSON.stringify(rows.map(r => r[0]).sort()) === JSON.stringify(['allergies', 'bath', 'bottle', 'breast', 'cabinet', 'colostrum', 'contacts', 'cord', 'diaper', 'earnose', 'face', 'growth', 'illness', 'massage', 'milestones', 'milkstock', 'nails', 'nights', 'pedreport', 'play', 'pumping', 'rhythm', 'sleep', 'solid', 'stats', 'supplement', 'supplies', 'tummy', 'vaccines', 'visits']), `Features panel lists every feature (${rows.map(r => r[0]).join(', ')})`);
check(rows.every(r => r[1] === (['solid', 'play', 'colostrum'].includes(r[0]) ? 'false' : 'true')), 'All features start switched on, except Solid food (from about 6 months), Play and Colostrum');
await A.click('.topbar [data-nav="home"]'); await A.waitForTimeout(300);
check(await A.isVisible('text=Picos Baby App V2'), 'Settings shows the app version V2');
await A.click('[data-nav="set-features"]'); await A.waitForTimeout(300);
for (let i = 0; i < 5; i++) { try { await A.locator('.panel.features').screenshot({ path: shots + '/v2-features-panel.png' }); break; } catch { await sleep(300); } } // the screen redraws when data arrives
await toHome(A);

// With everything on, Today has 4 handoff rows (feed, diaper, sleep, today's totals), 4 buttons, the milk stock line; Contacts is on More.
check(await A.locator('.now > .tile').count() === 4 && await A.locator('.bar .act').count() === 4, 'All on: 4 handoff rows and 4 buttons');
check(await onMore(A, '[data-nav="contacts"]') && await visible(A, '[data-tab="stock"]') && !(await visible(A, '.stockline')), 'All on: Contacts on the More tab, Milk stock tab, no milk stock card on Today');

// Log a diaper, then switch Diaper off on A.
await A.click('[data-act="diaper"]'); await A.click('[data-diaper="wet"]');
await sleep(800);
await flip(A, 'diaper');
check(!(await visible(A, '.tile.diaper')) && !(await visible(A, '.act.diaper')), 'Diaper off: its tile and button are gone on A');
check(await until(async () => !(await visible(B, '.tile.diaper')) && !(await visible(B, '.act.diaper'))), 'Diaper off: gone on B too (shared switches)');
check(!(await A.textContent('.today')).includes('wet / dirty'), 'Diaper off: no wet / dirty line in Today');
const btns = await A.locator('.bar .act').evaluateAll(els => els.map(e => { const r = e.getBoundingClientRect(); return [Math.round(r.top), Math.round(r.width)]; }));
const barW = await A.locator('.bar-inner').evaluate(e => e.getBoundingClientRect().width);
check(btns.length === 3 && btns.every(b => b[0] === btns[0][0]) && btns.every(b => b[1] > barW / 3 - 12), `Three buttons left: one row, each a third of the width (${JSON.stringify(btns)})`);
await A.screenshot({ path: shots + '/v2-home-diaper-off.png' });
await A.click('[data-tab="more"]'); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
check((await A.locator('.row .ic').allTextContents()).includes('🧷'), 'Diaper off: its records stay in Activity (persona round 3: records stay)');
await A.click('[data-act="filters"]');
check(!(await visible(A, '[data-ftype="diaper"]')), 'Diaper off: no Diaper chip in the Activity filter');
await toHome(A);

// Switch it back on: the record is still there.
await flip(A, 'diaper');
check(await visible(A, '.tile.diaper') && (await A.textContent('.tile.diaper')).includes('Wet'), 'Diaper on again: tile shows the earlier wet diaper');
check(await until(() => visible(B, '.tile.diaper')), 'Diaper on again: back on B too');
await A.click('[data-tab="more"]'); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
check((await A.locator('.row .ic').allTextContents()).includes('🧷'), 'Diaper on again: its record is back in Activity');
await toHome(A);

// Breast off: the Feed card is the bottle only.
await flip(A, 'breast');
check(!(await A.textContent('.act.feed')).includes('next:'), 'Breast off: Feed button does not say the next side');
await A.click('[data-act="feed"]');
check(!(await visible(A, '[data-feed]')) && await visible(A, '[data-src]') && !(await visible(A, '.bottle-btn')), 'Breast off: Feed card has no Left / Right, opens straight on the bottle');
await A.click('[data-act="close"]');
await flip(A, 'breast');
await A.click('[data-act="feed"]');
check(await visible(A, '[data-feed="left"]') && await visible(A, '.bottle-btn'), 'Breast on again: Left / Right and Bottle are back');
await A.click('[data-act="close"]');

// Bottle off: the Feed card is Left / Right only.
await flip(A, 'bottle');
await A.click('[data-act="feed"]');
check(await visible(A, '[data-feed="left"]') && !(await visible(A, '.bottle-btn')), 'Bottle off: Feed card has Left / Right only');
await A.click('[data-act="close"]');
await flip(A, 'bottle');

// Contacts, Milk stock, Pumping, Sleep off.
for (const id of ['contacts', 'milkstock', 'pumping', 'sleep']) await flip(A, id);
check(!(await onMore(A, '[data-nav="contacts"]')), 'Contacts off: no Contacts row on More');
check(!(await visible(A, '[data-tab="stock"]')), 'Milk stock off: no Milk stock tab');
check(!(await visible(A, '.act.pump')) && !(await visible(A, '.act.sleep')) && !(await visible(A, '.tile.sleep')), 'Pumping and Sleep off: their tile and buttons are gone');
await A.screenshot({ path: shots + '/v2-home-few-on.png' });
for (const id of ['contacts', 'milkstock', 'pumping', 'sleep']) await flip(A, id);
check(await A.locator('.now > .tile').count() === 4 && await A.locator('.bar .act').count() === 4 && await visible(A, '[data-tab="stock"]') && await onMore(A, '[data-nav="contacts"]'), 'All on again: everything is back');
check(await until(async () => (await B.locator('.bar .act').count()) === 4), 'All on again on B');

// The switch survives a reload (kept on the phone and in the database).
await flip(A, 'diaper'); await A.reload(); await A.locator('.now').waitFor(); await sleep(800);
check(!(await visible(A, '.tile.diaper')), 'Switch still off after reopening the app');
await flip(A, 'diaper');

console.log(fails ? `\n${fails} FAILED` : '\nALL FEATURE TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
