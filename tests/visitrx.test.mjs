// Past visits locked + the doctor's instructions on prescribed medicines (Dec 16), on two simulated phones (local emulator):
// a past visit opens read only, ✏️ Edit visit unlocks it, Save keeps / Cancel and Discard put everything back; a prescribed
// medicine's card (dose, Every [n] hours or Times of day + Other, how long, food); the Medicine cabinet shows the newest
// instructions and every visit that gave them; an illness Treatment fills in from them.
import { chromium, devices } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 1, colorScheme: 'light' };
const browser = await chromium.launch();
const A = await (await browser.newContext(phone)).newPage(), B = await (await browser.newContext(phone)).newPage();
for (const [n, p] of [['A', A], ['B', B]]) p.on('pageerror', e => { console.log(n, 'pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const visit = p => p.evaluate(async () => { const c = await import('./js/core.js'); return JSON.parse(JSON.stringify((c.S.visits || []).find(v => v.id === 'v-past') || null)); });
const open = p => p.evaluate(async () => { const c = await import('./js/core.js'); c.openSheet('visit', { id: 'v-past', edit: false }); });

await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-family"]');
const link = (await A.textContent('#invite')).trim();
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]'); await B.locator('.now').waitFor();

await A.evaluate(async () => {
  const db = await import('./js/db.js'), day = 864e5, t = Date.now() - 5 * day;
  db.saveItem('medicines', 'm-para', { name: 'Paracetamol syrup', contains: 'Paracetamol', strength: '120 mg/5 ml', form: 'syrup', usedFor: 'fever', expiry: '2028-10', note: '', deleted: false });
  db.saveEntry('v-old', { type: 'visit', start: t - 20 * day, end: t - 20 * day, time: '', kind: 'sick', title: 'Sick visit', doctor: '', location: '', confirmed: true, note: '', by: 'Sergio', deleted: false,
    rx: [{ name: 'Paracetamol syrup', medId: 'm-para', how: { dose: '2 ml', everyH: 8, days: 3 } }] });
  db.saveEntry('v-past', { type: 'visit', start: t, end: t, time: '10:00', kind: 'checkup', title: 'Specialist', doctor: 'Dr. Test', location: 'Clinic', confirmed: true, note: 'Went well.', by: 'Sergio', deleted: false,
    rx: [{ name: 'Paracetamol syrup', medId: 'm-para' }, { name: 'Ear drops', medId: '', buyId: '' }] });
}); await sleep(1200);

// Locked
await open(A); await A.locator('#sheet .vx-sum').waitFor();
check(!(await visible(A, '#sheet [data-vedit]')) && !(await visible(A, '#vi-note')) && !(await visible(A, '#sheet .vx-link')) && !(await visible(A, '#sheet [data-rxhow]')),
  'Past visit opens locked: no details tap, no note box, no ＋ links, medicines not tappable');
check(await visible(A, '#sheet [data-vunlock]') && (await text(A, '#sheet .vx-note')).includes('Went well'), 'Locked: notes as text and ✏️ Edit visit at the bottom');
check(await visible(A, '#sheet [data-rxgive]'), 'Locked: 💊 Give it still there');

// Unlock → instructions for medicine 1 → Done → Save
await A.click('[data-vunlock]');
check(await visible(A, '.vx-editing') && await visible(A, '#vi-note') && await visible(A, '[data-vsave]') && await visible(A, '[data-vrevert]'), 'Edit visit: editing banner, note box, Save and Cancel');
check((await text(A, '#sheet .vx-rx')).includes("Add the doctor's instructions"), 'Medicine without instructions offers ＋ Add the doctor\'s instructions');
await A.click('#sheet .vx-rx .rx-open >> nth=0'); await A.locator('#rh-dose').waitFor();
check(await visible(A, '#rh-every') && await visible(A, '[data-rhother]'), 'Instructions card: Every [hours] box and an Other link');
await A.fill('#rh-dose', '2.5 ml'); await A.fill('#rh-every', '6'); await A.click('[data-rhother]'); await A.fill('#rh-other', 'before going to bed');
await A.fill('#rh-max', '4'); await A.click('[data-rhdur="n"]'); await A.click('[data-act="rxhowdone"]');
await until(async () => (await text(A, '#sheet .vx-rx')).includes('2.5 ml'));
const line1 = await text(A, '#sheet .vx-rx .rx-how');
check(line1 === '🩺 2.5 ml · every 6 h · before going to bed · only when needed · max 4 a day', `Back on the visit: "${line1}"`);
await A.fill('#vi-note', 'Went well. Come back in a month.');
await A.click('[data-vsave]'); await sleep(600);
check(await visible(A, '#sheet [data-vunlock]') && !(await visible(A, '#vi-note')), 'Save locks it again');
let v = await visit(A);
check(v.rx[0].how?.everyH === 6 && v.rx[0].how?.other === 'before going to bed' && v.rx[0].how?.whenNeeded === true && v.note.includes('month'), 'Saved: instructions on rx[0].how and the note');
check(await until(async () => (await visit(B))?.rx?.[0]?.how?.dose === '2.5 ml'), 'Other phone has it');

// Times of day → Cancel puts it back
await A.click('[data-vunlock]');
await A.click('#sheet .vx-rx .rx-open >> nth=1'); await A.locator('#rh-dose').waitFor();
await A.click('[data-rhmode="times"]'); await A.click('[data-rhdd]');
await A.check('[data-rhtime="morning"]'); await A.check('[data-rhtime="night"]');
check((await text(A, '.rh-dd')).startsWith('Morning, Night'), 'Times of day drop-down shows "Morning, Night"');
await A.fill('#rh-dose', '2 drops each ear'); await A.click('[data-rhdur="7"]'); await A.click('[data-act="rxhowdone"]');
await until(async () => (await text(A, '#sheet .vx-rx >> nth=1')).includes('Morning'));
check((await text(A, '#sheet .vx-rx >> nth=1')).includes('2 drops each ear · Morning, Night · 7 days'), 'Ear drops: Morning, Night · 7 days');
await A.fill('#vi-note', 'Changed my mind'); await A.locator('#vi-note').blur(); await sleep(300);
await A.click('[data-vrevert]'); await sleep(900);
v = await visit(A);
check(!v.rx[1].how && v.note === 'Went well. Come back in a month.' && v.rx[0].how?.dose === '2.5 ml', 'Cancel put back the ear drops and the note, kept the earlier Save');

// Close with changes → Discard
await A.click('[data-vunlock]');
await A.fill('#vi-note', 'Temporary'); await A.locator('#vi-note').blur(); await sleep(300);
await A.click('#sheet [data-act="vclose"]');
check(await visible(A, '[data-vcf="yes"]') && await visible(A, '[data-vcf="no"]'), 'Closing with changes asks Save / Discard');
await A.click('[data-vcf="no"]'); await sleep(900);
check((await visit(A)).note === 'Went well. Come back in a month.' && !(await A.isVisible('#sheet:not([hidden])')), 'Discard puts it back and closes');

// Remove from this visit (while editing), then Undo by Cancel
await open(A); await A.click('[data-vunlock]');
await A.click('#sheet .vx-rx .rx-open >> nth=1'); await A.click('[data-act="rxhowdel"]'); await sleep(500);
check((await A.locator('#sheet .vx-rx').count()) === 1, 'Remove from this visit takes it off');
await A.click('[data-vrevert]'); await sleep(900);
check((await visit(A)).rx.length === 2, 'Cancel brings it back');
await A.goBack(); await sleep(300);

// Upcoming visit: not locked
await A.evaluate(async () => { const db = await import('./js/db.js'), t = Date.now() + 3 * 864e5;
  db.saveEntry('v-next', { type: 'visit', start: t, end: t, time: '', kind: 'checkup', title: 'Next check', confirmed: false, note: '', by: 'Sergio', deleted: false }); }); await sleep(600);
await A.evaluate(async () => { const c = await import('./js/core.js'); c.openSheet('visit', { id: 'v-next', edit: false }); }); await A.locator('#sheet .vx-sum').waitFor();
check(await visible(A, '#sheet [data-vedit]') && await visible(A, '#vi-note') && !(await visible(A, '[data-vunlock]')), 'An upcoming visit stays editable as you go');
await A.goBack(); await sleep(300);

// Medicine cabinet
await A.goto(URL0); await A.locator('.now').waitFor(); await sleep(800);
await A.click('[data-tab="health"]'); await A.click('[data-nav="cabinet"]'); await until(() => visible(A, '.med-row'));
const dr = await text(A, '[data-med="m-para"] .med-dr');
check(dr.startsWith('🩺 2.5 ml · every 6 h') && dr.includes('Specialist'), `Cabinet row: "${dr}"`);
await A.click('[data-med="m-para"]'); await A.locator('.dr-box').waitFor();
check((await A.locator('.dr-box .dr-row').count()) === 2 && (await text(A, '.dr-box .dr-row >> nth=1')).includes('2 ml · every 8 h · 3 days'), 'Medicine card: both visits, newest first');
await A.click('.dr-box .dr-row >> nth=1'); await sleep(400);
check((await text(A, '#sheet .sheet-title h2')).includes('Sick visit'), 'Tapping a line opens that visit');
await A.goBack(); await sleep(300);

// Illness Treatment fills in from it
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveItem('illnesses', 'ill-1', { name: 'Fever', symptoms: ['fever'], startDay: new Date().toISOString().slice(0, 10), endDay: '', note: '', plan: [], deleted: false }); }); await sleep(800);
await A.evaluate(async () => { const c = await import('./js/core.js'); c.openSheet('ill', { draft: { ...c.S.illnesses.find(i => i.id === 'ill-1'), symptoms: ['fever'], plan: [], note: '', endDay: '' }, confirmDelete: false }); }); await sleep(400);
await A.click('[data-act="ilplanadd"]'); await sleep(300);
await A.click('[data-ilpick="m-para"]').catch(() => {}); await sleep(300);
const dose = await A.inputValue('#tp-dose').catch(() => '');
check(dose === '2.5 ml' && (await visible(A, '.from-tag')), `Treatment filled in from the visit (dose "${dose}", 🩺 Filled in from…)`);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close(); process.exit(fails ? 1 : 0);
