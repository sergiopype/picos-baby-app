// Arrange Today (layout.js): up to 4 big buttons picked per phone, Today's blocks in this phone's order, hide/show,
// the Illness card under the Handoff, the pop-up when a switched-on feature's button has no place, and reset.
import { chromium } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };

// Pure rules (run in the page so the browser-only imports load).
const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 }, hasTouch: true })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
const pure = await A.evaluate(async () => {
  const { orderIds, pickButtons } = await import('./js/layout.js');
  return {
    std: orderIds(['h', 'c', 's'], null).join(),
    saved: orderIds(['h', 'c', 'x', 's'], ['s', 'h', 'c']).join(),       // x is new: goes after c (its standard neighbour)
    gone: orderIds(['h', 's'], ['s', 'old', 'h']).join(),               // a block that's gone is skipped
    first: orderIds(['n', 'h'], ['h']).join(),                           // new block with nothing before it: first
    four: pickButtons(['feed', 'diaper', 'sleep', 'pumping', 'solid'], null).join(),
    pick: pickButtons(['feed', 'diaper', 'sleep', 'solid'], ['solid', 'feed', 'pumping']).join(),
  };
});
check(pure.std === 'h,c,s', 'No saved order = standard order');
check(pure.saved === 's,h,c,x', 'Saved order kept; a new block goes after its standard neighbour');
check(pure.gone === 's,h', 'Blocks that are gone are skipped');
check(pure.first === 'n,h', 'A new block with nothing before it goes first');
check(pure.four === 'feed,diaper,sleep,pumping', 'Standard big buttons: the first 4 (Solids left out)');
check(pure.pick === 'solid,feed', 'Saved big buttons: only the available ones, in the saved order');

const order = () => A.evaluate(() => [...document.querySelectorAll('#app .screen > .section-label, #app .daily > *')].map(x => x.textContent.trim().split(/\s/)[0]).join('|'));
const btns = () => A.evaluate(() => [...document.querySelectorAll('.bar .act')].map(b => b.dataset.act).join());
const home = () => A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.view = S.tab = 'home'; S.stack = []; hooks.render(); });
const visible = sel => A.locator(sel).count().then(n => n > 0);

// Solid food on: 5 buttons available but only 4 show, and a pop-up offers Arrange.
await A.evaluate(async () => { const { setOn } = await import('./js/features.js'); setOn('tummy', true); });
await A.click('.gearbtn, [data-tab="more"]').catch(() => {});
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); history.pushState({ view: 'set-features' }, ''); S.view = 'set-features'; hooks.render(); });
await sleep(200);
await A.click('[data-feat="solid"]'); await sleep(200);
check(await visible('#toast:not([hidden]) button:has-text("Arrange")'), 'Solid food on with 4 buttons taken: pop-up offers Arrange');
await A.click('#toast button:has-text("Arrange")'); await sleep(300);
check(await visible('h1:has-text("Arrange Today")'), 'Arrange opens Arrange Today');
check(await A.locator('.ab-tile').count() === 4, 'Preview shows 4 big buttons');
check(await visible('.arrange-screen [data-textsize="large"]'), 'Arrange Today has the Text size choice');
await A.click('[data-bigbtn="solid"]'); await sleep(200);
check(await visible('#toast:not([hidden]):has-text("Up to 4")'), 'A 5th button is refused: switch one off first');
await A.click('[data-bigbtn="pumping"]'); await sleep(150); await A.click('[data-bigbtn="solid"]'); await sleep(150);
check((await A.locator('.ab-tile').allTextContents()).join().includes('Solids'), 'Pump off, Solids on');

// Drag the Coming up row… use Tummy Time: move it to the top of the blocks list.
const handle = A.locator('[data-list="blk"] .ar-row[data-id="tummy"] .drag-h');
await A.locator('[data-list="blk"]').scrollIntoViewIfNeeded();
const top = await A.locator('[data-list="blk"] .ar-row').first().boundingBox(), hb = await handle.boundingBox();
await A.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await A.mouse.down();
for (let k = 1; k <= 8; k++) { await A.mouse.move(hb.x + 5, hb.y - (hb.y - top.y + 10) * k / 8); await sleep(20); }
await A.mouse.up(); await sleep(300);
check(await A.evaluate(() => document.querySelector('[data-list="blk"] .ar-row').dataset.id) === 'tummy', 'Dragging ≡ moves Tummy Time to the top');
await A.click('[data-blkhide="care"]'); await sleep(200);
check(await visible('[data-blkshow="care"]'), 'Hide moves Baby care to "Hidden from Today"');
await A.click('[data-blkhide="handoff"]'); await sleep(200);
check(await visible('[data-blkshow="handoff"]'), 'The Handoff can be hidden too');
await home(); await sleep(200); check(!(await visible('#app .now.handoff')), 'Handoff hidden on Today');
await A.click('#app .eyebtn'); await sleep(300); await A.click('[data-blkshow="handoff"]'); await sleep(200);

