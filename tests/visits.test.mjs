// Doctor visits on two simulated phones (local emulator): the Health row, add a visit with the doctor from
// Contacts, a past and an upcoming visit (Past / Upcoming folds), Coming up on Today and Health, a visit older than the live week, edit,
// delete with Undo, Reports, switch off.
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
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
const toHealth = async p => { await toHome(p); await p.click('[data-tab="health"]'); await p.locator('.tab.on[data-tab="health"]').waitFor(); };
const toSettings = async p => { await toHome(p); await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-features"]'); };
const ymd = d => { const t = new Date(); t.setDate(t.getDate() + d); return t.toLocaleDateString('en-CA'); };

await A.goto(URL0);
await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
await toSettings(A);
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
check(await A.locator('[data-feat="visits"][aria-checked="true"]').count() === 1, 'Doctor visits is in Settings → Features (Health), switched on');
await toHome(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor();

// A pediatrician in Contacts, so the visit card offers the name.
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveContact('ped', { name: 'Dr. Example', role: 'Pediatrician', phone: '', email: '', when: '', note: '', deleted: false }); });

// Health: the rows in the mockup's order.
await toHealth(A);
const rows = await A.locator('.list .li b, .daily .htile .dc-t').allTextContents();
check(JSON.stringify(rows.slice(0, 4)) === JSON.stringify(['Supplements', 'Growth', 'Doctor visits', 'Vaccines']), `Health rows in the mockup's order, Supplements first (${rows})`);
check((await text(A, '.li:has-text("Doctor visits") small')) === 'Add a visit after a check-up', 'Doctor visits row: "Add a visit after a check-up"');

// Add a visit: today, Check-up, doctor from Contacts, note.
await A.click('.li:has-text("Doctor visits")');
check(await A.isVisible('text=No visits yet') && await A.isVisible('text=Nothing booked.'), 'Its page starts empty: Past and Upcoming folds');
await A.click('[data-act="addvisit"]');
check(await A.isVisible('#sheet h2:has-text("Add visit")') && (await A.inputValue('#vi-doctor')) === 'Dr. Example', 'Add visit: the pediatrician from Contacts is filled in');
check((await A.inputValue('#vi-date')) === '' && await visible(A, '.vi-aim'), 'Add visit opens with no date, and Aim for');
await A.click('[data-vtoday]'); await sleep(150);
check(!(await visible(A, '#vi-conf')), 'Visit today: no Confirmed tick');
await A.fill('#vi-title', '1-month check-up'); await A.fill('#vi-loc', 'City Clinic'); await A.fill('#vi-note', 'Gaining well. Vitamin D daily.');
check(await A.isChecked('#vi-done'), 'Visit today with no time: "Already happened" is ticked by itself');
await A.click('[data-act="savevisit"]');
check((await text(A, '#toast')).includes('1-month check-up saved'), '"1-month check-up saved"');
check(await until(async () => (await A.locator('.vx.hero').count()) === 0 && (await text(A, '[data-vxfold="past"]')).includes('1 visit')), 'It goes straight to Past (not "upcoming" before noon)');

// A visit today that is still to come: untick "Already happened". It is the Next visit Card all day.
await A.click('[data-act="addvisit"]'); await A.click('[data-vtoday]'); await sleep(150);
await A.uncheck('#vi-done'); await A.fill('#vi-title', 'Sick check'); await A.fill('#vi-loc', 'City Clinic');
await A.click('[data-act="savevisit"]');
check(await until(async () => (await A.locator('.vx.hero').count()) === 1 && (await text(A, '.vx.hero')).includes('Sick check') && (await text(A, '.vx.hero')).includes('City Clinic · Dr. Example')), "Today's visit is the Next visit Card, with doctor and location");
check(await until(() => visible(A, '.vx.hero [data-vdone]')), 'Visit day: ✓ Visit done at the bottom of the Next visit Card');

