// 🩺 Ask the doctor (Dec 10; visits part redone Dec 13): every tick is kept, with or without a note, on ended records too, and each question sits
// on one appointment (the next one by itself, or the one picked with the "For: … ▾" chip). Opening a visit shows its
// questions (✕ takes one off, "+ Add waiting questions"); ticking one as discussed keeps it on that visit. Illness:
// the new card (Symptoms with Other, Started/Ended, "What is it?") and temperatures/medicines joined by date.
// Solids: picking a reaction ticks 🩺 by itself, one question per meal. Vaccines get the tick too.
import { chromium } from 'playwright';
import fs from 'node:fs';
const openNote = async p => { const b = p.locator('#sheet [data-opennote]'); if (await b.count() && await b.first().isVisible()) await b.first().click(); };
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 1, colorScheme: 'light' })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const ymd = d => { const t = new Date(); t.setDate(t.getDate() + d); return t.toLocaleDateString('en-CA'); };
// The open questions: [text, visit title or null]
const qs = () => A.evaluate(async () => { const V = await import('./js/features/visits.js'); return V.asks().map(e => [V.askText(e), V.visitOf(e)?.title || null, e.id]); });
const has = async (txt, visit) => (await qs()).some(([t, v]) => t.includes(txt) && (visit === undefined || v === visit));
const askTextOf = (all, id) => all.find(q => q[2] === id)?.[0] || '';
const nav = v => A.evaluate(async v => { const c = await import('./js/core.js'); c.closeSheet?.(); c.S.view = v; c.render(); }, v);

await A.goto(URL0);
await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', ymd(-200)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.evaluate(async () => { const F = await import('./js/features.js'); F.setOn('solid', true); });

// 1. Diaper: tick without a note is kept, and reads like the record
await A.click('.bar [data-act="diaper"]'); await sleep(300); await A.click('#sheet [data-act="shownote"]'); await openNote(A); await A.check('#askdoc');
await A.click('#sheet [data-diaper="dirty"]'); await sleep(600);
check(await until(() => has('Dirty')), 'Diaper, no note: the tick is kept and reads like the record');

// 2. Generic edit card (Tummy time record): tick without a note
const tid = await A.evaluate(async () => { const db = await import('./js/db.js'); const id = db.newId(); const t = Date.now() - 3600e3;
  await db.saveEntry(id, { id, type: 'tummy', start: t, end: t + 5 * 60e3, by: 'Sergio', note: '', deleted: false }); return id; });
await sleep(400);
await A.evaluate(async id => { const { openEdit } = await import('./js/core.js'); openEdit(id); }, tid); await sleep(300);
await openNote(A); await A.check('#askdoc'); await A.click('#sheet [data-act="saveedit"]'); await sleep(500);
check(await until(() => has('Tummy')), 'Edit card, no note: kept');

// 3. Illness: the new card, ended, empty box, ticked
await nav('illness'); await sleep(300); await A.click('[data-act="addill"]'); await sleep(300);
check(!(await visible('#il-name')) && await visible('#il-note'), 'Illness card: no name field, a "What is it?" box');
const order = await A.evaluate(() => [...document.querySelectorAll('#sheet .flabel, #sheet .field > span')].map(x => x.textContent.trim()).join('|'));
check(/^Symptoms\|Started\|Ended\|Check temperature every\|💊 Treatment[^|]*\|What is it\?/.test(order), `Order: ${order}`);
await A.click('[data-ilsym="fever"]'); await A.click('[data-ilsym="feeding"]'); await A.click('[data-ilsym="other"]'); await A.fill('#il-other', 'teething'); await A.click('[data-act="iladdsym"]'); await sleep(200);
check(await visible('[data-ilsym="Teething"].on'), '+ Other adds its own chip ("Teething"), picked');
await A.fill('#il-start', ymd(-6)); await A.fill('#il-end', ymd(-5)); await openNote(A); await A.check('#askdoc'); await A.click('[data-act="saveill"]'); await sleep(600);
check(await until(() => has('Fever, Not feeding well, Teething')), 'Ended illness, empty box, ticked: on the list (title from the symptoms)');
// temperatures logged outside the illness, on its days, join it by date
await A.evaluate(async d => { const db = await import('./js/db.js'); const t = new Date(`${d}T21:00`).getTime();
  await db.saveEntry('tt1', { id: 'tt1', type: 'illness', kind: 'temp', tempC: 38.4, site: 'ear', start: t, end: t, illnessId: '', by: 'Sergio', note: '', deleted: false });
  await db.saveEntry('tt2', { id: 'tt2', type: 'illness', kind: 'temp', tempC: 37.6, site: 'ear', start: t - 3 * 864e5, end: t - 3 * 864e5, illnessId: '', by: 'Sergio', note: '', deleted: false }); }, ymd(-6));
