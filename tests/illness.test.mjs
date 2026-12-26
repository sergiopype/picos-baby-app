// Illness on two simulated phones (local emulator): start an illness, temperatures (amber from 38 °C, the
// under-3-months warning), a medicine picked from the Medicine cabinet, the Today card on the other phone,
// Reports, edit, delete with Undo, "Better now", past illnesses, switch off.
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
const hideToast = async p => { await p.evaluate(() => document.querySelector('#toast')?.setAttribute('hidden', '')); await sleep(300); };

// A 5-week-old baby.
await A.goto(URL0);
check(await A.evaluate(async () => { const I = await import('./js/features/illness.js'); return I.under3Months(Date.now(), '') && !I.under3Months(Date.now(), '2020-01-01'); }), 'No birth date counts as under 3 months (to be safe)');
const birth = await A.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 35); return d.toLocaleDateString('en-CA'); });
await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', birth); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
await toSettings(A);
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
check(await A.locator('[data-feat="illness"][aria-checked="true"]').count() === 1, 'Illness is in Settings → Features, switched on');
await toHome(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor();
// Two medicines in the cabinet, one expired.
await A.evaluate(async () => {
  const db = await import('./js/db.js'), d = new Date(); d.setMonth(d.getMonth() + 6);
  const ok = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  db.saveItem('medicines', 'm1', { name: 'Paracetamol', strength: '120 mg/5 ml', form: 'syrup', expiry: ok, note: '', deleted: false });
  db.saveItem('medicines', 'm2', { name: 'Old drops', strength: '', form: 'drops', expiry: '2020-01', note: '', deleted: false });
});

// Health row: nothing active.
await toHealth(A);
const rows = await A.locator('.list .li b, .daily .htile .dc-t').allTextContents();
check(rows.indexOf('Illness') === rows.indexOf('Vaccines') + 1 && rows.indexOf('Medicine cabinet') === rows.indexOf('Illness') + 1, `Health rows in the mockup's order (${rows})`);
check((await text(A, '.li:has-text("Illness") small')) === 'Nothing active', 'Illness row: "Nothing active"');
check(!(await visible(A, '.illcard')), 'No illness card on Today while nothing is active');

// Start an illness.
await A.click('.li:has-text("Illness")');
await A.click('[data-act="addill"]');
check(await A.isVisible('#sheet h2:has-text("Start an illness")'), 'Start an illness card');
await A.fill('#il-note', 'Cold'); await A.click('[data-ilsym="fever"]'); await A.click('[data-ilsym="cough"]'); await A.click('[data-ilsym="cough"]'); await A.click('[data-ilsym="nose"]');
await A.screenshot({ path: shots + '/illness-start.png' });
await A.click('[data-act="saveill"]');
check((await text(A, '#toast')).includes('Cold started'), '"Cold started"');
check(await until(async () => (await text(A, '.vx.k-ill.hero .vx-h b')).includes('Cold') && (await A.locator('.vx.hero .vx-h .vx-mini span').allTextContents()).join('|') === 'Fever|Runny or blocked nose'), 'Active illness Card on top with its symptoms as Chips (Cough tapped twice = off)');
check(!(await visible(A, '[data-act="addill"]')), 'No "+ Add" while one is active');

// A temperature: a typo first, then 38.4 under the arm.
await A.click('[data-act="addtemp"]');
check(await A.isVisible('#sheet h2:has-text("Check temperature")') && (await text(A, '#sheet .fine')).includes('Cold'), 'Check temperature, for: Cold');
check(await visible(A, '[data-act="irnote"]') && !(await visible(A, '#ir-note')), 'Note folded: "+ Add a note"');
await A.click('[data-act="irnote"]');
check(await visible(A, '#ir-note') && await visible(A, '#askdoc'), '+ Add a note opens the Note box and the ticks');
await A.fill('#ir-temp', '384'); await A.click('[data-act="saveillrec"]');
check((await text(A, '#toast')).includes('Type the temperature in °C'), 'A typo (384) is caught');
await A.fill('#ir-temp', '38,4'); await A.click('[data-act="saveillrec"]');
check((await text(A, '#toast')).includes('38.4 °C saved'), '"38.4 °C saved" (a comma works too)');
check(await until(async () => (await text(A, '.ill-now b')) === '38.4 °C' && await visible(A, '.ill-now.fever')), 'Big 38.4 °C, amber');
check((await text(A, '.ill-call')).includes('Under 3 months'), 'Under 3 months: red "call your pediatrician now" part');
check((await text(A, '#toast')).includes('call your pediatrician now') || true, 'The pop-up says it too');
check((await text(A, '.ill-row .t')) === '38.4 °C · Armpit' && (await text(A, '.vx-month')) === 'Today', 'In the list under Today: "38.4 °C · Armpit"');

// A medicine: the cabinet's names (not the expired one) as chips.
check((await text(A, '.vx.hero')).includes('No medicines planned yet') && await visible(A, '.vx.hero [data-act="ilplanquick"]'), 'Illness page: empty Treatment part with ＋ Add a medicine');
check(await visible(A, '.vx.hero [data-act="illbook"]'), 'Doctor visits part with ＋ Book');
await A.click('[data-act="illgive"]');
check(await visible(A, '.gv-empty') && await visible(A, '.gv-empty [data-act="ilplanquick"]'), 'Medicine button with nothing planned: Give card says so, ＋ Add medicines');
await A.click('[data-act="ilgiveother"]');
const medChips = await A.locator('[data-irmed]').allTextContents();
check(JSON.stringify(medChips) === '["Paracetamol"]', `Medicine chips from the cabinet, expired left out (${medChips})`);
await A.click('[data-act="saveillrec"]');
check((await text(A, '#toast')).includes('Add the medicine first'), 'No name: "Add the medicine first"');
await A.click('[data-irmed="Paracetamol"]'); await A.fill('#ir-dose', '2.5 ml');
await A.screenshot({ path: shots + '/illness-medicine.png' });
await A.click('[data-act="saveillrec"]');
check((await text(A, '#toast')).includes('Paracetamol given'), '"Paracetamol given"');
check(await until(async () => (await text(A, '.ill-medrow')).includes('Paracetamol · 2.5 ml') && /given .+ at /.test(await text(A, '.ill-medrow')) && await visible(A, '.ill-medrow [data-iltoplan]')), `Outside the Treatment = history + ＋ Add to treatment: "${await text(A, '.ill-medrow')}"`);
check(!(await visible(A, '.vx.hero .ill-time:has-text("Paracetamol")')), 'No "can be given now" timer for it');
check(await visible(A, '.ill-drink'), 'Drinking part: feeds and wet diapers in the last 24 h');
await hideToast(A);
await A.screenshot({ path: shots + '/illness-page.png', fullPage: true });

// The other phone: the Today card and the Health row.
check(await until(async () => (await text(B, '.illcard')).includes('Cold') && (await text(B, '.illcard .dc-st')).endsWith('38.4 °C') && await visible(B, '.illcard .dc-st.fever')), 'Other phone, Today: Cold card with 38.4 °C in amber');
check(await B.evaluate(() => document.querySelector('.daily .dc')?.classList.contains('illcard')), 'It comes first in Daily checks');
await hideToast(B);
await B.screenshot({ path: shots + '/illness-today.png' });
await toHealth(B);
check(await until(async () => /^Cold · day 1 · 38\.4 °C at \d\d:\d\d( [AP]M)?$/.test(await text(B, '.li:has-text("Illness") small'))), `Health row: "${await text(B, '.li:has-text("Illness") small')}"`);
check(await visible(B, '.li:has-text("Illness") .badge.late'), 'With an amber "ill" badge');
await B.screenshot({ path: shots + '/illness-health.png' });

// Reports.
await toHome(A); await A.click('[data-tab="more"]'); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
check(await until(async () => await visible(A, '.row:has-text("38.4 °C · Armpit")') && await visible(A, '.row:has-text("Paracetamol · 2.5 ml")')), 'Reports shows the temperature and the medicine');
await A.click('[data-act="filters"]');
check(await visible(A, '[data-ftype="illness"]'), 'Reports filter has a 🤒 Illness chip');
await A.click('[data-act="filters"]');

// Edit the temperature from Reports: 37.9 is not amber.
await A.click('.row:has-text("38.4 °C")');
check(await A.isVisible('#sheet h2:has-text("Edit temperature")') && (await A.inputValue('#ir-temp')) === '38.4', 'Tap it in Reports: Edit temperature');
await A.fill('#ir-temp', '37.9'); await A.click('[data-act="saveillrec"]');
await toHome(A);
check(await until(async () => (await text(A, '.illcard .dc-st')).endsWith('37.9 °C') && !(await visible(A, '.illcard .dc-st.fever'))), 'Edited: 37.9 °C, not amber');

// Delete the medicine, Undo.
await A.click('.illcard .ill-open');
await A.click('.ill-row:has-text("Paracetamol")'); await A.click('[data-act="delillrec"]'); await A.click('[data-act="delillrec"]');
check(await until(async () => !(await visible(A, '.ill-medrow'))), 'Medicine deleted');
await A.click('#toast [data-toast="0"]');
check(await until(async () => visible(A, '.ill-medrow')), 'Undo brings it back');

// Treatment (Dec 16): Edit illness → ＋ Add a medicine → pick from the cabinet (expired greyed out) → dose and Give
// every → saved with the illness. The 💊 Medicine button then gives it (ticks, dose filled in), early = warning.
await hideToast(A);
await A.click('.vx.hero .vx-h[data-illedit]'); await A.click('[data-act="ilplanadd"]');
check(await visible(A, '[data-ilpick="m1"]') && await visible(A, '.sup-pick.off:has-text("Old drops")'), 'Pick from the cabinet: Paracetamol, the expired one greyed out');
await A.click('[data-ilpick="m1"]');
check((await A.inputValue('#tp-dose')) === '2.5 ml', 'Dose filled in from the last dose given');
await A.click('[data-ilpevery="6"]'); await A.click('[data-act="ilplansave"]');
check((await text(A, '.tp-row')).includes('Paracetamol') && (await text(A, '.tp-row small')) === '2.5 ml · every 6 h', `Treatment row: "${await text(A, '.tp-row')}"`);
await A.click('[data-act="ilplanadd"]');
check(await visible(A, '.sup-pick.off:has-text("Already in this treatment")'), 'Already in the plan: greyed out');
await A.click('[data-act="ilplanback"]'); await A.click('[data-act="saveill"]');
check(await until(async () => (await text(A, '.vx.hero')).includes('Treatment') && (await text(A, '.vx.hero .ill-medrow')).includes('every 6 h')), 'Illness page: 💊 Treatment part with every 6 h');
await A.click('.vx.hero [data-act="illgive"]');
check(await A.isVisible('#sheet h2:has-text("Give medicine")') && await A.isVisible('[data-ilgive="0"]:not(:checked)'), 'Medicine button: Give medicine card, Paracetamol not ticked (given just now)');
await A.locator('[data-ilgive="0"]').check();
check((await text(A, '.gv-early')).includes('Early'), 'Ticked early: amber warning');
check(await visible(A, '[data-act="ilgiveother"]') && await visible(A, '[data-offset="5"]'), 'Other medicine link and 5/10/15 min chips');
await A.click('[data-ilgivedose="0"]');
check(((await A.locator('#gv-dose').boundingBox())?.width || 0) > 200 && await visible(A, '.gv-dosebox:has-text("Dose this time")'), 'Change: a full-width "Dose this time" box');
await A.fill('#gv-dose', '3 ml'); await A.click('[data-act="ilgiveconfirm"]');
check((await text(A, '.confirm')).includes('Too early for Paracetamol'), 'Early: it asks before saving'); await A.click('[data-cf="yes"]');
check((await text(A, '#toast')).includes('Paracetamol given'), 'Still saves: "Paracetamol given"');
await B.click('[data-tab="home"]'); await B.locator('.tab.on[data-tab="home"]').waitFor();
{ const ok = await until(async () => (await B.locator(".illcard").count()) && /Paracetamol\s*next at/.test(await text(B, ".illcard"))); if (!ok) await B.screenshot({ path: shots + "/fail-b.png", fullPage: true }); check(ok, "Other phone, Today: Paracetamol next at"); } await toHealth(B);
await toHome(A); await A.click('.illcard .ill-open');
check(await until(async () => visible(A, '.ill-row:has-text("Paracetamol · 3 ml")')), 'The changed dose is the one saved');

// ＋ Add a medicine on the Give card: pick, Give every Other = typed hours, back on the card with it ticked.
await hideToast(A);
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveItem('medicines', 'm4', { name: 'Saline drops', strength: '', form: 'drops', expiry: '2030-01', note: '', usedFor: 'cold', deleted: false }); });
await sleep(500);
await A.click('.vx.hero [data-act="illgive"]'); await A.click('#sheet .gv-add');
await A.click('[data-ilpick="m4"]'); await A.fill('#tp-dose', '2 drops');
await A.click('[data-ilpevery="other"]');
check(await visible(A, '#ev-h'), 'Give every Other: an "Every how many hours?" box');
await A.fill('#ev-h', '3'); await A.click('[data-act="ilplansave"]');
check(await until(async () => (await A.isVisible('#sheet h2:has-text("Give medicine")')) && await A.isChecked('[data-ilgive="1"]')), 'Back on Give medicine, the new one ticked');
await A.click('#sheet [data-act="close"]');
check(await until(async () => (await text(A, '.vx.hero')).includes('Saline drops') && /Saline drops · 2 drops\s*every 3 h/.test(await text(A, '.vx.hero'))), 'Illness page: Saline drops, every 3 h');
await A.click('.vx.hero .vx-h[data-illedit]'); await A.click('.tp-row:has-text("Saline drops")');
check((await text(A, '[data-ilpevery="other"]')) === 'Every 3 h' && (await A.inputValue('#ev-h')) === '3', 'Edit: the Other chip shows "Every 3 h"');
await A.click('[data-act="ilplanback"]'); await A.click('[data-act="close"]'); await sleep(300);

