// Medicine cabinet = the medicine stock (Dec 14), on two simulated phones (local emulator):
// the cabinet grouped by Used for with Contains, medicine allergies only on top, a visit's 💊 Prescribed (at home,
// typed → To buy by itself, bought → Add to cabinet → at home, 💊 Give it → a supplement), and Illness "Add it".
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, colorScheme: 'light' };
const browser = await chromium.launch();
{ const nc = browser.newContext.bind(browser); browser.newContext = async o => { const c = await nc(o); await c.addInitScript(() => localStorage.setItem('picos.healthView', 'list')); return c; }; }
const A = await (await browser.newContext(phone)).newPage(), B = await (await browser.newContext(phone)).newPage();
for (const [n, p] of [['A', A], ['B', B]]) p.on('pageerror', e => { console.log(n, 'pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async p => { if (await p.isVisible('#sheet:not([hidden])')) { await p.goBack(); await sleep(250); } for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await sleep(250); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
const toHealth = async p => { await toHome(p); await p.click('[data-tab="health"]'); await p.locator('.tab.on[data-tab="health"]').waitFor(); };

await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-family"]');
const link = (await A.textContent('#invite')).trim();
await toHome(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]'); await B.locator('.now').waitFor();

// Data: three medicines, a food allergy marked serious and a medicine allergy, a visit today.
await A.evaluate(async () => {
  const db = await import('./js/db.js'), now = Date.now();
  db.saveItem('medicines', 'm-ben', { name: 'Ben-u-ron', contains: 'Paracetamol', strength: '100 mg', form: 'drops', usedFor: 'fever', expiry: '2028-10', note: '', deleted: false });
  db.saveItem('medicines', 'm-vitc', { name: 'Vitamin C', contains: '', strength: '3 ml', form: 'syrup', usedFor: 'vitamins', expiry: '2027-12', note: '', deleted: false });
  db.saveItem('medicines', 'm-cover', { name: 'Thermometer covers', contains: '', strength: '', form: 'other', usedFor: '', expiry: '', note: '', deleted: false });
  db.saveItem('allergies', 'a-ban', { name: 'Banana', kind: 'food', reaction: 'Rash', serious: true, deleted: false });
  db.saveItem('allergies', 'a-amox', { name: 'Amoxicillin', kind: 'medicine', reaction: 'Hives', serious: false, deleted: false });
  db.saveEntry('v-today', { type: 'visit', start: now - 3600e3, end: now - 3600e3, time: '', kind: 'sick', title: 'Sick visit', doctor: '', location: 'Clinic', confirmed: true, note: '', by: 'Sergio', deleted: false });
}); await sleep(1000);

// Cabinet: grouped by Used for, Contains beside the name, no Used for = Other; medicine allergies only.
await toHealth(A); await A.click('.li:has-text("Medicine cabinet")');
await until(() => visible(A, '.med-row'));
const groups = await A.locator('.med-group').allTextContents();
check(JSON.stringify(groups.map(g => g.replace(/[\d⌄›]/g, '').replace(/\s+/g, ' ').trim())) === JSON.stringify(['🌡️ Fever & pain', '💊 Vitamins', '📦 Other']), `Groups in order, empty ones hidden (${groups.join(' | ')})`);
check((await text(A, '.med-row:has-text("Ben-u-ron") .ct')) === 'Paracetamol', 'Contains shows under the name');
const ban = await text(A, '.allergy-banner');
check(ban.includes('Medicine allergies') && ban.includes('Amoxicillin') && !ban.includes('Banana'), `Banner: medicine allergies only ("${ban}")`);
check(!(await visible(A, 'input[type="search"], #cab-search')), 'No search bar');
await A.screenshot({ path: shots + '/cabstock-cabinet.png' });
// Add medicine card: Contains + Used for chips (tap again un-picks).
await A.click('.med-row:has-text("Ben-u-ron")');
check(await A.inputValue('#md-contains') === 'Paracetamol' && await visible(A, '[data-muse="fever"].on'), 'Edit medicine: Contains and Used for filled in');
await A.click('[data-muse="fever"]');
check(!(await visible(A, '[data-muse].on')), 'Used for: tapping the picked chip un-picks it');
await A.goBack(); await sleep(300);

// Visit: 💊 Prescribed. Ben-u-ron from the cabinet = at home; typed Amoxi-something = To buy by itself.
await toHealth(A); await A.click('.li:has-text("Doctor visits")');
await A.click('.vx-open'); await sleep(300);
check(await visible(A, '#sheet .vx-ph:has-text("Prescribed")') && (await text(A, '#sheet')).includes('Nothing prescribed'), 'Open visit has a 💊 Prescribed part');
await A.click('[data-rxadd]'); await sleep(300);
check(await visible(A, '#sheet h2:has-text("Prescribed at")'), '＋ Add opens "Prescribed at"');
await A.click('[data-rxpick="m-ben"]'); await sleep(300);
check(await visible(A, '[data-rxpick="m-ben"].vx-added'), 'Ben-u-ron: ✓ Added');
await A.fill('#rx-new', 'Cetirizine'); await A.click('[data-act="rxnew"]'); await sleep(400);
check((await text(A, '#toast')).includes('Cetirizine is on the To buy list'), 'Typed one: "on the To buy list"');
await A.fill('#rx-new', 'vitamin c'); await A.click('[data-act="rxnew"]'); await sleep(400);
check((await text(A, '#toast')).includes('Vitamin C is in the cabinet'), 'Typed one that is in the cabinet counts as at home');
await A.click('[data-act="pickdone"]'); await sleep(400);
const rx = await A.locator('.vx-rx').allTextContents();
check(rx.length === 3 && rx[0].includes('✓ At home') && rx[1].includes('On the To buy list') && rx[2].includes('✓ At home'), `Inside the visit: where each one stands (${rx.map(x => x.replace(/\s+/g, ' ').trim()).join(' | ')})`);
await A.screenshot({ path: shots + '/cabstock-visit.png' });
// The other phone: Cetirizine is on its Supplies list, under Medicine cabinet.
await B.click('[data-tab="more"]'); await B.click('[data-nav="supplies"]');
check(await until(() => visible(B, '.sup-row:has-text("Cetirizine") .sup-cat:has-text("Medicine cabinet")')), 'Other phone: Cetirizine on To buy under Medicine cabinet');
// B buys it and adds it to the cabinet: the visit shows it at home.
await B.click('.sup-row:has-text("Cetirizine") [data-supbuy]'); await sleep(300);
await B.click('#toast button:has-text("Add to cabinet")'); await sleep(300);
check(await B.inputValue('#md-name') === 'Cetirizine', 'Add to cabinet: name filled in');
await B.fill('#md-exp', '2027-06'); await B.click('[data-act="savemed"]'); await sleep(800);
await sleep(800); await A.goBack(); await sleep(300); await A.click('.vx-open'); await sleep(300); // an open card doesn't redraw for the other phone's changes
check(await until(async () => (await A.locator('.vx-rx:has-text("Cetirizine")').textContent()).includes('✓ At home')), 'The visit on the other phone: Cetirizine now ✓ At home');

// 💊 Give it: makes it a supplement (dose, Until), then shows Giving.
await A.click('.vx-rx:has-text("Ben-u-ron") [data-rxgive]'); await sleep(300);
check(await visible(A, '#sheet h2:has-text("New supplement")') && (await text(A, '.sup-medbox')).includes('Ben-u-ron'), '💊 Give it: New supplement for Ben-u-ron');
await A.fill('#sp-dose', '2.5 ml'); await A.click('[data-act="savesup"]'); await sleep(600);
check(await until(() => visible(A, '.vx-rx:has-text("Ben-u-ron") .vx-st.ok')), 'Back on the visit: Ben-u-ron shows 💊 Giving');
await A.goBack(); await sleep(300);
check(await until(async () => (await text(A, '.vx.hero')).includes('Prescribed')), 'Next visit card summary lists 💊 Prescribed');

// Pediatrician report mentions it.
const report = await A.evaluate(async () => { const { rxText, visits } = await import('./js/features/visits.js'); return rxText(visits()[0]); });
check(report.includes('Ben-u-ron (at home)') && report.includes('Cetirizine'), `Report text: ${report}`);

// Illness: a medicine not in the cabinet → "Not in the cabinet · Add it".
await toHealth(A); await A.click('.li:has-text("Illness")');
await A.click('[data-act="addmedgiven"]'); await sleep(300);
check(!(await text(A, '#ir-notcab')), 'Empty name: no cabinet line');
await A.fill('#ir-med', 'Calpol'); await sleep(200);
check((await text(A, '#ir-notcab')).includes('Not in the cabinet'), 'Typed Calpol: "Not in the cabinet · Add it"');
await A.fill('#ir-med', 'Ben-u-ron'); await sleep(200);
check(!(await text(A, '#ir-notcab')), 'A cabinet name: no line');
await A.fill('#ir-med', 'Calpol'); await sleep(200);
await A.click('[data-act="iraddcab"]'); await sleep(300);
check(await A.inputValue('#md-name') === 'Calpol', 'Add it: Add medicine with Calpol');
await A.click('[data-act="savemed"]'); await sleep(500);
check(await visible(A, '#ir-med') && await A.inputValue('#ir-med') === 'Calpol' && !(await text(A, '#ir-notcab')), 'Back on the medicine card, Calpol now in the cabinet');

console.log(fails ? `\n${fails} FAILED` : '\nALL CABINET STOCK TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