await nav('illness'); await sleep(500);
if (await A.locator('[data-illpastfold][aria-expanded="false"]').count()) await A.click('[data-illpastfold]');
await A.click('[data-illopen]'); await sleep(300);
const past = await A.textContent('.vx.k-ill.open');
check(/highest 38.4/.test(past), 'Past illness (opened): its temperature joined by date');
check(await visible('.ill-row:has-text("37.6")'), 'A temperature outside its days stays under Quick checks');
await A.click('.vx.k-ill.open .vx-btns [data-illedit]'); await sleep(300);
check(await visible('#sheet .ill-rec:has-text("38.4")') && await visible('#sheet [data-act="illaddmed"]'), 'Opening a past illness: its temperatures and + Medicine');
await A.fill('#il-note', 'Fever and lack of appetite\nworse at night'); await A.click('[data-act="illaddmed"]'); await sleep(300);
await A.fill('#ir-med', 'Paracetamol'); await A.fill('#ir-dose', '2.5 ml'); await A.click('[data-act="saveillrec"]'); await sleep(500);
const ill = await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.illnesses[0]; });
check(ill.name === 'Fever and lack of appetite' && ill.askDoc, `Saved first, title from the first line (${ill.name})`);
check(await A.evaluate(async () => { const I = await import('./js/features/illness.js'); const { S } = await import('./js/core.js'); return I.recordsOf(S.illnesses[0].id).some(e => e.medName === 'Paracetamol'); }), 'Medicine added from inside the past illness belongs to it');
// an old illness (name + note): both land in the box
await A.evaluate(async () => { const db = await import('./js/db.js'); await db.saveItem('illnesses', 'old1', { name: 'Cold', note: 'from day care', symptoms: ['cough'], startDay: '2026-11-01', endDay: '2026-11-03', deleted: false, createdAt: 1 }); });
await nav('illness'); await sleep(400); await A.click('[data-illopen="old1"]'); await sleep(300); await A.click('.vx-btns [data-illedit="old1"]'); await sleep(300);
check((await A.inputValue('#il-note')) === 'Cold\nfrom day care', 'Older illness: its name on the first line, its note below');
await A.click('[data-act="close"]');

// 4. Allergy without a note
await A.evaluate(async () => { const { openSheet } = await import('./js/core.js'); const db = await import('./js/db.js');
  openSheet('allergy', { draft: { id: db.newItemId('allergies'), isNew: true, name: '', kind: 'food', reaction: '', serious: false, since: '', note: '' }, confirmDelete: false }); }); await sleep(300);
await A.fill('#al-name', 'Egg'); await openNote(A); await A.check('#askdoc'); await A.click('[data-act="saveallergy"]'); await sleep(500);
check(await until(() => has('Allergy: Egg')), 'Allergy, no note: kept');

// 5. Solids: a reaction ticks 🩺 by itself; one meal = one question
await A.click('[data-act="close"]').catch(() => {});
await nav('home'); await sleep(300);
await A.click('.bar [data-act="feed"]'); await sleep(300); await A.click('#sheet [data-act="solid"]'); await sleep(300); // Solids sits inside the Feed card (Dec 20)
 await A.fill('#so-food', 'Carrot'); await A.click('[data-act="soadd"]');