await A.click('.ar-done'); await sleep(300); await home(); await sleep(200);
const o = await order();
check(o.startsWith('Daily') && o.indexOf('Tummy') < o.indexOf('Handoff'), `Today follows the new order (${o})`);
check(!(await visible('#app .weekly')), 'Baby care hidden on Today');
check((await btns()) === 'feed,diaper,sleep,solid', `Big buttons: Feed, Diaper, Sleep, Solids (${await btns()})`);
check(await visible('#app .topbar .eyebtn[data-nav="arrange"]'), 'Today has 👁 at the top right (opens Arrange Today)');

// Reset
await A.click('#app .eyebtn'); await sleep(300);
await A.click('[data-act="layoutreset"]'); await sleep(300);
await A.click('.ar-done'); await sleep(300); await home(); await sleep(200);
const o2 = await order();
check(o2.startsWith('Handoff') && await visible('#app .weekly'), `Reset: standard order again (${o2})`);
check((await btns()) === 'feed,diaper,sleep,pump', `Reset: Feed, Diaper, Sleep, Pump (${await btns()})`);
// Settings → Layout has the row
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.view = 'set-layout'; hooks.render(); }); await sleep(200);
check(await visible('.li[data-nav="arrange"]:has-text("Arrange Today")'), 'Settings → Layout has Arrange Today (no longer "Later")');

// ---------- Health and More (Dec 13) ----------
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveSupplement('su1', { name: 'Vitamin D', perDay: 1, deleted: false, createdAt: Date.now() }); });
await sleep(800);
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.view = S.tab = 'health'; S.stack = []; hooks.render(); }); await sleep(300);
check(await visible('#app .topbar .eyebtn[data-nav="arrange-health"]'), 'Health has 👁 (Arrange Health)');
check(await visible('#app .hhand') && (await A.textContent('#app .hhand')).includes('Vitamin D'), 'Health handoff shows the supplement still due');
check(await visible('#app .daily.two .htile[data-nav="supplements"]'), 'Health in Tiles view by default');
check(await visible('#app .htile .act-r[data-give]'), 'A tile keeps its quick Give button');
await A.click('#app .eyebtn'); await sleep(300);
check(await visible('h1:has-text("Arrange Health")'), '👁 opens Arrange Health');
const secs = await A.evaluate(() => [...document.querySelectorAll('.arrange-screen .section-label')].map(x => x.textContent.trim()));
check(secs.indexOf('View') > secs.indexOf('Blocks on Health') && secs.indexOf('View') < secs.indexOf('Text size'), `View sits after the blocks (${secs.join(' | ')})`);
check(await visible('.li[data-nav="set-features"]:has-text("Feature settings")'), 'Bottom row is "Feature settings"');
check(!(await visible('.topbar .ar-done')) && await visible('.screen > .ar-done'), 'Done is at the bottom; only ← at the top');
await A.click('[data-blkhide="hhand"]'); await sleep(150);
check(await visible('[data-blkshow="hhand"]'), 'The Health handoff can be hidden');
await A.click('[data-viewpick="list"]'); await sleep(150);
await A.click('.ar-name[data-featset="supplement"]'); await sleep(300);
check(await visible('h1:has-text("Supplement settings")'), 'Tapping a block name opens its settings');
await A.goBack(); await sleep(300);
check(await visible('h1:has-text("Arrange Health")'), 'Back returns to Arrange Health');
await A.click('.ar-done'); await sleep(300);
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.view = S.tab = 'health'; S.stack = []; hooks.render(); }); await sleep(300);
check(!(await visible('#app .hhand')), 'Health handoff hidden on Health');
check(await visible('#app .list .lrow[data-nav="supplements"] .act-r[data-give]'), 'Health in List view: row with its Give button');
await A.click('#app .lrow[data-nav="supplements"] .m'); await sleep(300);
check(await A.evaluate(async () => (await import('./js/core.js')).S.view) === 'supplements', 'Tapping a list row opens its page');
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.view = S.tab = 'more'; S.stack = []; hooks.render(); }); await sleep(300);
check(await visible('#app .topbar .eyebtn[data-nav="arrange-more"]') && await visible('#app .topbar .gearbtn'), 'More has 👁 next to ⚙️');
check(await visible('#app .lrow[data-nav="activity"]') && await visible('#app .li.later'), 'More in List view, Later rows at the bottom');
await A.evaluate(() => localStorage.setItem('picos.todayView', 'list'));
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.view = S.tab = 'home'; S.stack = []; hooks.render(); }); await sleep(300);
check(await visible('#app .lrow .act-r[data-act="tummy"]') && await visible('#app .lrow .act-r[data-care]'), 'Today in List view: Tummy ▶ Start and Baby care Log buttons');
check(await visible('#app .now.handoff') && await A.locator('.bar .act').count() === 4, 'Today List view keeps the Handoff and the big buttons');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'All layout checks passed');
process.exit(fails ? 1 : 0);
