// 🍯 Colostrum (Dec 13 2026): the button in Pump's place, the card (Left / Right in 0.1 ml, storage like Pump,
// today's syringe, Other), Milk stock › Colostrum, giving it in the Feed card, "Colostrum is gone" with the
// notice and Pump back, the settings, and the rules in logic.js.
import { chromium } from 'playwright';
import * as L from '../app/js/logic.js';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };

// ---------- Rules (no browser) ----------
const H = 3600e3, now = Date.now();
check(L.coloCode('left', 7) === 'CL-007' && L.coloCode('both', 3) === 'CLR-003' && L.bagCodes('CR-002', [{ place: 'freezer' }])[0] === 'CR-002-C', 'Codes: CL-007, CLR-003, CR-002-C (C in front of the milk format)');
check(L.milkExpiry({ colostrum: true, place: 'fridge', pumpedAt: now }) === now + 48 * H && L.milkExpiry({ colostrum: true, place: 'fridge', pumpedAt: now, fridgeHours: 120 }) === now + 120 * H, 'Fridge: 48 h from the first drop, or the hours set');
check(L.milkExpiry({ colostrum: true, place: 'thawed', pumpedAt: now - 9e9, thawedAt: now }) === now + 24 * H, 'Defrosted colostrum: ready at once, 24 h');
check(L.milkExpiry({ colostrum: true, place: 'room', pumpedAt: now }) === now + 4 * H, 'Room temp: 4 h');
const stock = [{ id: 'a', colostrum: true, side: 'left', place: 'fridge', pumpedAt: now - 2 * H, left: 0.3, ml: 0.3 },
  { id: 'b', colostrum: true, side: 'left', place: 'fridge', pumpedAt: now - 30 * H, left: 0.4, ml: 0.4 },
  { id: 'c', colostrum: true, side: 'right', place: 'freezer', pumpedAt: now - 5 * H, left: 0.2, ml: 0.2 },
  { id: 'm', side: 'left', place: 'fridge', pumpedAt: now - H, left: 60, ml: 60 }];
check(L.coloOpenFor(stock, 'left', now)?.id === 'a' && !L.coloOpenFor(stock, 'right', now), "Today's syringe: same side, fridge or room, first drop under 24 h (not frozen)");
check(L.bottleStock(stock).every(x => !x.p.colostrum) && L.autoPick(stock, 100).every(id => id === 'm'), 'Bottles never pick colostrum');
const sum = L.coloSummary(stock, [{ type: 'colostrum', kind: 'left', ml: 0.5 }, { type: 'colostrum', kind: 'done', ml: 9 }, { type: 'colostrum', kind: 'right', ml: 0.4 }]);
check(sum.count === 3 && sum.kinds.syringe === 3 && sum.stockMl === 0.9 && sum.totalMl === 0.9 && sum.oldest === now - 30 * H, 'Summary: containers by kind, ml so far, oldest');
check(L.coloStock(stock).map(x => x.p.id).join('') === 'bca', 'Feed list: oldest first');

// ---------- In the app ----------
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 384, height: 832 }, colorScheme: 'light' });
const A = await ctx.newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
const milk = () => A.evaluate(async () => (await import('./js/core.js')).S.milk.filter(p => p.colostrum).map(p => ({ ...p })));
const entries = () => A.evaluate(async () => (await import('./js/core.js')).all().map(e => ({ ...e })));
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

check(!(await visible('.bar [data-act="colo"]')) && await visible('.bar [data-act="pump"]'), 'Off by default: Pump in its place');
await A.click('[data-tab="more"]'); await sleep(200); await A.click('.more-set [data-nav="settings"]'); await sleep(200); await A.click('[data-nav="set-features"]'); await sleep(300);
check(await visible('#app :text("Colostrum")'), 'Settings → Features lists Colostrum');
await A.evaluate(async () => (await import('./js/features.js')).setOn('colostrum', true));
await A.click('[data-tab="home"]').catch(() => {}); await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = 'home'; c.render(); }); await sleep(400);
check(await visible('.bar [data-act="colo"]') && !(await visible('.bar [data-act="pump"]')), 'On: Colostrum sits in Pump\'s place');
check((await A.locator('.bar .act').count()) === 4, 'Still 4 Big buttons');

