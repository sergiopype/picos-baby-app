// Design batch 3 from the persona pilot (Dec 23): "Woke briefly, back asleep" on a running sleep (Sleep settings → How
// it works, both phones, off at first) counted on Night shifts; growth graphs: tap a dot for its value and age (and the
// WHO percentile with the WHO lines on), age marks along the bottom; Data & privacy: Download everything (a zip with
// one CSV per kind, every record since birth, without deleted or test records).
import { chromium } from 'playwright';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light', acceptDownloads: true });
await ctx.addInitScript(() => localStorage.setItem('picos.look', 'light'));
const A = await ctx.newPage(); A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const URL0 = 'http://localhost:5173/?emu=1';
const visible = sel => A.locator(sel).first().isVisible();
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };
const ev = (fn, arg) => A.evaluate(fn, arg);
const go = v => ev(async v => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(true); await new Promise(r => setTimeout(r, 150)); c.S.view = v; if (['home', 'health', 'more'].includes(v)) c.S.tab = v; c.render(); window.scrollTo(0, 0); }, v);
const entry = id => ev(async id => (await import('./js/core.js')).all().find(e => e.id === id), id);
const birth = new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10);
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', birth); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// ── Woke briefly ──
await A.click('[data-act="sleep"]'); await sleep(500); await A.click('[data-act="sleep"]'); await sleep(400);
check(!(await A.locator('#sheet [data-act="wokebriefly"]').count()), 'Off at first: no Woke briefly button');
await ev(async () => { (await import('./js/opts.js')).setOpt('sleep', 'woke', true); (await import('./js/core.js')).drawSheet(); }); await sleep(300);
check(await visible('#sheet [data-act="wokebriefly"]'), 'Ticked in Sleep settings: the button shows above Baby woke up');
const order = await ev(() => { const w = document.querySelector('#sheet [data-act="wokebriefly"]'), s = document.querySelector('#sheet [data-act="stopsleep"]'); return w.compareDocumentPosition(s) & Node.DOCUMENT_POSITION_FOLLOWING; });
check(!!order, 'It sits above 🌤️ Baby woke up');
await A.click('#sheet [data-act="wokebriefly"]'); await sleep(400); await A.click('#sheet [data-act="wokebriefly"]'); await sleep(400);
const run = await ev(async () => { const L = await import('./js/logic.js'), c = await import('./js/core.js'); return L.runningSleep(c.all()); });
check(run && run.end == null && run.wakes?.length === 2, 'Two taps: two wakes noted, the same sleep still running');
check(/Woke 2× in this sleep · /.test(await text('#sheet .woke-line')), `The card says so (${await text('#sheet .woke-line')})`);
await A.click('#toast [data-toast="0"]'); await sleep(500);
check((await entry(run.id)).wakes.length === 1, 'Undo takes the last one back');
await A.click('#sheet [data-act="stopsleep"]'); await sleep(500);
check((await entry(run.id)).end != null && (await entry(run.id)).wakes.length === 1, 'Baby woke up ends the sleep and keeps the wake');
check(await ev(async id => { const c = await import('./js/core.js'), F = await import('./js/features.js'); const e = c.all().find(x => x.id === id); return /woke 1×/.test(F.describe ? F.describe(e).what : (await import('./js/features/sleep.js')).default.describe(e).what); }, run.id), 'The record reads "woke 1×"');
// Night shifts: a sleep last night with 2 brief wakes.
await ev(async () => { const db = await import('./js/db.js'), N = await import('./js/features/nights.js'), L = await import('./js/logic.js');
  const ns = N.lastNights([], [], Date.now(), 1)[0].ns, s = ns + 2 * L.HOUR;
  db.saveEntry('b3night', { type: 'sleep', start: s, end: s + 4 * L.HOUR, wakes: [s + 60 * 6e4, s + 150 * 6e4], period: 'night', by: 'Ana Rita', createdAt: s, deleted: false }); });
await until(async () => !!(await entry('b3night'))); await go('nights'); await sleep(400);
check(/woke briefly 2 times, back asleep/.test(await text('.nt-h')), `Night shifts: last night's line counts the brief wakes (${await text('.nt-h')})`);
check(await visible('.nt-tab th:has-text("Woke briefly")'), 'Night shifts: a Woke briefly column');

// ── Growth: tap a dot ──
await ev(async birth => { const db = await import('./js/db.js'), b = new Date(`${birth}T12:00`).getTime(), D = 864e5;
  [[1, 3600, 51], [14, 4100, 53.5], [30, 4700, 55.8], [56, 5500, 58.6]].forEach(([d, w, l], i) => db.saveEntry(`b3g${i}`, { type: 'growth', weightG: w, lengthCm: l, headCm: null, place: 'clinic', start: b + d * D, end: b + d * D, by: 'Sergio', note: '', deleted: false })); }, birth);
