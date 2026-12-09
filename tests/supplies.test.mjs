// Supplies list: a shared shopping list on More. Add, suggestions, tick off → Got it, tap to bring back,
// remove with Undo, duplicates, the Settings switch hides it and keeps the items, and the other phone sees it.
import { chromium } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const SHOTS = process.env.SHOTS;
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const ctxA = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: SHOTS ? 2 : 1, colorScheme: 'light', isMobile: true, hasTouch: true });
const A = await ctxA.newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
const rows = async sel => (await A.locator(sel).allTextContents()).map(s => s.replace(/[✓✕]/g, '').trim());
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const shot = async n => { if (SHOTS) await A.screenshot({ path: `${SHOTS}/${n}.png` }); };
await A.goto(URL0); await A.evaluate(() => localStorage.setItem('picos.look', 'light'));
await A.fill('#su-name', 'Baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

await A.click('[data-tab="more"]'); await sleep(300);
check(await visible('.li[data-nav="supplies"]:has-text("Supplies list")'), 'More has a Supplies list row');
await shot('1-more');
await A.click('[data-nav="supplies"]'); await sleep(300);
check(await visible('.supplies-screen h1:has-text("Supplies list")') && await visible('.empty:has-text("All stocked up")'), 'Empty list says All stocked up');
await A.fill('#sup-new', 'Wipes'); await A.click('[data-act="supadd"]'); await sleep(300);
await A.fill('#sup-new', 'Burp cloths'); await A.press('#sup-new', 'Enter'); await sleep(300);
await A.click('[data-supsugg="Diapers"]'); await sleep(300);
check(JSON.stringify(await rows('.sup-list:not(.got) .m')) === '["Wipes","Burp cloths","Diapers"]', `Added by button, Enter and suggestion (${await rows('.sup-list:not(.got) .m')})`);
check(!(await visible('[data-supsugg="Diapers"]')) && !(await visible('[data-supsugg="Wipes"]')), 'Suggestions already on the list are hidden');
check((await A.inputValue('#sup-new')) === '', 'The box empties after adding');
await A.fill('#sup-new', ' wipes '); await A.click('[data-act="supadd"]'); await sleep(300);
check((await rows('.sup-list:not(.got) .m')).length === 3 && await visible('#toast:has-text("already on the list")'), 'Same name twice: not added again');
await A.click('.sup-row:has-text("Wipes") [data-supbuy]'); await sleep(400);
check(JSON.stringify(await rows('.sup-list.got .m')) === '["Wipes"]' && await visible('#toast:has-text("Wipes ✓ got it")'), 'Tick moves it to Got it, with Undo');
await A.click('.sup-row:has-text("Diapers") [data-supbuy]'); await sleep(300);
await A.evaluate(() => document.querySelector('#toast').hidden = true);
await A.fill('#sup-new', 'Nappy cream'); await A.click('[data-act="supadd"]'); await sleep(300);
await shot('2-list');
await A.click('[data-supback]:has-text("Wipes")'); await sleep(300);
check((await rows('.sup-list:not(.got) .m')).includes('Wipes') && !(await rows('.sup-list.got .m')).includes('Wipes'), 'Tap in Got it brings it back');
await A.fill('#sup-new', 'diapers'); await A.click('[data-act="supadd"]'); await sleep(300);
check((await rows('.sup-list:not(.got) .m')).includes('Diapers') && !(await visible('.sup-list.got')), 'Typing a Got it item brings that one back (no duplicate)');
await A.click('.sup-row:has-text("Burp cloths") [data-suprm]'); await sleep(300);
check(!(await rows('.sup-list:not(.got) .m')).includes('Burp cloths'), 'Remove takes it off');
await A.click('#toast [data-toast="0"]'); await sleep(400);
check((await rows('.sup-list:not(.got) .m')).includes('Burp cloths'), 'Undo puts it back');

// The other phone sees the same list.
const famLink = await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.fid; });
const B = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
await B.goto(`${URL0}#join=${famLink}`); await sleep(800);
if (await B.locator('[data-setup="Ana Rita"]').count()) await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor(); await B.click('[data-tab="more"]'); await B.click('[data-nav="supplies"]'); await sleep(500);
check(await until(async () => (await B.locator('.sup-list:not(.got) .m').count()) === 4), 'Other phone sees the same 4 items');
await A.click('.sup-row:has-text("Wipes") [data-supbuy]'); await sleep(200);
check(await until(async () => (await B.locator('.sup-list.got .m:has-text("Wipes")').count()) === 1), 'Ticked on one phone shows Got it on the other');

// Clear Got it.
await A.click('[data-act="supclear"]'); await sleep(300);
check(!(await visible('.sup-list.got')), 'Clear the Got it list');

// Settings switch hides it, items stay.
await A.click('[data-nav="home"]'); await sleep(300);
await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-features"]'); await sleep(300);
const sw = '.switch[data-feat="supplies"]';
check(await visible(sw + '.on'), 'Settings has a Supplies list switch, on');
if (SHOTS) { await A.locator(sw).scrollIntoViewIfNeeded(); await A.evaluate(() => { window.scrollBy(0, 200); document.querySelector('#toast').hidden = true; }); await shot('3-settings'); }
await A.click(sw); await sleep(400);
for (let i = 0; i < 4 && !(await A.isVisible('.tabbar')); i++) { await A.goBack(); await sleep(300); }
check(!(await visible('[data-nav="supplies"]')), 'Switched off: no row on More');
await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-features"]'); await sleep(300); await A.click(sw); await sleep(400);
for (let i = 0; i < 4 && !(await A.isVisible('.tabbar')); i++) { await A.goBack(); await sleep(300); } await A.click('[data-nav="supplies"]'); await sleep(400);
check((await rows('.sup-list:not(.got) .m')).length === 3, 'Switched back on: items are still there');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
