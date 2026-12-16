// Medicine cabinet on two simulated phones (local emulator): the expiry maths, the Health row, add with a
// month of expiry, sorted by expiry with expired ones amber, the other phone sees it, edit, remove with Undo,
// switch off.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const openNote = async p => { const b = p.locator('#sheet [data-opennote]'); if (await b.count() && await b.first().isVisible()) await b.first().click(); };
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, colorScheme: 'light' };
const browser = await chromium.launch();
// These checks read Health's rows in List view; Tiles (the default since Dec 13) is tested in layout.test.mjs.
{ const nc = browser.newContext.bind(browser); browser.newContext = async o => { const c = await nc(o); await c.addInitScript(() => localStorage.setItem('picos.healthView', 'list')); return c; }; }
const A = await (await browser.newContext(phone)).newPage(), B = await (await browser.newContext(phone)).newPage();
for (const [n, p] of [['A', A], ['B', B]]) p.on('pageerror', e => { console.log(n, 'pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
const toHealth = async p => { await toHome(p); await p.click('[data-tab="health"]'); await p.locator('.tab.on[data-tab="health"]').waitFor(); };
const toSettings = async p => { await toHome(p); await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-features"]'); };
const ym = k => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + k); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

// The maths, in the browser.
await A.goto(URL0);
const unit = await A.evaluate(async () => {
  const C = await import('./js/features/cabinet.js');
  const now = new Date(2026, 11, 4).getTime();
  return { left: [C.monthsLeft('2026-12', now), C.monthsLeft('2027-03', now), C.monthsLeft('2026-11', now)],
    st: ['2026-11', '2026-12', '2027-02', '2027-03', ''].map(e => C.status({ expiry: e }, now)),
    txt: ['2026-11', '2026-12', '2027-01', '2027-08', ''].map(e => C.expiryText({ expiry: e }, now)) };
});
check(JSON.stringify(unit.left) === '[0,3,-1]', `Months left: this month 0, March 3, last month -1 (${unit.left})`);
check(JSON.stringify(unit.st) === '["expired","soon","soon","ok","nodate"]', `Status: expired / soon (this month and next 2) / ok / no date (${unit.st})`);
check(unit.txt[0].startsWith('Expired November') && unit.txt[1] === 'Expires this month' && unit.txt[2] === 'Expires in January' && /^Expires August 2027/.test(unit.txt[3]) && unit.txt[4] === 'No expiry date', `Texts: ${unit.txt.join(' | ')}`);

await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
await toSettings(A);
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
check(await A.locator('[data-feat="cabinet"][aria-checked="true"]').count() === 1, 'Medicine cabinet is in Settings → Features, switched on');
await toHome(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor();

// Health row, empty page.
await toHealth(A);
check((await text(A, '.li:has-text("Medicine cabinet") small')) === 'Add what you keep at home', 'Health row: "Add what you keep at home"');
await A.click('.li:has-text("Medicine cabinet")');
check(await A.isVisible('text=Nothing yet'), 'Its page starts empty');

// Add: paracetamol syrup expiring in 8 months.
await A.click('[data-act="addmed"]');
check(await A.isVisible('#sheet h2:has-text("Add medicine")'), 'Add medicine card');
await A.click('[data-act="savemed"]');
check((await text(A, '#toast')).includes('Add a name first'), 'No name: "Add a name first"');
await A.fill('#md-name', 'Paracetamol'); await A.fill('#md-strength', '120 mg/5 ml'); await A.fill('#md-exp', ym(8)); await openNote(A); await A.fill('#md-note', 'Opened 1 Dec');
await A.screenshot({ path: shots + '/cabinet-add.png' });
await A.click('[data-act="savemed"]');
check((await text(A, '#toast')).includes('Paracetamol added'), '"Paracetamol added"');
check(await until(async () => (await A.locator('.med-row .tg.pc').allTextContents()).join('|') === '120 mg/5 ml|Syrup'), 'On the page with strength and form tags');

// Saline drops expiring next month, nappy cream already expired: sorted by expiry, expired first.
await A.click('[data-act="addmed"]'); await A.fill('#md-name', 'Saline drops'); await A.click('[data-mform="drops"]'); await A.fill('#md-exp', ym(1)); await A.click('[data-act="savemed"]');
await A.click('[data-act="addmed"]'); await A.fill('#md-name', 'Nappy cream'); await A.click('[data-mform="cream"]'); await A.fill('#md-exp', ym(-1)); await A.click('[data-act="savemed"]');
check(await until(async () => (await A.locator('.med-row').count()) === 3), 'Three items');
const names = await A.locator('.med-row .name').allTextContents();
check(JSON.stringify(names) === '["Nappy cream","Saline drops","Paracetamol"]', `Sorted by expiry, expired first (${names})`);
check(await visible(A, '.med-row.expired:has-text("Nappy cream")') && (await text(A, '.med-row.expired .when')).startsWith('Expired'), 'Nappy cream is amber: "Expired …"');
check((await text(A, '.med-row.soon .when')).startsWith('Expires in'), 'Saline drops: "Expires in <next month>"');
await A.evaluate(() => document.querySelector('#toast')?.setAttribute('hidden', '')); await sleep(300);
await A.screenshot({ path: shots + '/cabinet-page.png' });

// The other phone: the Health row with the expired badge.
await toHealth(B);
check(await until(async () => (await text(B, '.li:has-text("Medicine cabinet") small')) === '3 items · 1 expired'), `Other phone, Health row: "${await text(B, '.li:has-text("Medicine cabinet") small')}"`);
check(await visible(B, '.li:has-text("Medicine cabinet") .badge.late'), 'With an amber "expired" badge');
await B.evaluate(() => document.querySelector('#toast')?.setAttribute('hidden', '')); await sleep(300);
await B.screenshot({ path: shots + '/cabinet-health.png' });

// Edit: tap one, change the expiry.
await A.click('.med-row:has-text("Saline drops")');
check(await A.isVisible('#sheet h2:has-text("Edit medicine")') && (await A.inputValue('#md-exp')) === ym(1), 'Tap one: Edit medicine with its expiry');
await A.fill('#md-exp', ym(12)); await A.click('[data-act="savemed"]');
check(await until(async () => (await text(A, '.med-row:has-text("Saline drops") .when')).startsWith('Expires ') && !(await text(A, '.med-row:has-text("Saline drops") .when')).startsWith('Expires in')), 'Edited: expires next year');

// Remove the expired one, Undo, remove again: the row goes back to "N items · 1 expires in …".
await A.click('.med-row:has-text("Nappy cream")');
await A.click('[data-act="delmed"]'); check((await text(A, '[data-act="delmed"]')) === 'Tap again to remove', 'Remove asks twice');
await A.click('[data-act="delmed"]');
check(await until(async () => (await A.locator('.med-row').count()) === 2), 'Removed');
await A.click('#toast [data-toast="0"]');
check(await until(async () => (await A.locator('.med-row').count()) === 3), 'Undo brings it back');
await A.click('.med-row:has-text("Nappy cream")'); await A.click('[data-act="delmed"]'); await A.click('[data-act="delmed"]');
await A.click('.med-row:has-text("Paracetamol")'); await A.fill('#md-exp', ym(2)); await A.click('[data-act="savemed"]');
check(await until(async () => (await text(B, '.li:has-text("Medicine cabinet") small')).startsWith('2 items · 1 expires in ')), `Health row: "${await text(B, '.li:has-text("Medicine cabinet") small')}"`);

// Switch off: no row.
await toSettings(A); await A.click('[data-feat="cabinet"]'); await toHealth(A);
check(!(await visible(A, '.li:has-text("Medicine cabinet")')), 'Switched off: no Medicine cabinet row');

console.log(fails ? `\n${fails} FAILED` : '\nALL CABINET TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
