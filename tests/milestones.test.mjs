// Milestones on two simulated phones (local emulator): the age maths, the Health row, "Coming up next" by age,
// add from a suggestion and their own, edit, delete with Undo, Reports, the Milestone report (share text), switch off.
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
const ctxPhone = async () => { const c = await browser.newContext(phone); await c.addInitScript(() => localStorage.setItem("picos.mileTab", "health")); return c; }; // this test covers Milestones on the Health tab (Settings → Tab bar)
const A = await (await ctxPhone()).newPage(), B = await (await ctxPhone()).newPage();
for (const [n, p] of [['A', A], ['B', B]]) p.on('pageerror', e => { console.log(n, 'pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
const toHealth = async p => { await toHome(p); await p.click('[data-tab="health"]'); await p.locator('.tab.on[data-tab="health"]').waitFor(); };
const toSettings = async p => { await toHome(p); await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-features"]'); };
const hideToast = async p => { await p.evaluate(() => document.querySelector('#toast')?.setAttribute('hidden', '')); await sleep(300); };
const ymd = d => { const t = new Date(); t.setDate(t.getDate() + d); return t.toLocaleDateString('en-CA'); };

// The age maths.
await A.goto(URL0);
const unit = await A.evaluate(async () => {
  const M = await import('./js/features/milestones.js');
  const at = s => new Date(`${s}T12:00`).getTime();
  return [M.ageAt(at('2026-01-04'), '2026-01-01'), M.ageAt(at('2026-02-12'), '2026-01-01'), M.ageAt(at('2026-05-01'), '2026-01-01'),
    M.ageAt(at('2026-12-31'), '2026-01-01'), M.ageAt(at('2027-01-01'), '2026-01-01'), M.ageAt(at('2027-03-15'), '2026-01-01'), M.ageAt(at('2028-02-01'), '2026-01-01'), M.ageAt(at('2026-05-01'), '')];
});
check(JSON.stringify(unit) === JSON.stringify(['3 days', '6 weeks', '4 months', '11 months', '1 year', '1 year 2 months', '2 years 1 month', '']), `Ages: ${unit.join(' | ')}`);

// A 7-week-old baby.
await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', ymd(-49)); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
await toSettings(A);
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
check(await A.locator('[data-feat="milestones"][aria-checked="true"]').count() === 1, 'Milestones is in Settings → Features, switched on');
await toHome(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor();

await toHealth(A);
const rows = await A.locator('.list .li b, .daily .htile .dc-t').allTextContents();
check(rows.indexOf('Milestones') === rows.indexOf('Medicine cabinet') + 1, `Health rows in the mockup's order (${rows})`);
check((await text(A, '.li:has-text("Milestones") small')) === 'Add the firsts as they happen', 'Milestones row: "Add the firsts as they happen"');

// Its page: empty, with "Coming up next" for about 2 to 4 months.
await A.click('.li:has-text("Milestones")');
check(await A.isVisible('text=No milestones yet'), 'Its page starts empty');
const sugg = await A.locator('[data-milesug] b').allTextContents();
check(sugg.includes('First smile') && sugg.includes('First laugh') && !sugg.includes('First steps'), `Coming up next, by age (${sugg.length}: ${sugg.slice(0, 4).join(', ')}…)`);

// Add from a suggestion, 3 days ago.
await A.click('[data-milesug="smile"]');
check(await A.isVisible('#sheet h2:has-text("Add milestone")') && (await A.inputValue('#mi-title')) === 'First smile', 'Tap a suggestion: Add milestone with its name');
await A.fill('#mi-date', ymd(-3)); await openNote(A); await A.fill('#mi-note', 'Looking at Mum');
await A.click('[data-act="savemile"]');
check((await text(A, '#toast')).includes('⭐ First smile'), '"⭐ First smile"');
check(await until(async () => (await text(A, '.rec-row')).includes('at 6 weeks')), `On the page with the age: "${await text(A, '.rec-row .when')}"`);
check(!(await A.locator('[data-milesug] b').allTextContents()).includes('First smile'), 'First smile leaves Coming up next');

// Their own, today.
await A.click('[data-act="addmile"]');
await A.click('[data-act="savemile"]');
check((await text(A, '#toast')).includes('Say what happened first'), 'No title: "Say what happened first"');
await A.fill('#mi-title', 'Grabbed Dad\'s finger'); await A.click('[data-act="savemile"]');
check(await until(async () => (await A.locator('.rec-row').count()) === 2 && (await text(A, '.rec-row')).includes('Grabbed Dad')), 'Their own milestone, newest first');
await hideToast(A);
await A.screenshot({ path: shots + '/milestones-page.png', fullPage: true });

// The other phone's Health row.
await toHealth(B);
check(await until(async () => /^Grabbed Dad's finger · (at \d+ \w+|today)$/.test(await text(B, '.li:has-text("Milestones") small'))), `Other phone, Health row: "${await text(B, '.li:has-text("Milestones") small')}"`);

// Edit, delete, Undo.
await A.click('.rec-row:has-text("Grabbed")');
check(await A.isVisible('#sheet h2:has-text("Edit milestone")'), 'Tap one: Edit milestone');
await A.fill('#mi-title', 'Holds head up'); await A.click('[data-act="savemile"]');
check(await until(async () => (await text(A, '.rec-row')).includes('Holds head up') && !(await A.locator('[data-milesug] b').allTextContents()).includes('Holds head up')), 'Renamed to a suggestion: it counts as done');
await A.click('.rec-row:has-text("Holds head up")'); await A.click('[data-act="delmile"]'); await A.click('[data-act="delmile"]');
check(await until(async () => (await A.locator('.rec-row').count()) === 1), 'Deleted');
await A.click('#toast [data-toast="0"]');
check(await until(async () => (await A.locator('.rec-row').count()) === 2), 'Undo brings it back');

// Reports: the rows, the filter, and the Milestone report.
await toHome(A); await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]'); await A.locator('.reports-screen').waitFor();
check(await until(async () => (await text(A, '.reports-screen .li:has-text("Milestone report") small')).startsWith('2 milestones')), `Reports: "Milestone report · ${await text(A, '.reports-screen .li:has-text("Milestone report") small')}"`);
await A.goBack(); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
check(await until(async () => visible(A, '.row:has-text("First smile")')), 'Activity detail shows the milestone');
await A.click('[data-act="filters"]'); check(await visible(A, '[data-ftype="milestone"]'), 'Filter has a ⭐ Milestones chip'); await A.click('[data-act="filters"]');
await A.goBack(); await A.locator('[data-nav="activity"]').waitFor(); await A.click('[data-nav="reports"]'); await A.locator('.reports-screen').waitFor();
await A.click('[data-nav="milereport"]');
check(await A.isVisible('h2:has-text("Test baby\'s milestones")'), 'Milestone report: "<name>\'s milestones"');
const tl = await A.locator('.mile-timeline li b').allTextContents();
check(JSON.stringify(tl) === '["First smile","Holds head up"]' && (await text(A, '.mile-timeline li .age')) === '6 weeks', `Oldest first, with the age (${tl})`);
const shared = await A.evaluate(async () => (await import('./js/features/milestones.js')).reportText());
check(shared.startsWith("Test baby's milestones") && shared.includes('(6 weeks): First smile. Looking at Mum'), 'Share text lists them with the age and note');
await A.screenshot({ path: shots + '/milestones-report.png' });

// Switch off: no row, no report.
await toSettings(A); await A.click('[data-feat="milestones"]'); await toHealth(A);
check(!(await visible(A, '.li:has-text("Milestones")')), 'Switched off: no Milestones row');
await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]');
check(!(await visible(A, '[data-nav="milereport"]')), 'Switched off: no Milestone report');

console.log(fails ? `\n${fails} FAILED` : '\nALL MILESTONE TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
