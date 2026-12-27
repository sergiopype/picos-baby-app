// Supplement feature, on two simulated phones (local emulator, like features.test.mjs):
// set-up, Give on one phone shows on the other, green when done, Activity + edit, pause, switch off.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, colorScheme: 'light' };
const browser = await chromium.launch();
{ const nc = browser.newContext.bind(browser); browser.newContext = async o => { const c = await nc(o); await c.addInitScript(() => localStorage.setItem('picos.healthView', 'list')); return c; }; }
const A = await (await browser.newContext(phone)).newPage(), B = await (await browser.newContext(phone)).newPage();
for (const [n, p] of [['A', A], ['B', B]]) p.on('pageerror', e => { console.log(n, 'pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };

await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-family"]');
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
check(await A.locator('[data-feat="supplement"]').getAttribute('aria-checked') === 'true', 'Supplement is in Settings → Features, switched on');
await toHome(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor();

// Nothing set up yet: one line inviting to add one.
check(await visible(A, '.supline'), 'No supplements yet: home shows "Add a supplement"');
await A.screenshot({ path: shots + '/sup-home-empty.png' });

// Add Vitamin D, twice a day, due 09:00 and 21:00.
// Since Dec 14 ＋ picks from the Medicine cabinet first; ＋ New medicine adds it there and comes back.
await A.click('.supline');
check(await visible(A, '#sheet h2:has-text("Pick from the cabinet")') && (await text(A, '#sheet')).includes('The cabinet is empty'), 'Add: "Pick from the cabinet" (empty cabinet)');
await A.click('[data-act="supnewmed"]');
check(await visible(A, '#sheet h2:has-text("Add medicine")'), '＋ New medicine opens Add medicine');
await A.fill('#md-name', 'Vitamin D'); await A.fill('#md-contains', 'Cholecalciferol'); await A.click('[data-act="savemed"]');
check(await until(() => visible(A, '#sheet h2:has-text("New supplement")')) && (await text(A, '.sup-medbox')).includes('Vitamin D'), 'Saved to the cabinet, back on New supplement with Vitamin D on top');
check(!(await visible(A, '#sp-name')), 'No Name field: the name comes from the cabinet');
await A.fill('#sp-dose', '1 drop');
await A.click('[data-sp-per="2"]');
check(await A.inputValue('#sp-dose') === '1 drop' && (await text(A, '.sup-medbox')).includes('Vitamin D'), 'Dose and medicine survive picking "2 times a day"');
await sleep(250); // the card draws once more 150 ms after coming back from the cabinet
await A.fill('#sp-t0', '09:00'); await A.fill('#sp-t1', '21:00');
await A.click('[data-act="savesup"]');
await A.locator('.suprow').waitFor();
check((await A.textContent('.suprow')).includes('Vitamin D') && (await A.textContent('.suprow')).match(/not given today · (due|was due) 9:00/), 'Home: "Vitamin D · not given today · due 9:00 AM" (clock setting)');
check(await until(() => visible(B, '.suprow')), 'The other phone sees the new supplement');
check(!(await A.textContent('.tile.today')).includes('Vitamin D'), 'Handoff totals stay feeds / diapers / sleep (the supplement shows in its own card)');
await A.screenshot({ path: shots + '/sup-home-due.png' });

// B gives the first dose: A sees it.
await B.click('[data-give]');
check(await until(async () => (await A.textContent('.suprow')).match(/1 of 2 today · (next|was due) (9:00|21:00)/)), 'A sees "1 of 2 today · next 9:00 PM" after B gives');
check(!(await visible(A, '.suprow.done')), 'Not green yet with 1 of 2');
await A.click('[data-give]'); await A.click('[data-cf="yes"]'); // just given on the other phone: it asks first
check(await until(() => visible(A, '.suprow.done')), 'Second dose: the line turns green');
check(await until(() => visible(B, '.suprow.done')), 'Green on the other phone too');
check((await A.textContent('.suprow')).includes('Given'), 'Done: the button reads ✓ Given');
await sleep(500); await A.screenshot({ path: shots + '/sup-home-given.png' });

// Activity: both doses show with 💊 and a filter chip; edit the dose.
await A.click('[data-tab="more"]'); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
const icons = await A.locator('.row .ic').allTextContents();
check(icons.filter(x => x === '💊').length === 2, 'Activity shows the 2 doses');
await A.click('[data-act="filters"]');
check(await visible(A, '[data-ftype="supplement"]'), 'Activity filter has a 💊 Supplement chip');
await A.click('[data-ftype="supplement"]');
check((await A.locator('.row .ic').allTextContents()).every(x => x === '💊'), 'Supplement chip shows only doses');
await A.locator('.row').first().click();
await A.fill('#ed-dose', '2 drops'); await A.click('[data-act="saveedit"]');
check(await until(async () => (await A.textContent('.activity-screen')).includes('Vitamin D · 2 drops')), 'Editing a dose changes it in Activity');
await toHome(A);

// Tapping ✓ opens the last dose to fix a wrong tap; delete it -> back to 1 of 2.
await A.click('.sup-btn.done'); await A.click('[data-act="delete"]'); await sleep(450); await A.click('[data-act="delete"]');
check(await until(async () => (await A.textContent('.suprow')).includes('1 of 2 today')), 'Deleting a dose takes it back to 1 of 2');

// Pause hides it from home, history stays.
await A.click('.sup-manage'); await A.locator('[data-sup]').first().click();
await A.check('#sp-paused'); await A.click('[data-act="savesup"]');
check(await until(async () => (await A.textContent('.screen')).includes('Paused')), 'Manage page shows it as Paused');
await toHome(A);
check(!(await visible(A, '.suprow')) && await visible(A, '.supline'), 'Paused: gone from home');

// Until: a course that ended yesterday counts like paused, by itself.
await A.click('.supline'); // nothing active: ＋ again opens the pick card, Vitamin D is taken
check(await visible(A, '.sup-pick.off:has-text("Already a supplement")'), 'Pick card: Vitamin D shows "Already a supplement"');
await A.click('#sheet [data-act="close"]');
await A.click('[data-tab="health"]'); await A.click('.li:has-text("Supplements")');
await A.locator('[data-sup]').click(); await A.uncheck('#sp-paused');
const yday = await A.evaluate(() => { const d = new Date(Date.now() - 864e5); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
await A.fill('#sp-until', yday); await A.click('[data-act="savesup"]');
check(await until(async () => (await text(A, '.screen')).includes('Ended')), 'Until yesterday: "Ended …" on the page');
check((await text(A, '.screen')).includes('Drops') || (await text(A, '.sup-stock')).includes('🧴'), 'Its stock line from the cabinet shows');
await toHome(A);
check(!(await visible(A, '.suprow')), 'Ended: gone from home, by itself');
// The cabinet shows it once, tagged as a supplement.
await A.click('[data-tab="health"]'); await A.click('.li:has-text("Medicine cabinet")');
check(await until(async () => (await text(A, '.med-row')).includes('Vitamin D') && await visible(A, '.med-row .med-sup')), 'Cabinet: Vitamin D with its 💊 tag');
check((await text(A, '.med-row')).includes('Cholecalciferol'), 'Cabinet row shows Contains');
await toHome(A);
await A.click('[data-tab="more"]'); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
check((await A.locator('.row .ic').allTextContents()).includes('💊'), 'Paused: doses stay in Activity');
await toHome(A);

// Switch the feature off: card and records hidden, V1 home again.
await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-features"]'); await A.click('[data-feat="supplement"]'); await toHome(A);
check(!(await visible(A, '.supline')) && !(await visible(A, '.supcard')), 'Supplement off: no card on home');
check(await A.locator('.now > .tile').count() === 4 && await A.locator('.bar .act').count() === 4, 'Supplement off: V1 home layout');

console.log(fails ? `\n${fails} FAILED` : '\nALL SUPPLEMENT TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
