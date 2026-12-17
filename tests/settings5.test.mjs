// Doctor visits, Vaccines, Illness and Milestones settings (PR 5 of the settings plan), on a simulated phone against
// the local emulator: usual doctor, Bring the report, visit types + filter, calendar file; vaccine suggestions None,
// due soon 1 month, after-vaccine watch with 🌡️ Temp; fever line, usual thermometer, check every default, own
// symptoms; milestones What to look for next, born early (corrected age), where it lives.
// Run: emulator + `node scripts/serve.mjs` must be running.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, colorScheme: 'light' };
const browser = await chromium.launch();
const A = await (await browser.newContext({ ...phone, acceptDownloads: true })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const set = (fid, id, v) => A.evaluate(async ([f, i, x]) => { (await import('./js/opts.js')).setOpt(f, i, x); (await import('./js/core.js')).render(); }, [fid, id, v]);
const page = id => A.evaluate(async id => { const c = await import('./js/core.js'); c.S.featPage = id; c.S.view = 'feature'; c.render(); }, id);
const view = v => A.evaluate(async v => { const c = await import('./js/core.js'); c.S.view = v; c.render(); }, v);
const home = () => A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = c.S.tab = 'home'; c.render(); });
const ymd = days => { const d = new Date(); d.setDate(d.getDate() + days); return d.toLocaleDateString('en-CA'); };
const app = () => text('#app');

await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', ymd(-40)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// ── Doctor visits ──
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveContact(db.newId(), { name: 'Dr Test', role: 'Pediatrician', phone: '123', deleted: false }); });
await sleep(500);
await page('visits'); await sleep(200);
check(await visible('[data-opt="visits|doctor|Dr Test"].on'), 'Usual doctor: the pediatrician from Contacts by default');
await A.screenshot({ path: shots + '/set5-visits-settings.png', fullPage: true });
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = 'visits'; c.render(); c.hooks; }); await sleep(200);
await A.click('[data-act="addvisit"]'); await sleep(300);
check(await A.inputValue('#vi-doctor') === 'Dr Test', 'New visit starts with the usual doctor');
await A.fill('#vi-date', ymd(5)); await A.fill('#vi-title', 'Check-up'); await A.click('[data-act="savevisit"]'); await sleep(600);
const vid = await A.evaluate(async () => (await import('./js/core.js')).all().find(e => e.type === 'visit')?.id);
await A.evaluate(async id => { const c = await import('./js/core.js'); c.openSheet('visit', { id, edit: false }); }, vid); await sleep(300);
check(await visible('#sheet [data-act="vreport"]'), 'Upcoming visit: 📄 Pediatrician report (Bring the report, on)');
check(!(await visible('#sheet [data-vcal]')), 'Calendar button off by default');
await set('visits', 'cal', true); await sleep(200);
const ics = await A.evaluate(async id => { const v = await import('./js/features/visits.js'), c = await import('./js/core.js'); return v.icsOf(c.all().find(e => e.id === id)); }, vid);
check(ics.includes('BEGIN:VEVENT') && ics.includes('SUMMARY:Check-up') && ics.includes('TRIGGER:-P1D'), 'Calendar file: event with a reminder the day before');
const dl = A.waitForEvent('download', { timeout: 5000 }).catch(() => null);
await A.evaluate(async () => (await import('./js/core.js')).drawSheet()); await sleep(200);
await A.click('#sheet [data-vcal]'); const f = await dl;
check(f && f.suggestedFilename().endsWith('.ics'), `📅 Add to phone calendar downloads a .ics (${f?.suggestedFilename()})`);
await A.evaluate(async () => (await import('./js/core.js')).closeSheet()); await sleep(200);
// Visit types: own type + filter.
await set('visits', 'types', true);
await page('visits'); await sleep(200);
await A.click('[data-olfold="visits|kinds"]'); await sleep(200); await A.click('[data-oladd="visits|kinds"]'); await sleep(200);
await A.fill('#ol-e', '🦷'); await A.fill('#ol-l', 'Dentist'); await A.click('[data-olsave="visits|kinds"]'); await sleep(300);
await view('visits'); await sleep(300);
check(await visible('[data-vfilter="Dentist"]'), 'Visits page: filter row with the own type');
await A.click('[data-vfilter="Dentist"]'); await sleep(200);
check(!(await app()).includes('Check-up · ') || !(await visible('.vx:has-text("Check-up")')), 'Filter Dentist hides the check-up');
await A.click('[data-vfilter=""]'); await sleep(200);

