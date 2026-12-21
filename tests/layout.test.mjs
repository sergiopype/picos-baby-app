// Arrange Today (layout.js): up to 4 big buttons picked per phone, Today's blocks in this phone's order, hide/show,
// the Illness card under the Happened today, the pop-up when a switched-on feature's button has no place, and reset.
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

// Solid food on (Dec 20): Solids has no big button (it sits inside the Feed card), so no pop-up and still 4 buttons.
await A.evaluate(async () => { const { setOn } = await import('./js/features.js'); setOn('tummy', true); });
await A.click('[data-tab="more"]').catch(() => {});
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); history.pushState({ view: 'set-features' }, ''); S.view = 'set-features'; hooks.render(); });
await sleep(200);
await A.click('[data-feat="solid"]'); await sleep(200);
check(!(await visible('#toast:not([hidden]) button:has-text("Arrange")')), 'Solid food on: no "Arrange" pop-up (no 5th button to place)');
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); history.pushState({ view: 'arrange' }, ''); S.view = 'arrange'; hooks.render(); }); await sleep(300);
check(await visible('h1:has-text("Arrange Today")'), 'Arrange Today opens');
check(await A.locator('.ab-tile').count() === 4 && !(await visible('[data-bigbtn="solid"]')), 'Preview shows 4 big buttons, none for Solids');
check(await visible('.arrange-screen [data-textsize="large"]'), 'Arrange Today has the Text size choice');
await A.click('[data-bigbtn="pumping"]'); await sleep(150);
check(!(await A.locator('.ab-tile').allTextContents()).join().includes('Pump'), 'Pump switched off the big buttons');
await A.click('[data-bigbtn="pumping"]'); await sleep(150);

// Drag the Coming up row… use Tummy Time: move it to the top of the blocks list.
const handle = A.locator('[data-list="blk"] .ar-row[data-id="tummy"] .drag-h');
await A.locator('[data-list="blk"]').scrollIntoViewIfNeeded();
const top = await A.locator('[data-list="blk"] .ar-row').first().boundingBox(), hb = await handle.boundingBox();
await A.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2); await A.mouse.down();
for (let k = 1; k <= 8; k++) { await A.mouse.move(hb.x + 5, hb.y - (hb.y - top.y + 10) * k / 8); await sleep(20); }
await A.mouse.up(); await sleep(300);
check(await A.evaluate(() => document.querySelector('[data-list="blk"] .ar-row').dataset.id) === 'tummy', 'Dragging ≡ moves Tummy Time to the top');
// Dec 16: one look for all Arrange pages: ⓘ in the title, switches on blocks, ▾ ticks for Baby care and Play.
check(await visible('.arrange-screen .topbar .ar-info[data-help="today"]') && !(await visible('.arrange-screen .help-row')), 'ⓘ beside the title (no "How this page works" row)');
check(!(await visible('.arrange-screen .ar-eye')) && await A.locator('[data-list="blk"] [data-blkon]').count() >= 4, 'Blocks have switches, no 👁');
check(!(await visible('.arrange-screen .textsize .fine')), 'Text size: no "Just for this phone" line');
check(await visible('.arrange-screen .li[data-nav="settings"]:has-text("Settings")'), 'Last row is ⚙️ Settings (main Settings)');
await A.click('[data-blkon="care"]'); await sleep(200);
check(await visible('.ar-grp[data-id="care"] .ar-row.off:has-text("Not on Today")'), 'Switching Baby care off greys it in place ("Not on Today")');
check(!(await visible('.section-label:has-text("Hidden from")')), 'No "Hidden from Today" list any more');
await A.click('[data-blkon="handoff"]'); await sleep(200);
check(await visible('.ar-row.off[data-id="handoff"]'), 'The Happened today can be switched off too');
await home(); await sleep(200); check(!(await visible('#app .now.handoff')), 'Happened today hidden on Today');
await A.click('#app .dotsbtn'); await sleep(300); await A.click('[data-blkon="handoff"]'); await sleep(200);
check(!(await visible('.ar-row.off[data-id="handoff"]')), 'Switching the Happened today back on');

