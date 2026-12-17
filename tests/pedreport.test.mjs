// Pediatrician report on a simulated phone (local emulator): seeded with 12 days of feeds, diapers and sleeps plus
// allergies, growth, a supplement, a vaccine, an illness, a milestone and a doctor visit. Checks each section, the
// per-day averages, Last 30 days loading the older days, Since last visit, the share text, and switching off.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, colorScheme: 'light' };
const browser = await chromium.launch();
const A = await (await browser.newContext(phone)).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
const toSettings = async p => { await toHome(p); await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-features"]'); };
const sec = title => text(A, `.ped-sec:has(h3:has-text("${title}"))`);

await A.goto(URL0);
const birth = await A.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 49); return d.toLocaleDateString('en-CA'); });
await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', birth); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();

const seeded = await A.evaluate(async () => {
  const db = await import('./js/db.js'), L = await import('./js/logic.js');
  const now = Date.now(), today = L.startOfDay(now); let n = 0;
  const put = f => db.saveEntry(`s${n++}`, { by: 'Sergio', note: '', deleted: false, end: f.start, ...f });
  // 12 full days before today: 8 bottle feeds of 100 ml, 6 wet + 2 dirty diapers, 3 sleeps of 4 h. Nothing today.
  for (let d = 12; d >= 1; d--) {
    const day = today - d * L.DAY + 2 * L.HOUR; // a little after midnight (summer time safe)
    for (let i = 0; i < 8; i++) { const t = day + i * 2.5 * L.HOUR; put({ type: 'feed', kind: 'bottle', ml: 100, start: t, end: t + 15 * L.MIN }); }
    for (let i = 0; i < 6; i++) put({ type: 'diaper', kind: 'wet', start: day + i * 3 * L.HOUR + L.MIN });
    for (let i = 0; i < 2; i++) put({ type: 'diaper', kind: 'dirty', start: day + i * 5 * L.HOUR + 2 * L.MIN });
    for (let i = 0; i < 3; i++) { const t = day + i * 7 * L.HOUR; put({ type: 'sleep', start: t, end: t + 4 * L.HOUR }); }
  }
  db.saveItem('allergies', 'a1', { name: 'Amoxicillin', kind: 'medicine', reaction: 'Hives', serious: true, since: '', note: '', deleted: false });
  put({ type: 'growth', weightG: 4100, lengthCm: 55, headCm: null, place: 'clinic', start: today - 20 * L.DAY + 12 * L.HOUR });
  put({ type: 'growth', weightG: 4600, lengthCm: 57, headCm: null, place: 'clinic', start: today - 3 * L.DAY + 12 * L.HOUR });
  db.saveSupplement('sup1', { name: 'Vitamin D', dose: '1 drop', perDay: 1, times: [''], paused: false, deleted: false, createdAt: now - 40 * L.DAY });
  db.saveSupplement('sup2', { name: 'Iron', dose: '0.5 ml', perDay: 1, times: [''], paused: false, deleted: false, createdAt: today - 2 * L.DAY + 8 * L.HOUR });
  for (const d of [1, 2, 3, 5, 6]) put({ type: 'supplement', supId: 'sup1', name: 'Vitamin D', dose: '1 drop', start: today - d * L.DAY + 9 * L.HOUR });
  db.saveVaccine('vac1', { name: 'BCG', ageM: 0, date: '', note: '', deleted: false, createdAt: now });
  put({ type: 'vaccine', vacId: 'vac1', name: 'BCG', place: 'clinic', start: today - 4 * L.DAY + 12 * L.HOUR });
  const ymd = t => new Date(t).toLocaleDateString('en-CA');
  db.saveItem('illnesses', 'i1', { name: 'Cold', symptoms: ['fever', 'cough'], startDay: ymd(today - 2 * L.DAY + 12 * L.HOUR), endDay: '', note: '', deleted: false, createdAt: now });
  put({ type: 'illness', kind: 'temp', tempC: 38.3, site: 'armpit', illnessId: 'i1', illnessName: 'Cold', start: today - 2 * L.DAY + 14 * L.HOUR });
  put({ type: 'illness', kind: 'temp', tempC: 37.6, site: 'armpit', illnessId: 'i1', illnessName: 'Cold', start: today - L.DAY + 14 * L.HOUR });
  put({ type: 'illness', kind: 'med', medName: 'Paracetamol', dose: '2.5 ml', illnessId: 'i1', illnessName: 'Cold', start: today - 2 * L.DAY + 15 * L.HOUR });
  put({ type: 'milestone', key: 'smile', title: 'First smile', age: '6 weeks', start: today - 4 * L.DAY + 12 * L.HOUR });
  put({ type: 'visit', kind: 'checkup', title: '1-month check-up', doctor: 'Dr. Example', note: 'All good', nextDate: ymd(today + 10 * L.DAY + 12 * L.HOUR), nextTime: '10:30', start: today - 10 * L.DAY + 12 * L.HOUR });
  return n;
});
check(seeded > 200, `Seeded 12 days of records (${seeded})`);
await sleep(1500);

