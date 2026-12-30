// Dec 8 batch 3 on one simulated phone (local emulator): Last 24 h filter, Supplements ⚙️ (Give card on
// Today on/off), soft pulse on running timers, vaccines ticked inside a doctor visit, and notes with
// "🩺 Ask the doctor" (📝 on rows, list on the Doctor visits page and in the Pediatrician report).
import { chromium, devices } from 'playwright';
const openNote = async p => { const b = p.locator('#sheet [data-opennote]'); if (await b.count() && await b.first().isVisible()) await b.first().click(); };
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, colorScheme: 'light' };
const browser = await chromium.launch();
// These checks read Health's rows in List view; Tiles (the default since Dec 13) is tested in layout.test.mjs.
{ const nc = browser.newContext.bind(browser); browser.newContext = async o => { const c = await nc(o); await c.addInitScript(() => localStorage.setItem('picos.healthView', 'list')); return c; }; }
const A = await (await browser.newContext(phone)).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = sel => A.locator(sel).count().then(n => n > 0);
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async () => { await A.goto(URL0); await A.locator('.now').waitFor(); };
const health = async () => { await A.click('[data-tab="health"]'); await sleep(250); };

await A.goto(URL0);
await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
const H = 36e5;

// ---------- 1. Last 24 hours filter ----------
await A.evaluate(async H => { const db = await import('./js/db.js'); const now = Date.now();
  await db.saveEntry('d1', { type: 'diaper', kind: 'wet', start: now - 1 * H, end: now - 1 * H, by: 'Sergio', note: '', deleted: false });
  await db.saveEntry('d2', { type: 'diaper', kind: 'dirty', start: now - 2 * H, end: now - 2 * H, by: 'Ana Rita', note: '', deleted: false });
  await db.saveEntry('s1', { type: 'sleep', start: now - 5 * H, end: now - 3 * H, by: 'Ana Rita', note: '', deleted: false }); }, H);
await sleep(800);
await A.click('.now.handoff .today'); await sleep(400);
const allRows = await A.locator('.last24-list .l24-r').count();
await A.click('[data-act="filters"]'); await sleep(200);
check(await visible('.filters [data-fwho]') && await visible('.filters [data-ftype]'), 'Last 24 h: Filter opens Type and Logged by chips');
await A.click('.filters [data-fwho="Ana Rita"]'); await sleep(300);
const arRows = await A.locator('.last24-list .l24-r').count();
check(arRows === 2 && arRows < allRows, `Logged by Ana Rita: 2 of ${allRows} rows`);
check(/2 of \d+ records/.test(await text('.last24-screen .sub')), `Sub-line says "X of Y" (${await text('.last24-screen .sub')})`);
check(await A.locator('.l24-tot > div').count() >= 4, 'Counts strip still there (whole 24 h)');
await A.click('[data-act="fclear"]'); await sleep(300);
check(await A.locator('.last24-list .l24-r').count() === allRows, 'Clear shows everything again');

// ---------- 2. Supplements ⚙️ ----------
await A.evaluate(async () => { const db = await import('./js/db.js'); await db.saveSupplement('vd', { name: 'Vitamin D', dose: '1 drop', timesPerDay: 1, deleted: false, createdAt: Date.now() }); });
await toHome(); await sleep(500);
check(await visible('.dc.supcard, .dc.supline'), 'Supplement Give card on Today by default');
await health();
check(await visible('.li[data-nav="supplements"]:has-text("Supplements")'), 'Health has a Supplements row');
await A.click('.li[data-nav="supplements"]'); await sleep(300);
check(!(await visible('#app [data-act="supgear"]')), 'No separate ⚙️ on Supplements (its settings are behind ⋮)');
await A.click('.topbar .dotsbtn'); await sleep(250);
check(await visible('[data-opt="supplement|view|list"].on'), '⋮ opens Supplement settings');
await A.goBack(); await sleep(200);
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = 'arrange'; c.render(); }); await sleep(200);
await A.click('[data-blkon="supplement"]'); await toHome();
check(await until(async () => !(await visible('.dc.supcard, .dc.supline'))), 'Turned off: no Give card on Today');
await health();
check(await visible('.li[data-nav="supplements"]'), 'Health row stays');
await A.evaluate(async () => (await import('./js/core.js')).store.set('todayHide', ''));

// ---------- 3. Soft pulse on running timers ----------
await toHome();
await A.click('.bar [data-act="sleep"]'); await sleep(400);
await A.click('#sheet [data-act="close"]').catch(() => {}); await sleep(300);
const anim = await A.evaluate(() => { const el = document.querySelector('.sleep-go.running, .act.running'); return el ? getComputedStyle(el).animationName : null; });
check(anim && anim.includes('run-pulse'), `Running timer pulses (${anim})`);

// ---------- 4. Vaccines inside a doctor visit ----------
await A.evaluate(async () => { const db = await import('./js/db.js');
  await db.saveVaccine('hb2', { name: 'Hepatitis B · dose 2', ageM: 1, deleted: false, createdAt: 1 });
  await db.saveVaccine('rv1', { name: 'Rotavirus · dose 1', ageM: 2, deleted: false, createdAt: 2 }); });
