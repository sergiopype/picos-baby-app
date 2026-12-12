// 🩺 Ask the doctor (Dec 10): every tick is kept, with or without a note, on ended records too, and each question sits
// on one appointment (the next one by itself, or the one picked with the "For: … ▾" chip). Opening a visit shows its
// questions (✕ takes one off, "+ Add waiting questions"); ticking one as discussed keeps it on that visit. Illness:
// the new card (Symptoms with Other, Started/Ended, "What is it?") and temperatures/medicines joined by date.
// Solids: picking a reaction ticks 🩺 by itself, one question per meal. Vaccines get the tick too.
import { chromium } from 'playwright';
import fs from 'node:fs';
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
const nav = v => A.evaluate(async v => { const c = await import('./js/core.js'); c.closeSheet?.(); c.S.view = v; c.render(); }, v);

await A.goto(URL0);
await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', ymd(-200)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.evaluate(async () => { const F = await import('./js/features.js'); F.setOn('solid', true); });

// 1. Diaper: tick without a note is kept, and reads like the record
await A.click('.bar [data-act="diaper"]'); await sleep(300); await A.click('#sheet [data-act="shownote"]'); await A.check('#askdoc');
await A.click('#sheet [data-diaper="dirty"]'); await sleep(600);
check(await until(() => has('Dirty')), 'Diaper, no note: the tick is kept and reads like the record');

// 2. Generic edit card (Tummy time record): tick without a note
const tid = await A.evaluate(async () => { const db = await import('./js/db.js'); const id = db.newId(); const t = Date.now() - 3600e3;
  await db.saveEntry(id, { id, type: 'tummy', start: t, end: t + 5 * 60e3, by: 'Sergio', note: '', deleted: false }); return id; });
await sleep(400);
await A.evaluate(async id => { const { openEdit } = await import('./js/core.js'); openEdit(id); }, tid); await sleep(300);
await A.check('#askdoc'); await A.click('#sheet [data-act="saveedit"]'); await sleep(500);
check(await until(() => has('Tummy')), 'Edit card, no note: kept');

// 3. Illness: the new card, ended, empty box, ticked
await nav('illness'); await sleep(300); await A.click('[data-act="addill"]'); await sleep(300);
check(!(await visible('#il-name')) && await visible('#il-note'), 'Illness card: no name field, a "What is it?" box');
const order = await A.evaluate(() => [...document.querySelectorAll('#sheet .flabel, #sheet .field > span')].map(x => x.textContent.trim()).join('|'));
check(/^Symptoms\|Started\|Ended\|Check temperature every\|What is it\?/.test(order), `Order: ${order}`);
await A.click('[data-ilsym="fever"]'); await A.click('[data-ilsym="feeding"]'); await A.click('[data-ilsym="other"]'); await A.fill('#il-other', 'teething'); await A.click('[data-act="iladdsym"]'); await sleep(200);
check(await visible('[data-ilsym="Teething"].on'), '+ Other adds its own chip ("Teething"), picked');
await A.fill('#il-start', ymd(-6)); await A.fill('#il-end', ymd(-5)); await A.check('#askdoc'); await A.click('[data-act="saveill"]'); await sleep(600);
check(await until(() => has('Fever, Not feeding well, Teething')), 'Ended illness, empty box, ticked: on the list (title from the symptoms)');
// temperatures logged outside the illness, on its days, join it by date
await A.evaluate(async d => { const db = await import('./js/db.js'); const t = new Date(`${d}T21:00`).getTime();
  await db.saveEntry('tt1', { id: 'tt1', type: 'illness', kind: 'temp', tempC: 38.4, site: 'ear', start: t, end: t, illnessId: '', by: 'Sergio', note: '', deleted: false });
  await db.saveEntry('tt2', { id: 'tt2', type: 'illness', kind: 'temp', tempC: 37.6, site: 'ear', start: t - 3 * 864e5, end: t - 3 * 864e5, illnessId: '', by: 'Sergio', note: '', deleted: false }); }, ymd(-6));