await A.click('[data-act="soshownote"]'); await A.click('[data-soreact="rash"]'); await sleep(200);
check(await visible('#sheet #askdoc:checked'), 'Picking a reaction ticks 🩺 Ask the doctor');
await A.click('[data-soreact="vomit"]'); await A.click('[data-act="savesolid"]'); await sleep(600);
let n = (await qs()).filter(([t]) => t.includes('after Carrot')).length;
check(n === 1 && await has('Rash, vomiting after Carrot'), 'One question for the meal: "Rash, vomiting after Carrot"');
check(await A.evaluate(async () => (await import('./js/core.js')).S.allergies.some(a => !a.deleted && a.name === 'Carrot')), 'Carrot went to Allergies / Reactions by itself');
n = (await qs()).filter(([t]) => /Carrot/.test(t)).length;
check(n === 1, `The allergy item doesn't add a second question (${n})`);

// 6. Vaccines: given, no note
await A.evaluate(async () => { const db = await import('./js/db.js'); await db.saveVaccine('vx1', { name: 'Hep B', ageM: 0, date: '', note: '', deleted: false, createdAt: 1 }); });
await A.evaluate(async () => { const { openSheet } = await import('./js/core.js'); const { today } = await import('./js/features/kit.js'); openSheet('vacgive', { draft: { vacId: 'vx1', name: 'Hep B', date: today(), place: 'clinic', note: '' } }); }); await sleep(300);
check(await visible('#sheet #askdoc'), 'Vaccine given card has 🩺 Ask the doctor');
await openNote(A); await A.check('#askdoc'); await A.click('[data-act="savegive"]'); await sleep(500);
check(await until(() => has('Hep B')), 'Vaccine given, no note: kept');

// 7. Appointments (Dec 13 redesign): nothing lands on a visit by itself; pick per visit; ✓ Asked + the doctor's answer
await A.evaluate(async () => { const db = await import('./js/db.js'); const now = Date.now(), D = 864e5;
  await db.saveEntry('v1', { id: 'v1', type: 'visit', kind: 'checkup', title: '6-month check-up', start: now + 3 * D, time: '10:00', by: 'Sergio', note: '', deleted: false });
  await db.saveEntry('v2', { id: 'v2', type: 'visit', kind: 'vaccines', title: 'Vaccines visit', start: now + 20 * D, time: '09:00', vacIds: ['vx1'], by: 'Sergio', note: '', deleted: false }); });
