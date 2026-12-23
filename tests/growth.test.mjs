// Growth feature, on two simulated phones (local emulator, like supplement.test.mjs):
// add a measurement from 10 days ago (older than the live week) and one today, the change since last time,
// the other phone sees it, the Growth page, edit an old one, Activity, delete, switch off, home still fits.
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
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);
const text = (p, sel) => p.textContent(sel).catch(() => '');
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
// Growth lives on the Health tab.
const toHealth = async p => { await toHome(p); await p.click('[data-tab="health"]'); await p.locator('.tab.on[data-tab="health"]').waitFor(); };
const day = n => { const d = new Date(Date.now() - n * 86400e3); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');

// The number readers, checked in the real browser.
const unit = await A.evaluate(async () => {
  const G = await import('./js/features/growth.js');
  return { w1: G.parseWeight('4.12'), w2: G.parseWeight('4,12'), w3: G.parseWeight('4120'), w4: G.parseWeight(''), w5: G.parseWeight('41'),
    c1: G.parseCm('55,55'), c2: G.parseCm('5'), d1: G.deltaText('weightG', -40), d2: G.deltaText('lengthCm', 1.5), d3: G.deltaText('headCm', 0) };
});
check(unit.w1 === 4120 && unit.w2 === 4120 && unit.w3 === 4120 && unit.w4 === null && Number.isNaN(unit.w5), 'Weight reads "4.12", "4,12" and "4120" as 4120 g; empty is none; 41 kg is refused');
check(unit.c1 === 55.6 && Number.isNaN(unit.c2), 'Length keeps one decimal; 5 cm is refused');
check(unit.d1 === '−40 g' && unit.d2 === '+1.5 cm' && unit.d3 === 'no change', 'Changes read "−40 g", "+1.5 cm", "no change"');

await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-family"]');
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
check(await A.locator('[data-feat="growth"]').getAttribute('aria-checked') === 'true', 'Growth is in Settings → Features, switched on');
await toHealth(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor(); await B.click('[data-tab="health"]');

check((await text(A, '.growline')).includes('Add a measurement'), 'No measurements yet: Health shows "Add a measurement"');

// First check-up, 10 days ago (older than the 7 days the app keeps live).
await A.click('.growline');
await A.fill('#gr-date', day(10)); await A.fill('#gr-weight', '3,95'); await A.fill('#gr-length', '52');
await A.click('[data-gplace="home"]');
check(await A.inputValue('#gr-weight') === '3,95', 'Typed weight survives picking Home');
await A.click('[data-gplace="clinic"]');
await A.click('[data-act="savegrowth"]');
check(await until(async () => (await text(A, '.growline')).includes('3.95 kg · 52 cm')), 'A 10-day-old measurement still shows on Health');
check((await text(A, '.growline')).includes('10 days ago') && (await text(A, '.growline')).includes('First measurement'), 'Card says "10 days ago" and "First measurement"');

// A wrong weight is refused and the card stays open.
await A.click('[data-nav="growth"]'); await A.click('[data-act="addgrowth"]');
await A.fill('#gr-weight', '41'); await A.click('[data-act="savegrowth"]');
check(await visible(A, '#gr-weight') && (await text(A, '#toast')).includes('Weight looks wrong'), 'A weight of 41 kg is refused with a clear message');
await A.fill('#gr-weight', '4.12'); await A.fill('#gr-length', '55.5'); await A.fill('#gr-head', '37.5');
check(await A.locator('[data-gplace="clinic"].on').count() === 1, 'New measurement starts on the last place used (Clinic)');
await A.click('[data-act="savegrowth"]');
await toHealth(A);
check(await until(async () => (await text(A, '.growline')).includes('4.12 kg · 55.5 cm · head 37.5 cm')), 'Health shows the latest: 4.12 kg · 55.5 cm · head 37.5 cm');
check((await text(A, '.growline')).includes('+170 g since last time') && (await text(A, '.growline')).includes('· today'), 'Health shows "+170 g since last time" and "today"');
check(await until(async () => (await text(B, '.growline')).includes('+170 g since last time')), 'The other phone sees it too');
const fits = await A.evaluate(() => document.querySelector('.growline').getBoundingClientRect().top < innerHeight - 60);
check(fits, 'The Growth block is on the first screen of Health (since Dec 13 the Health handoff sits on top)');
await sleep(400); await A.screenshot({ path: shots + '/growth-home.png' });

// Growth page: both, newest first, each with its change.
await A.click('.growline'); await A.locator('.gr-row').first().waitFor();
check(await A.locator('.gr-row').count() === 2, 'Growth page lists both measurements');
const first = await A.locator('.gr-row').first().textContent();
check(first.includes('▲ 170 g in 10 d') && first.includes('+17 g a day') && first.includes('▲ 3.5 cm') && await A.locator('.gr-row').first().locator('.dl.up').count() === 2, 'Newest card: green chips "▲ 170 g in 10 d" (+17 g a day) and "▲ 3.5 cm"');
await A.screenshot({ path: shots + '/growth-page.png' });

// Fix the old one (outside the live week): weight 3.90.
await A.locator('.gr-row').nth(1).click();
check(await A.inputValue('#ed-weight') === '3.95', 'Old measurement opens in the edit card');
await A.fill('#ed-weight', '3.90'); await A.click('[data-act="saveedit"]');
check(await until(async () => (await A.locator('.gr-row').first().textContent()).includes('▲ 220 g in 10 d')), 'Editing the old weight updates the change to ▲ 220 g');
await toHome(A);

// Activity: today's measurement (the 7-day default) with a 📏 chip.
await A.click('[data-tab="more"]'); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
check((await A.locator('.row .ic').allTextContents()).filter(x => x === '📏').length === 1, 'Activity shows the measurement from this week');
await A.click('[data-act="filters"]');
check(await visible(A, '[data-ftype="growth"]'), 'Activity filter has a 📏 Growth chip');
await toHealth(A);

// Delete the newest: home falls back to the older one.
await A.click('.growline'); await A.locator('.gr-row').first().click();
await A.click('[data-act="delete"]'); await sleep(450); await A.click('[data-act="delete"]');
await toHealth(A);
check(await until(async () => (await text(A, '.growline')).includes('3.90 kg') && (await text(A, '.growline')).includes('First measurement')), 'After deleting the newest, Health shows the older one');

// Switch off: card gone, V1 home layout.
await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-features"]'); await A.click('[data-feat="growth"]'); await toHome(A);
check(!(await visible(A, '.growline')) && await visible(A, '[data-tab="health"]'), 'Growth off: no Growth card (Health stays for Vaccines)');
// Every Health feature off: the Health tab goes (nothing in it).
await A.evaluate(async () => { const F = await import('./js/features.js'); for (const f of F.FEATURES) if (f.group === 'Health' && F.isOn(f.id) && f.health) F.setOn(f.id, false); });
await A.click('[data-tab="more"]'); await toHome(A);
check(!(await visible(A, '[data-tab="health"]')), 'Every Health feature off: no Health tab (nothing in it)');
check(await A.locator('.now > .tile').count() === 4 && await A.locator('.bar .act').count() === 4, 'Growth off: Today layout unchanged');

console.log(fails ? `\n${fails} FAILED` : '\nALL GROWTH TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
