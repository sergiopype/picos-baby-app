// Night shifts on two simulated phones (local emulator): the maths (wake-ups, together, longest sleep), then a
// night where both phones are used around a feed: the awake marks in the database, nothing in the daytime or
// while the switch is off, and the Night shifts row on Reports and its page (not on Today).
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, colorScheme: 'light' };
const browser = await chromium.launch();
const A = await (await browser.newContext(phone)).newPage(), B = await (await browser.newContext(phone)).newPage();
for (const [n, p] of [['A', A], ['B', B]]) p.on('pageerror', e => { console.log(n, 'pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toSettings = async p => { for (let i = 0; i < 8 && !(await p.isVisible('.tabbar')); i++) { await p.goBack(); await new Promise(r => setTimeout(r, 250)); } await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-features"]'); };
const toHome = async p => { while (!(await p.isVisible('.tabbar'))) { await p.goBack(); await sleep(200); } if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };

// The maths.
await A.goto(URL0);
const unit = await A.evaluate(async () => {
  const N = await import('./js/features/nights.js'), L = await import('./js/logic.js');
  L.setNight(22, 6); // this maths was written for a 10 PM – 6 AM night (the setting: tests/nightsetting.test.mjs)
  const ns = new Date(2026, 11, 4, 22).getTime(), M = L.MIN, H = L.HOUR, key = N.nightKey(ns);
  const at = (h, m = 0) => ns + h * H + m * M;
  const marks = (by, ...mins) => ({ night: key, by, t: Object.fromEntries(mins.map(m => [m, true])) });
  const docs = [
    marks('Sergio', 30, 240, 243, 246), // 22:30 a look in bed; 02:00–02:06 up
    marks('Ana Rita', 238, 250, 360, 362), // 01:58–02:10 up with Sergio; 04:00 up alone
    { night: '2026-12-03', by: 'Sergio', t: { 100: true } }, // another night
  ];
  const list = [
    { type: 'feed', kind: 'left', by: 'Ana Rita', start: at(4), createdAt: at(4), end: at(4, 20) },
    { type: 'diaper', by: 'Ana Rita', start: at(4, 1), createdAt: at(4, 1), end: at(4, 1) },
    { type: 'feed', kind: 'bottle', by: 'Ana Rita', start: at(2, 1), createdAt: at(2, 1), end: at(2, 15) },
    { type: 'diaper', by: 'Sergio', start: at(10), createdAt: at(10), end: at(10) }, // daytime, not the night
  ];
  const s = N.nightSummary(docs, list, ns, ['Sergio', 'Ana Rita'], at(9));
  const quiet = N.nightSummary([], [], ns, ['Sergio', 'Ana Rita'], at(9));
  const noOne = N.nightSummary([marks('Sergio', 30)], [], ns, ['Sergio', 'Ana Rita'], at(9));
  return { s, quiet, noOne, ns1: N.nightStartOf(at(4)) === ns, ns2: N.nightStartOf(ns + 30 * M) === ns,
    day: N.inNight(at(10)), night: N.inNight(at(3)), evening: N.inNight(ns - M), H };
});
const { s, H } = unit;
check(unit.ns1 && unit.ns2 && unit.night && !unit.day && !unit.evening, 'The night runs from 10 PM to 6 AM, after midnight belongs to the evening before');
check(s.people.Sergio.up === 1, `Sergio was up once: the 10:30 PM look in bed isn't a wake-up (${s.people.Sergio.up})`);
check(s.people['Ana Rita'].up === 2, `Ana Rita was up twice: 2 AM bottle and 4 AM feed (${s.people['Ana Rita'].up})`);
check(s.up === 2, `As a team: up twice that night (${s.up})`);
check(s.together === 1, `Up together once: both phones around the 2 AM bottle (${s.together})`);
check(Math.abs(s.people.Sergio.longest / H - 3.9) < 0.01, `Sergio longest sleep: 02:06 → 06:00 = 3 h 54 (${(s.people.Sergio.longest / H).toFixed(2)} h)`);
check(unit.quiet === null, 'A night with no app use and no records shows nothing');
check(unit.noOne && unit.noOne.people['Ana Rita'].used === false && unit.noOne.people.Sergio.up === 0, 'Someone who never opened the app is "no app use"; a look without a record is not "up"');

// Two phones at 2 AM.
const night = new Date(2026, 11, 5, 2, 0).getTime();
// Set up in the afternoon (nothing noted), then pick 10 PM – 6 AM on Sleep settings (these nights were written for it;
// both phones get it), then it's 2 AM on Sergio's phone.
await A.clock.setFixedTime(new Date(2026, 11, 4, 15, 0).getTime());
await A.reload();
await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
await A.evaluate(async () => { const o = await import('./js/opts.js'); o.setOpt('sleep', 'nightFrom', 22); o.setOpt('sleep', 'nightTo', 6); });
await sleep(800);
await A.clock.setFixedTime(night); // Ana Rita's phone keeps the real clock (a frozen clock stalls its sync); her 2 AM is given directly
await A.reload(); await A.locator('.now').waitFor();
await toSettings(A);
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
check(await A.locator('[data-feat="nights"][aria-checked="true"]').count() === 1, 'Night shifts is in Settings → Features, on by default');
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]'); await B.locator('.now').waitFor();
await toHome(A);
check(await until(() => B.evaluate(async () => (await import('./js/logic.js')).NIGHT.from === 22)), 'Night is from 10 PM, set on one phone, reaches the other');
// Ana Rita gets up for a diaper at 2 AM (her app in use, a record); Sergio only scrolls his.
await B.evaluate(async t => {
  const N = await import('./js/features/nights.js'), db = await import('./js/db.js'), c = await import('./js/core.js');
  N.ping(t);
  db.saveEntry(db.newId(), { type: 'diaper', kind: 'wet', start: t, end: t, by: c.S.me, createdAt: t, deleted: false, note: '' });
}, night + 60e3);
await A.mouse.wheel(0, 200);
const awake = async p => p.evaluate(async () => {
  const db = await import('./js/db.js'); return new Promise(r => { const u = db.watchAwake('2000', ({ list }) => { r(list); setTimeout(u); }); });
});
const ok = await until(async () => (await awake(A)).length === 2);
const docs = await awake(A);
check(ok && docs.every(d => d.night === '2026-12-04' && Object.keys(d.t).some(m => m === '240' || m === '241')), `Each phone saved an awake mark for 2 AM, night of the 4th (${JSON.stringify(docs.map(d => [d.id, d.t]))})`);

