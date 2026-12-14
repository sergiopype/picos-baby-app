// Supplies list: a shared shopping list on More. Add with categories, tick off → stays in Your items, ＋ brings it back,
// edit item (rename, move, delete, Undo), duplicates, the Settings switch hides it and keeps the items, and the other phone sees it.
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
check(!(await visible('[data-supsugg]')) && !(await visible('.sup-cats')), 'No preset suggestions; no category chips before typing');
await A.type('#sup-new', 'Wipes'); await sleep(200);
check(await visible('.sup-cats .chip.on:has-text("Diapers")'), 'Typing shows category chips, Diapers picked first');
check((await A.evaluate(() => document.activeElement?.id)) === 'sup-new', 'The box keeps focus when the chips appear');
await A.click('[data-act="supadd"]'); await sleep(300);
await A.type('#sup-new', 'Burp cloths'); await A.click('[data-supcat="Feeding"]'); await A.press('#sup-new', 'Enter'); await sleep(300);
await A.type('#sup-new', 'Bottle brush'); await sleep(200);
check(await visible('.sup-cats .chip.on:has-text("Feeding")'), 'The last category used is picked next time');
await A.click('[data-act="supadd"]'); await sleep(300);
check(JSON.stringify(await rows('.sup-list .m b')) === '["Wipes","Burp cloths","Bottle brush"]', `Added by button and Enter (${await rows('.sup-list .m b')})`);
check(await visible('.sup-row:has-text("Burp cloths") .sup-cat:has-text("Feeding")'), 'To buy shows each item\'s category');
check((await A.inputValue('#sup-new')) === '', 'The box empties after adding');
await A.fill('#sup-new', ' wipes '); await A.click('[data-act="supadd"]'); await sleep(300);
check((await rows('.sup-list .m b')).length === 3 && await visible('#toast:has-text("already on the list")'), 'Same name twice: not added again');
check(await visible('.sup-fold:has-text("Diapers")') && await visible('.sup-fold:has-text("Feeding"):has-text("2 · 2 on the list")'), 'Your items: one fold per category with counts');
// Tick = bought: off To buy, still in its fold with ＋.
await A.click('.sup-row:has-text("Wipes") [data-supbuy]'); await sleep(400);
check(!(await rows('.sup-list .m b')).includes('Wipes') && await visible('#toast:has-text("Wipes ✓ got it")'), 'Tick takes it off To buy, with Undo');
await A.click('[data-supfold="Diapers"]'); await sleep(300);
check(await visible('.sup-foldbody .sup-item:has-text("Wipes") [data-supback]'), 'Open fold: the item is there with ＋');
await A.click('[data-supback]'); await sleep(300);
check((await rows('.sup-list .m b')).includes('Wipes') && await visible('.sup-item:has-text("Wipes") [data-supoff]'), '＋ puts it back on To buy, ✓ while it\'s there');
const openState = await A.evaluate(() => localStorage.getItem('picos.supOpen'));
check(openState?.includes('Diapers'), 'Open folds are kept on this phone');
// New category.
await A.type('#sup-new', 'Car seat cover'); await A.click('[data-supcat="+new"]'); await sleep(200);
await A.fill('#sup-cat', 'Travel'); await A.click('[data-act="supadd"]'); await sleep(300);
check(await visible('.sup-fold:has-text("Travel")'), '＋ New makes its own category fold');
// Edit item: rename + move, Undo.
await A.click('[data-supfold="Travel"]'); await sleep(200);
await A.click('.sup-item:has-text("Car seat cover") [data-supitem]'); await sleep(300);
check(await visible('#sheet h2:has-text("Edit item")'), 'Tap an item: Edit item');
await A.fill('#sup-name', 'Car seat liner'); await A.click('#sheet [data-supicat="Home"]'); await A.click('[data-act="supitemsave"]'); await sleep(400);
check(!(await visible('.sup-fold:has-text("Travel")')) && await visible('.sup-row:has-text("Car seat liner") .sup-cat:has-text("Home")'), 'Saved: renamed, moved, empty category gone');
await A.click('#toast [data-toast="0"]'); await sleep(400);
check(await visible('.sup-row:has-text("Car seat cover") .sup-cat:has-text("Travel")'), 'Undo puts the name and category back');
await A.click('.sup-item:has-text("Car seat cover") [data-supitem]'); await sleep(300);
await A.click('[data-act="supitemdel"]'); await sleep(400);
check(!(await visible('.sup-fold:has-text("Travel")')) && await visible('#toast:has-text("deleted")'), 'Delete this item, with Undo');
await A.click('.sup-row:has-text("Burp cloths") [data-suprm]'); await sleep(300);
check(!(await rows('.sup-list .m b')).includes('Burp cloths') && await visible('.sup-fold:has-text("Feeding"):has-text("2 · 1 on the list")'), '✕ takes it off To buy, it stays in Your items');