await A.click('.ar-done'); await sleep(300); await home(); await sleep(200);
const o = await order();
check(o.startsWith('Daily') && o.indexOf('Tummy') < o.indexOf('Happened'), `Today follows the new order (${o})`);
check(!(await visible('#app .weekly')), 'Baby care hidden on Today');
check((await btns()) === 'feed,diaper,sleep,pump', `Big buttons: Feed, Diaper, Sleep, Pump (${await btns()})`);
check(await visible('#app .topbar .dotsbtn[data-nav="arrange"]'), 'Today has ⋮ at the top right (opens Arrange Today)');

// Dec 16: every row opens a settings page (features: their own; Feed, Baby care, Happened today, Coming up: pagesettings.js).
await A.click('#app .dotsbtn'); await sleep(300);
for (const [id, h1] of [['p:feed', 'Feed settings'], ['diaper', 'Diaper settings'], ['p:handoff', 'Happened today settings'], ['p:care', 'Baby care settings'], ['p:soon', 'Coming up settings']]) {
  await A.click(`.arrange-screen [data-featset="${id}"]`); await sleep(300);
  check(await visible(`h1:has-text("${h1}")`) && await visible('#app .topbar .ar-info[data-help]'), `Arrange Today row → ${h1} (with ⓘ)`);
  if (id === 'p:feed') check(await A.locator('.pfold [data-feat="breast"]').count() === 1 && await A.locator('.pfold [data-feat="bottle"]').count() === 1, 'Feed settings: Breast and Bottle, each with its switch');
  if (id === 'p:feed') check(await A.locator('.pfold[data-fold="solid"] [data-feat="solid"]').count() === 1 && await visible('.ar-note:has-text("Solids button shows inside the Feed card")'), 'Feed settings: Solid food row with its switch, and the note');
  if (id === 'p:care') {
    check(await visible('.pfold[data-fold="bath"]') && !(await visible('.pf-body')), 'Baby care settings: one fold per activity, closed');
    check(await visible('.pfold[data-fold="bath"] small:has-text("Every 2 days")'), 'Closed fold says how often');
    await A.click('[data-pgfold="bath"]'); await sleep(200);
    check(await visible('.pfold[data-fold="bath"] .pf-body [data-opt="bath|gap|3"]'), '▾ opens Bath: How often');
    await A.click('[data-opt="bath|gap|3"]'); await sleep(400);
    check(await visible('.pfold[data-fold="bath"] small:has-text("Every 3 days")'), 'Picking 3 days updates the line');
    await A.click('[data-opt="bath|gap|2"]'); await sleep(300);
  }
  if (id === 'p:handoff') check(!(await visible('#app [data-feat]')), 'Happened today settings: no On switch');
  await A.goBack(); await sleep(300);
  check(await visible('h1:has-text("Arrange Today")'), `Back from ${h1} → Arrange Today`);
}
await A.click('.ar-done'); await sleep(300); await home(); await sleep(200);

// Baby care ▾ ticks: what shows inside the block, on this phone.
await A.click('#app .dotsbtn'); await sleep(300); await A.click('[data-blkon="care"]'); await sleep(200);
check(!(await visible('.ar-sub')), 'Ticks closed until ▾ is tapped');
await A.click('[data-grpopen="care"]'); await sleep(200);
const careTicks = await A.locator('.ar-sub [data-grptick^="care:"]').count();
check(careTicks >= 3 && await visible('[data-grpopen="care"][aria-expanded="true"]'), `▾ opens the Baby care ticks (${careTicks})`);
await A.click('[data-grptick="care:massage"]'); await sleep(200);
check(await visible(`.ar-grp[data-id="care"] small:has-text("${careTicks - 1} of ${careTicks} on Today")`), 'Unticking Massage: "N-1 of N on Today"');
await A.click('.ar-done'); await sleep(300); await home(); await sleep(200);
check(await visible('#app .weekly [data-care="bath"]') && !(await visible('#app .weekly [data-care="massage"]')), 'Today: Baby care without Massage');
await A.click('#app .dotsbtn'); await sleep(300);

// Reset

await A.click('[data-act="layoutreset"]'); await sleep(300);
await A.click('.ar-done'); await sleep(300); await home(); await sleep(200);
const o2 = await order();
check(o2.startsWith('Happened') && await visible('#app .weekly'), `Reset: standard order again (${o2})`);
check(await visible('#app .weekly [data-care="massage"]'), 'Reset: all Baby care ticks back');
check((await btns()) === 'feed,diaper,sleep,pump', `Reset: Feed, Diaper, Sleep, Pump (${await btns()})`);
// Settings → Layout has the row
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.view = 'set-layout'; hooks.render(); }); await sleep(200);
check(await visible('.li[data-nav="arrange"]:has-text("Arrange Today")'), 'Settings → Layout has Arrange Today (no longer "Later")');