await until(() => ev(async () => (await import('./js/core.js')).S.growth?.filter(g => g.id?.startsWith('b3g')).length === 4));
await go('growthcharts'); await sleep(400);
const marks = await ev(() => [...document.querySelector('.gg-svg').querySelectorAll('text.gg-x')].map(t => t.textContent));
check(marks.length >= 3 && marks.some(m => / wk$/.test(m)), `Age marks along the bottom (${marks.join(', ')})`);
const hit = await ev(() => { const c = document.querySelectorAll('.gg-svg')[0].querySelectorAll('.gg-hit')[3].getBoundingClientRect(); return c.height; });
check(hit >= 40, `A dot's tap area is wide (${Math.round(hit)} px)`);
await A.locator('.gg-svg').first().locator('.gg-hit').nth(3).click({ force: true }); await sleep(300);
check(/^5\.50? kg · 8 wk$/.test(await text('.gg-tip')), `Tap the last weight: "5.5 kg · 8 wk", no percentile without the WHO lines (${await text('.gg-tip')})`);
await ev(async () => { const o = await import('./js/opts.js'); o.setOpt('growth', 'who', true); o.setOpt('growth', 'sex', 'b'); (await import('./js/core.js')).render(); }); await sleep(400);
check(/5\.50? kg · 8 wk · \d+(st|nd|rd|th) percentile \(WHO\)/.test(await text('.gg-tip')), `With the WHO lines on (Boy): the percentile too (${await text('.gg-tip')})`);
await A.locator('.gg-svg').first().locator('.gg-hit').nth(3).click({ force: true }); await sleep(300);
check(!(await A.locator('.gg-tip').count()), 'Tap it again: the line goes');
await ev(async () => { const o = await import('./js/opts.js'); o.setOpt('growth', 'who', false); });
{ const W = await import('../app/js/who.js'); check(W.whoPct('weightG', 'b', 2, W.whoAt('weightG', 'b', 2, 85)) === 85 && W.whoPct('lengthCm', 'g', 0, 49.1477) === 50, 'WHO percentile: the 85th and 50th lines read back as 85 and 50'); }

// ── Download everything ──
await ev(async () => { const db = await import('./js/db.js'), t = Date.now() - 200 * 864e5;
  db.saveEntry('b3old', { type: 'diaper', kind: 'wet', start: t, end: t, by: 'Sergio', note: 'Long ago, "quoted", with a comma', deleted: false });
  db.saveEntry('b3gone', { type: 'diaper', kind: 'dirty', start: t, end: t, by: 'Sergio', deleted: true });
  db.saveEntry('demo-b3', { type: 'diaper', kind: 'wet', start: t, end: t, by: 'Sergio', demo: true, deleted: false });
  db.saveContact?.('b3c', { name: 'Clinic', phone: '000', deleted: false }); });
await sleep(1500);
await ev(async () => { const c = await import('./js/core.js'); c.S.view = 'set-data'; c.render(); }); await sleep(300);
check(await visible('.dl-all [data-act="dlall"]'), 'Data & privacy: Download everything');
const [dl] = await Promise.all([A.waitForEvent('download', { timeout: 20000 }), A.click('[data-act="dlall"]')]);
check(/^picos-baby-everything-\d{4}-\d\d-\d\d\.zip$/.test(dl.suggestedFilename()), `A zip file (${dl.suggestedFilename()})`);
const path = await dl.path(), fs = await import('node:fs'), buf = fs.readFileSync(path);
// Read the zip back (stored entries): name → text.
const files = {}; for (let o = 0; buf.readUInt32LE(o) === 0x04034b50;) { const n = buf.readUInt16LE(o + 26), x = buf.readUInt16LE(o + 28), sz = buf.readUInt32LE(o + 18);
  const name = buf.slice(o + 30, o + 30 + n).toString(), data = buf.slice(o + 30 + n + x, o + 30 + n + x + sz).toString(); files[name] = data; o += 30 + n + x + sz; }
check(['README.txt', 'diapers.csv', 'sleep.csv', 'growth.csv'].every(f => f in files), `One spreadsheet per kind (${Object.keys(files).join(', ')})`);
const dia = files['diapers.csv'] || '';
check(dia.includes('"Long ago, ""quoted"", with a comma"'), 'Records from months ago are in, quotes and commas kept');
check(!dia.includes('demo-b3') && dia.split('\r\n').length === 2, 'Deleted and test records are left out');
check(/^\ufefftype,kind,start,end/.test(dia), 'Columns start with type, kind, start, end (and open as UTF-8 in Excel)');
check(/,woke|wakes/.test(files['sleep.csv'] || ''), 'Sleep has its wakes column');
await sleep(500);
check(/Downloaded \d+ records/.test(await text('#toast')), `Pop-up: how many records (${await text('#toast')})`);

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