// An upcoming visit: in 10 days at 10:30, confirmed; location offered from the last visit.
await A.click('[data-act="addvisit"]');
await A.fill('#vi-date', ymd(10)); await A.fill('#vi-time', '10:30'); await sleep(200);
check(await visible(A, '#vi-conf'), 'Future date: a Confirmed tick appears');
await A.check('#vi-conf'); await A.click('[data-vkind="vaccines"]');
await A.fill('#vi-title', '2-month vaccines'); await A.fill('#vi-loc', 'City Clinic');
await A.screenshot({ path: shots + '/visits-add.png' });
await A.click('[data-act="savevisit"]');
const later = '.vx:not(.hero):has-text("2-month vaccines")';
// Later and Past start folded to one row each; opening them is remembered on this phone.
check(await until(async () => await visible(A, '[data-vxfold="later"][aria-expanded="false"]') && (await text(A, '[data-vxfold="later"]')).includes('1 visit') && !(await visible(A, later))), 'Later is one closed row: "Later · 1 visit · next on …"');
await A.click('[data-vxfold="later"]'); await sleep(300);
check(await A.evaluate(() => localStorage.getItem('picos.visitsLater') === '1'), 'Opening Later is saved on this phone');
check(await until(async () => await visible(A, later) && (await text(A, later)).includes('in 10 days') && (await text(A, later)).includes('10:30')
  && (await text(A, `${later} .vpill`)) === 'Confirmed' && await visible(A, '.vx.k-vaccines')), 'Later Card: title, in 10 days at 10:30, Confirmed pill, vaccines colour');

// The other phone: Coming up on Today (visit title, not "Next appointment"), and the Health row.
check(await until(async () => (await text(B, '.reminds')).includes('Sick check') && (await text(B, '.reminds')).includes('City Clinic')), "Other phone, Today: today's visit under Coming up");
await toHealth(B);
check(await until(async () => (await text(B, '.li:has-text("Doctor visits") small')) === 'Last: 1-month check-up · today'), `Health row: "${await text(B, '.li:has-text("Doctor visits") small')}"`);
check(await visible(B, '.reminds .remind:has-text("Sick check")'), 'Health tab shows the appointment on top too');
await B.evaluate(() => document.querySelector('#toast')?.setAttribute('hidden', '')); await sleep(300);
await B.screenshot({ path: shots + '/visits-health.png' });

// A visit 5 weeks ago (older than the live week) shows, newest first.
await A.evaluate(async () => { const db = await import('./js/db.js'), t = Date.now() - 35 * 86400e3; db.saveEntry('oldvisit', { type: 'visit', kind: 'checkup', title: 'Newborn check', doctor: 'Dr. Example', note: '', nextDate: '', nextTime: '', start: t, end: t, by: 'Ana Rita', deleted: false }); });
check(await until(async () => await visible(A, '[data-vxfold="past"][aria-expanded="false"]') && (await A.locator('[data-vopen]').count()) === 0), 'Past visits is one closed row too');
await A.click('[data-vxfold="past"]'); await sleep(300);
check(await until(async () => (await A.locator('[data-vopen]').count()) === 2 && (await text(A, '[data-vopen="oldvisit"]')).includes('Newborn check')), 'A visit from 5 weeks ago shows under Past visits');
// An older-style visit that holds a "next appointment" (nextDate) stays under Past; the appointment shows upcoming, with no Pick.
await A.evaluate(async () => { const db = await import('./js/db.js'), t = Date.now() - 20 * 86400e3, n = new Date(Date.now() + 5 * 86400e3).toLocaleDateString('en-CA');
  db.saveEntry('legacyvisit', { type: 'visit', kind: 'checkup', title: 'Older check', note: '', nextDate: n, nextTime: '09:00', start: t, end: t, by: 'Sergio', deleted: false }); });
check(await until(() => visible(A, '[data-vopen="legacyvisit"]')), 'Older visit holding a next appointment: still under Past');
check(!(await visible(A, '.vx:has-text("Next appointment") [data-askpick]')), 'That appointment offers no Pick questions');
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveEntry('legacyvisit', { deleted: true }); }); await sleep(300);
await A.click('[data-vopen="oldvisit"]');
check(await until(() => visible(A, '.vx.open [data-booknext="oldvisit"]')), 'Tap a past visit: it opens in place, with Edit and Book next');
await A.click('[data-vopen="oldvisit"]');