// ---------- Health and More (Dec 13) ----------
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveSupplement('su1', { name: 'Vitamin D', perDay: 1, deleted: false, createdAt: Date.now() }); });
await sleep(800);
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.view = S.tab = 'health'; S.stack = []; hooks.render(); }); await sleep(300);
check(await visible('#app .topbar .dotsbtn[data-nav="arrange-health"]'), 'Health has ⋮ (Arrange Health)');
check(await visible('#app .hhand') && (await A.textContent('#app .hhand')).includes('Vitamin D'), 'Health handoff shows the supplement still due');
check(await visible('#app .daily.two .htile[data-nav="supplements"]'), 'Health in Tiles view by default');
check(await visible('#app .htile .act-r[data-give]'), 'A tile keeps its quick Give button');
await A.click('#app .dotsbtn'); await sleep(300);
check(await visible('h1:has-text("Arrange Health")'), '👁 opens Arrange Health');
const secs = await A.evaluate(() => [...document.querySelectorAll('.arrange-screen .section-label')].map(x => x.textContent.trim()));
check(secs.indexOf('View') > secs.indexOf('Blocks on Health') && secs.indexOf('View') < secs.indexOf('Text size'), `View sits after the blocks (${secs.join(' | ')})`);
check(await visible('.li[data-nav="settings"]:has-text("Settings")') && await visible('.arrange-screen .ar-info[data-help="health"]'), 'Arrange Health: ⓘ in the title, bottom row ⚙️ Settings');
check(!(await visible('[data-grpopen]')), 'Arrange Health has no ▾ (no grouped blocks)');
check(!(await visible('.topbar .ar-done')) && await visible('.screen > .ar-done'), 'Done is at the bottom; only ← at the top');
await A.click('[data-blkon="hhand"]'); await sleep(150);
check(await visible('.ar-row.off[data-id="hhand"]'), 'The Health handoff can be switched off');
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
check(await visible('#app .topbar .dotsbtn[data-nav="arrange-more"]') && await visible('#app .more-set [data-nav="settings"]'), 'More has ⋮ (Arrange More) and a ⚙️ Settings row');
check(await visible('#app .lrow[data-nav="activity"]') && await visible('#app .li.later'), 'More in List view, Later rows at the bottom');
await A.evaluate(() => localStorage.setItem('picos.todayView', 'list'));
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.view = S.tab = 'home'; S.stack = []; hooks.render(); }); await sleep(300);
check(await visible('#app .lrow .act-r[data-act="tummy"]') && await visible('#app .lrow .act-r[data-care]'), 'Today in List view: Tummy ▶ Start and Baby care Log buttons');
check(await visible('#app .now.handoff') && await A.locator('.bar .act').count() === 4, 'Today List view keeps the Happened today and the big buttons');

// Play ▾ ticks: which activities show on the Play page.
await A.evaluate(async () => { const db = await import('./js/db.js'); await db.saveFeatures({ on: { play: true } }); }); await sleep(800);
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.view = 'arrange'; hooks.render(); }); await sleep(300);
await A.click('[data-grpopen="play"]'); await sleep(200);
check(await A.locator('.ar-sub [data-grptick^="play:"]').count() === 6, 'Play ▾ lists its 6 activities');
await A.click('[data-grptick="play:ribbons"]'); await sleep(200);
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.view = 'play'; hooks.render(); }); await sleep(300);
check(await A.locator('.playbtn').count() === 5 && !(await visible('.playbtn[data-play="ribbons"]')), 'Play page without Ribbons');
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.view = 'arrange'; hooks.render(); }); await sleep(300);
await A.click('[data-grpopen="play"]').catch(() => {}); await sleep(150);
if (!(await visible('.ar-sub'))) { await A.click('[data-grpopen="play"]'); await sleep(150); }
for (const k of ['gas', 'contrast', 'rattle', 'mobile']) { await A.click(`[data-grptick="play:${k}"]`); await sleep(120); }
await A.click('[data-grptick="play:mirror"]'); await sleep(200);
check(await visible('#toast:not([hidden]):has-text("at least one")'), 'The last tick stays (pop-up says switch the block off instead)');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'All layout checks passed');
process.exit(fails ? 1 : 0);
