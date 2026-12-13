// Dec 9 layout: Milk stock tab, Reports inside More (Activity first), Baby care above Daily checks,
// time chips with "Pick a time" on Diaper/Feed, diaper extras showing, and "Which were given?" for 2+ supplements.
import { chromium, devices } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const A = await (await browser.newContext({ ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, colorScheme: 'light' })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = sel => A.locator(sel).count().then(n => n > 0);
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async () => { await A.goto(URL0); await A.locator('.now').waitFor(); await sleep(400); };
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// Tabs, More, Reports.
const tabs = await A.locator('.tabbar .tab').evaluateAll(b => b.map(x => x.dataset.tab));
check(JSON.stringify(tabs) === '["home","health","milestones","stock","more"]', `Tabs (${tabs})`);
await A.click('[data-tab="stock"]'); await sleep(300);
check(await visible('.tab.on[data-tab="stock"]') && await visible('h1:has-text("Milk stock")') && !(await visible('.topbar [data-nav="home"]')), 'Milk stock opens as a tab');
await A.click('[data-tab="more"]'); await sleep(300);
const firstBtn = await A.locator('.screen > .actbtn, .screen > .list .li').first().getAttribute('data-nav');
check(firstBtn === 'activity', 'More: Activity is the first button');
await A.click('[data-nav="reports"]'); await sleep(300);
check(await visible('.reports-screen') && !(await visible('.reports-screen [data-nav="activity"]')), 'Reports page from More, no Activity detail row');
await A.click('[data-nav="rhythm"]'); await sleep(300); await A.goBack(); await sleep(300);
check(await visible('.reports-screen'), 'Back from Daily rhythm returns to Reports');
await A.goBack(); await sleep(300);
check(await visible('[data-nav="activity"]'), 'Back again returns to More');

// Today order.
await toHome();
const order = await A.locator('.section-label').allTextContents();
check(order.findIndex(t => /Baby care/.test(t)) < order.findIndex(t => /Daily checks/.test(t)), 'Baby care above Daily checks');

// Diaper: chips and extras.
await A.click('.bar [data-act="diaper"]'); await sleep(300);
const chips = (await A.locator('#sheet [data-offset]').allTextContents()).map(s => s.trim());
check(JSON.stringify(chips) === '["5 min","10 min","15 min","Pick a time"]', `Diaper chips (${chips})`);
check(await A.locator('#sheet [data-dflag]').count() === 5 && !(await visible('#sheet [data-dflag].on')), 'Leak, Blowout, Rash, Red marks, Accident showing, none picked');
await A.click('#sheet [data-offset="pick"]'); await sleep(200);
check(await visible('.pk .pk-card'), 'Pick a time opens the app picker');
// Pick a time one hour ago, typed straight into the hidden box (the picker writes the same).
const hhmm = await A.evaluate(() => { const d = new Date(Date.now() - 36e5); return d.toTimeString().slice(0, 5); });
await A.evaluate(v => { document.querySelector('.pk')?.remove(); const i = document.querySelector('#tc-pick'); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, hhmm);
await sleep(200);
check(await visible('#sheet [data-offset="unpick"].on'), `The chip shows the picked time (${await text('#sheet [data-offset="unpick"]')})`);
await A.click('#sheet [data-offset="unpick"]'); await sleep(150);
check(!(await visible('#sheet .chip.on[data-offset]')), 'Tapping the picked time again un-picks it');
await A.evaluate(v => { const i = document.querySelector('#tc-pick'); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, hhmm); await sleep(150);
await A.click('#sheet [data-offset="5"]'); await A.click('#sheet [data-offset="5"]'); await sleep(150);
check(!(await visible('#sheet [data-offset="5"].on')), 'Tapping 5 min twice goes back to now');
await A.evaluate(v => { const i = document.querySelector('#tc-pick'); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, hhmm); await sleep(150);
const oneLine = await A.evaluate(() => { const cs = [...document.querySelectorAll('#sheet .timeline-chips.fit .chip')]; return new Set(cs.map(c => Math.round(c.getBoundingClientRect().top))).size === 1 && cs.every(c => c.getBoundingClientRect().right <= innerWidth); });
check(oneLine, 'Time chips sit on one line inside the screen');
await A.click('#sheet [data-diaper="wet"]'); await sleep(500);
check(await A.evaluate(async () => { const { S } = await import('./js/core.js'); const e = S.entries.find(x => x.type === 'diaper'); return e && Math.abs(Date.now() - 36e5 - e.start) < 2 * 6e4; }), 'Diaper saved at the picked time');
const later = await A.evaluate(async () => { const { pickedTime } = await import('./js/core.js'); const now = new Date(2026, 11, 9, 1, 0).getTime(); return (now - pickedTime('23:30', now)) / 6e4; });
check(later === 90, `A time later than now counts as yesterday (${later} min ago)`);

// Supplements: 2+ → one button and "Which were given?".
await A.evaluate(async () => { const db = await import('./js/db.js'); const now = Date.now();
  await db.saveSupplement('s1', { name: 'Vitamin D', perDay: 1, deleted: false, createdAt: now });
  await db.saveSupplement('s2', { name: 'Iron', perDay: 1, deleted: false, createdAt: now + 1 }); });
await sleep(1000);
await toHome();
check(await until(() => visible('.supcard.multi [data-act="supgive"]:has-text("Give")')), 'Two supplements: one Give button');
await A.click('[data-act="supgive"]'); await sleep(300);
check(await A.locator('#sheet [data-givepick]').count() === 2 && await visible('#sheet [data-act="supconfirm"][disabled]'), '"Which were given?" lists both, Confirm waits for a tick');
await A.check('#sheet [data-givepick="s1"]'); await sleep(200); await A.click('#sheet [data-act="supconfirm"]'); await sleep(600);
check(await until(() => visible('.supcard.multi [data-act="supgive"]:has-text("1 of 2")')), 'Button shows "1 of 2"');
await A.click('[data-act="supgive"]'); await sleep(300);
check(await visible('#sheet [data-givepick="s1"]:disabled:checked'), 'Given one shows ticked and locked');
await A.check('#sheet [data-givepick="s2"]'); await sleep(200); await A.click('#sheet [data-act="supconfirm"]'); await sleep(600);
check(await until(() => visible('.supcard.multi [data-act="supgive"]:has-text("✓ Given")')), 'Both given: "✓ Given"');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
