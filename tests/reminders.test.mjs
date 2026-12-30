// Reminders (Dec 22): the alert rules first (alertrules.js, no phone), then the page, a care item's time and a
// treatment's "For how long" on a simulated phone with the local emulator.
import { chromium } from 'playwright';
import * as L from '../app/js/logic.js';
import { buildAlerts, forPhone, KINDS } from '../app/js/alertrules.js';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const at = (h, m = 0, d = 10) => new Date(2026, 11, d, h, m).getTime();
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const sup = f => ({ id: 's1', name: 'Vitamin D', dose: '1 drop', times: ['09:00'], until: '', doses: [], ...f });
const first = (data, now) => buildAlerts(data, now)[0];

// ── Supplements ──
check(first({ sups: [sup()] }, at(8)).at === at(9, 30), 'Supplement: 30 min after its time');
check(first({ sups: [sup({ doses: [{ id: 'd', start: at(8, 50) }] })] }, at(9)).at === at(9, 30, 11), 'Given: today is cleared, tomorrow stays');
check(buildAlerts({ sups: [sup()] }, at(8)).length === 7, 'The next 7 days are ready, even if nobody opens the app');
check(buildAlerts({ sups: [sup({ until: '2026-12-11' })] }, at(8)).length === 2, 'Nothing after its Until day');
check(buildAlerts({ sups: [sup({ times: [''] })] }, at(8)).length === 0, 'No time, no alert');
const two = buildAlerts({ sups: [sup(), sup({ id: 's2', name: 'Iron' })] }, at(8))[0];
check(two.title === '2 supplements not logged yet' && two.detail.includes('Vitamin D') && two.detail.includes('Iron'), 'Two at the same time ring once');
check(first({ sups: [sup({ times: ['21:00'] })] }, at(8)).qat === null, 'A 9 PM supplement is silent in quiet hours, never moved to the morning');
check(first({ sups: [sup({ times: ['19:45'] })] }, at(8)).qat === at(19, 55), 'Due 7:45 PM rings just before quiet hours start');
check(first({ sups: [sup({ times: ['06:00'] })] }, at(4)).qat === at(7), 'Due 6 AM waits for 7 AM');
check(!first({ sups: [sup()] }, at(8)).title.includes('Vitamin'), 'The title never says what it is (lock screen)');

// ── Medicine and temperature ──
const med = f => ({ id: 'i/m1', name: 'Paracetamol', dose: '2.5 ml', last: at(20), at: at(2, 0, 11), ...f });
const m = first({ meds: [med()] }, at(21));
check(m.at === at(2, 0, 11) && m.qat === m.at && m.urgent, 'Medicine rings in quiet hours');
check(first({ meds: [med()] }, at(21)).k !== first({ meds: [med({ last: at(21) })] }, at(21)).k, 'A new dose makes a new alert');
check(first({ temp: { id: 'i', last: at(20), at: at(0, 0, 11) } }, at(21)).qat === at(0, 0, 11), 'Temperature check rings at night');

check(buildAlerts({ meds: [med({ at: at(18) })] }, at(21)).length === 1, 'A dose due 3 hours ago stays on the list until it is logged');

// ── Vaccines and visits ──
const vac = buildAlerts({ vaccines: [{ id: 'v', name: 'Rota', day: at(0, 0, 14) }] }, at(8));
check(same(vac.map(a => a.at), [at(19, 0, 13), at(9, 0, 14)]), 'Vaccine: 7 PM the evening before, 9 AM on the day');
check(buildAlerts({ vaccines: [{ id: 'v', name: 'Rota', day: at(0, 0, 14) }, { id: 'w', name: 'PCV', day: at(0, 0, 14) }] }, at(8))[0].title === '2 vaccines tomorrow', 'Two vaccines on one day ring once');
const vis = f => ({ id: 'x', title: 'Check-up', at: at(10, 0, 12), hasTime: true, place: 'Clinic', ...f });
check(same(buildAlerts({ visits: [vis()] }, at(8)).map(a => a.at), [at(19, 0, 11), at(8, 0, 12)]), 'Visit: evening before and 2 h before');
check(buildAlerts({ visits: [vis({ at: at(12, 0, 12), hasTime: false })] }, at(8)).length === 1, 'Visit without a time: only the evening before');
check(buildAlerts({ visits: [vis({ at: at(8, 0, 12) })] }, at(8))[1].qat === at(7, 0, 12), 'Visit at 8 AM: the 6 AM alert waits for 7 AM');

