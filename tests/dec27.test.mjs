// Dec 27 (persona run with two phones): a second supplement dose asks first, both parents tapping Sleep at once leaves
// one timer, the pediatrician report counts from the last visit that is over, the red fever line stays until ✓ Called,
// and a medicine given too early asks first. Two phones, local emulator, made-up names. SHOTS=dir saves pictures.
import { chromium } from 'playwright';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 9000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };
const browser = await chromium.launch(), URL0 = `http://localhost:${process.env.PORT || 5173}/?emu=1`;
const phone = async () => { const c = await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light', deviceScaleFactor: process.env.SHOTS ? 2 : 1 }); await c.addInitScript(() => localStorage.setItem('picos.look', 'light'));
  const p = await c.newPage(); p.setDefaultTimeout(9000); p.on('pageerror', e => { console.log('pageerror', e.message); fails++; }); return p; };
const A = await phone();
const text = async (sel, p = A) => ((await p.locator(sel).first().textContent({ timeout: 2000 }).catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const shot = async (n, p = A) => { if (process.env.SHOTS) { await sleep(300); await p.screenshot({ path: `${process.env.SHOTS}/${n}.png` }); } };
const ents = (type, p = A) => p.evaluate(async t => (await import('./js/core.js')).S.entries.filter(e => e.type === t && !e.deleted), type);
const save = (id, f) => A.evaluate(async ([id, f]) => { const db = await import('./js/db.js'); db.saveEntry(id, { id, by: 'Ana Rita', deleted: false, note: '', ...f }); }, [id, f]);
const go = (v, p = A) => p.evaluate(async v => { const c = await import('./js/core.js'); c.closeSheet(); c.S.view = v; c.render(); }, v);
const act = (name, p = A) => p.evaluate(async n => (await import('./js/features.js')).actionFn(n)(), name);
const H = 3600e3, now = Date.now();
await A.goto(URL0); await A.fill('#su-name', 'Mia'); await A.fill('#su-birth', new Date(now - 50 * 24 * H).toISOString().slice(0, 10)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
const fid = await A.evaluate(async () => (await import('./js/core.js')).S.fid), B = await phone();
await B.goto(`${URL0}#join=${fid}`); await B.click('[data-setup="Ana Rita"]'); await B.locator('.now').waitFor(); await sleep(800);
await A.evaluate(async () => { const db = await import('./js/db.js'), f = await import('./js/features.js'); void f;
  db.saveSupplement('vitd', { name: 'Vitamin D', dose: '1 drop', perDay: 1, times: [], paused: false, deleted: false, createdAt: Date.now() });
  db.saveSupplement('prob', { name: 'Probiotic drops', dose: '5 drops', perDay: 2, times: [], paused: false, deleted: false, createdAt: Date.now() }); });
const sups = p => p.evaluate(async () => (await import('./js/core.js')).S.supplements.length);
check(await until(async () => (await sups(A)) === 2 && (await sups(B)) === 2), 'Two supplements on both phones');

// ── 1. A second dose of a supplement ──
for (const p of [A, B]) { await act('supgive', p); await sleep(200); await p.click('[data-givepick="vitd"]'); await p.click('[data-givepick="prob"]'); }
await B.click('[data-act="supconfirm"]');
check(await until(async () => (await ents('supplement')).length === 2), "Ana Rita's doses reach the other phone");
check(await until(async () => /Confirm 1 given/.test(await text('[data-act="supconfirm"]'))), 'The open card drops the one that is done for today');
await A.click('[data-act="supconfirm"]'); await sleep(200);
check(/Probiotic drops was given (just now|\d+ ?(s|sec|min)[^.]*) by AR/.test(await text('.confirm')), `The second probiotic asks first (${await text('.confirm')})`);
await shot('supplement'); await A.click('[data-cf="no"]'); await sleep(200);
check((await ents('supplement')).length === 2, 'No, go back: nothing saved');
await A.click('[data-act="supconfirm"]'); await A.click('[data-cf="yes"]');
check(await until(async () => (await ents('supplement')).length === 3), 'Yes, a second dose: saved');

// ── 2. Both tap Sleep at once ──
await go('home'); await go('home', B); await sleep(6000);
await Promise.all([A, B].map(p => p.click('.bar [data-act="sleep"]')));
// Each phone sees only its own timer until they sync, so wait for the same one on both.
check(await until(async () => { const [a, b] = [await ents('sleep'), await ents('sleep', B)]; return a.length === 1 && b.length === 1 && a[0].id === b[0].id; }), 'Both tap Sleep: one timer on both phones');
await sleep(800); const [sa, sb] = [(await ents('sleep'))[0], (await ents('sleep', B))[0]];
check(sa?.id && sa.id === sb?.id && sa.end == null, 'It is the same one, still running');
await save(sa.id, { end: Date.now() }); await sleep(300);

// ── 3. Report: a visit later today isn't the last one ──
const P = await A.evaluate(async () => { const m = await import('./js/features/pedreport.js'), day = n => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(12, 0, 0, 0); return d.getTime(); };
  const db = await import('./js/db.js'); db.saveEntry('vPast', { id: 'vPast', type: 'visit', title: 'First check', kind: 'checkup', start: day(-20), end: day(-20), by: 'Sergio', deleted: false, note: '' });
  const later = Math.min(Date.now() + 2 * 3600e3, new Date().setHours(23, 59, 0, 0)); db.saveEntry('vToday', { id: 'vToday', type: 'visit', title: 'Weight check', kind: 'checkup', start: later, end: later, by: 'Sergio', deleted: false, note: '' });
  await new Promise(r => setTimeout(r, 900)); return { from: m.periodOf('visit').from, past: day(-20) }; });
check(P.from === P.past, 'Since last visit: from the visit 20 days ago, not from the one today');
await go('pedreport'); await sleep(1200);
check(/Last: First check/.test(await text('.screen')), 'The report says the last visit was First check'); await shot('report');

// ── 4. The red fever line ──
await A.evaluate(async () => { const db = await import('./js/db.js'), d = new Date(Date.now() - 864e5), z = n => String(n).padStart(2, '0');
  db.saveItem('illnesses', 'ill1', { id: 'ill1', name: 'Cold', symptoms: [], startDay: `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`, endDay: '', deleted: false, createdAt: Date.now(), plan: [{ medId: '', name: 'Paracetamol', dose: '2.5 ml', everyH: 6 }] }); });
await save('t1', { type: 'illness', kind: 'temp', tempC: 38.6, start: now - 3 * H, end: now - 3 * H, illnessId: 'ill1', illnessName: 'Cold' });
await save('t2', { type: 'illness', kind: 'temp', tempC: 37.4, start: now - 60e3, end: now - 60e3, illnessId: 'ill1', illnessName: 'Cold' });
await go('home'); await go('home', B);
check(await until(async () => /38\.6.*call your pediatrician now/.test(await text('.due-call'))), 'A lower reading does not take the red line away'); await A.evaluate(() => scrollTo(0, 0)); await sleep(5500); await shot('fever');
await A.click('.due-call [data-ilcalled]');
check(await until(async () => !(await A.locator('.due-call').count()) && !(await B.locator('.due-call').count())), '✓ Called clears it on both phones');
await A.click('#toast button:has-text("Undo")');
check(await until(async () => (await B.locator('.due-call').count()) === 1), 'Undo brings it back');

// ── 5. A medicine too early ──
await go('home', B); await act('illgive', B); await sleep(300);
await save('m1', { type: 'illness', kind: 'med', medName: 'Paracetamol', dose: '2.5 ml', everyH: 6, start: now - 60e3, end: now - 60e3, illnessId: 'ill1', illnessName: 'Cold' });
await until(async () => (await ents('illness', B)).some(e => e.id === 'm1'));
await B.click('[data-act="ilgiveconfirm"]'); await sleep(300);
check(/Too early for Paracetamol/.test(await text('.confirm', B)) && /by AR/.test(await text('.confirm', B)), 'A dose given on the other phone meanwhile: this one asks first'); await shot('medicine', B);
check((await text('[data-cf="yes"]', B)).trim() === 'Give anyway', 'The button says Give anyway'); check(/last \d/.test(await text('#sheet .givepick', B)) && !/can be given now/.test(await text('#sheet .givepick', B)), 'The card behind it is up to date too');
await B.click('[data-cf="no"]'); await sleep(200);
const meds = async () => (await ents('illness')).filter(e => e.kind === 'med').length;
check(await meds() === 1, 'Go back: nothing saved');
await B.click('[data-act="ilgiveconfirm"]'); await B.click('[data-cf="yes"]');
check(await until(async () => await meds() === 2), 'Give anyway: saved');
await browser.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
