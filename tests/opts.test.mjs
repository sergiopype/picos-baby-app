// Feature settings, one shared pattern (opts.js): every settings page is drawn from the feature's options in the
// same order (Simple·Detailed, Show, How it works, Extras); per-phone values stay on the phone, shared ones reach
// the other phone; "Night is from … to …" on Sleep settings moves the whole app's night.
// Run: emulator + `node scripts/serve.mjs` must be running.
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
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);
const page = (p, id) => p.evaluate(async id => { const c = await import('./js/core.js'); c.S.featPage = id; c.S.view = 'feature'; c.render(); }, id);

await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-family"]');
const link = (await A.textContent('#invite')).trim();
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]'); await B.locator('.now').waitFor();

// Sleep settings: How it works (both phones). The night hours moved to Settings → Baby (Dec 26): a line points there.
await page(A, 'sleep'); await sleep(300);
const heads = await A.locator('.opt-sec .opt-h h3').allTextContents();
check(heads.includes('How it works') && await visible(A, '.opt-sec:has(h3:text("How it works")) .opt-sc:text("Both phones")'), `Sleep settings: How it works, Both phones (${heads})`);
check(!(await A.locator('[data-opt^="sleep|nightFrom"]').count()) && /Night hours: 8 PM – 7 AM\. Change them in Settings → Baby/.test(await A.textContent('.screen')), 'Sleep settings: no night chips, a line "Night hours: 8 PM – 7 AM. Change them in Settings → Baby."');
check(!(await visible(A, '.opt-seg')), 'No Simple · Detailed when a page has nothing to hide');
await A.screenshot({ path: shots + '/opts-sleep.png' });
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = 'set-baby'; c.render(); }); await sleep(300);
check(await visible(A, '.night-hours h3:text("Night hours")') && await visible(A, '.night-hours [data-opt="sleep|nightFrom|20"].on') && await visible(A, '.night-hours [data-opt="sleep|nightTo|7"].on'), 'Settings → Baby: 🌙 Night hours, 8 PM to 7 AM to start');
await A.click('[data-opt="sleep|nightFrom|22"]'); await A.click('[data-opt="sleep|nightTo|6"]'); await sleep(300);
check(await visible(A, '[data-opt="sleep|nightFrom|22"].on') && await A.evaluate(async () => (await import('./js/logic.js')).nightText()) === '10 PM – 6 AM', 'Picked 10 PM – 6 AM: the app\'s night moves');
check(await until(() => B.evaluate(async () => (await import('./js/logic.js')).nightText() === '10 PM – 6 AM')), 'The other phone gets the same night');
const sl = await A.evaluate(async () => { const L = await import('./js/logic.js'); const d = new Date(2026, 11, 5, 21, 0).getTime(); return [L.dayOrNight(d), L.dayOrNight(d + 3600e3)]; });
check(sl[0] === 'day' && sl[1] === 'night', `A sleep at 9 PM is Day, at 10 PM Night (${sl})`);
await A.click('[data-opt="sleep|nightFrom|20"]'); await A.click('[data-opt="sleep|nightTo|7"]'); await sleep(200);

// The existing settings moved into the pattern: per phone vs both phones.
await page(A, 'supplement'); await sleep(300);
check(await visible(A, '.opt-sec:has(h3:text("Show")) .opt-sc:text("This phone")') && await visible(A, '[data-opt="supplement|view|list"].on') && await A.locator('[data-opt^="supplement|today"]').count() === 0, 'Supplement: Show (This phone) → View, List picked; no Show on Today here');
await A.click('[data-opt="supplement|view|tiles"]'); await sleep(200);
check(await visible(A, '[data-opt="supplement|view|tiles"].on'), 'Tiles picked');
await page(B, 'supplement'); await sleep(300);
check(await visible(B, '[data-opt="supplement|view|list"].on'), 'The other phone keeps its own View (per phone)');
await A.click('[data-opt="supplement|view|list"]');
await page(A, 'tummy'); await sleep(300);
await A.click('[data-opt="tummy|goal|30"]'); await sleep(200);
check(await until(() => B.evaluate(async () => (await import('./js/core.js')).S.features?.goal?.tummy === 30)), 'Tummy daily goal (How it works) reaches the other phone');
await page(A, 'colostrum'); await sleep(300);
check(await visible(A, '[data-opt^="colostrum|container|"] ') && await visible(A, '.opt-row:has([data-opt^="colostrum|container"]) .opt-sc:text("This phone")'), 'Colostrum: Usually collected in is marked This phone inside How it works');
check(await visible(A, '#app :text("Good to know")'), 'Colostrum keeps Good to know under its options');

// Simple · Detailed (per phone): a made-up page with a 'd' tick.
const sd = await A.evaluate(async () => {
  const o = await import('./js/opts.js');
  o.defineOptions('zz', [{ id: 'a', part: 'show', kind: 'tick', label: 'A', def: 'd' }, { id: 'b', part: 'extra', kind: 'switch', label: 'B', def: false }]);
  const r = [o.opt('zz', 'a'), o.optionsHtml('zz').includes('opt-seg')];
  o.setMode('zz', 'simple'); r.push(o.opt('zz', 'a'));
  o.setOpt('zz', 'a', true); r.push(o.opt('zz', 'a'));
  o.setMode('zz', 'detailed'); o.setMode('zz', 'simple'); r.push(o.opt('zz', 'a')); o.setMode('zz', 'detailed');
  r.push(o.opt('zz', 'b')); return r;
});
check(JSON.stringify(sd) === '[true,true,false,true,false,false]', `Simple hides 'd' ticks, a tick can still be picked, switching mode resets it, Extras start off (${sd})`);

console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