// ── Vaccines ──
await set('vaccines', 'from', 'none');
await A.evaluate(async () => (await import('./js/core.js')).openSheet('vacadd', { draft: { picked: [], name: '', when: 2, date: '' } })); await sleep(200);
check(!(await visible('#sheet [data-vsug]')), 'Suggestions from None: no UAE list');
await A.evaluate(async () => (await import('./js/core.js')).closeSheet()); await sleep(200);
const sd = await A.evaluate(async () => { const v = await import('./js/features/vaccines.js'), o = await import('./js/opts.js'); const a = v.soonDays(); o.setOpt('vaccines', 'soon', 30); return [a, v.soonDays()]; });
check(sd.join() === '14,30', `Due soon: 2 weeks, then 1 month (${sd})`);
await A.evaluate(async () => { const c = await import('./js/core.js'); c.logEntry({ type: 'vaccine', vacId: 'x', name: 'Hep B', place: 'clinic', start: Date.now() - 3600e3, end: Date.now() - 3600e3 }, { toastText: 'x', extra: () => [] }); });
await sleep(500); await home(); await sleep(300);
check(await visible('.remind.watch') && (await text('.remind.watch')).includes('Watch for fever'), 'After-vaccine watch on Coming up');
await A.screenshot({ path: shots + '/set5-watch.png' });
await A.click('.remind.watch [data-act="addtemp"]'); await sleep(300);
check(await visible('#sheet #ir-temp'), '🌡️ Temp opens the temperature card');

// ── Illness ──
check(await A.locator('#sheet [data-irsite="armpit"].on').count() === 1, 'Usual thermometer: Armpit first');
await A.evaluate(async () => (await import('./js/core.js')).closeSheet()); await sleep(200);
await set('illness', 'site', 'ear');
await A.evaluate(async () => (await import('./js/core.js')).actionFn ? 0 : 0);
const fv = await A.evaluate(async () => { const i = await import('./js/features/illness.js'), o = await import('./js/opts.js'); const r = [i.isFever(37.9)]; o.setOpt('illness', 'fever', 37.8); r.push(i.isFever(37.9)); r.push(i.callAdvice(37.9)); o.setOpt('illness', 'fever', 38); r.push(i.callAdvice(38)); return r; });
check(fv[0] === false && fv[1] === true && fv[2] === '' && /call your pediatrician now/.test(fv[3]), `Fever from 37.8: amber at 37.9, but "call" under 3 months stays at 38 (${JSON.stringify(fv)})`);
await view('illness'); await sleep(200); await A.click('[data-act="addill"]'); await sleep(300);
check(await A.locator('#sheet [data-iltemp="4"].on').count() === 1, 'New illness: Check temperature every 4 h');
await A.evaluate(async () => (await import('./js/core.js')).closeSheet()); await sleep(200);
await set('illness', 'ownsym', true);
await page('illness'); await sleep(200);
check(await visible('[data-olfold="illness|sym"]'), 'Own symptom chips: the Symptoms list on the settings page');

// ── Milestones ──
await set('milestones', 'early', 'yes'); await set('milestones', 'due', ymd(-12));
const corr = await A.evaluate(async () => (await import('./js/features/milestones.js')).correctedAt(Date.now()));
check(/^\d+ days$|weeks/.test(corr), `Corrected age shown (${corr})`);
await view('milestones'); await sleep(300);
check(await visible('.mile-corr'), 'Milestones page: corrected age line');
await set('milestones', 'next', false); await sleep(200);
check(!(await app()).includes('Coming up next'), 'What to look for next off: no "Coming up next"');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'All passed');
process.exit(fails ? 1 : 0);
