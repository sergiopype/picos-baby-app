// "+ Past record": logging a feed, sleep, pump (and the rest) after it happened, with no timers.
// The + on the Feed, Sleep and Pump cards and on Last 24 hours; records get manual: true (✍️ Manual input).
import { chromium, devices } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const A = await (await browser.newContext({ ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, colorScheme: 'light' })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = sel => A.locator(sel).count().then(n => n > 0);
const entries = () => A.evaluate(() => import('./js/core.js').then(c => c.all().map(e => ({ ...e }))));
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// ---------- Feed card: the + and Past feed ----------
await A.click('.act.feed'); await sleep(300);
// Batch 1 (Dec 23): cards have a "＋ Add a past feed" link; the round + stays on pages.
check(await A.locator('#sheet .pastlink').isVisible() && !(await A.locator('#sheet .pastfab').count()), 'Feed card has the "+ Add a past feed" link, no round button');
check((await A.locator('#sheet .pastlink').textContent()).includes('Add a past feed'), 'It says Add a past feed');
check(await visible('#sheet [data-offset="5"]'), 'Feed card keeps its 5 / 10 / 15 chips');
await A.click('#sheet .pastlink'); await sleep(300);
check(await visible('#sheet h2:has-text("Past feed")') && await visible('#sheet .pastbanner:has-text("Manual input")'), 'Past feed opens with the ✍️ Manual input line');
check(await visible('#sheet [data-offset="60"]') && !(await visible('#sheet [data-offset="5"]')), 'Past chips: 15 / 30 min / 1 h ago');
await A.click('[data-act="savepastfeed"]'); await sleep(200);
check(await visible('#toast:has-text("Tick a side")'), 'Saving with nothing ticked says what is missing');
await A.click('[data-pside="left"]'); await A.click('[data-pmin="left:10"]');
await A.click('[data-pside="right"]'); await A.click('[data-pmin="right:unsure"]');
check(await visible('[data-pfirst="right"]'), 'Both sides ticked: "Which side first?" shows');
await A.click('[data-pfirst="right"]'); await A.click('[data-offset="60"]'); await sleep(150);
await A.click('[data-act="savepastfeed"]'); await sleep(500);
check(await visible('#sheet[hidden]') && await visible('#toast:has-text("Past feed saved")'), 'Saved, card closed, pop-up says so');
let es = await entries();
const parts = es.filter(e => e.type === 'feed' && e.manual).sort((a, b) => a.start - b.start);
const hourAgo = Date.now() - 3600e3;
check(parts.length === 2 && parts[0].kind === 'right' && parts[1].kind === 'left', 'Two parts, Right first then Left');
check(Math.abs(parts[0].start - hourAgo) < 90e3 && parts[0].end === parts[0].start, 'Right started 1 h ago, no minutes (Not sure)');
check(parts[1].end - parts[1].start === 10 * 60e3 && parts.every(p => p.open === false), 'Left 10 min, nothing left open');
check(await visible('.feed:has-text("next: Right")') || await visible('.hrow:has-text("Right")'), 'Next side follows the last part (Right)');

// Bottle: Formula, made − left over = eaten
await A.click('.act.feed'); await A.click('#sheet .pastlink'); await sleep(250);
await A.click('[data-act="pastbottle"]'); await A.click('[data-src="other"]'); await sleep(150);
check(await visible('#sheet .amount .label:has-text("Made")') && await visible('#sheet [data-src="other"]:has-text("Formula")'), 'Bottle: Formula with Made');
await A.click('[data-plstep="5"]'); await A.click('[data-plstep="5"]'); await sleep(150);
const made = await A.evaluate(() => import('./js/core.js').then(c => c.S.sheet.target));
await A.click('[data-act="savepastfeed"]'); await sleep(500);
es = await entries();
const fb = es.find(e => e.kind === 'bottle' && e.manual);
check(fb && fb.source === 'other' && fb.preparedMl === made && fb.ml === made - 10 && fb.leftoverMl === 10, `Formula bottle saved: made ${made}, ate ${made - 10}`);

// ---------- Last 24 hours: tag, + and Add a past record ----------
await A.click('.handoff, .hand, [data-nav="last24"]').catch(() => {});
await sleep(300);
if (!(await visible('.last24-screen'))) { await A.evaluate(() => import('./js/core.js').then(c => { c.S.view = 'last24'; c.render(); })); await sleep(300); }
check(await visible('.last24-screen .l24-r .l24-mi[aria-label="Manual input"]'), 'Last 24 hours shows ✍️ (Manual input) on those records');
check(await A.locator('#app .pastfab').isVisible(), 'Last 24 hours has the + Past record');
await A.click('#app .pastfab'); await sleep(300);
check(await visible('#sheet h2:has-text("Add a past record")'), '+ opens Add a past record');
check(!(await A.locator('#app .pastfab').isVisible()), 'The page + hides while a card is open');
for (const n of ['Feed', 'Sleep', 'Pump', 'Diaper']) check(await visible(`#sheet .pastgrid .big-choice:has-text("${n}")`), `Add a past record lists ${n}`);

// Diaper from the list: its own card, marked past
await A.click('#sheet .big-choice:has-text("Diaper")'); await sleep(300);
check(await visible('#sheet .pastbanner') && await visible('#sheet [data-offset="30"]'), 'Diaper card opens with the ✍️ line and past chips');
await A.click('#sheet [data-offset="30"]'); await A.click('#sheet [data-diaper="wet"]'); await sleep(500);
es = await entries();
const dia = es.find(e => e.type === 'diaper');
check(dia && dia.manual === true && Math.abs(dia.start - (Date.now() - 30 * 60e3)) < 90e3, 'Diaper saved 30 min ago as Manual input');

// Tummy time from the list
await A.click('#app .pastfab'); await sleep(250);
if (await visible('#sheet .big-choice:has-text("Tummy time")')) {
  await A.click('#sheet .big-choice:has-text("Tummy time")'); await sleep(250);
  await A.click('[data-pomin="10"]'); await A.click('[data-act="savepastone"]'); await sleep(500);
  es = await entries();
  const tt = es.find(e => e.type === 'tummy');
  check(tt && tt.manual && tt.end - tt.start === 10 * 60e3, 'Past tummy time saved, 10 min');
} else check(true, 'Tummy time is off (skipped)');

// ---------- Past pump from the list: the normal Pump page + Started ----------
await A.click('#app .pastfab'); await sleep(250);
await A.click('#sheet .big-choice:has-text("Pump")'); await sleep(300);
check(await visible('#sheet h2:has-text("Past pump")') && await visible('#sheet [data-offset="60"]') && await visible('#sheet [data-act="savepump"]'), 'Past pump = Pump page with Started chips');
check(!(await visible('#sheet .pastlink')), 'No past link on the Past pump page itself');
await A.fill('[data-pin="left.ml"]', '60'); await A.locator('[data-pin="left.ml"]').dispatchEvent('input'); await sleep(100);
await A.click('#sheet .pside'); await sleep(200);
if (await visible('[data-pstore="left"]')) { await A.click('[data-pstore="left"]'); await sleep(200); }
await A.click('[data-offset="60"]'); await sleep(150);
await A.click('[data-act="savepump"]'); await sleep(900);
es = await entries();
const pp = es.find(e => e.type === 'pump' && e.kind === 'left');
check(pp && pp.manual && pp.ml === 60 && Math.abs(pp.start - hourAgo) < 120e3 && pp.end - pp.start === 15 * 60e3, 'Past pump saved 1 h ago, 15 min, 60 ml, Manual input');
check(!es.some(e => e.type === 'pumpsession'), 'No timer session left behind');
const bag = await A.evaluate(() => import('./js/core.js').then(c => c.S.milk.find(m => m.ml === 60)));
check(!!bag, 'Its bag is in Milk stock');
await A.click('#sheet [data-act="close"]').catch(() => {}); await sleep(300);

// ---------- Sleep: tapping + right after starting removes the accidental timer ----------
await A.evaluate(() => import('./js/core.js').then(c => { c.S.view = 'home'; c.render(); })); await sleep(300);
await A.click('.act.sleep'); await sleep(400); await A.click('.act.sleep'); await sleep(400); // first tap starts the timer, the second opens the card
check(await A.locator('#sheet .pastlink').isVisible(), 'Sleep card has the + Add a past sleep link');
await A.click('#sheet .pastlink'); await sleep(400);
es = await entries();
check(!es.some(e => e.type === 'sleep' && e.end == null), 'The sleep just started is removed');
check(await visible('#sheet h2:has-text("Past sleep")') && await visible('#toast:has-text("Sleep timer removed")'), 'Past sleep opens, pop-up offers Undo');
await A.click('[data-act="savepastsleep"]'); await sleep(500);
es = await entries();
const sl = es.find(e => e.type === 'sleep' && e.manual);
check(sl && sl.end - sl.start === 3600e3 && sl.period, 'Past sleep saved: 1 h, with day/night');

// ---------- Pump page of a real session: + turns it into a past pump ----------
await A.click('.act.pump'); await sleep(300); await A.click('.act.pump'); await sleep(400);
check(await A.locator('#sheet .pastlink').isVisible(), 'Pump page (after stop) has the + Add a past pump link');
await A.click('#sheet .pastlink'); await sleep(300);
check(await visible('#sheet h2:has-text("Past pump")') && await visible('#sheet [data-offset="30"]'), 'It becomes Past pump with Started chips');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