await sleep(500);
let all = await qs();
// Batch 1 (Dec 23): a question never picked goes on a dated visit within 7 days by itself (the check-up in 3 days).
check(all.length >= 6 && all.every(([, v]) => v === '6-month check-up'), `Questions go on the visit 3 days away by themselves (${all.length})`);
// ✕ on the visit puts one back on the waiting list, and it stays there: the rest of this part picks them by hand.
await A.evaluate(() => { localStorage.setItem('picos.visitsLater', '1'); localStorage.setItem('picos.visitsPast', '1'); });
await nav('visits'); await sleep(400);
await A.click('.vx.hero .vx-h'); await sleep(300);
for (const [, , id] of all) { await A.click(`#sheet [data-askoff="${id}"]`); await sleep(300); }
await A.click('#sheet [data-act="close"]'); await sleep(300);
all = await qs();
check(all.every(([, v]) => v === null), '✕ on the visit: they all wait on the list, not added back by themselves');
await A.evaluate(() => { localStorage.setItem('picos.visitsLater', '1'); localStorage.setItem('picos.visitsPast', '1'); }); // Later and Past open (they fold by default)
await nav('visits'); await sleep(400);
await A.screenshot({ path: `${shots}/askdoc-visits.png`, fullPage: true });
check((await A.textContent('.vx-bar')).includes(`${all.length} questions to ask`), 'Doctor visits: "N questions to ask" bar on top');
check(!(await visible('.vx.hero [data-askpick]')) && await visible('.vx.hero .vx-open'), 'Next visit Card is read-only: no ＋ Add on it, only Open at the bottom');
check(await visible('.vx.k-vaccines:not(.hero)'), 'The vaccines visit is under Later');
await A.click('.vx.hero .vx-open'); await sleep(300); await A.click('#sheet [data-askpick="v1"]'); await sleep(300);
check((await A.locator('#sheet [data-pickq].vx-add').count()) === all.length, 'Pick card: every waiting question with ＋ Add');
const [q1, q2] = [all[0][2], all[1][2]];
await A.click(`#sheet [data-pickq="${q1}"]`); await sleep(400); await A.click(`#sheet [data-pickq="${q2}"]`); await sleep(400);
check(await visible(`#sheet [data-pickq="${q1}"].vx-added`) && await visible('#sheet .vx-done:has-text("Done · back to")'), '＋ Add → ✓ Added; Done says where it goes back to (round 3)');
await A.fill('#vq-new', 'Can we travel by plane?'); await A.click('#sheet [data-newq]'); await sleep(600);
check(await has('Can we travel by plane?', '6-month check-up'), 'A question written in the pick card goes on this visit');
await A.click('#sheet .vx-done'); await sleep(400);
check(await visible('#sheet .vx-sum'), 'Done goes back to the open visit'); await A.click('#sheet [data-act="close"]'); await sleep(300);
check((await A.locator('.vx.hero .vx-q').count()) === 3, 'The Next visit Card lists its 3 questions');
check(!(await visible(`.vx.hero [data-askoff]`)), 'The Next visit Card has no ✕ (removing happens inside the visit)');
await A.click('.vx.hero .vx-h'); await sleep(300);
await A.click(`#sheet [data-askoff="${q2}"]`); await sleep(500);
await A.click('#sheet [data-act="close"]'); await sleep(300);
check(await has(askTextOf(all, q2), null) && (await A.locator('.vx.hero .vx-q').count()) === 2, 'Visit card ✕ puts one back on the waiting list');
// For… on the question list moves one to the other visit
await A.click('[data-asklist]'); await sleep(300);
await A.click(`#sheet [data-askfor="${q2}"]`); await sleep(300);
check(await visible('#sheet [data-askto="v1"]') && await visible('#sheet [data-askto="v2"]') && await visible('#sheet [data-askto="none"]'), 'For… lists both appointments and "Not on a visit yet"');
await A.click('#sheet [data-askto="v2"]'); await sleep(500);
check((await qs()).find(q => q[2] === q2)?.[1] === 'Vaccines visit', 'For… puts the question on the other appointment');
await A.click('[data-act="close"]'); await sleep(300);
// Before the day, the visit card has ✕ and Pick, no "Asked"
await A.click('.vx.hero .vx-h'); await sleep(300);
check((await A.locator('#sheet [data-askoff]').count()) === 2 && !(await visible('#sheet [data-asked]')), 'Visit card before the day: picked questions with ✕, no "Asked" yet');
await A.click('[data-act="close"]'); await sleep(300);
// The visit day: ✓ Asked + answer; the other one back with "Keep for next time"
await A.evaluate(async () => { const db = await import('./js/db.js'); const t = Date.now() - 3600e3; await db.saveEntry('v1', { start: t, end: t }); });
await nav('visits'); await sleep(500);
check(await visible('.vx.hero .vx-cnt:has-text("Today")') && await visible('.vx.hero .vx-open'), 'Visit day: "Today" Badge and Open (with ✓ Visit done)');
await nav('home'); await sleep(400);
check(await visible('.vx-today .vx-toask'), 'Today: Coming up lists the questions to ask on the visit day');
await nav('visits'); await sleep(300);
await A.click('.vx.hero .vx-open'); await sleep(300);
await A.click(`#sheet [data-asked="${q1}"]`); await sleep(500);
await A.fill(`#sheet [data-answer="${q1}"]`, 'Wait until after the vaccines.'); await A.locator('#vi-note').click(); await sleep(500);
const done = await A.evaluate(async id => { const { S } = await import('./js/core.js'); return [...S.asks, ...S.illnesses, ...S.allergies, ...S.vaccines].find(e => e.id === id); }, q1);
check(done?.askDone && done.askVisit === 'v1' && done.askAnswer === 'Wait until after the vaccines.', '✓ Asked keeps it on this visit, with the doctor\'s answer');
const other = await A.getAttribute('#sheet [data-askkeep]', 'data-askkeep');
await A.click('#sheet [data-askkeep]'); await sleep(500);
check(await has(askTextOf(all, other) || 'Can we travel', null), '"Keep for next time" puts the other one back on the waiting list');
await A.click('#sheet [data-act="close"]'); await sleep(400);
// Past (next day): shows under Past visits with "✓ 1 asked"; the list's Asked fold has it with the answer; ↩ undoes
await A.evaluate(async () => { const db = await import('./js/db.js'); const t = Date.now() - 864e5 * 1.2; await db.saveEntry('v1', { start: t, end: t }); });
await nav('visits'); await sleep(500);
check(await visible('[data-vopen="v1"]:has-text("1 asked")'), 'Past visit Card: "✓ 1 asked"');
await A.click('[data-vopen="v1"]'); await sleep(300);
check(await visible('.vx.open .vx-ans:has-text("Wait until after the vaccines.")'), 'Opened: the question with the doctor\'s answer');
await A.click('[data-asklist]'); await sleep(300); await A.click('#sheet [data-donefold="all"]'); await sleep(300);
check(await visible(`#sheet [data-askundo="${q1}"]`), 'Question list: Asked fold has it');
await A.click(`#sheet [data-askundo="${q1}"]`); await sleep(500);
check(await has(askTextOf(all, q1), null), '↩ puts it back on the list to ask');
await A.click('#toast [data-toast="0"]'); await sleep(500);
check(!(await A.evaluate(async id => { const V = await import('./js/features/visits.js'); return V.asks().some(e => e.id === id); }, q1)), 'Undo: asked again');
await A.click('[data-act="close"]'); await sleep(300);
// Coming up card counts the questions of the next visit and the vaccine due (the vaccines visit moved to 5 days away)
await A.evaluate(async () => { const db = await import('./js/db.js'); const t = Date.now() + 5 * 864e5; await db.saveEntry('v2', { start: t, end: t }); }); await sleep(400);
await nav('health'); await sleep(400);
const soon = await A.textContent('.remind:not(.watch)');
check(/1 question/.test(soon) && /Vaccines visit/.test(soon), `Coming up shows the next visit's questions (${soon.replace(/\s+/g, ' ').trim()})`);
// Pediatrician report lists them by their words
const rep = await A.evaluate(async () => (await import('./js/features/pedreport.js')).reportText());
check(rep.includes('Rash, vomiting after Carrot') && rep.includes('for Vaccines visit'), 'Pediatrician report: the questions, with the visit they are picked for');
// 8. Illness while active: Today card with 🌡️ / 💊, next dose time, temperature check due (amber); "Quick checks"
await A.evaluate(async () => { const db = await import('./js/db.js'); const now = Date.now(), H = 3600e3, d = new Date(now - 864e5).toLocaleDateString('en-CA');
  await db.saveItem('illnesses', 'ilA', { name: 'Cough', symptoms: ['cough'], startDay: d, endDay: '', tempEveryH: 4, note: 'Cough', createdAt: now, deleted: false });
  await db.saveEntry('ta', { id: 'ta', type: 'illness', kind: 'temp', tempC: 37.4, site: 'ear', start: now - 5 * H, end: now - 5 * H, illnessId: 'ilA', by: 'Sergio', note: '', deleted: false });
  await db.saveEntry('ma', { id: 'ma', type: 'illness', kind: 'med', medName: 'Ibuprofen', dose: '2 ml', everyH: 6, start: now - 2 * H, end: now - 2 * H, illnessId: 'ilA', by: 'Sergio', note: '', deleted: false }); });
await nav('home'); await sleep(600);
const card = (await A.textContent('.illcard')).replace(/\s+/g, ' ');
check(!/Ibuprofen/.test(card) && /Temperature check due/.test(card), `Today card: check due, a medicine outside the Treatment has no timer (${card.trim().slice(0, 120)})`);
check(await visible('.illcard.due') && await visible('.illcard [data-act="addtemp"]') && await visible('.illcard [data-act="illgive"]'), 'Amber when due, with 🌡️ Temp and 💊 Medicine on Today');
await A.click('.illcard [data-act="illgive"]'); await sleep(300); await A.click('[data-act="ilgiveother"]'); await sleep(300); await A.fill('#ir-med', 'Ibuprofen'); await A.click('[data-act="saveillrec"]'); await sleep(500);
const ev = await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.entries.filter(e => e.medName === 'Ibuprofen').sort((a, b) => b.start - a.start)[0]?.everyH; });
check(ev === 6, 'A new dose remembers "Give every 6 h" for that medicine');
await nav('illness'); await sleep(400);
check(await visible('.vx-sec:has-text("Quick checks")') || !(await visible('.section-label:has-text("Not part of an illness")')), '"Not part of an illness" is now "Quick checks"');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
