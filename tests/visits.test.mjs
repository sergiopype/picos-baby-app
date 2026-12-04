// Doctor visits on two simulated phones (local emulator): the Health row, add a visit with the doctor from
// Contacts and a next appointment, Coming up on Today and Health, a visit older than the live week, edit,
// delete with Undo, Reports, switch off.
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
const toHome = async p => { if (await p.isVisible('.topbar [data-nav="home"]')) { await p.click('.topbar [data-nav="home"]'); await p.locator('.tabbar').waitFor(); } if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
const toHealth = async p => { await toHome(p); await p.click('[data-tab="health"]'); await p.locator('.tab.on[data-tab="health"]').waitFor(); };
const toSettings = async p => { await toHome(p); await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); };
const ymd = d => { const t = new Date(); t.setDate(t.getDate() + d); return t.toLocaleDateString('en-CA'); };

await A.goto(URL0);
await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
await toSettings(A);
const link = (await A.textContent('#invite')).trim();
check(await A.locator('[data-feat="visits"][aria-checked="true"]').count() === 1, 'Doctor visits is in Settings → Features (Health), switched on');
await toHome(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor();

// A pediatrician in Contacts, so the visit card offers the name.
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveContact('ped', { name: 'Dr. Example', role: 'Pediatrician', phone: '', email: '', when: '', note: '', deleted: false }); });

// Health: the rows in the mockup's order.
await toHealth(A);
const rows = await A.locator('.list .li b').allTextContents();
check(JSON.stringify(rows.slice(0, 3)) === JSON.stringify(['Growth', 'Doctor visits', 'Vaccines']), `Health rows in the mockup's order (${rows})`);
check((await text(A, '.li:has-text("Doctor visits") small')) === 'Add a visit after a check-up', 'Doctor visits row: "Add a visit after a check-up"');

// Add a visit: today, Check-up, doctor from Contacts, note, next appointment in 10 days.
await A.click('.li:has-text("Doctor visits")');
check(await A.isVisible('text=No visits yet'), 'Its page starts empty');
await A.click('[data-act="addvisit"]');
check(await A.isVisible('#sheet h2:has-text("Add visit")') && (await A.inputValue('#vi-doctor')) === 'Dr. Example', 'Add visit: the pediatrician from Contacts is filled in');
await A.fill('#vi-title', '1-month check-up'); await A.fill('#vi-note', 'Gaining well. Vitamin D daily.');
await A.fill('#vi-next', ymd(10)); await A.fill('#vi-ntime', '10:30');
await A.screenshot({ path: shots + '/visits-add.png' });
await A.click('[data-act="savevisit"]');
check((await text(A, '#toast')).includes('1-month check-up saved'), '"1-month check-up saved"');
check(await until(async () => (await A.locator('.rec-row').count()) === 1 && (await text(A, '.rec-row')).includes('Check-up · Dr. Example')), 'The visit is on the page with type and doctor');
check((await text(A, '.reminds .remind')).includes('in 10 days') && (await text(A, '.reminds .remind')).includes('10:30'), 'Next appointment on top: in 10 days at 10:30');

// The other phone: Coming up on Today, and the Health row.
check(await until(async () => (await text(B, '.reminds')).includes('Next appointment · Dr. Example')), 'Other phone, Today: "Next appointment · Dr. Example" under Coming up');
await toHealth(B);
check(await until(async () => (await text(B, '.li:has-text("Doctor visits") small')) === 'Last: 1-month check-up · today'), `Health row: "${await text(B, '.li:has-text("Doctor visits") small')}"`);
check(await visible(B, '.reminds .remind:has-text("Next appointment")'), 'Health tab shows the appointment on top too');
await B.evaluate(() => document.querySelector('#toast')?.setAttribute('hidden', '')); await sleep(300);
await B.screenshot({ path: shots + '/visits-health.png' });

// A visit 5 weeks ago (older than the live week) shows, newest first.
await A.evaluate(async () => { const db = await import('./js/db.js'), t = Date.now() - 35 * 86400e3; db.saveEntry('oldvisit', { type: 'visit', kind: 'checkup', title: 'Newborn check', doctor: 'Dr. Example', note: '', nextDate: '', nextTime: '', start: t, end: t, by: 'Ana Rita', deleted: false }); });
check(await until(async () => (await A.locator('.rec-row').count()) === 2 && (await text(A, '.rec-row:nth-of-type(2), .rec-row >> nth=1')).includes('Newborn check')), 'A visit from 5 weeks ago shows, under the newer one');

// Edit: change to a sick visit.
await A.click('.rec-row:has-text("1-month check-up")');
check(await A.isVisible('#sheet h2:has-text("Edit visit")') && (await A.inputValue('#vi-note')) === 'Gaining well. Vitamin D daily.', 'Tap a visit: Edit visit with what was typed');
await A.click('[data-vkind="sick"]'); await A.click('[data-act="savevisit"]');
check(await until(async () => (await text(A, '.rec-row:has-text("1-month check-up")')).includes('Sick visit')), 'Edited: Sick visit');

// Reports.
await toHome(A); await A.click('[data-tab="reports"]'); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
check(await until(async () => (await A.locator('.row:has-text("1-month check-up · Dr. Example")').count()) === 1), 'Reports shows the visit');
await A.click('[data-act="filters"]');
check(await visible(A, '[data-ftype="visit"]'), 'Reports filter has a 🩺 Doctor visits chip');
await A.click('[data-act="filters"]');
await A.click('.row:has-text("1-month check-up")');
check(await A.isVisible('#sheet h2:has-text("Edit visit")'), 'Tapping it in Reports opens the visit card');

// Delete, Undo.
await A.click('[data-act="delvisit"]'); await A.click('[data-act="delvisit"]');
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
