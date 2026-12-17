// Tummy Time on two simulated phones (local emulator): the goal by age, the Daily checks card, start on one
// phone and see the timer on the other, stop, minutes today, done in green, the settings page, edit, switch.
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
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
const toSettings = async p => { await toHome(p); await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-features"]'); };

await A.goto(URL0);
const unit = await A.evaluate(async () => {
  const T = await import('./js/features/tummy.js'), L = await import('./js/logic.js');
  const now = new Date(2026, 11, 4, 18, 0).getTime(), from = L.startOfDay(now), M = 60e3;
  const list = [
    { type: 'tummy', start: from - 5 * M, end: from + 4 * M }, // over midnight: 4 min today
    { type: 'tummy', start: from + 10 * 3600e3, end: from + 10 * 3600e3 + 6 * M },
    { type: 'tummy', start: now - 3 * M, end: null }, // running
    { type: 'sleep', start: from, end: now },
  ];
  return { goals: ['2026-12-01', '2026-11-01', '2026-10-01', ''].map(b => T.ageGoal(b, now)), mins: T.minutesToday(list, now) };
});
check(JSON.stringify(unit.goals) === '[10,20,30,30]', `Goal by age: first month 10, 1–2 months 20, then 30 (${unit.goals})`);
check(unit.mins === 13, `Minutes today count from midnight and include the running one (${unit.mins})`);

// Born 40 days ago: goal 20 min, like the mockup.
const birth = await A.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 40); return d.toLocaleDateString('en-CA'); });
await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', birth); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
await toSettings(A);
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
check(await A.locator('[data-feat="tummy"][aria-checked="true"]').count() === 1, 'Tummy Time is in Settings → Features (Activities), switched on');
await toHome(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor();

check((await text(A, '.tummycard')).includes('0 of 20 min') && (await text(A, '.tummycard .dc-st')) === '20 min left', 'Card: "0 of 20 min", "20 min left"');
const order = await A.locator('.daily .dc .dc-t').allTextContents();
check(JSON.stringify(order) === JSON.stringify(['Supplement', 'Tummy time']), `Order like the mockup: ${order}`);

// Start on A, see it running on B, stop on B.
await A.click('.tummycard');
check((await text(A, '#toast')).includes('Tummy time started') && await until(async () => visible(A, '.tummycard.running')), 'Tap: started, card shows the timer and "Stop"');
check(await until(async () => visible(B, '.tummycard.running')), 'The other phone sees it running');
await sleep(1500);
await B.click('.tummycard');
check((await text(B, '#toast')).startsWith('Tummy time'), `Stopped on the other phone: "${await text(B, '#toast')}"`);
check(await until(async () => !(await visible(A, '.tummycard.running'))), 'Stopped on both');

// Twelve earlier minutes today, then the mockup's "12 of 20 min · 8 min left".
await A.evaluate(async () => { const db = await import('./js/db.js'), t = Date.now() - 30 * 60e3; db.saveEntry('tt1', { type: 'tummy', start: t, end: t + 12 * 60e3, by: 'Ana Rita', note: '', deleted: false }); });
check(await until(async () => (await text(A, '.tummycard')).includes('12 of 20 min') && (await text(A, '.tummycard .dc-st')) === '8 min left'), '"12 of 20 min · 8 min left"');
await A.evaluate(() => document.querySelector('#toast')?.setAttribute('hidden', '')); await sleep(300);
await A.screenshot({ path: shots + '/tummy-today.png' });

// Reports and edit.
await A.click('[data-tab="more"]'); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
check(await until(async () => (await A.locator('.row:has-text("Tummy time · 12 min")').count()) === 1), 'Reports: "Tummy time · 12 min"');
await A.click('[data-act="filters"]');
check(await visible(A, '[data-ftype="tummy"]'), 'Reports filter has a 🧸 Tummy time chip');
await A.click('[data-act="filters"]');
await A.click('.row:has-text("Tummy time · 12 min")');
check(await A.isVisible('#sheet h2:has-text("Edit tummy time")') && await A.isVisible('#ed-end'), 'Edit card with start and end');
await A.click('#sheet [data-act="close"]');

// Settings page: set 10 min → done in green.
await toSettings(A); await A.click('[data-featpage="tummy"]');
check(await A.isVisible('[data-opt="tummy|goal|0"].on') && (await text(A, '[data-opt="tummy|goal|0"]')).includes('20 min now'), 'Its page: "By age (20 min now)" picked');
await A.click('[data-opt="tummy|goal|10"]');
await A.screenshot({ path: shots + '/tummy-settings.png' });
await A.goBack(); await sleep(300); await toHome(A);
check(await until(async () => visible(A, '.tummycard.done')) && (await text(A, '.tummycard .dc-st')) === '✓ Done', 'Goal 10 min: card is green, "✓ Done"');
check(await until(async () => (await text(B, '.tummycard')).includes('of 10 min')), 'The goal is shared with the other phone');

// Switch off.
await toSettings(A); await A.click('[data-feat="tummy"]'); await toHome(A);
check(!(await visible(A, '.tummycard')) && await A.locator('.now > .tile').count() === 4, 'Switched off: no card, rest of Today unchanged');

console.log(fails ? `\n${fails} FAILED` : '\nALL TUMMY TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