// Card: no timer, Left / Right in 0.1 ml
await A.click('.bar [data-act="colo"]'); await sleep(300);
check(await visible('#sheet h2:has-text("Colostrum")') && await visible('#sheet [data-offset="5"]'), 'One tap opens the card (no timer), with the time chips');
check(!(await A.locator('#sheet [data-act="savecolo"]').isEnabled()), 'Save is off until there are ml');
for (let i = 0; i < 3; i++) await A.click('[data-costep="left:1"]');
check(await A.inputValue('[data-coin="left"]') === '0.3', '＋ adds 0.1 ml (3 taps = 0.3)');
await A.click('[data-act="savecolo"]'); await sleep(300);
check(await visible('.confirm:has-text("Choose where the colostrum goes")'), 'Saving without storage asks where it goes');
await A.click('.confirm [data-cf]'); await sleep(150);
check(await visible('#sheet [data-coplace="left:fridge"]') && await visible('#sheet [data-cocont="left:collector"]') && await visible('#sheet [data-cocont="left:other"]'), 'Storage: Room temp / Fridge / Freezer and Syringe / Collector / Other');
await A.click('[data-act="savecolo"]'); await sleep(1500);
check(await visible('#sheet .label-card:has-text("CL-001-B")'), 'Saved: the code to write (CL-001-B)');
await A.click('#sheet [data-act="close"]'); await sleep(300);
let m = await milk();
check(m.length === 1 && m[0].ml === 0.3 && m[0].place === 'fridge' && m[0].container === 'syringe' && m[0].fridgeHours === 48, 'A syringe in the fridge, 0.3 ml, 48 h');

// Today's syringe: added to it
await A.click('.bar [data-act="colo"]'); await sleep(250);
await A.click('[data-costep="left:1"]'); await A.click('[data-costep="left:1"]'); await A.click('[data-costore="left"]'); await sleep(150);
check(await visible('#sheet .colo-topup:has-text("CL-001-B")') && await visible('#sheet [data-cofresh="left:1"]'), 'Next time: "Into today\'s syringe CL-001-B" with Start a new syringe instead');
await A.click('[data-act="savecolo"]'); await sleep(1500);
check(await visible('#sheet .label-card.topped:has-text("CL-001-B")'), 'Saved page: added to today\'s container (no new label)');
await A.click('#sheet [data-act="close"]'); await sleep(300);
m = await milk();
check(m.length === 1 && Math.abs(m[0].ml - 0.5) < 1e-9 && Math.abs(m[0].left - 0.5) < 1e-9, 'Same syringe, now 0.5 ml');

// New container: Other, in the freezer; Right separately
await A.click('.bar [data-act="colo"]'); await sleep(250);
await A.click('[data-costep="left:1"]'); await A.click('[data-costep="right:1"]'); await A.click('[data-costep="right:1"]');
await A.click('[data-costore="left"]'); await A.click('[data-cofresh="left:1"]'); await A.click('[data-cocont="left:other"]'); await sleep(100);
await A.fill('[data-cother="left"]', 'Small sterile pot'); await A.click('[data-coplace="left:freezer"]'); await sleep(100);
check(await A.inputValue('[data-cother="left"]') === 'Small sterile pot', 'Other: what was used is typed (kept through taps)');
await A.click('[data-costore="right"]'); await sleep(100);
await A.click('[data-act="savecolo"]'); await sleep(1500);
check(await visible('#sheet .label-card:has-text("CL-002-C")') && await visible('#sheet .label-card:has-text("CR-001-B")'), 'Two new codes: CL-002-C (freezer) and CR-001-B');
await A.click('#sheet [data-act="close"]'); await sleep(300);
m = await milk();
check(m.find(p => p.code === 'CL-002-C')?.otherName === 'Small sterile pot', 'Other keeps its name');
// Combine all
await A.click('.bar [data-act="colo"]'); await sleep(250);
await A.click('[data-costep="left:1"]'); await A.click('[data-costep="right:1"]'); await A.click('[data-act="cocombine"]'); await sleep(150);
check(await visible('#sheet .pside-slim') && await visible('#sheet .combo:has-text("Left + Right")'), 'Combine all: sides fold, one storage for Left + Right');
await A.click('[data-cocont="both:collector"]'); await A.click('[data-act="savecolo"]'); await sleep(1500);
check(await visible('#sheet .label-card:has-text("CLR-001-B")'), 'Combined code CLR-001-B');
await A.click('#sheet [data-act="close"]'); await sleep(300);
let es = await entries();
check(es.filter(e => e.type === 'colostrum').length === 6, 'One record per side each time (6 so far)');
check((await A.locator('.bar [data-act="colo"] .hint').textContent()).includes('today 1 ml'), 'The button says today\'s total (1 ml)');

// Milk stock: tabs and the summary
await A.click('[data-tab="stock"]'); await sleep(400);
check(await visible('.stock-tabs [data-stocktab="colostrum"].on') && await visible('.stock-tabs [data-stocktab="milk"]'), 'Milk stock: Colostrum | Milk tabs, opens on Colostrum');
const s = await A.locator('.topbar .sub').innerText();
check(/ml in 4 containers/.test(s) && !(await visible('.colo-sum')), `Top bar: "… ml in 4 containers", no summary box (${s})`);
await A.click('.colorow:has-text("CL-001-B")'); await sleep(300);
check(await visible('#sheet [data-tofreezer]') && await visible('#sheet :text("first drop")'), 'Container card: first drop and Move to freezer');
await A.click('#sheet [data-tofreezer]'); await sleep(500);
check((await milk()).find(p => p.code === 'CL-001-B')?.place === 'freezer', 'Moved to the freezer');
await A.click('[data-stocktab="milk"]'); await sleep(250);
check(!(await visible('.colorow')) && await visible('#app :text("Nothing in the fridge.")'), 'Milk tab: no colostrum in it');