await nav('illness'); await sleep(500);
const past = await A.textContent('.rec-row[data-illedit]');
check(/highest 38.4/.test(past), 'Past illness: its temperature joined by date');
check(await visible('.ill-rec:has-text("37.6")'), 'A temperature outside its days stays under "Not part of an illness"');
await A.click('.rec-row[data-illedit]'); await sleep(300);
check(await visible('#sheet .ill-rec:has-text("38.4")') && await visible('#sheet [data-act="illaddmed"]'), 'Opening a past illness: its temperatures and + Medicine');
await A.fill('#il-note', 'Fever and lack of appetite\nworse at night'); await A.click('[data-act="illaddmed"]'); await sleep(300);
await A.fill('#ir-med', 'Paracetamol'); await A.fill('#ir-dose', '2.5 ml'); await A.click('[data-act="saveillrec"]'); await sleep(500);
const ill = await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.illnesses[0]; });
check(ill.name === 'Fever and lack of appetite' && ill.askDoc, `Saved first, title from the first line (${ill.name})`);
check(await A.evaluate(async () => { const I = await import('./js/features/illness.js'); const { S } = await import('./js/core.js'); return I.recordsOf(S.illnesses[0].id).some(e => e.medName === 'Paracetamol'); }), 'Medicine added from inside the past illness belongs to it');
// an old illness (name + note): both land in the box
await A.evaluate(async () => { const db = await import('./js/db.js'); await db.saveItem('illnesses', 'old1', { name: 'Cold', note: 'from day care', symptoms: ['cough'], startDay: '2026-11-01', endDay: '2026-11-03', deleted: false, createdAt: 1 }); });
await nav('illness'); await sleep(400); await A.click('[data-illedit="old1"]'); await sleep(300);
check((await A.inputValue('#il-note')) === 'Cold\nfrom day care', 'Older illness: its name on the first line, its note below');
await A.click('[data-act="close"]');

// 4. Allergy without a note
await A.evaluate(async () => { const { openSheet } = await import('./js/core.js'); const db = await import('./js/db.js');
  openSheet('allergy', { draft: { id: db.newItemId('allergies'), isNew: true, name: '', kind: 'food', reaction: '', serious: false, since: '', note: '' }, confirmDelete: false }); }); await sleep(300);
await A.fill('#al-name', 'Egg'); await A.check('#askdoc'); await A.click('[data-act="saveallergy"]'); await sleep(500);
check(await until(() => has('Allergy: Egg')), 'Allergy, no note: kept');

// 5. Solids: a reaction ticks 🩺 by itself; one meal = one question
await A.click('[data-act="close"]').catch(() => {}); await A.evaluate(() => localStorage.setItem('picos.bigBtns', JSON.stringify(['feed', 'diaper', 'sleep', 'solid']))); // Solids swapped in for Pump (Arrange Today)
await nav('home'); await sleep(300);
await A.click('.bar [data-act="solid"]'); await sleep(300); await A.fill('#so-food', 'Carrot'); await A.click('[data-act="soadd"]');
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
await A.check('#askdoc'); await A.click('[data-act="savegive"]'); await sleep(500);
check(await until(() => has('Hep B')), 'Vaccine given, no note: kept');

// 7. Appointments: the next one gets them all; For: chip moves one; visit card lists, ✕, + Add waiting
await A.evaluate(async () => { const db = await import('./js/db.js'); const now = Date.now(), D = 864e5;
  await db.saveEntry('v1', { id: 'v1', type: 'visit', kind: 'checkup', title: '6-month check-up', start: now + 3 * D, time: '10:00', by: 'Sergio', note: '', deleted: false });
  await db.saveEntry('v2', { id: 'v2', type: 'visit', kind: 'vaccines', title: 'Vaccines visit', start: now + 20 * D, time: '09:00', vacIds: ['vx1'], by: 'Sergio', note: '', deleted: false }); });
