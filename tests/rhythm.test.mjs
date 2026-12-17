// Daily rhythm on a simulated phone (local emulator): the maths (feed sessions, night hours, longest stretch),
// then 20 seeded days where the nights get better: the chart rows, the numbers with arrows against the week
// before, Last 30 days loading the older days, tapping an old day, and the switch.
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
const until = async (fn, ms = 10000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
const stat = label => text(A, `.rh-stat:has(small:text-is("${label}"))`);

// The maths.
await A.goto(URL0);
const unit = await A.evaluate(async () => {
  const R = await import('./js/features/rhythm.js'), L = await import('./js/logic.js');
  L.setNight(19, 7); // this maths was written for a 7 PM – 7 AM night (the setting: tests/nightsetting.test.mjs)
  const d0 = new Date(2026, 11, 1).getTime(), H = L.HOUR, M = L.MIN, now = d0 + 3 * L.DAY;
  const list = [
    { type: 'feed', kind: 'left', start: d0 + 8 * H, end: d0 + 8 * H + 10 * M }, { type: 'feed', kind: 'right', start: d0 + 8 * H + 15 * M, end: d0 + 8 * H + 25 * M },
    { type: 'feed', kind: 'bottle', start: d0 + 11 * H, end: d0 + 11 * H + 15 * M }, { type: 'feed', kind: 'pump', start: d0 + 12 * H, end: d0 + 12 * H },
    { type: 'sleep', start: d0 - 3 * H, end: d0 + 4 * H }, // 21:00 the day before → 04:00: 7 h, ends on d0
    { type: 'sleep', start: d0 + 13 * H, end: d0 + 14 * H + 30 * M }, // a nap
  ];
  const day = R.dayOf(list, d0, now);
  return { sessions: R.feedSessions(list).length, night: R.nightPart(d0 + 18 * H, d0 + 32 * H) / H, feeds: day.feeds.length,
    sleep: day.sleepMs / H, nightMs: day.nightMs / H, longest: day.longest / H };
});
check(unit.sessions === 2, `Left + right 15 min apart is one feed, a pump isn't a feed (${unit.sessions} feeds)`);
check(unit.night === 12, `18:00 to 08:00 the next day has 12 h of night (${unit.night})`);
check(unit.sleep === 5.5 && unit.nightMs === 4, `A day counts only its own part of a night: 4 h after midnight + a 1.5 h nap (${unit.sleep} h, ${unit.nightMs} h at night)`);
check(unit.longest === 7, `The longest stretch counts the whole 7 h night on the morning it ends (${unit.longest} h)`);

await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();

// 20 days: the last 7 nights have a 6 h stretch, the 13 before only 4 h. Feeds every 3 h (2.5 h before). 6 diapers a day.
const seeded = await A.evaluate(async () => {
  const db = await import('./js/db.js'), L = await import('./js/logic.js');
  const now = Date.now(), today = L.startOfDay(now), H = L.HOUR, M = L.MIN; let n = 0;
  const put = f => { if (f.start > now - 10 * M || (f.end && f.end > now - 5 * M)) return; db.saveEntry(`r${n++}`, { by: 'Sergio', note: '', deleted: false, ...f }); };
  for (let d = 20; d >= 0; d--) {
    const day = L.startOfDay(today - d * L.DAY + 3 * H), recent = d <= 6;
    const stretch = recent ? 6 : 4;
    put({ type: 'sleep', start: day - 3 * H, end: day - 3 * H + stretch * H }); // from 21:00 the evening before
    put({ type: 'sleep', start: day - 3 * H + (stretch + 1) * H, end: day + 7 * H });
    put({ type: 'sleep', start: day + 10 * H, end: day + 11 * H + 30 * M });
    const step = recent ? 3 * H : 2.5 * H;
    for (let t = day + 30 * M; t < day + L.DAY - 10 * M; t += step) put({ type: 'feed', kind: 'bottle', ml: 90, start: t, end: t + 15 * M });
    for (let i = 0; i < 6; i++) put({ type: 'diaper', kind: 'wet', start: day + (2 + i * 3.5) * H });
  }
  return n;
});
check(seeded > 300, `Seeded 20 days (${seeded} records)`);
await sleep(1500);

// Reports → Daily rhythm, Last 7 days.
await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]'); await A.locator('.reports-screen').waitFor();
const rows = await A.locator('.reports-screen .list .li b').allTextContents();
check(rows[0] === 'Daily rhythm', `Daily rhythm is the first Reports row (${rows})`);
await A.click('[data-nav="rhythm"]');
check(await until(async () => (await A.locator('.rh-row').count()) === 7), 'Last 7 days: 7 rows');
check((await text(A, '.rh-row >> nth=0')).startsWith('Today'), 'Newest on top: Today');
check(await until(async () => (await A.locator('.rh-row >> nth=1 >> .rh-sleep').count()) >= 3 && (await A.locator('.rh-row >> nth=1 >> .rh-feed').count()) === 8
  && (await A.locator('.rh-row >> nth=1 >> .rh-dia').count()) === 6), 'Yesterday: sleep bars, 8 feed ticks, 6 diaper dots');