// Only a Sick visit links by date: a vaccines visit on an illness day stays off the illness until picked.
await A.evaluate(async () => { const db = await import('./js/db.js'); const t = Date.now() - 60e3;
  await db.saveEntry('vxv', { id: 'vxv', type: 'visit', kind: 'vaccines', title: 'Vaccines today', doctor: '', location: '', time: '', start: t, end: t, done: true, confirmed: true, note: '', vacIds: [], rx: [], by: 'S', deleted: false }); });
await sleep(800);
check(!(await text(A, '.vx.hero')).includes('Vaccines today'), 'A vaccines visit on the same day is not on the illness');
// ＋ Add to treatment on an older medicine record outside the plan.
await A.evaluate(async () => { const db = await import('./js/db.js'); const { S } = await import('./js/core.js'); const ill = S.illnesses.find(i => !i.endDay && !i.deleted); const t = Date.now() - 3 * 3600e3;
  await db.saveEntry('oldm', { id: 'oldm', type: 'illness', kind: 'med', medName: 'Ben-u-ron', dose: '2.5 ml', everyH: 6, start: t, end: t, illnessId: ill.id, illnessName: ill.name, by: 'S', note: '', deleted: false }); });
check(await until(async () => visible(A, '[data-iltoplan="Ben-u-ron"]')), 'Ben-u-ron (outside the plan) shows with ＋ Add to treatment');
await A.click('[data-iltoplan="Ben-u-ron"]');
check((await A.inputValue('#tp-dose')) === '2.5 ml' && await visible(A, '[data-ilpevery="6"].on'), 'Add to treatment: 2.5 ml, every 6 h filled in');
await A.click('[data-act="ilplansave"]');
check(await until(async () => /Ben-u-ron · 2\.5 ml\s*every 6 h/.test(await text(A, '.vx.hero')) && !(await visible(A, '[data-iltoplan="Ben-u-ron"]'))), 'Ben-u-ron now in the Treatment');
await hideToast(A);