await sleep(500);
let all = await qs();
check(all.length >= 6 && all.every(([, v]) => v === '6-month check-up'), `Every question goes on the next appointment (${all.length})`);
await nav('visits'); await sleep(400);
await A.screenshot({ path: `${shots}/askdoc-visits.png`, fullPage: true });
check(await visible('.askbox:has-text("Questions for this visit")'), 'Doctor visits: "Questions for this visit" under the appointment');
await A.click('[data-askfor]'); await sleep(300);
check(await visible('#sheet [data-askto="v1"]') && await visible('#sheet [data-askto="v2"]') && await visible('#sheet [data-askto="none"]'), 'For: chip lists both appointments and "Not on a visit yet"');
const moved = (await qs())[0][2];
await A.click('#sheet [data-askto="v2"]'); await sleep(500);
check((await qs()).find(q => q[2] === moved)?.[1] === 'Vaccines visit', 'For: chip moves the question to the other appointment');
await A.click('.vrow[data-visit="v1"]'); await sleep(300);
const inCard = await A.locator('#sheet .askq-row').count();
check(inCard === all.length - 1, `Opening the appointment shows its ${inCard} questions`);
await A.click('#sheet [data-askoff]'); await sleep(500);
check(await visible('#sheet [data-askadd]:has-text("(1)")'), '✕ takes one off; "+ Add waiting questions (1)" appears');
await A.click('#sheet [data-askadd]'); await sleep(500);
check((await A.locator('#sheet .askq-row').count()) === inCard, '+ Add waiting questions puts it back');
// tick one as discussed: it leaves the list and stays on this visit
const first = await A.getAttribute('#sheet .askq-row input[data-askdone]', 'data-askdone');
await A.check(`#sheet input[data-askdone="${first}"]`); await sleep(500);
const done = await A.evaluate(async id => { const { S } = await import('./js/core.js'); return [...S.asks, ...S.illnesses, ...S.allergies].find(e => e.id === id); }, first);
check(done?.askDone && done.askVisit === 'v1', 'Discussed: kept on this visit (askVisit)');
check(await visible('#sheet [data-donefold="v1"]:has-text("1")') && !(await visible(`#sheet input[data-askundo="${first}"]`)), 'Edit visit: "✓ Discussed · 1" fold, closed');
await A.click('#sheet [data-donefold="v1"]'); await sleep(200);
check(await visible(`#sheet input[data-askundo="${first}"]:checked`), 'Opening the fold shows the discussed question, ticked');
await A.click('[data-act="close"]'); await nav('visits'); await sleep(400);
check(await visible('.screen [data-donefold="v1"]') && await visible(`.screen input[data-askundo="${first}"]`), 'Visits page: the discussed question stays under its visit (fold open)');
await A.uncheck(`.screen input[data-askundo="${first}"]`); await sleep(500);
check(await A.evaluate(async id => { const V = await import('./js/features/visits.js'); return V.asks().some(e => e.id === id); }, first), 'Unticking puts it back on the list to ask');
await A.click('#toast [data-toast="0"]'); await sleep(500);
check(!(await A.evaluate(async id => { const V = await import('./js/features/visits.js'); return V.asks().some(e => e.id === id); }, first)), 'Undo: discussed again');
// Coming up card counts the questions and the vaccine due
await nav('health'); await sleep(400);
const soon = await A.textContent('.remind');
check(/\d+ questions?/.test(soon), `Coming up shows the questions (${soon.replace(/\s+/g, ' ').trim()})`);
// Pediatrician report lists them by their words
const rep = await A.evaluate(async () => (await import('./js/features/pedreport.js')).reportText());
check(rep.includes('Rash, vomiting after Carrot') && rep.includes('for 6-month check-up'), 'Pediatrician report: the questions with their appointment');

// 8. Illness while active: Today card with 🌡️ / 💊, next dose time, temperature check due (amber); "Quick checks"
await A.evaluate(async () => { const db = await import('./js/db.js'); const now = Date.now(), H = 3600e3, d = new Date(now - 864e5).toLocaleDateString('en-CA');
  await db.saveItem('illnesses', 'ilA', { name: 'Cough', symptoms: ['cough'], startDay: d, endDay: '', tempEveryH: 4, note: 'Cough', createdAt: now, deleted: false });
  await db.saveEntry('ta', { id: 'ta', type: 'illness', kind: 'temp', tempC: 37.4, site: 'ear', start: now - 5 * H, end: now - 5 * H, illnessId: 'ilA', by: 'Sergio', note: '', deleted: false });
  await db.saveEntry('ma', { id: 'ma', type: 'illness', kind: 'med', medName: 'Ibuprofen', dose: '2 ml', everyH: 6, start: now - 2 * H, end: now - 2 * H, illnessId: 'ilA', by: 'Sergio', note: '', deleted: false }); });
await nav('home'); await sleep(600);
const card = (await A.textContent('.illcard')).replace(/\s+/g, ' ');
check(/Ibuprofen OK again at/.test(card) && /Temperature check due/.test(card), `Today card: next dose and check due (${card.trim().slice(0, 120)})`);
check(await visible('.illcard.due') && await visible('.illcard [data-act="addtemp"]') && await visible('.illcard [data-act="addmedgiven"]'), 'Amber when due, with 🌡️ Temp and 💊 Medicine on Today');
await A.click('.illcard [data-act="addmedgiven"]'); await sleep(300); await A.fill('#ir-med', 'Ibuprofen'); await A.click('[data-act="saveillrec"]'); await sleep(500);
const ev = await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.entries.filter(e => e.medName === 'Ibuprofen').sort((a, b) => b.start - a.start)[0]?.everyH; });
check(ev === 6, 'A new dose remembers "Give every 6 h" for that medicine');
await nav('illness'); await sleep(400);
check(await visible('.section-label:has-text("Quick checks")') || !(await visible('.section-label:has-text("Not part of an illness")')), '"Not part of an illness" is now "Quick checks"');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