check(await until(async () => (await stat('longest sleep')).startsWith('6h00')), `Longest sleep 6h00 (${await stat('longest sleep')})`);
check(await until(async () => (await stat('longest sleep')).includes('↑ 1h00')) && await visible(A, '.rh-stat:has(small:text-is("longest sleep")) em.up'), 'Up 1h00 on the week before (6 h vs 5 h), in green');
check((await stat('feeds')).startsWith('8') && (await stat('usual gap between feeds')).startsWith('3h00'), `Feeds 8 a day, usual gap 3h00 (${await stat('feeds')} | ${await stat('usual gap between feeds')})`);
check((await stat('night sleep')).match(/^\d+h\d\d/) && (await stat('day sleep')).startsWith('1h30'), `Night and day sleep (${await stat('night sleep')} | ${await stat('day sleep')})`);
await sleep(300);
await A.screenshot({ path: shots + '/rhythm-7.png', fullPage: true });

// Last 30 days: the older days load.
await A.click('[data-rhn="30"]');
check(await until(async () => (await A.locator('.rh-row').count()) === 30), '30 rows');
check(await until(async () => (await A.locator('.rh-row >> nth=12 >> .rh-feed').count()) >= 9), 'An older day (12 days ago) gets its records once loaded');
check(await until(async () => (await text(A, '.section-label')).includes('over 21 full days')), `Numbers over the 21 full days (the first evening counts) (${await text(A, '.section-label')})`);
await A.screenshot({ path: shots + '/rhythm-30.png', fullPage: true });

// Tap a day 12 days ago: Activity detail with only that day.
await A.click('.rh-row >> nth=12');
check(await until(async () => await A.isVisible('.activity-screen') && await A.isVisible('.dayfilter') && (await A.locator('.activity-screen .row').count()) >= 18), `Tap an old day: Activity detail with only that day (${await A.locator('.activity-screen .row').count()} records)`);
await A.click('.activity-screen .topbar [data-nav="home"]'); await sleep(300);
check(await A.isVisible('h1:has-text("Daily rhythm")'), '← returns to Daily rhythm');
await A.goBack(); await sleep(300);
check(await A.isVisible('.reports-screen'), 'Back again returns to Reports');

// Switch off.
await toHome(A); await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-features"]');
check(await A.isVisible('[data-feat="rhythm"][aria-checked="true"]'), 'Daily rhythm is in Settings → Features, on');
await A.click('[data-feat="rhythm"]');
await toHome(A); await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]');
check(await until(async () => !(await visible(A, '[data-nav="rhythm"]'))), 'Switched off: no Daily rhythm row');

console.log(fails ? `\n${fails} FAILED` : '\nALL RHYTHM TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