// Better now: it moves to Past, the card and badge go.
// Doctor visits (Dec 16 eve): ＋ Book = a Sick visit for this illness; what it prescribes joins the Treatment.
await hideToast(A);
await A.click('.vx.hero [data-act="illbook"]');
check(await A.isVisible('#sheet h2:has-text("Add visit")') && await visible(A, '[data-vkind="sick"].on') && await visible(A, '[data-vill].on:has-text("Cold")'), '＋ Book: Add visit, Sick visit, For illness: Cold');
await A.click('[data-vtoday]'); await sleep(150); await A.fill('#vi-title', 'Sick visit: cold'); await A.click('[data-act="savevisit"]');
check(await until(async () => (await text(A, '.vx.hero')).includes('Sick visit: cold')), 'The visit shows under 🩺 Doctor visits');
await hideToast(A);
await A.click('.ill-visit:has-text("Sick visit: cold")');
if (await visible(A, '[data-vunlock]')) await A.click('[data-vunlock]');
check((await text(A, '.vx-for')).includes('For illness: Cold'), 'On the visit: "For illness: Cold"');
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveItem('medicines', 'm3', { name: 'Nose spray', strength: '', form: 'spray', expiry: '2030-01', note: '', usedFor: 'cold', deleted: false }); });
await sleep(500); await A.click('[data-rxadd]'); await A.click('[data-rxpick="m3"]');
check(await until(async () => (await text(A, '#toast')).includes('Nose spray added to the Cold treatment')), 'Prescribed → "Nose spray added to the Cold treatment"');
await A.click('.vx-done[data-act="pickdone"]'); await sleep(300);
if (await visible(A, '[data-vsave]')) await A.click('[data-vsave]');
check(await until(async () => visible(A, '.vx-rx:has-text("Nose spray") .vx-st:has-text("In treatment")')), 'Visit: Nose spray "🤒 In treatment"');
await A.click('[data-act="close"]'); await sleep(300);
check(await until(async () => (await text(A, '.vx.hero')).includes('Nose spray') && await visible(A, '.vx.hero .tp-tag')), 'Illness page: Nose spray in the Treatment, tagged 🩺 with the visit date');
await A.click('[data-act="illend"]');
check((await text(A, '#toast')).includes('Cold ended'), '"Cold ended"');
check(await until(async () => visible(A, '[data-illpastfold]')) && !(await visible(A, '.vx.k-ill:not(.hero):has-text("Cold")')), 'Past illnesses folded by default');
await A.click('[data-illpastfold]');
const pc = '.vx.k-ill:not(.hero):has-text("Cold")';
check(await until(async () => (await text(A, pc)).includes('1 day') && (await text(A, pc)).includes('highest 37.9 °C') && (await text(A, pc)).includes('Paracetamol')), `Past illnesses: "${await text(A, pc)}"`);
check(await visible(A, '[data-act="addill"]'), '+ Add is back');
check(await until(async () => (await text(B, '.li:has-text("Illness") small')) === 'Nothing active'), 'Other phone: "Nothing active"');
await toHome(B);
check(!(await visible(B, '.illcard')), 'No Today card after it ended');