// Reports: the rows in the mockup's order (Night shifts, added later, last).
await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]'); await A.locator('.reports-screen').waitFor();
const rows = await A.locator('.reports-screen .list .li b').allTextContents();
check(JSON.stringify(rows) === '["Daily rhythm","Pediatrician report","Growth graphs","Milestone report","Night shifts"]', `Reports rows in the mockup's order (${rows})`);
await A.click('[data-nav="pedreport"]');
check(await until(async () => (await text(A, '.ped-doc h2')) === 'Test baby · Pediatrician report'), 'Title: "<name> · Pediatrician report"');
check((await text(A, '.ped-doc > p')).includes('7 weeks old'), `Born … · 7 weeks old (${await text(A, '.ped-doc > p')})`);
check((await text(A, '.ped-period')).startsWith('Since the last visit'), 'Opens on Since last visit (Pediatrician report settings → Usual period)');
await A.click('[data-pedperiod="7"]'); await sleep(300);
check((await text(A, '.ped-period')).startsWith('Last 7 days'), 'Last 7 days chip');

// Sections.
const order = await A.locator('.ped-sec h3').allTextContents();
check(order[0].includes('Allergies') && order.length === 8, `Allergies first, 8 sections (${order.join(' | ')})`);
check((await sec('Allergies')).includes('Amoxicillin: Hives (serious)'), 'Allergies: "Amoxicillin: Hives (serious)"');
check((await sec('Growth')).includes('4.60 kg') && (await sec('Growth')).includes('+500 g'), `Growth: latest and the change (${await sec('Growth')})`);
const fsd = await sec('Feeding');
check(fsd.includes('Feeds: 8 a day, over 6 full days · bottle 800 ml') && fsd.includes('Sleep: 12 h a day') && fsd.includes('Diapers: 6 wet · 2 dirty'), `Per-day averages over the 6 full days (${fsd})`);
check((await sec('Supplements')).includes('Vitamin D (1 drop): given on 5 of 7 days') && (await sec('Supplements')).includes('Iron (0.5 ml): given on 0 of 3 days'), `Supplements, counted from when each was set up: ${await sec('Supplements')}`);
check((await sec('Vaccines')).includes('BCG given'), 'Vaccines: BCG given');
check((await sec('Illness')).includes('Cold (from') && (await sec('Illness')).includes('still going) · fever, cough') && (await sec('Illness')).includes('highest 38.3 °C') && (await sec('Illness')).includes('Paracetamol ×1'), `Illness: ${await sec('Illness')}`);
check((await sec('New milestones')).includes('First smile') && (await sec('New milestones')).includes('at 6 weeks'), 'Milestones: First smile at 6 weeks');
check((await sec('Doctor visits')).includes('Last: 1-month check-up') && (await sec('Doctor visits')).includes('Next appointment') && (await sec('Doctor visits')).includes('10:30'), 'Doctor visits: last one and the next appointment');
await A.screenshot({ path: shots + '/pedreport-7.png', fullPage: true });

// Last 30 days: loads the older days, averages over all 12.
await A.click('[data-pedperiod="30"]');
check(await until(async () => (await sec('Feeding')).includes('over 12 full days')), `Last 30 days: the older days load, averages over 12 days (${await sec('Feeding')})`);
check((await sec('Supplements')).includes('of 30 days'), 'Supplements count the 30 days');

// Since the last visit (10 days ago).
await A.click('[data-pedperiod="visit"]');
check(await until(async () => (await text(A, '.ped-period')).startsWith('Since the last visit') && (await sec('Feeding')).includes('over 10 full days')), `Since last visit: "${await text(A, '.ped-period')}", ${await sec('Feeding')}`);
check(!(await sec('Growth')).includes('4.10'), 'Growth shows only the latest');

// Share text.
const shared = await A.evaluate(async () => (await import('./js/features/pedreport.js')).reportText());
check(shared.startsWith('Test baby · Pediatrician report') && shared.includes('⚠️ Allergies / Reactions\n• Amoxicillin: Hives (serious)') && shared.includes('🤒 Illness'), 'Share text has the title, the sections and bullet lines');
await A.click('[data-pedperiod="7"]');

// Switch features off: their sections go. Then the report itself.
await toSettings(A); await A.click('[data-feat="allergies"]'); await A.click('[data-feat="illness"]');
await toHome(A); await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]'); await A.click('[data-nav="pedreport"]');
const order2 = await A.locator('.ped-sec h3').allTextContents();
check(!order2.some(t => t.includes('Allergies') || t.includes('Illness')) && order2.length === 6, `Allergies and Illness off: their sections go (${order2.length} left)`);
await toSettings(A); await A.click('[data-feat="pedreport"]');
check(await A.isVisible('.panel.features :text("Reports")') && (await A.locator('[data-feat="pedreport"][aria-checked="false"]').count()) === 1, 'Pediatrician report is in Settings under Reports, now off');
await toHome(A); await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]');
check(await until(async () => !(await visible(A, '[data-nav="pedreport"]'))), 'Switched off: no Pediatrician report row');

console.log(fails ? `\n${fails} FAILED` : '\nALL PEDIATRICIAN REPORT TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