await sleep(800);
await toHome(); await health(); await A.click('[data-nav="visits"]'); await sleep(300);
// Upcoming vaccines visit, Rotavirus ticked: Vaccines page says it's planned at that visit.
await A.click('[data-act="addvisit"]'); await sleep(300);
const inTwoDays = new Date(Date.now() + 2 * 24 * H); const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
await A.evaluate(v => { const i = document.querySelector('#vi-date'); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, ymd(inTwoDays)); await sleep(200);
await A.click('#sheet [data-vkind="vaccines"]'); await sleep(200);
await A.fill('#vi-loc', 'Clinic A'); await A.click('#sheet [data-act="savevisit"]'); await sleep(600);
// Open it (locked card), ＋ Pick: the list from the Vaccines page; keep only Rotavirus.
await A.click('.vx.hero .vx-h'); await sleep(300);
await A.click('#sheet [data-vacpk]'); await sleep(300);
check(await A.locator('#sheet [data-vacpick2]').count() === 2, 'Vaccines ＋ Pick lists the vaccines still to give');
for (const id of ['hb2', 'rv1']) { const on = await visible(`#sheet [data-vacpick2="${id}"].vx-added`); if (on !== (id === 'rv1')) { await A.click(`#sheet [data-vacpick2="${id}"]`); await sleep(400); } }
check(await visible('#sheet [data-vacpick2="rv1"].vx-added') && await visible('#sheet [data-vacpick2="hb2"].vx-add'), '＋ Add / ✓ Added per vaccine');
await A.click('#sheet [data-act="pickdone"]'); await sleep(300);
check(await visible('#sheet [data-vacoff="rv1"]') && !(await visible('#sheet [data-vacoff="hb2"]')), 'Back on the visit card: Rotavirus with ✕');
await A.click('#sheet [data-act="close"]'); await sleep(300);
await toHome(); await health(); await A.click('[data-nav="vaccines"]'); await sleep(300);
check(await until(() => visible(':text("Planned at the visit on")')), 'Vaccines page: "Planned at the visit on …"');
// A vaccines visit an hour ago: ✓ Given saves the dose with the visit's date, no Save.
await toHome(); await health(); await A.click('[data-nav="visits"]'); await sleep(300);
await A.evaluate(async () => { const db = await import('./js/db.js'), t = Date.now() - 3600e3; await db.saveEntry('pastvac', { type: 'visit', kind: 'vaccines', title: 'Vaccines', location: 'Clinic A', vacIds: ['hb2'], vacSet: true, start: t, end: t, by: 'Sergio', note: '', deleted: false }); });
await sleep(600);
await A.click('.vx.hero .vx-h'); await sleep(300);
await A.click('#sheet [data-vacgiven="hb2"]'); await sleep(800);
check(await until(() => A.evaluate(async () => { const { S } = await import('./js/core.js'); const V = await import('./js/features/vaccines.js');
  return V.doses(S.entries).some(e => e.vacId === 'hb2' && e.visitId === 'pastvac'); })), 'Past visit: ✓ Given saves the dose, linked to the visit');
check(await until(() => visible('#sheet [data-vacgiven="hb2"].vx-asked')), 'The chip shows ✓ Given');
await A.click('#sheet [data-act="close"]'); await sleep(300);

// ---------- 5. Notes with 🩺 Ask the doctor ----------
await toHome();
await A.click('.bar [data-act="diaper"]'); await sleep(300);
await A.click('#sheet [data-act="shownote"]'); await sleep(200);
check(await visible('#sheet #askdoc:not(:checked)'), '+ Add a note shows the "Ask the doctor" tick, off by default');
await openNote(A); await A.fill('#note', 'Small red spots'); await openNote(A); await A.check('#askdoc');
await A.click('#sheet [data-diaper="dirty"]'); await sleep(600);
// The sleep from step 3 still runs, so the diaper asks "Is the baby awake?" (Dec 30): keep it.
await A.click('.confirm button:has-text("Still asleep")').catch(() => {}); await sleep(300);
const askId = await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.entries.find(e => e.note === 'Small red spots')?.id; });
check(!!askId && await A.evaluate(async id => { const { S } = await import('./js/core.js'); return S.entries.find(e => e.id === id).askDoc === true; }, askId), 'Saved with askDoc');
await A.click('.now.handoff .today'); await sleep(400);
check(await visible(`.last24-list .l24-r[data-edit="${askId}"] .notemark .askdot`), 'Row shows 📝 with a red dot');
check(!(await visible(`.last24-list .l24-r[data-edit="${askId}"] .note`)), 'Note text not shown on the row');
await A.click(`.last24-list .l24-r[data-edit="${askId}"]`); await sleep(300);
check((await A.inputValue('#sheet #note')) === 'Small red spots' && await visible('#sheet #askdoc:checked'), 'Tap the row: note and tick in the edit card');
await A.click('#sheet [data-act="close"]'); await sleep(200);
await toHome(); await health(); await A.click('[data-nav="visits"]'); await sleep(400);
check(await until(() => visible('.askbox:has-text("To ask the doctor · 1"):has-text("Small red spots")')), 'Doctor visits page: "🩺 To ask the doctor · 1"');
check(await visible('.askbox:has-text("Diaper")'), 'List item shows where it came from');
await toHome(); await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]'); await sleep(250);
await A.click('[data-nav="pedreport"]').catch(() => {}); await sleep(400);
check(await A.evaluate(async () => (await import('./js/features/pedreport.js')).reportText().includes('Small red spots')), 'Pediatrician report lists it');
await toHome(); await health(); await A.click('[data-nav="visits"]'); await sleep(400);
await A.check(`.askbox [data-askdone="${askId}"]`); await sleep(600);
check(await until(async () => !(await visible('.askbox'))), 'Ticked as discussed: off the list');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