// ── Care items and feed ──
const care = f => ({ id: 'c', name: 'Oil hair', e: '💧', often: 1, times: ['18:00'], done: [], ...f });
check(first({ care: [care({ done: [at(10)] })] }, at(12)).at === at(18, 0, 11), 'Daily item logged today: next is tomorrow');
check(first({ care: [care({ often: 3, done: [at(18, 0, 9)] })] }, at(12)).at === at(18, 0, 12), 'Every 3 days counts from the last time');
check(same(buildAlerts({ care: [care({ often: 'twice', times: ['08:00', '18:00'], done: [at(8, 5)] })] }, at(9)).slice(0, 2).map(a => a.at), [at(18), at(8, 0, 11)]), 'Twice a day: the second one is left');
check(buildAlerts({ care: [care({ often: 'need' })] }, at(9)).length === 0, 'When needed never rings');
// ── Missed and skipped (Sergio, Dec 30: one Give must clear one alert) ──
const dueAt = (data, now) => buildAlerts(data, now).filter(a => a.at <= now).map(a => a.k.slice(-5));
const tw = f => ({ sups: [sup({ times: ['09:00', '18:00'], ...f })] }), dd = (h, m, slot) => ({ id: `${h}${m}`, start: at(h, m), ...(slot ? { slot } : {}) });
check(same(dueAt(tw(), at(14)), ['09:00']) && same(dueAt(tw(), at(18, 40)), ['18:00']), 'The 9 AM dose stops asking once the 6 PM one is due');
check(same(dueAt(tw({ doses: [dd(14, 0, '09:00')] }), at(14, 1)), []) && same(dueAt(tw({ doses: [dd(14, 0, '09:00')] }), at(18, 40)), ['18:00']), 'Give on the 9 AM row at 2 PM clears it, and 6 PM still asks');
check(same(dueAt(tw({ doses: [dd(18, 35, '18:00')] }), at(18, 40)), []), 'Evening given: nothing left, no false second dose needed');
const sk = [{ d: '2026-12-10', t: '09:00', by: 'S' }];
check(same(dueAt(tw({ skips: sk }), at(14)), []) && same(dueAt(tw({ skips: sk }), at(18, 40)), ['18:00']), 'Skipped: quiet, the next one still asks');
check(L.supSlots(['09:00', '18:00'], [], at(14), sk).doses.length === 0, 'Skipped never counts as given');
check(L.supSlots(['09:00', '18:00'], [dd(10, 0)], at(14), sk).slots[0].dose === null, 'A dose with no row does not fill a skipped one');
check(dueAt({ sups: [sup({ skips: sk })] }, at(10, 0, 11)).length === 1, 'Skipped today: tomorrow asks again');
const target = (h, m, doses = [], skips) => { const t = ['09:00', '18:00'], n = at(h, m); return L.supTarget(t, L.supSlots(t, doses, n, skips).slots, n); };
check(target(14, 0) === '09:00' && target(17, 30) === '18:00' && target(18, 40) === '18:00' && target(6, 30) === '', "Today's Give: the one due, or the one within the hour");
const ct = f => ({ care: [care({ often: 'twice', times: ['08:00', '18:00'], ...f })] });
check(same(dueAt(ct(), at(18, 30)), ['18:00']) && same(dueAt(ct({ done: [{ start: at(18, 30), slot: '18:00' }] }), at(18, 31)), []), 'Twice-a-day care: one Done in the evening clears it');
check(same(dueAt(ct({ skips: [{ d: '2026-12-10', t: '08:00' }] }), at(9)), []), 'A care time can be skipped');
check(first({ care: [care({ often: 3, skips: [{ d: '2026-12-10', t: '18:00' }] })] }, at(19)).at === at(18, 0, 13), 'Every 3 days, skipped: asks 3 days later');
const feed = buildAlerts({ feed: { last: at(20), at: at(23), asleep: true } }, at(21));
check(feed[0].qat === at(23) && feed[0].title.includes('asleep'), 'Feed rings at night and says the baby is asleep');
const defs = { kinds: Object.fromEntries(KINDS.map(k => [k[0], k[4]])), quiet: true };
check(forPhone(feed, defs).length === 0, 'Next feed is off to start');
check(forPhone([first({ sups: [sup({ times: ['21:00'] })] }, at(8))], { ...defs, quiet: false })[0].ring === at(21, 30), 'Quiet hours off: rings at its time');
check(first({ meds: [med({ demo: true })] }, at(21)).demo === true, 'Test baby alerts are marked');

