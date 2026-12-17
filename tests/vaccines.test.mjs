// Vaccines on two simulated phones (local emulator, like care.test.mjs): the list starts empty, the parents
// add suggested ones and their own, due dates from the birth date, "Coming up" on Today, mark given,
// a dose older than the live week, edit, remove with Undo, Reports and the switch.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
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
const hideToast = p => p.evaluate(() => document.querySelector('#toast')?.setAttribute('hidden', ''));
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
const toVaccines = async p => { await toHome(p); await p.click('[data-tab="health"]'); await p.click('.vacline'); await p.locator('h1:has-text("Vaccines")').waitFor(); };
const toSettings = async p => { await toHome(p); await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-features"]'); };

// The date maths, checked in the real browser.
await A.goto(URL0);
const unit = await A.evaluate(async () => {
  const V = await import('./js/features/vaccines.js'), L = await import('./js/logic.js');
  const now = new Date(2026, 11, 4, 18, 0).getTime(), birth = '2026-10-15';
  const vaccines = [
    { id: 'a', name: 'BCG', ageM: 0 }, { id: 'b', name: 'PCV 1', ageM: 2 }, { id: 'c', name: 'MMR', ageM: 12 },
    { id: 'd', name: 'Own', date: '2026-12-01' }, { id: 'e', name: 'Gone', ageM: 2, deleted: true },
  ];
  const given = [{ id: 'g', type: 'vaccine', vacId: 'a', start: new Date(2026, 9, 16).getTime() }];
  const rows = V.plan([], now, { vaccines, birth, given });
  const noBirth = V.plan([], now, { vaccines: [{ id: 'x', name: 'X', ageM: 2 }], birth: '', given: [] })[0];
  return {
    pcvDue: new Date(V.dueAt({ ageM: 2 }, birth)).toDateString(), mmrDue: new Date(V.dueAt({ ageM: 12 }, birth)).toDateString(),
    order: rows.map(r => `${r.name}:${r.status}`), noBirth: noBirth.status, text: V.dueText(rows.find(r => r.id === 'd')),
    rel: [0, 1, -1, 12, -5].map(V.relDays),
  };
});
check(unit.pcvDue === 'Tue Dec 15 2026' && unit.mmrDue === 'Fri Oct 15 2027', `Due dates from the birth date: 2 months → ${unit.pcvDue}, 12 months → ${unit.mmrDue}`);
check(JSON.stringify(unit.order) === JSON.stringify(['Own:overdue', 'PCV 1:soon', 'MMR:later', 'BCG:given']), `To give by date, then given; removed ones left out (${unit.order})`);
check(unit.noBirth === 'nodate', 'No birth date: no due date yet');
check(unit.text.startsWith('Overdue · was due') && unit.text.includes('3 days ago'), `Overdue text: "${unit.text}"`);
check(JSON.stringify(unit.rel) === JSON.stringify(['today', 'tomorrow', 'yesterday', 'in 12 days', '5 days ago']), `Relative days (${unit.rel})`);

// Set-up: born 50 days ago, so the birth vaccines are overdue and the 2-month ones are coming up.
const birth = await A.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 50); return d.toLocaleDateString('en-CA'); });
await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', birth); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
await toSettings(A);
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
check(await A.locator('[data-feat="vaccines"][aria-checked="true"]').count() === 1, 'Vaccines is in Settings → Features (Health), switched on');
await toHome(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor();

// Empty to start with.
check(!(await visible(A, '.reminds')), 'Nothing under "Coming up" yet');
await A.click('[data-tab="health"]');
check((await text(A, '.vacline')).includes('Add the vaccines you choose'), 'Health tab: Vaccines row says "Add the vaccines you choose"');
await A.click('.vacline');
check(await A.isVisible('text=No vaccines yet'), 'The list starts empty');

// Add: tick four suggested ones, and type our own.
await A.click('[data-act="addvac"]');
check(await A.isVisible('#sheet h2:has-text("Add vaccines")') && await A.locator('[data-vsug]').count() > 15, 'Add card shows the recommended ones to pick');
for (const k of ['bcg', 'hepb1', 'pcv1', 'rota1']) await A.click(`[data-vsug="${k}"]`);
await A.fill('#vc-name', 'Hepatitis A (private)'); await A.click('[data-vwhen="12"]');
check((await text(A, '[data-act="savevac"]')) === 'Add 5', 'Button says "Add 5"');
await A.screenshot({ path: shots + '/vaccines-add.png' });
await A.click('[data-act="savevac"]');
check((await text(A, '#toast')).includes('5 vaccines added'), '"5 vaccines added"');
check(await until(async () => (await A.locator('.vac-row').count()) === 5), 'Five vaccines on the page');
check(await A.locator('.vac-row.overdue').count() === 2 && (await text(A, '.vac-row:first-child .when, .vac-row.overdue .when')).startsWith('Overdue'), 'The two birth vaccines are overdue (amber)');
const pcv = await text(A, '.vac-row:has-text("Pneumococcal") .when');
check(/^Due .* · in \d+ days$/.test(pcv), `PCV: "${pcv}"`);
check((await text(A, '.vac-row:has-text("Hepatitis A") .role')) === '12 months', 'Our own vaccine at 12 months');

// Suggested ones already added can't be added twice.
await A.click('[data-act="addvac"]');
check(await A.locator('.vs.added').count() === 4 && !(await visible(A, '[data-vsug="bcg"]')), 'Add card: the four already added say "Already added"');
await A.click('#sheet [data-act="close"]');

// The other phone: Coming up on Today.
check(await until(async () => (await B.locator('.reminds .remind').count()) === 2), 'Other phone, Today: two "Coming up" lines');
check((await text(B, '.reminds .remind:first-child')).includes('overdue') && await B.locator('.reminds .remind.late').count() === 1, 'First line: the birth vaccines, overdue');
check((await text(B, '.reminds .remind:nth-child(2)')).includes('2-month vaccines'), `Second line: "${await text(B, '.reminds .remind:nth-child(2)')}"`);
await hideToast(B); await sleep(300); await B.screenshot({ path: shots + '/vaccines-today.png' });

// Mark BCG given on the other phone.
await B.click('.reminds .remind:first-child');
await B.locator('h1:has-text("Vaccines")').waitFor();
await B.click('.vac-row:has-text("BCG") [data-vgive]');
check(await B.isVisible('#sheet h2:has-text("BCG")') && await B.isVisible('[data-vplace="clinic"].on'), 'Mark given: date (today) and Clinic');
check(!(await B.isVisible('#vg-note')) && await B.isVisible('[data-opennote]'), 'Note folded behind "+ Add a note"');
await B.click('[data-opennote]');
await B.fill('#vg-note', 'Left arm');
await B.click('[data-act="savegive"]');
check((await text(B, '#toast')).includes('BCG (tuberculosis) given'), '"BCG given" with Undo');
check(await until(async () => (await text(A, '[data-vacgiven]')).includes('Given') && !(await visible(A, '.vac-row.given'))), 'Given starts folded: "Given 1 ›"');
await A.click('[data-vacgiven]');
check(await until(async () => (await text(A, '.vac-row:has-text("BCG") .when')).startsWith('Given') && (await text(A, '.vac-row:has-text("BCG") .when')).includes('Clinic')), 'First phone: BCG "Given … · Clinic" under Given (opened)');
const parts = (await A.locator('.screen .section-label').allTextContents()).map(x => x.replace(/[^A-Za-z ]/g, '').trim()).join('|');
check(parts === 'To give|Given', `Two parts: To give, then Given (${parts})`);

// A dose given 40 days ago (older than the live week) still counts.
await A.evaluate(async () => {
  const db = await import('./js/db.js'), { S } = await import('./js/core.js');
  const v = S.vaccines.find(x => x.key === 'hepb1'), t = Date.now() - 40 * 86400e3;
  db.saveEntry('oldhepb', { type: 'vaccine', vacId: v.id, name: v.name, place: 'clinic', start: t, end: t, by: 'Ana Rita', note: '', deleted: false });
});
check(await until(async () => (await text(A, '.vac-row:has-text("Hepatitis B") .when')).startsWith('Given')), 'A dose from 40 days ago shows as given');
check(await until(async () => !(await visible(B, '.reminds .remind.late'))), 'Nothing overdue now');
await A.click('.vac-row:has-text("Hepatitis B") [data-vdose]');
check(await A.isVisible('#sheet h2:has-text("Edit vaccine given")') && await A.isVisible('#ed-vplace'), 'Edit given opens the edit card (date, where, note)');
await A.click('#sheet [data-act="close"]');
await hideToast(A); await sleep(300); await A.screenshot({ path: shots + '/vaccines-page.png', fullPage: true });

// Edit our own: exact date. Then remove it, and Undo.
await A.click('.vac-row:has-text("Hepatitis A") [data-vac]');
await A.click('[data-vewhen="date"]');
await A.fill('#vc-date', '2027-03-01');
await A.click('[data-act="saveeditvac"]');
check(await until(async () => (await text(A, '.vac-row:has-text("Hepatitis A") .when')).match(/Mar.*2027/) && (await text(A, '.vac-row:has-text("Hepatitis A") .role')) === 'Set date'), 'Exact date: due 1 Mar 2027');
await A.click('.vac-row:has-text("Hepatitis A") [data-vac]');
await A.click('[data-act="delvac"]'); await A.click('[data-act="delvac"]');
check(await until(async () => (await A.locator('.vac-row').count()) === 4), 'Removed: four left');
await A.click('#toast [data-toast="0"]');
check(await until(async () => (await A.locator('.vac-row').count()) === 5), 'Undo brings it back');

// Reports: the dose given, with its own chip.
await toHome(A); await A.click('[data-tab="more"]'); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
check(await until(async () => (await A.locator('.row:has-text("BCG (tuberculosis) given")').count()) === 1), 'Reports shows "BCG (tuberculosis) given"');
await A.click('[data-act="filters"]');
check(await visible(A, '[data-ftype="vaccine"]'), 'Reports filter has a 💉 Vaccines chip');
await A.click('[data-act="filters"]');

// Health: the next vaccines on top (like the mockup), and the row says what's next.
await toHome(A); await A.click('[data-tab="health"]');
check(await until(async () => (await A.locator('.reminds .remind:not(.watch)').count()) === 1 && (await text(A, '.reminds .remind:not(.watch)')).includes('2-month vaccines')), 'Health tab: "2-month vaccines" card on top');
check(await visible(A, '.vacline .badge.soon'), 'Vaccines row has the "soon" badge');
check(/^2 given · next in \d+ days$/.test(await text(A, '.vacline small')), `Health row: "${await text(A, '.vacline small')}"`);

// Switch off: no row on Health, nothing under Coming up.
await toSettings(A); await A.click('[data-feat="vaccines"]'); await toHome(A);
check(!(await visible(A, '.reminds')), 'Switched off: no "Coming up"');
check(!(await visible(A, '[data-tab="health"]')) || !(await A.click('[data-tab="health"]').then(() => visible(A, '.vacline'))), 'Switched off: no Vaccines row on Health');

console.log(fails ? `\n${fails} FAILED` : '\nALL VACCINE TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
