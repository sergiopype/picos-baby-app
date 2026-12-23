// The Dec 2026 flight-notes batch on one simulated phone (local emulator): big buttons only on Today,
// long-press multi-select delete with Undo, diaper extras, the running Tummy time card, Face / Ear & nose /
// Cord care (Cord fell off ends it), and the Play feature (off until switched on).
import { chromium, devices } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, colorScheme: 'light' };
const browser = await chromium.launch();
const A = await (await browser.newContext(phone)).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = (sel) => A.locator(sel).count().then(n => n > 0);
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async () => { await A.goto(URL0); await A.locator('.now').waitFor(); };

await A.goto(URL0);
await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();

// Big buttons only on Today.
check(await A.isVisible('.bar .act.feed'), 'Today: the four big buttons');
await A.click('[data-tab="health"]'); await sleep(200);
check(!(await visible('.bar')), 'Health: no big buttons, just the tab bar');
await A.click('[data-tab="more"]'); await sleep(200);
check(!(await visible('.bar')), 'More: no big buttons');

// Diaper extras: folded, then Leak picked, saved and shown.
await toHome(); await A.click('[data-act="diaper"]');
// Batch 1 (Dec 23): "Anything else?" is one folded row again; one tap shows the chips.
check(await A.isVisible('[data-dmore]') && !(await A.locator('[data-dflag]').count()), 'Diaper card: Anything else? folded in one row');
await A.click('[data-dmore]');
check(await A.locator('[data-dflag]').count() === 5 && !(await visible('[data-dflag].on')), 'Diaper card: Leak, Blowout, Rash, Red marks, Accident showing, none picked');
await A.click('[data-dflag="leak"]');
check(await A.isVisible('[data-dflag="leak"].on'), 'Leak picked');
await A.click('[data-diaper="wet"]');
check(await until(async () => (await text('.tile.diaper')).includes('Wet · Leak')), 'Saved: handoff shows "Wet · Leak"');

// Tummy time running: the card gets its colour.
await A.click('[data-act="tummy"]');
check(await until(() => visible('.dc.tummycard.running')), 'Tummy time running: card marked running');
const bg = await A.locator('.dc.tummycard.running').evaluate(e => getComputedStyle(e).boxShadow);
check(bg && bg !== 'none', 'Running card has a frame');
await A.click('[data-act="tummy"]');

// Baby care: six cells; Cord fell off ends the Cord cell.
await toHome();
const cells = await A.locator('.wk b').allTextContents();
check(JSON.stringify(cells) === JSON.stringify(['Bath', 'Massage', 'Nails', 'Face', 'Ear & nose', 'Cord']), `Baby care: six cells (${cells})`);
await A.click('[data-care="face"]');
check(await until(async () => (await text('.wk.care-face')).includes('today ✓')), 'Face: one tap logs it (today ✓)');
await A.click('[data-care="cord"]');
check(await until(() => visible('#toast button:has-text("Cord fell off")')), 'After Cord care: the popup offers "Cord fell off"');
await A.click('#toast button:has-text("Cord fell off")');
check(await until(async () => !(await visible('.wk.care-cord'))), 'Cord fell off: the Cord cell is gone');
check(await A.locator('.wk').count() === 5, 'Five cells left');

// Play: off at first; on → card in Daily checks, page logs with one tap.
check(!(await visible('.playcard')), 'Play is off until switched on');
await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-features"]'); await A.click('[data-feat="play"]');
await sleep(1500); // let the switch reach the database before reloading
await toHome();
check(await visible('.playcard') && (await text('.playcard')).includes('Nothing yet today'), 'Play on: card in Daily checks');
await A.evaluate(() => document.querySelector('.playcard').click()); await A.locator('[data-play]').first().waitFor();
check(await A.locator('[data-play]').count() === 6, 'Play page: six activities');
await A.evaluate(() => document.querySelector('[data-play="mirror"]').click());
check(await until(async () => (await visible('.screen .list')) && (await text('.screen .list')).includes('Mirror play')), 'Mirror play logged, listed under Today');
await toHome();
check(await until(async () => (await text('.playcard')).includes('1 today') && (await text('.playcard')).includes('Mirror play')), 'Card: "1 today", last Mirror play');

// Multi-select in Activity: long press, pick two more, delete twice, Undo.
await A.click('[data-tab="more"]'); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
const n0 = await A.locator('.row[data-edit]').count();
await sleep(300); // let the list settle (a sync redraw can swap the rows)
const r0 = A.locator('.row[data-edit]').nth(0), box = await r0.boundingBox();
await A.mouse.move(box.x + 40, box.y + 10); await A.mouse.down(); await sleep(700); await A.mouse.up(); await sleep(150);
check(await until(() => visible('.selbar')) && (await text('.selbar h1')) === '1 selected', 'Long press: "1 selected"');
await A.locator('.row[data-edit]').nth(1).click(); await A.locator('.row[data-edit]').nth(2).click();
check((await text('.selbar h1')) === '3 selected', 'Tap two more: "3 selected"');
await A.click('[data-act="seldel"]');
check((await text('[data-act="seldel"]')).includes('Tap again'), 'Delete asks once');
await A.click('[data-act="seldel"]');
check(await until(async () => (await A.locator('.row[data-edit]').count()) === n0 - 3), 'Three records deleted');
await A.click('#toast [data-toast="0"]');
check(await until(async () => (await A.locator('.row[data-edit]').count()) === n0), 'Undo brings them back');

console.log(fails ? `\n${fails} FAILED` : '\nALL FLIGHT-NOTES TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