// ── On a phone ──
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light' });
const A = await ctx.newPage(); A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).first().isVisible();
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };
const view = v => A.evaluate(async v => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(); await new Promise(r => setTimeout(r, 150)); c.S.view = v; c.render(); }, v);
await A.goto('http://localhost:5173/?emu=1'); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.click('[data-tab="more"]'); await A.click('[data-nav="reminders"]'); await sleep(200);
check((await text('h1')) === 'Reminders' && (await text('.rm-status')).includes("don't ring yet"), 'More → Reminders, and it says phones do not ring yet');
check(!(await A.locator('.dotsbtn').count()) && await visible('[data-help="reminders"]'), 'ⓘ and no ⋮ (it is a settings page)');
check((await A.locator('[data-rmkind="feed"]').getAttribute('aria-checked')) === 'false' && (await A.locator('[data-rmkind="med"]').getAttribute('aria-checked')) === 'true', 'Feed off, medicine on');
await A.click('[data-rmkind="feed"]'); await A.click('[data-rmgap="180"]');
check(await A.evaluate(async () => (await import('./js/opts.js')).opt('breast', 'againGap')) === 180, 'The feed gap is the one Feed settings uses');
await A.reload(); await A.locator('.now').waitFor(); await view('reminders');
check((await A.locator('[data-rmkind="feed"]').getAttribute('aria-checked')) === 'true', 'The switches are remembered');
await A.evaluate(async () => { const db = await import('./js/db.js'); const now = Date.now(), H = 36e5, d = new Date(now), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  db.saveItem('illnesses', 'i1', { name: 'Cold', symptoms: [], startDay: day, endDay: '', tempEveryH: 4, deleted: false, createdAt: now, plan: [
    { medId: '', name: 'Saline', dose: '2 drops', everyH: 4 }, { medId: '', name: 'Quiet one', dose: '1 ml', everyH: 4, remind: false }, { medId: '', name: 'Short course', dose: '1 ml', everyH: 24, days: 1 }] });
  const e = (id, f) => db.saveEntry(id, { type: 'illness', end: f.start, note: '', by: 'Sergio', createdAt: now, deleted: false, illnessId: 'i1', ...f });
  e('t1', { kind: 'temp', tempC: 37.2, start: now - H }); for (const [i, n] of ['Saline', 'Quiet one', 'Short course'].entries()) e(`m${i}`, { kind: 'med', medName: n, everyH: 4, start: now - 60e3 * (30 + i) }); });