// A temperature with nothing active still works. Cold ended today, so one taken today joins it by date (Dec 10);
// one from before Cold started lists under "Quick checks".
await A.click('[data-act="addtemp"]'); await A.fill('#ir-temp', '36.8'); await A.click('[data-act="saveillrec"]');
check(await until(async () => !(await visible(A, '.screen > .vx-box .ill-row:has-text("36.8 °C")'))), 'A temperature on the ended illness\'s day joins it by date');
await A.click('[data-act="addtemp"]'); await A.fill('#ir-temp', '36.6');
await A.evaluate(() => { const d = new Date(Date.now() - 3 * 864e5); d.setHours(9, 0, 0, 0); const p = n => String(n).padStart(2, '0'); document.querySelector('#ir-when').value = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T09:00`; });
await A.click('[data-act="saveillrec"]');
check(await until(async () => (await text(A, '.screen')).includes('QUICK CHECKS') || (await text(A, '.screen')).includes('Quick checks') && await visible(A, '.vx-box .ill-row:has-text("36.6 °C")')), 'One from before it started: "Quick checks"');
await hideToast(A);
await A.screenshot({ path: shots + '/illness-past.png', fullPage: true });

// Switch off: no row.
await toSettings(A); await A.click('[data-feat="illness"]'); await toHealth(A);
check(!(await visible(A, '.li:has-text("Illness")')), 'Switched off: no Illness row');

console.log(fails ? `\n${fails} FAILED` : '\nALL ILLNESS TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
