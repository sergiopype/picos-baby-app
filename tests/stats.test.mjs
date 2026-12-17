// Stats & Trends on a simulated phone (local emulator, like care.test.mjs): the numbers behind the card,
// the "Last 7 days" card on Reports, switching Feeds / Sleep / Wet diapers, tapping a bar to show only that
// day, and the on/off switch with its own page.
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
const toSettings = async p => { for (let i = 0; i < 8 && !(await p.isVisible('.tabbar')); i++) { await p.goBack(); await new Promise(r => setTimeout(r, 250)); } await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-features"]'); };

// The numbers, checked in the real browser with a made-up week.
await A.goto(URL0);
const unit = await A.evaluate(async () => {
  const St = await import('./js/features/stats.js'), L = await import('./js/logic.js');
  const now = new Date(2026, 11, 4, 18, 0).getTime(), day = d => L.startOfDay(now) - d * L.DAY;
  const list = [];
  // Records start 3 days ago: 3 days ago 6 feeds, 2 days ago 8, yesterday 10, today 2 (left out of the averages).
  [[3, 6], [2, 8], [1, 10], [0, 2]].forEach(([d, n]) => { for (let i = 0; i < n; i++) list.push({ type: 'feed', kind: 'bottle', start: day(d) + i * 2 * L.HOUR, end: day(d) + i * 2 * L.HOUR + 15 * L.MIN }); });
  list.push({ type: 'diaper', kind: 'both', start: day(1) + L.HOUR }, { type: 'diaper', kind: 'dirty', start: day(1) + 2 * L.HOUR });
  // A sleep from 22:00 two days ago to 06:00 yesterday: 2 h on one day, 6 h on the next.
  list.push({ type: 'sleep', start: day(2) + 22 * L.HOUR, end: day(1) + 6 * L.HOUR });
  const s = St.weekStats(list, now);
  return { days: s.days.length, todayLast: s.days[6].today, full: s.full, feeds: s.m.feeds, wet: s.m.wet,
    sleep2: s.days[4].totals.sleepMs / L.HOUR, sleep1: s.days[5].totals.sleepMs / L.HOUR };
});
check(unit.days === 7 && unit.todayLast, 'Seven days, today last');
check(unit.full === 3 && unit.feeds.avg === 8, `Average feeds 8 over the 3 finished days since the first record, today left out (${unit.feeds.avg} over ${unit.full})`);
check(unit.feeds.yesterday === 10 && unit.feeds.before === 8, 'Yesterday 10 vs 8 the day before');
check(unit.wet.yesterday === 1, 'Wet diapers: "both" counts, "dirty" doesn\'t');
check(unit.sleep2 === 2 && unit.sleep1 === 6, `A night's sleep is split at midnight (${unit.sleep2} h + ${unit.sleep1} h)`);

await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();

// A week of records: 8 feeds, 6 wet diapers and 3 sleeps a day (only the ones before now today).
const seeded = await A.evaluate(async () => {
  const db = await import('./js/db.js'), L = await import('./js/logic.js');
  const now = Date.now(); let n = 0;
  const put = (fields) => { if (fields.start > now - 5 * L.MIN) return; db.saveEntry(`seed${n++}`, { by: n % 2 ? 'Sergio' : 'Ana Rita', note: '', deleted: false, ...fields }); };
  for (let d = 6; d >= 0; d--) {
    const day = L.startOfDay(now) - d * L.DAY, extra = d % 3; // a little different each day
    for (let i = 0; i < 8 + (extra === 1 ? 1 : 0); i++) { const t = day + (30 + i * 160) * L.MIN; put({ type: 'feed', kind: 'bottle', ml: 90, start: t, end: t + 20 * L.MIN }); }
    for (let i = 0; i < 6 - extra; i++) put({ type: 'diaper', kind: 'wet', start: day + (60 + i * 220) * L.MIN });
    for (const [h, len] of [[1, 3], [9, 2 + extra], [14, 3]]) { const t = day + h * L.HOUR; put({ type: 'sleep', start: t, end: Math.min(t + len * L.HOUR, now - 5 * L.MIN) }); }
  }
  return n;
});
check(seeded > 100, `Seeded a week of records (${seeded})`);
check(await until(() => A.evaluate(async n => (await import('./js/core.js')).all().length >= n, seeded), 60000), 'All of them are on the phone');

// Reports: the card on top, the list under it.
await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]'); await A.locator('.reports-screen').waitFor();
check(await until(async () => (await A.locator('.panel.stats .st-bar').count()) === 7), 'Reports opens with the Last 7 days card: 7 bars');
const rowsTxt = await A.locator('.reports-screen .list .li b').allTextContents();
check(rowsTxt[0] === 'Daily rhythm' && await A.evaluate(() => document.querySelector('.panel.stats').getBoundingClientRect().bottom <= document.querySelector('.reports-screen .list').getBoundingClientRect().top), `Under the card: the report rows (${rowsTxt})`);
check((await text(A, '.st-bar.today .st-d')) === 'Today' && await A.locator('.st-bar:last-child.today').count() === 1, 'The last bar is today (drawn lighter)');
check((await text(A, '.st-unit')) === 'feeds per day', 'Opens on feeds per day');
await until(async () => !(await A.locator('.st-avg b').allTextContents()).includes('–'));
const avg = await A.locator('.st-avg b').allTextContents();
check(avg.length >= 3 && avg.slice(0, 3).every(x => x !== '–'), `Feeds, Sleep and Wet averages first (Detailed adds Dirty, Pumped, Bottles, Tummy): ${avg.join(' · ')}`);
check((await text(A, '.st-avg:nth-child(1)')).includes('yesterday'), `Feeds average shows yesterday: "${await text(A, '.st-avg:nth-child(1)')}"`);
await until(async () => (await text(A, '.st-bar:nth-child(6) .st-v')) !== '0');
await sleep(500); await A.screenshot({ path: shots + '/stats-feeds.png' });

