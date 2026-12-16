// Date and time picker (picker.js): the highlight band stays in the middle while the numbers scroll under it,
// the wheels loop (12 → 1, 59 → 00), the calendar always has 6 rows (same card height every month), and
// the 24 hour clock (Settings → General) hides the AM/PM wheel.
import { chromium, devices } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, colorScheme: 'light', locale: 'en-US' };
const browser = await chromium.launch();
const A = await (await browser.newContext(phone)).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
await A.goto(URL0);
await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();

// A bare time input and a date input to open the picker on.
const open = async (type, value) => {
  await A.evaluate(([t, v]) => { document.querySelector('#pktest')?.remove(); const i = document.createElement('input'); i.type = t; i.id = 'pktest'; i.value = v; i.style.cssText = 'position:fixed;top:0;left:0;z-index:1'; document.body.append(i); }, [type, value]);
  await A.click('#pktest'); await A.locator('.pk .pk-card').waitFor(); await sleep(150);
};
// Scroll a wheel by n rows, as a finger would, and let it stop.
const roll = async (kind, n) => { await A.evaluate(([k, n]) => { const c = document.querySelector(`.pk [data-pkcol="${k}"]`); c.scrollTop += n * 40; c.dispatchEvent(new Event('scrollend')); }, [kind, n]); await sleep(250); };
const band = kind => A.evaluate(k => { const c = document.querySelector(`.pk [data-pkcol="${k}"]`), b = c.parentElement.querySelector('.pk-band').getBoundingClientRect(); return Math.round(b.top - c.getBoundingClientRect().top); }, kind);
const inBand = kind => A.evaluate(k => { const c = document.querySelector(`.pk [data-pkcol="${k}"]`), b = c.parentElement.querySelector('.pk-band').getBoundingClientRect(), mid = b.top + b.height / 2;
  return [...c.querySelectorAll('.pk-cell')].find(x => { const r = x.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; })?.textContent; }, kind);
const done = async () => { await A.click('.pk [data-pk="done"]'); await sleep(150); return A.inputValue('#pktest'); };

// 12 hour: three wheels, the band stays put while the numbers move.
await A.evaluate(() => localStorage.setItem('picos.clock', '12'));
await open('time', '22:35');
check(await visible('.pk [data-pkcol="ap"]'), '12 hour: AM/PM wheel shown');
check(await text('.pk-head b') === '10:35 PM', `Header 10:35 PM (${await text('.pk-head b')})`);
check(await inBand('h') === '10' && await inBand('m') === '35' && await inBand('ap') === 'PM', 'Band shows 10 : 35 PM');
const b0 = await band('h'); await roll('h', 1); const b1 = await band('h');
check(b0 === b1 && b0 === 80, `Band stays in the middle while scrolling (${b0} → ${b1})`);
check(await inBand('h') === '11', 'One row down: 11');
await roll('h', 1); check(await inBand('h') === '12', 'Then 12');
await roll('h', 1); check(await inBand('h') === '1', 'After 12 comes 1 (loops)');
await roll('h', -3); check(await inBand('h') === '10', 'And back up to 10');
await roll('m', 24); check(await inBand('m') === '59', '59');
await roll('m', 1); check(await inBand('m') === '00', 'After 59 comes 00 (loops)');
await roll('m', -2); check(await inBand('m') === '58', 'Back the other way: 58');
check(await text('.pk-head b') === '10:58 PM', `Header follows the wheels (${await text('.pk-head b')})`);
// Many turns one way still keeps going (jumps back to the middle copy when it stops).
for (let k = 0; k < 6; k++) await roll('m', 60);
check(await inBand('m') === '58', 'Six full turns later, still 58');
await roll('ap', -1); check(await inBand('ap') === 'AM', 'AM/PM wheel to AM');
check(await done() === '10:58', 'Done writes 10:58');
// Tapping a number above the band rolls it in.
await open('time', '09:15');
await A.evaluate(() => { const c = document.querySelector('.pk [data-pkcol="m"]'), on = c.querySelector('.pk-cell.on'); on.previousElementSibling.click(); });
await sleep(700); await A.evaluate(() => document.querySelector('.pk [data-pkcol="m"]').dispatchEvent(new Event('scrollend'))); await sleep(100);
check(await inBand('m') === '14', `Tap the number above: 14 (${await inBand('m')})`);
check(await done() === '09:14', 'Done writes 09:14');

