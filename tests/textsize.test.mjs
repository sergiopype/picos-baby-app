// Text size (Settings → Appearance): Small, Standard, Large, Extra large, per phone.
// Checks the bar, that text grows and shrinks, that the choice survives a reload (set before the page draws),
// that icons and the big buttons row keep their size, and that nothing spills off the screen at Extra large.
// Run: emulator + `node scripts/serve.mjs` must be running.
import { chromium } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, isMobile: true, hasTouch: true, colorScheme: 'light' });
const p = await ctx.newPage(); p.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
await p.goto(URL0);
await p.fill('#su-name', 'Pico'); await p.fill('#su-birth', '2026-11-01'); await p.click('[data-setup="Sergio"]');
await p.locator('.now').waitFor();

const scale = () => p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--text-scale').trim());
const bodyPx = () => p.evaluate(() => parseFloat(getComputedStyle(document.body).fontSize));
const btnH = () => p.evaluate(() => document.querySelector('.act')?.getBoundingClientRect().height);
const openAppearance = async () => { await p.click('[data-tab="more"]'); await p.click('.more-set [data-nav="settings"]'); await p.click('[data-nav="set-personalize"]'); await sleep(200); };

check(await scale() === '.92' || await scale() === '0.92', `Standard by default (--text-scale ${await scale()})`);
const std = await bodyPx(), stdBtn = await btnH();
await openAppearance();
const btns = await p.$$eval('.ts-seg .chip', b => b.map(x => x.textContent.trim()));
check(JSON.stringify(btns) === JSON.stringify(['ASmall', 'AStandard', 'ALarge', 'AExtra large']), `Bar has 4 options in order (${btns})`);
check(await p.$eval('.ts-seg .chip.on', b => b.dataset.textsize) === 'standard', 'Standard is picked');
check(!(await p.textContent('.textsize')).includes('%'), 'No % shown');
const tops = await p.$$eval('.ts-seg .chip', b => b.map(x => Math.round(x.getBoundingClientRect().top)));
check(new Set(tops).size === 1, 'All 4 on one line');

const sizes = {};
for (const id of ['small', 'standard', 'large', 'xl']) {
  await p.click(`[data-textsize="${id}"]`); await sleep(100);
  sizes[id] = await bodyPx();
  check(await p.$eval('.ts-seg .chip.on', b => b.dataset.textsize) === id, `${id} picked`);
  const t2 = await p.$$eval('.ts-seg .chip', b => b.map(x => Math.round(x.getBoundingClientRect().top)));
  check(new Set(t2).size === 1, `${id}: bar still on one line`);
}
check(sizes.small < sizes.standard && sizes.standard < sizes.large && sizes.large < sizes.xl, `Text grows Small < Standard < Large < Extra large (${Object.values(sizes)})`);
check(Math.abs(sizes.standard - std) < 0.01, 'Standard = the look before (no change for anyone who never opens it)');
check(await p.evaluate(() => localStorage.getItem('picos.textSize')) === 'xl', 'Saved on this phone');

// Reload: Extra large is there before the app draws (set in index.html).
await p.reload(); await p.locator('.now').waitFor();
check(Math.abs(await bodyPx() - sizes.xl) < 0.01, 'Extra large kept after reload');
check(Math.abs((await btnH()) - stdBtn) < 1, `Big buttons row keeps its height (${stdBtn} → ${await btnH()})`);
const settingsRow = async () => { await p.click('[data-tab="more"]'); await p.click('.more-set [data-nav="settings"]'); await sleep(150); return p.textContent('[data-nav="set-personalize"]'); };
await settingsRow(); await p.click('[data-nav="set-personalize"]'); await sleep(150);
check(await p.$eval('.ts-seg .chip.on', b => b.dataset.textsize) === 'xl', 'Personalize shows Extra large picked');

// Nothing wider than the screen at Extra large (Today, Health, More, Settings, Appearance).
const wide = () => p.evaluate(() => document.documentElement.scrollWidth);
await p.reload(); await p.locator('.now').waitFor();
check(await wide() <= 360, `today: no sideways scroll at Extra large (${await wide()})`);
for (const tab of ['health', 'more']) {
  await p.click(`[data-tab="${tab}"]`); await sleep(200);
  check(await wide() <= 360, `${tab}: no sideways scroll at Extra large (${await wide()})`);
}
await openAppearance(); check(await wide() <= 360, 'Appearance: no sideways scroll at Extra large');

// Back to Standard.
await p.click('[data-textsize="standard"]'); await sleep(100);
check(Math.abs(await bodyPx() - std) < 0.01, 'Back to Standard');

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nAll text size checks passed');
process.exit(fails ? 1 : 0);