await A.click('[data-smetric="sleep"]');
check((await text(A, '.st-unit')) === 'sleep per day' && /\dh\d\d/.test(await text(A, '.st-bar:nth-child(6) .st-v')), `Sleep: hours per bar (${await text(A, '.st-bar:nth-child(6) .st-v')})`);
await A.screenshot({ path: shots + '/stats-sleep.png' });
await A.click('[data-smetric="wet"]');
check((await text(A, '.st-unit')) === 'wet diapers per day', 'Wet diapers per day');
await A.click('[data-smetric="feeds"]');

// Tap yesterday's bar: only yesterday's records, and Clear shows.
const yFeeds = +(await text(A, '.st-bar:nth-child(6) .st-v'));
await A.click('.st-bar:nth-child(6)');
check(await A.isVisible('.activity-screen') && await A.isVisible('.dayfilter') && await A.isVisible('[data-act="fclear"]'), 'Tapping a bar opens Activity detail with "Only <day>" and Clear');
const sub = await text(A, '.topbar .sub');
const rows = await A.locator('.activity-screen .row').count();
check(rows > yFeeds && /^\d+ records/.test(sub), `The list shows only that day (${sub}, ${yFeeds} of them feeds)`);
await A.screenshot({ path: shots + '/stats-day.png' });
await A.click('[data-sday-clear]');
check(!(await visible(A, '.dayfilter')), '"Show all days" undoes it');
await A.goBack(); await sleep(300);
check(await A.isVisible('.reports-screen'), 'Back returns to Reports');

// Diaper off: no wet diapers button or average.
await toSettings(A);
check(await A.isVisible('[data-feat="stats"][aria-checked="true"]') && await A.isVisible('.panel.features :text("Reports")'), 'Stats & Trends is in Settings under Reports, switched on');
await A.click('[data-feat="diaper"]');
for (let i = 0; i < 8 && !(await A.isVisible('.tabbar')); i++) { await A.goBack(); await sleep(300); } await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]'); await A.locator('.reports-screen').waitFor();
check(!(await visible(A, '[data-smetric="wet"]')) && !(await visible(A, '[data-smetric="dirty"]')), 'Diaper off: no Wet or Dirty');
await toSettings(A); await A.click('[data-feat="diaper"]');

// Its page (tap the name), then switch it off: no card, the list stays.
await A.click('[data-featpage="stats"]');
check(await A.isVisible('h1:has-text("Stats & Trends settings")') && await A.locator('.opt-sec').count() > 0, 'Tapping "Stats & Trends" opens its settings page, with its options');
await A.click('.feat-row.solo [data-feat="stats"]');
for (let i = 0; i < 8 && !(await A.isVisible('.tabbar')); i++) { await A.goBack(); await sleep(300); }
await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]'); await A.locator('.reports-screen').waitFor();
check(await until(async () => !(await visible(A, '.panel.stats')) && await visible(A, '.reports-screen [data-nav="rhythm"]')), 'Switched off: no card, the report rows are still there');

console.log(fails ? `\n${fails} FAILED` : '\nALL STATS TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