// Daytime: no marks.
await A.clock.setFixedTime(new Date(2026, 11, 5, 15, 0).getTime());
await A.mouse.wheel(0, -200); await A.click('[data-tab="more"]'); await sleep(800);
check(!(await awake(A)).some(d => d.night === '2026-12-05'), 'Nothing is saved in the afternoon');

// Morning: the Nights card on Reports, on both phones; nothing new on Today.
const toReports = async p => { await toHome(p); await p.click('[data-tab="more"]'); await p.click('[data-nav="reports"]'); await p.locator('.reports-screen').waitFor(); };
for (const p of [A, B]) { await p.clock.setFixedTime(new Date(2026, 11, 5, 7, 30).getTime()); await p.reload(); await p.locator('.now').waitFor(); }
check(await A.locator('.hrow.night, .nights').count() === 0, 'Today has no night row');
await toReports(A);
check(await A.locator('.reports-screen > .nights').count() === 0, 'No big card on Reports');
check(await until(async () => /Night shifts\s*Last night: up 1 time · 1 together/.test(await text(A, '[data-nav="nights"]'))), `A Night shifts row in the Reports list, with last night (${await text(A, '[data-nav="nights"]')})`);
await A.screenshot({ path: `${shots}/nights-reports-row.png` });
await A.click('[data-nav="nights"]');
const okRow = await until(async () => (await A.locator('.nights').count()) === 1 && /together/.test(await text(A, '.nights .nt-last')));
const row = okRow ? await text(A, '.nights .nt-last') : '';
console.log('   last night:', row);
check(/Last night the baby needed you 1 time · 1 together/.test(row), 'Reports leads with the team: Last night the baby needed you 1 time · 1 together');
check(await A.locator('.nt-each').count() === 0, 'Night shifts settings → Show Together only (the start): no "Each of you"');
await A.evaluate(async () => { (await import('./js/opts.js')).setOpt('nights', 'show', 'who'); (await import('./js/core.js')).render(); });
await until(async () => (await A.locator('.nt-each').count()) === 1);
check(!(await A.isVisible('.nt-each .nt-p')), 'Each parent is hidden until "Each of you" is opened');
await A.screenshot({ path: `${shots}/nights-page.png` });
await A.click('.nt-each summary');
await A.screenshot({ path: `${shots}/nights-page-open.png` });
const each = await text(A, '.nt-each');
check(/S up 1 time · longest sleep 4 h/.test(each) && /AR up 1 time · longest sleep 4 h 01/.test(each), `Each of you: up once each, longest sleep (${each})`);
check(await A.locator('.nt-tab tbody tr').count() === 7, 'Then the last 7 nights, one row each (last night too, so the week adds up)');
check(/This week, as a team: up 1 time, 1 of them together/.test(await text(A, '.nights .nt-sum')), 'And the 7-night team total');
await A.goBack(); await A.locator('.reports-screen').waitFor();
check(true, 'Back from the page returns to Reports');
await toReports(B); await B.click('[data-nav="nights"]');
check(await until(async () => (await B.locator('.nights .nt-last').count()) === 1), 'The other phone shows it too');

// Switched off: no card and no marks.
await toSettings(A); await A.click('[data-feat="nights"]');
await toReports(A); await sleep(500);
check(await A.locator('[data-nav="nights"]').count() === 0, 'Switched off: no Night shifts row on Reports');
await A.clock.setFixedTime(new Date(2026, 11, 5, 23, 0).getTime()); await A.mouse.wheel(0, 100); await A.mouse.click(5, 300); await sleep(800);
check(!(await awake(A)).some(d => d.night === '2026-12-05'), 'Switched off: nothing saved at night');
await toSettings(A); await A.click('[data-feat="nights"]');

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nAll passed');
process.exit(fails ? 1 : 0);
