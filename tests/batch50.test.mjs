// PR #50 extras: Tummy time ✏️ edits today's last session (and Edit on the stop pop-up), milk bag Delete
// (small text under Discard / Save, asks twice, Undo), and the manifest's dark colours for the phone's bars.
import { chromium } from 'playwright';
import fs from 'fs';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light' })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// Tummy time ✏️
check(!(await visible('.tummycard')) || !(await visible('.tt-mins')), 'No minutes link before any tummy time today');
await A.click('.tummycard'); await sleep(400);
check(await visible('.tummycard.running') && !(await visible('.tt-mins')), 'Running: still no minutes link');
await A.click('.tummycard'); await sleep(500);
check(await visible('#toast button:has-text("Edit")'), 'Stop pop-up has Edit');
await A.click('#toast button:has-text("Edit")'); await sleep(400);
check(await visible('#sheet h2:has-text("Edit tummy time")'), 'Edit on the pop-up opens the edit card');
await A.click('#sheet [data-act="close"]'); await sleep(400);
check(await visible('.dc-wrap .tt-mins'), 'The minutes open the last session once one is done');
await A.click('.tt-mins'); await sleep(400);
check(await visible('#sheet h2:has-text("Edit tummy time")'), '✏️ opens the edit card');
check(!(await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.entries.some(e => e.type === 'tummy' && e.end == null); })), 'Tapping ✏️ did not start a new session');
await A.click('#sheet [data-act="close"]'); await sleep(300);

// Milk bag Delete
await A.evaluate(async () => { const db = await import('./js/db.js');
  db.saveMilk('bd1', { code: 'L-201', side: 'left', container: 'bag', place: 'fridge', ml: 80, left: 80, pumpedAt: Date.now() - 36e5, note: '', deleted: false, discarded: false }); });
await sleep(600);
await A.click('[data-tab="stock"]'); await sleep(300);
await A.click('[data-milk="bd1"]'); await sleep(300);
check(await visible('#sheet [data-act="discard"]') && await visible('#sheet .mk-delete:has-text("Delete · logged by mistake")'), 'Bag card: Discard stays, Delete is small text below');
await A.click('#sheet .mk-delete'); await sleep(200);
check(await visible('#sheet .mk-delete:has-text("Tap again")'), 'Delete asks twice');
await A.click('#sheet .mk-delete'); await sleep(500);
check(!(await visible('[data-milk="bd1"]')) && await A.evaluate(async () => { const { S } = await import('./js/core.js'); const p = S.milk.find(x => x.id === 'bd1'); return p.deleted === true && !p.discarded; }), 'Deleted: gone from stock, not counted as discarded');
await A.click('#toast [data-toast="0"]'); await sleep(500);
check(await visible('[data-milk="bd1"]'), 'Undo brings the bag back');

// Phone bars: the manifest's fixed colour is the night background.
const m = JSON.parse(fs.readFileSync('app/manifest.webmanifest', 'utf8'));
check(m.background_color === '#120d0a' && m.theme_color === '#120d0a', 'Manifest colours = night background (phone bottom bar)');
check(await A.evaluate(() => document.querySelector('meta[name="theme-color"]').content === (document.documentElement.dataset.theme === 'dark' ? '#120d0a' : '#faf7f2')), 'The top bar still follows the day / night look');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
