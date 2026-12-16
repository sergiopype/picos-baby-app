// Cancel a timer started by mistake (Dec 16): a red "Cancel this feed / sleep / pump" link at the bottom of the
// Feed card, the Sleep card and the Pump page. It asks first (Keep it / Yes, cancel), then deletes the record so
// nothing is saved; a bottle's milk goes back to its bag. The Pop-up has Undo. Diaper doesn't get one.
import { chromium } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };

const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
const live = type => A.evaluate(async t => { const { S } = await import('./js/core.js'); return S.entries.filter(e => e.type === t && !e.deleted).length; }, type);
const bagLeft = id => A.evaluate(async id => { const { S } = await import('./js/core.js'); return S.milk.find(m => m.id === id)?.left; }, id);
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };
await A.goto(URL0); await A.fill('#su-name', 'Test'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.evaluate(async () => {
  const db = await import('./js/db.js');
  await db.saveMilk('cx1', { code: 'L-301', side: 'left', container: 'bag', place: 'fridge', ml: 90, left: 90, pumpedAt: Date.now() - 36e5, note: '', deleted: false, discarded: false });
});
await sleep(800);

// ---------- Feed (breast) ----------
await A.click('.act.feed'); await sleep(300);
check(!(await visible('#sheet .cancel-run')), 'No Cancel link before a feed starts (✕ closes)');
await A.click('#sheet [data-feed="left"]'); await sleep(500);
check(await visible('#sheet .cancel-run[data-act="cancelfeed"]:has-text("Cancel this feed")'), 'Running feed: red Cancel this feed at the bottom');
const last = await A.evaluate(() => document.querySelector('#sheet .cancel-run').getBoundingClientRect().top >= document.querySelector('#sheet [data-act="stopfeeding"]').getBoundingClientRect().bottom);
check(last, 'Cancel this feed sits under Stop feeding');
await A.click('#sheet [data-act="cancelfeed"]');
check(await visible('.confirm-box:has-text("Cancel this feed?")') && await visible('.confirm-box .danger-fill:has-text("Yes, cancel")') && await visible('.confirm-box [data-cf="no"]:has-text("Keep it")'), 'It asks first: Keep it / Yes, cancel (red)');
await A.click('.confirm-box [data-cf="no"]'); await sleep(300);
check(await visible('#sheet [data-act="stopfeeding"]') && await live('feed') === 1, 'Keep it: back to the card, the feed keeps running');
await A.click('#sheet [data-feed="right"]'); await sleep(400); // two parts (Left, then Right)
await A.click('#sheet [data-act="cancelfeed"]'); await A.click('.confirm-box [data-cf="yes"]');
check(await until(async () => await live('feed') === 0), 'Yes, cancel: every part of the feed is deleted');
check(await A.locator('#sheet').isHidden() && await visible('#toast:has-text("Feed cancelled")'), 'Card closes, Pop-up says Feed cancelled');
await A.click('#toast [data-toast="0"]');
check(await until(async () => await live('feed') === 2), 'Undo brings the feed back');
await A.click('.act.feed'); await sleep(300); await A.click('#sheet [data-act="cancelfeed"]'); await A.click('.confirm-box [data-cf="yes"]');
await until(async () => await live('feed') === 0); await sleep(300);

// ---------- Feed (bottle from a bag) ----------
await A.click('.act.feed'); await sleep(300); await A.click('#sheet .bottle-btn'); await sleep(300);
if (!(await visible('#sheet [data-pick].on'))) await A.click('#sheet [data-pick]');
await sleep(200);
await A.click('#sheet [data-act="startbottle"]'); await sleep(600);
if (!(await visible('#sheet [data-act="stopbottle"]'))) { await A.click('.act.feed'); await sleep(400); }
const taken = 90 - (await bagLeft('cx1'));
check(taken > 0, `The bottle took ${taken} ml from the bag`);
check(await visible('#sheet .cancel-run[data-act="cancelfeed"]'), 'Running bottle: Cancel this feed');
await A.click('#sheet [data-act="cancelfeed"]');
check(await visible('.confirm-box:has-text("goes back to its bag")'), 'Bottle: the pop-up says the milk goes back');
await A.click('.confirm-box [data-cf="yes"]');
const okB = await until(async () => await live('feed') === 0 && await bagLeft('cx1') === 90);
check(okB, `Bottle deleted and its milk is back in the bag (${await live('feed')} feeds, bag ${await bagLeft('cx1')} ml)`);

// ---------- Sleep ----------
await A.click('.act.sleep'); await sleep(500);
await A.click('.act.sleep'); await sleep(400);
check(await visible('#sheet .cancel-run[data-act="cancelsleep"]:has-text("Cancel this sleep")'), 'Sleep card: Cancel this sleep');
await A.click('#sheet [data-act="cancelsleep"]');
check(await visible('.confirm-box:has-text("Cancel this sleep?")'), 'Sleep: asks first');
await A.click('.confirm-box [data-cf="yes"]');
check(await until(async () => await live('sleep') === 0), 'Sleep deleted');
check(await visible('.act.sleep:not(.running)') || !(await visible('.act.sleep [data-timer]')), 'Sleep button is back to start');

// ---------- Diaper: no Cancel ----------
await A.click('.act.diaper'); await sleep(300);
check(!(await visible('#sheet .cancel-run')), 'Diaper card has no Cancel link (✕ closes, nothing saved yet)');
await A.click('#sheet [data-act="close"]');

// ---------- Pump ----------
await A.click('.act.pump'); await sleep(500); await A.click('.act.pump'); await sleep(500);
check(await visible('#sheet .pumpsave.wide') && await visible('#sheet .cancel-run[data-act="discardsession"]:has-text("Cancel this pump")'), 'Pump page: Save full width, Cancel this pump under it');
await A.click('#sheet [data-act="discardsession"]');
check(await visible('.confirm-box:has-text("No bags go into Milk stock")'), 'Pump: asks first');
await A.click('.confirm-box [data-cf="yes"]');
check(await until(async () => await live('pumpsession') === 0), 'Pump session deleted');

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
process.exit(fails ? 1 : 0);