// Feed card: give colostrum
await A.click('[data-tab="home"]'); await sleep(300);
await A.click('.bar [data-act="feed"]'); await sleep(300);
check(await visible('#sheet [data-act="colofeed"]'), 'Feed card: 🍯 Colostrum (there is some in stock)');
await A.click('[data-act="colofeed"]'); await sleep(200);
const codes = await A.locator('#sheet [data-cpick] .code').allTextContents();
check(codes.length === 4, `Lists every container to give (${codes.join(', ')})`);
// Feed settings → Colostrum feeding → Pick for me: Oldest first (Dec 20): the oldest is already ticked.
check(await visible('#sheet [data-cpick].on') && (await A.locator('#sheet [data-cpick]').nth(0).getAttribute('class')).includes('on'), 'Oldest container ticked for you');
await A.locator('#sheet [data-cpick]').nth(1).click(); await sleep(150);
await A.click('[data-cgiven="spoon"]'); await sleep(100);
check(await visible('#sheet [data-act="savecolofeed"]:has-text("Save feed · 2")'), 'Save feed · 2 containers');
await A.click('[data-act="savecolofeed"]'); await sleep(800);
es = await entries();
const cf = es.find(e => e.type === 'feed' && e.kind === 'colostrum');
check(cf && cf.uses.length === 2 && cf.givenWith === 'spoon' && cf.ml > 0, 'A colostrum feed: 2 containers, by spoon');
m = await milk();
check(m.filter(p => p.left > 1e-9).length === 2, 'The containers given leave the stock');
check(await visible('.hrow:has-text("Colostrum")'), 'Handoff: last feed says Colostrum');

// Colostrum is gone
await A.click('.bar [data-act="colo"]'); await sleep(250);
await A.click('#sheet [data-act="cologone"]'); await sleep(200);
check(await visible('.confirm:has-text("Colostrum is gone?")'), 'Colostrum is gone asks first');
await A.click('[data-cf="yes"]'); await sleep(1200);
check(await visible('.colo-notice:has-text("Colostrum is done")'), 'The notice: Colostrum is done, Pump in its place');
await A.click('.colo-notice [data-cf]'); await sleep(200);
check(await visible('.bar [data-act="pump"]:has-text("replaces Colostrum")') && !(await visible('.bar [data-act="colo"]')), 'Pump is back, "new · replaces Colostrum"');
// The other phone gets the notice once
const B = await ctx.newPage(); B.on('pageerror', e => { console.log('pageerror B', e.message); fails++; });
await B.goto(URL0); await B.evaluate(() => localStorage.removeItem('picos.coloNotice')); await B.reload(); await B.locator('.now').waitFor(); await sleep(1500);
check(await B.locator('.colo-notice').count() === 1, 'Another phone sees the notice when it opens');
await B.click('.colo-notice [data-cf]'); await B.reload(); await B.locator('.now').waitFor(); await sleep(1500);
check(await B.locator('.colo-notice').count() === 0, '…only once');
await B.close();
await A.click('[data-tab="stock"]'); await A.evaluate(async () => { (await import('./js/core.js')).S.stockTab = undefined; }); await A.click('[data-tab="stock"]'); await sleep(300);
check(await visible('.stock-tabs [data-stocktab="milk"].on'), 'After it\'s gone, Milk stock opens on Milk (Colostrum still a tab)');

// Settings: fridge hours, Bring back
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.featPage = 'colostrum'; c.S.view = 'feature'; c.render(); }); await sleep(300);
check(await visible('#app [data-opt="colostrum|fridge|120"]') && await visible('#app :text("Good to know")') && await visible('#app [data-act="coloback"]'), 'Colostrum settings: Keep in the fridge for, Good to know, Bring the Colostrum button back');
await A.click('#app [data-opt="colostrum|fridge|120"]'); await sleep(400);
check(await A.evaluate(async () => (await import('./js/features.js')).goalOf('colostrum', 48)) === 120, 'Fridge time is shared (5 days)');
await A.click('#app [data-act="coloback"]'); await sleep(500);
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = 'home'; c.render(); }); await sleep(300);
check(await visible('.bar [data-act="colo"]'), 'Bring back: Colostrum is in Pump\'s place again');

await browser.close();
console.log(fails ? `\n${fails} check(s) failed` : '\nAll colostrum checks passed');
process.exit(fails ? 1 : 0);