// Edit: change to a sick visit.
await A.click('[data-vopen]:has-text("1-month check-up")'); await A.click('.vx.open [data-visit]:has-text("Open")');
check(await A.isVisible('#sheet .vx-sum:has-text("1-month check-up")') && !(await visible(A, '#vi-title')) && !(await visible(A, '#vi-note')) && (await A.textContent('#sheet .vx-note')) === 'Gaining well. Vitamin D daily.', 'Tap a past visit: locked card (summary, notes as text, no note box)');
await A.click('#sheet [data-vunlock]'); // Dec 16: a past visit opens locked; ✏️ Edit visit unlocks it
await A.fill('#vi-note', 'Gaining well. Vitamin D daily. Next at 2 months.'); await A.click('#sheet .sheet-title h2');
check(await until(async () => (await A.evaluate(async () => (await import('./js/core.js')).S.visits.find(v => v.title === '1-month check-up')?.note)) === 'Gaining well. Vitamin D daily. Next at 2 months.'), 'Notes save as you go (no Save button)');
check(!(await visible(A, '#sheet [data-act="savevisit"]')) && !(await visible(A, '#sheet [data-act="delvisit"]')), 'Locked card: no Save, no Delete');
await A.click('#sheet [data-vedit]');
check(await visible(A, '#vi-title') && (await A.inputValue('#vi-title')) === '1-month check-up' && await visible(A, '#sheet [data-act="delvisit"]'), 'Tapping the summary card opens the details, with Delete');
await A.click('[data-vkind="sick"]'); await A.click('[data-act="savevisit"]');
check(await until(() => visible(A, '#sheet .vx-sum.k-sick')), 'Save goes back to the visit card');
await A.click('#sheet [data-vsave]'); // the visit's own Save locks it again
check(await until(() => visible(A, '#sheet [data-vunlock]')), 'Visit Save: locked again');
await A.click('#sheet [data-act="close"]');
check(await until(() => visible(A, '.vx.k-sick:has-text("1-month check-up")')), 'Edited: Sick visit (its own colour)');

// ✓ Visit done: today's visit moves to Past now (Undo brings it back); the next one becomes the Next visit.
await A.click('.vx.hero [data-vdone]');
check(await until(async () => (await text(A, '#toast')).includes('Visit done') && (await text(A, '.vx.hero')).includes('2-month vaccines')), '✓ Visit done: to Past, 2-month vaccines is now the Next visit');
check(await until(async () => !(await text(B, '.reminds')).includes('Sick check')), 'Other phone: it leaves Coming up');
await A.click('#toast [data-toast="0"]');
check(await until(async () => (await text(A, '.vx.hero')).includes('Sick check')), 'Undo brings it back as the Next visit');

// Reports.
await toHome(A); await A.click('[data-tab="more"]'); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
check(await until(async () => (await A.locator('.row:has-text("1-month check-up · Dr. Example")').count()) === 1), 'Reports shows the visit');
await A.click('[data-act="filters"]');
check(await visible(A, '[data-ftype="visit"]'), 'Reports filter has a 🩺 Doctor visits chip');
await A.click('[data-act="filters"]');
await A.click('.row:has-text("1-month check-up")');
check(await A.isVisible('#sheet .vx-sum'), 'Tapping it in Reports opens the visit card');

// Delete (behind ✏️), Undo.
await A.click('#sheet [data-vunlock]'); await A.click('#sheet [data-vedit]'); await A.click('[data-act="delvisit"]'); await A.click('[data-act="delvisit"]');
check(await until(async () => !(await visible(A, '.row:has-text("1-month check-up")'))), 'Deleted');
await A.click('#toast [data-toast="0"]');
check(await until(async () => visible(A, '.row:has-text("1-month check-up")')), 'Undo brings it back');

// Switch off: no row, no appointment under Coming up.
await toSettings(A); await A.click('[data-feat="visits"]'); await toHome(A);
check(!(await visible(A, '.reminds')), 'Switched off: nothing under Coming up');
await toHealth(A);
check(!(await visible(A, '.li:has-text("Doctor visits")')), 'Switched off: no Doctor visits row');

console.log(fails ? `\n${fails} FAILED` : '\nALL VISIT TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