check(await until(async () => (await A.locator('.rm-next:has-text("Medicine due")').count()) === 1), 'One medicine: not the unticked one, not the finished course');
check(await visible('.rm-next:has-text("Saline")') && await visible('.rm-next:has-text("Temperature check due")'), 'Saline and the temperature check are next up');
await A.evaluate(async () => (await import('./js/db.js')).saveEntry('m0', { start: Date.now() - 5 * 36e5, end: Date.now() - 5 * 36e5 }));
check(await until(() => visible('.rm-due:has-text("Saline"):has-text("Due since")')), 'Past its time and not logged: on top as due');
await A.click('[data-rmkind="med"]'); check(!(await A.locator('.rm-next:has-text("Medicine due")').count()), 'Switched off: gone from Next up');
await A.click('[data-rmkind="med"]');
await view('illness'); check((await text('.vx.hero')).includes('finished · 1 day done'), 'The finished course says so on the illness page');
await A.click('.vx.hero .ill-editplan'); await sleep(200); await A.click('[data-ilplan="0"]'); await sleep(200);
await A.click('[data-ilpdays="5"]'); await A.uncheck('#tp-remind'); await A.click('[data-act="ilplansave"]'); await sleep(150); await A.click('[data-act="saveill"]');
const plan0 = () => A.evaluate(async () => (await import('./js/core.js')).S.illnesses.find(i => i.id === 'i1').plan[0]);
check(await until(async () => { const p = await plan0(); return p.days === 5 && p.remind === false && p.dose === '2 drops' && p.everyH === 4; }), 'For how long and 🔔 are saved with the medicine');
await A.evaluate(async () => { const c = await import('./js/core.js'); c.openSheet('careown', { draft: { id: 'own1', isNew: true, often: 1, show: true }, confirmDelete: false }); }); await sleep(200);
await A.fill('#oc-n', 'Oil hair'); await A.evaluate(() => { document.getElementById('oc-t0').value = '12:00'; }); await A.click('[data-ownoften="twice"]');
check((await A.inputValue('#oc-t0')) === '12:00' && await visible('#oc-t1'), 'Twice a day shows a second time and keeps the first');
await A.click('[data-act="ownsave"]'); await view('reminders');
check(await until(() => visible('.rm-next:has-text("Oil hair")')), 'The care item with a time is on Reminders');
for (const [p, sel] of [['supplement', 'supplement'], ['p:care', 'p:care']]) { await A.evaluate(async p => { const c = await import('./js/core.js'); c.S.featPage = p; c.S.view = 'feature'; c.render(); }, sel); check(await visible('[data-nav="reminders"]'), `${p} settings link to Reminders`); }
// ── Due now on Today, and the pop-up ──
// Oil hair (12:00) is due every afternoon and evening: switch care reminders off on this phone, so the checks below hold at any hour.
await view('reminders'); await A.click('[data-rmkind="care"]');
await view('home'); // from above: Saline is due (last given 5 h ago) but its 🔔 is off; the temperature check isn't due yet
const H = 36e5, put = (id, f) => A.evaluate(async ([id, f]) => (await import('./js/db.js')).saveEntry(id, f), [id, f]);
check(!(await A.locator('.due-now').count()), 'Nothing due: no line on Today');
await put('t1', { start: Date.now() - 5 * H, end: Date.now() - 5 * H });
check(await until(() => visible('.due-line:has-text("1 due now"):has-text("Temperature")')), 'Due: one line on Today');
check(await A.evaluate(() => !!(document.querySelector('.due-now').compareDocumentPosition(document.querySelector('.now.handoff')) & 4)), 'The line is above Happened today');
check(!(await A.locator('.due-row').count()), 'Folded to start');
await A.click('.due-line'); check(await visible('.due-row:has-text("due since") .due-go:has-text("Check")'), 'A tap unfolds the row with its button');
await A.click('[data-rmsnooze]'); check(await until(() => visible('.due-line:has-text("1 snoozed")')) && await visible('.due-row.zz:has-text("snoozed until")'), 'Snoozed: still there, quiet');
await A.click('#toast button:has-text("Undo")'); check(await until(() => visible('.due-line:has-text("1 due now")')), 'Undo brings it back');
await A.click('.due-go:has-text("Check")'); check(await visible('#sheet:has-text("Temperature")'), 'Check opens the temperature card');
await A.evaluate(async () => (await import('./js/core.js')).closeSheet());
await put('t1', { tempC: 38.5 }); await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.baby = { ...c.S.baby, birth: '' }; c.render(); });
check(await until(() => A.evaluate(() => { const c = document.querySelector('.due-call'), d = document.querySelector('.due-now'); return !!c && !!(c.compareDocumentPosition(d) & 4); })), 'The red call-the-pediatrician line is above the reminder');
await put('t1', { tempC: 37.2 });
await put('t1', { start: Date.now() - 4 * H - 6e4, end: Date.now() - 4 * H - 6e4 });
check(await until(() => visible('.rm-pop:has-text("Temperature check due")'), 15000), 'Just became due: the pop-up shows');
await A.click('[data-act="rmpopzz"]'); check(!(await A.locator('.rm-pop').count()) && await until(() => visible('.due-line:has-text("1 snoozed")')), 'Snooze on the pop-up snoozes the line too');
await sleep(10500); check(!(await A.locator('.rm-pop').count()), 'It stays away while snoozed');
await A.evaluate(() => { const k = Object.keys(localStorage).find(k => k.endsWith('alertSnooze')), m = JSON.parse(localStorage[k]); for (const x in m) m[x] = Date.now() + 500; localStorage[k] = JSON.stringify(m); });
check(await until(() => visible('.rm-pop'), 15000), 'After the snooze it comes back');
await A.click('[data-act="rmpopopen"]'); check(await visible('#sheet:has-text("Temperature")') && !(await A.locator('.rm-pop').count()), 'Open goes to the card that logs it');
await A.evaluate(async () => (await import('./js/core.js')).closeSheet());
await put('t2', { type: 'illness', kind: 'temp', tempC: 37, illnessId: 'i1', start: Date.now(), end: Date.now(), note: '', by: 'Sergio', createdAt: Date.now(), deleted: false });
check(await until(async () => !(await A.locator('.due-now').count())), 'Logged: the line is gone');
// Skip, Undo and Give on a row, at 2 PM with the morning dose missed.
const B = await (await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light', serviceWorkers: 'block' })).newPage(); B.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
await B.clock.install({ time: new Date(2026, 11, 30, 14, 0) }); await B.goto('http://localhost:5173/?emu=1'); await B.fill('#su-name', 'Test baby'); await B.click('[data-setup="Sergio"]'); await B.locator('.now').waitFor();
await B.evaluate(async () => (await import('./js/db.js')).saveSupplement('s1', { name: 'Vitamin D', dose: '1 drop', perDay: 2, times: ['09:00', '18:00'], paused: false, deleted: false, createdAt: 1 }));
const sees = sel => until(() => B.locator(sel).first().isVisible()), gone = sel => until(async () => !(await B.locator(sel).count()));
const to = v => B.evaluate(async v => { const c = await import('./js/core.js'); c.S.view = v; c.render(); }, v);
await sees('.due-line'); await B.click('.due-line'); await B.click('.due-later'); check(await sees('[data-rmskip]') && !(await B.locator('.due-row .due-go').count()), 'Not now shows 15 min and Skip');
await B.click('.due-row button.m'); check(await sees('.due-row .due-go'), 'Tapping the name goes back');
await B.click('.due-later'); await B.click('[data-rmskip]'); check(await gone('.due-now'), 'Skip clears the line');
await to('supplements'); check(await sees('.sp-row:has-text("Skipped · 9:00 AM")'), 'Supplements says Skipped');
await B.click('[data-supunskip]'); await to('home'); check(await sees('.due-line'), 'Undo brings it back');
if (!(await B.locator('.due-row').count())) await B.click('.due-line'); await B.click('.due-row .due-go'); check(await gone('.due-now'), 'One tap on Give clears that row');
check(await B.evaluate(async () => { const { S } = await import('./js/core.js'); return S.entries.filter(e => e.type === 'supplement' && !e.deleted).map(e => e.slot).join(); }) === '09:00', 'One dose, saved for 9 AM');
await B.evaluate(async () => { const { S } = await import('./js/core.js'), db = await import('./js/db.js'); for (const e of S.entries.filter(x => x.type === 'supplement')) db.saveEntry(e.id, { deleted: true }); });
await B.clock.setSystemTime(new Date(2026, 11, 30, 18, 40)); await to('supplements'); check(await sees('.sp-row:has-text("Missed · 9:00 AM") .sp-give:has-text("Given late")'), 'At 6:40 PM the 9 AM dose reads Missed');
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nAll good'); process.exit(fails ? 1 : 0);