// 24 hour: no AM/PM, hours 00–23 and loop.
await A.evaluate(() => localStorage.setItem('picos.clock', '24'));
await open('time', '22:35');
check(!(await visible('.pk [data-pkcol="ap"]')), '24 hour: no AM/PM wheel');
check(await text('.pk-head b') === '22:35', `Header 22:35 (${await text('.pk-head b')})`);
check(await inBand('h') === '22', 'Band shows 22');
await roll('h', 2); check(await inBand('h') === '00', 'After 23 comes 00');
check(await done() === '00:35', 'Done writes 00:35');
const clockShown = await A.evaluate(() => import('./js/core.js').then(c => c.clock(new Date(2026, 0, 1, 14, 5).getTime())));
check(clockShown === '14:05', `App times in 24 hour (${clockShown})`);
await A.evaluate(() => localStorage.setItem('picos.clock', '12'));
const clock12 = await A.evaluate(() => import('./js/core.js').then(c => [c.clock(new Date(2026, 0, 1, 14, 5).getTime()), c.feedClock(Date.now() - 1)]));
check(/^02:05\sPM$/.test(clock12[0]) && /(AM|PM)$/.test(clock12[1]), `App times in 12 hour (${clock12})`);

// Calendar: always 6 rows, same height in every month.
const heights = [];
await open('date', '2026-12-15');
for (let k = 0; k < 14; k++) {
  heights.push(await A.evaluate(() => [document.querySelectorAll('.pk-day').length, Math.round(document.querySelector('.pk-cal').getBoundingClientRect().height), Math.round(document.querySelector('.pk-card').getBoundingClientRect().height)]));
  await A.click('.pk [data-pkmon="1"]'); await sleep(50);
}
check(heights.every(h => h[0] === 42), 'Every month has 42 day cells (6 rows)');
check(new Set(heights.map(h => h[1])).size === 1 && new Set(heights.map(h => h[2])).size === 1, `Calendar and card keep one height (${[...new Set(heights.map(h => h[1]))]} / ${[...new Set(heights.map(h => h[2]))]})`);
// Back to February 2027: grey days of March fill the last two rows; tapping one picks it and moves to March.
for (let k = 0; k < 14; k++) await A.click('.pk [data-pkmon="-1"]');
for (let k = 0; k < 2; k++) await A.click('.pk [data-pkmon="1"]');
check(await text('.pk-month b') === 'February 2027', `On February 2027 (${await text('.pk-month b')})`);
check(await A.locator('.pk-day.out').count() === 14, 'February 2027 (starts Monday, 28 days): 14 grey days of the next month');
await A.click('.pk-day.out >> nth=0'); await sleep(100);
check(await text('.pk-month b') === 'March 2027' && await text('.pk-day.on') === '1', 'Tap a grey day: picks 1 March and shows March');
check(await done() === '2027-03-01', 'Done writes 2027-03-01');

// Settings → General: Clock 12 / 24 hour.
await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]');
check(/Tabs, look, units and clock/.test(await text('[data-nav="set-personalize"]')), 'Settings row: Personalize (tabs, look, units and clock)');
await A.click('[data-nav="set-personalize"]'); await sleep(200);
check(!/Coming later/.test(await text('.panel:has([data-clock])')) && await visible('[data-clock="24"]'), 'Clock choice is live (no longer "coming later")');
await A.click('[data-clock="24"]'); await sleep(200);
check(await A.evaluate(() => localStorage.getItem('picos.clock')) === '24' && /14:30/.test(await text('.panel:has([data-clock])')), '24 hour picked and explained');
await A.click('[data-clock="12"]'); await sleep(200);

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