// One 🧴 Medicine cabinet fold (Dec 14): medicines from the cabinet, supplements tagged inside it (an older supplement
// without a cabinet item gets one by itself), no separate Supplements fold.
await A.evaluate(async () => {
  const db = await import('./js/db.js'), d = new Date(); d.setMonth(d.getMonth() + 1);
  db.saveSupplement('sup-vitd', { name: 'Vitamin D drops', dose: '1 drop', perDay: 1, times: [''], paused: false, deleted: false, createdAt: Date.now() });
  db.saveItem('medicines', 'med-para', { name: 'Paracetamol syrup', strength: '', form: 'syrup', expiry: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, note: '', deleted: false });
}); await sleep(1200);
check(!(await visible('.sup-fold:has-text("Supplements")')) && await visible('.sup-fold:has-text("Medicine cabinet"):has-text("1 expires soon")'), 'One Medicine cabinet fold (expiring soon counted), no Supplements fold');
await A.click('[data-supfold="Medicine cabinet"]'); await sleep(300);
check(await until(() => visible('.sup-item:has-text("Vitamin D drops") .med-sup')), 'The older supplement got its cabinet item: Vitamin D drops with its 💊 tag');
const linked = await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.supplements.find(s => s.id === 'sup-vitd')?.medId; });
check(linked === 'sup-sup-vitd', `Supplement linked to its new cabinet item (${linked})`);
await A.click('.sup-item:has-text("Vitamin D drops") [data-suplink]'); await sleep(300);
check(await visible('.sup-row:has-text("Vitamin D drops") .sup-cat:has-text("Medicine cabinet")') && await visible('.sup-item:has-text("Vitamin D drops") [data-supoff]'), '＋ on it puts it on To buy, under Medicine cabinet');
check(await visible('.sup-item:has-text("Paracetamol syrup") .sup-warn'), 'A medicine expiring soon shows amber');
await A.click('.sup-item:has-text("Paracetamol syrup") [data-med]'); await sleep(300);
check(await visible('#sheet h2:has-text("Edit medicine")') && (await A.inputValue('#md-name')) === 'Paracetamol syrup', 'Tap a medicine: its own card opens');
await A.goBack(); await sleep(300);
await A.click('.sup-row:has-text("Vitamin D drops") [data-supbuy]'); await sleep(300);
check(await visible('#toast button:has-text("New expiry")'), 'Bought a cabinet medicine: the pop-up offers New expiry');
// A typed medicine (a prescription): Medicine cabinet category, bought → Add to cabinet with the name filled in.
await A.fill('#sup-new', 'Amoxicillin'); await sleep(200);
await A.click('[data-supcat="Medicine cabinet"]'); await A.click('[data-act="supadd"]'); await sleep(400);
check(await visible('.sup-row:has-text("Amoxicillin") .sup-cat:has-text("Medicine cabinet")'), 'Typed medicine: on To buy under Medicine cabinet');
await A.click('.sup-row:has-text("Amoxicillin") [data-supbuy]'); await sleep(300);
check(await visible('#toast button:has-text("Add to cabinet")'), 'Bought: the pop-up offers Add to cabinet');
await A.click('#toast button:has-text("Add to cabinet")'); await sleep(300);
check(await visible('#sheet h2:has-text("Add medicine")') && (await A.inputValue('#md-name')) === 'Amoxicillin', 'Add medicine opens with the name filled in');
await A.fill('#md-exp', '2027-05'); await A.click('[data-act="savemed"]'); await sleep(800);
check(await until(() => visible('.sup-item:has-text("Amoxicillin") [data-med]')), 'Now it is a cabinet medicine in the fold (shown once)');
check((await A.locator('.sup-foldbody .sup-item:has-text("Amoxicillin")').count()) === 1, 'Amoxicillin shows once');
await shot('3-health-folds');

// The other phone sees the same list.
const famLink = await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.fid; });
const B = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
await B.goto(`${URL0}#join=${famLink}`); await sleep(800);
if (await B.locator('[data-setup="Ana Rita"]').count()) await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor(); await B.click('[data-tab="more"]'); await B.click('[data-nav="supplies"]'); await sleep(500);
check(await until(async () => (await B.locator('.sup-list .m b').count()) === 2), 'Other phone sees the same 2 to buy');
await A.click('.sup-row:has-text("Wipes") [data-supbuy]'); await sleep(200);
check(await until(async () => (await B.locator('.sup-list .m b:has-text("Wipes")').count()) === 0), 'Ticked on one phone leaves To buy on the other');
await shot('2-list');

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
check((await rows('.sup-list .m b')).length === 1 && await visible('.sup-fold'), 'Switched back on: items are still there');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
