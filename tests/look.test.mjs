// Day and night look on a simulated phone: Auto (light by day, dim warm night look in the night hours: Sleep settings,
// default 8 PM to 7 AM),
// Match phone, Always light, Always night, the old "always dark" setting carrying over, and the picker.
// Run: emulator + `node scripts/serve.mjs` must be running.
import { chromium, devices } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots';
import fs from 'node:fs'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2 };
const browser = await chromium.launch();

// A phone whose clock says `time` and whose own setting is light or dark.
async function open(time, colorScheme = 'light', storage = {}) {
  const ctx = await browser.newContext({ ...phone, colorScheme });
  await ctx.clock.install({ time: new Date(time) });
  await ctx.addInitScript(s => { for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, storage);
  const p = await ctx.newPage(); p.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
  await p.goto(URL0);
  return { ctx, p };
}
const look = p => p.evaluate(() => document.documentElement.dataset.theme);
const bg = p => p.evaluate(() => getComputedStyle(document.body).backgroundColor);

// Setup once, then reuse the family on every simulated phone.
let { ctx, p } = await open('2026-12-05T14:00:00');
await p.fill('#su-name', 'Pico'); await p.fill('#su-birth', '2026-11-01'); await p.click('[data-setup="Sergio"]');
await p.locator('.now').waitFor();
const saved = await p.evaluate(() => Object.fromEntries(Object.entries(localStorage).filter(([k]) => k.startsWith('picos.'))));
check(await look(p) === 'light', 'Auto, 2 PM: light');
await ctx.close();
const base = { ...saved }; delete base['picos.look']; delete base['picos.theme'];

for (const [time, want] of [['2026-12-05T19:59:00', 'light'], ['2026-12-05T20:00:00', 'dark'], ['2026-12-06T03:00:00', 'dark'], ['2026-12-06T06:59:00', 'dark'], ['2026-12-06T07:00:00', 'light']]) {
  ({ ctx, p } = await open(time, 'light', base)); await p.locator('.now').waitFor();
  check(await look(p) === want, `Auto by default, ${time.slice(11, 16)}: ${want === 'dark' ? 'night look' : 'light'}`);
  if (time.endsWith('03:00:00')) {
    check(await bg(p) === 'rgb(14, 12, 10)', `Night look is dim and warm (${await bg(p)})`);
    await p.screenshot({ path: shots + '/night-today.png' });
    await p.click('[data-tab="health"]'); await sleep(300); await p.screenshot({ path: shots + '/night-health.png' });
    await p.click('[data-tab="home"]'); await p.click('[data-act="feed"]'); await sleep(400); await p.screenshot({ path: shots + '/night-feed-card.png' });
  }
  if (time.endsWith('14:00:00') || time.endsWith('19:59:00')) await p.screenshot({ path: shots + '/day-today.png' });
  await ctx.close();
}

// Switches by itself while the app stays open (7:59 PM → 8:01 PM).
({ ctx, p } = await open('2026-12-05T19:59:00', 'light', base)); await p.locator('.now').waitFor();
check(await look(p) === 'light', 'Open at 7:59 PM: light');
await ctx.clock.fastForward('02:01');
check(await look(p) === 'dark', 'Still open at 8:01 PM: switched to the night look by itself');
await ctx.close();

// Match phone follows the phone's own setting, day or night.
({ ctx, p } = await open('2026-12-05T14:00:00', 'dark', { ...base, 'picos.look': 'phone' }));
check(await look(p) === 'dark', 'Match phone, phone set to dark, 2 PM: night look');
await ctx.close();
({ ctx, p } = await open('2026-12-06T03:00:00', 'light', { ...base, 'picos.look': 'phone' }));
check(await look(p) === 'light', 'Match phone, phone set to light, 3 AM: light');
await ctx.close();
({ ctx, p } = await open('2026-12-06T03:00:00', 'dark', { ...base, 'picos.look': 'light' }));
check(await look(p) === 'light', 'Always light, 3 AM: light');
await ctx.close();
({ ctx, p } = await open('2026-12-05T14:00:00', 'light', { ...base, 'picos.look': 'night' }));
check(await look(p) === 'dark', 'Always night, 2 PM: night look');
await ctx.close();

// Old settings: "Dark" carries over as Always night; "Light" or "Dark at night" become Auto.
({ ctx, p } = await open('2026-12-05T14:00:00', 'light', { ...base, 'picos.theme': 'dark' }));
check(await look(p) === 'dark', 'Old "Dark" setting carries over as Always night');
await ctx.close();
({ ctx, p } = await open('2026-12-06T03:00:00', 'light', { ...base, 'picos.theme': 'light' }));
check(await look(p) === 'dark', 'Old "Light" setting becomes Auto (night look at 3 AM)');

// The picker in Settings (per phone).
await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-personalize"]');
const chips = await p.locator('[data-look]').allTextContents();
check(JSON.stringify(chips) === JSON.stringify(['Auto', 'Match phone', 'Always light', 'Always night']), `Settings: four choices (${chips})`);
check(await p.locator('[data-look="auto"].on').count() === 1, 'Auto is selected');
await p.evaluate(() => document.querySelector('.look-seg').scrollIntoView({ block: 'center' })); await p.screenshot({ path: shots + '/night-settings.png' });
await p.click('[data-look="light"]');
check(await look(p) === 'light' && await p.locator('[data-look="light"].on').count() === 1, 'Tap Always light: light at once, at 3 AM');
await p.click('[data-look="auto"]');
check(await look(p) === 'dark', 'Tap Auto: back to the night look at 3 AM');
await p.reload(); await sleep(500);
check(await look(p) === 'dark' && await p.evaluate(() => localStorage.getItem('picos.look')) === 'auto', 'Choice kept after reopening, no flash');
await ctx.close();

// Night is from 10 PM to 6 AM (Sleep settings, both phones): the look follows, already before the page draws.
{
  ({ ctx, p } = await open('2026-12-05T14:00:00', 'light', base)); await p.locator('.now').waitFor();
  const feats = await p.evaluate(async () => { const o = await import('./js/opts.js'); o.setOpt('sleep', 'nightFrom', 22); o.setOpt('sleep', 'nightTo', 6);
    await new Promise(r => setTimeout(r, 1500)); return localStorage.getItem('picos.features'); });
  await ctx.close();
  const f = JSON.parse(feats);
  for (const [time, want] of [['2026-12-05T21:30:00', 'light'], ['2026-12-05T22:00:00', 'dark'], ['2026-12-06T06:30:00', 'light']]) {
    ({ ctx, p } = await open(time, 'light', { ...base, 'picos.features': JSON.stringify(f) })); await p.locator('.now').waitFor();
    check(await look(p) === want, `Night 10 PM – 6 AM, ${time.slice(11, 16)}: ${want === 'dark' ? 'night look' : 'light'}`);
    await ctx.close();
  }
}
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
