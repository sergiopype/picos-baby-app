// Dec 8 batch on one simulated phone (local emulator): the slim pop-up sits right on top of the bottom
// controls, the 🔄 "not synced yet" mark, Milestones as its own tab (movable back into Health in Settings),
// and Metric / Imperial units (records stay metric; only what's shown and typed changes).
import { chromium, devices } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, colorScheme: 'light' };
const browser = await chromium.launch();
const A = await (await browser.newContext(phone)).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = sel => A.locator(sel).count().then(n => n > 0);
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const box = sel => A.locator(sel).first().boundingBox();
const toHome = async () => { await A.goto(URL0); await A.locator('.now').waitFor(); };
const settings = async (sub = 'personalize') => { await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]'); await A.click(`[data-nav="set-${sub}"]`); await sleep(200); };

await A.goto(URL0);
await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();

// Pop-up: slim, sitting just above the big buttons on Today.
await A.click('[data-act="diaper"]'); await A.click('[data-diaper="wet"]');
await A.locator('#toast:not([hidden])').waitFor();
const t1 = await box('#toast'), bar = await box('.bar');
check(t1.height <= 48, `Pop-up is slim (${Math.round(t1.height)} px)`);
check(t1.y + t1.height <= bar.y + 1 && bar.y - (t1.y + t1.height) <= 16, 'Pop-up sits right on top of the big buttons');

// On Health (no big buttons) it sits right on top of the tab bar.
await A.click('[data-tab="health"]'); await sleep(200);
await A.evaluate(() => import('./js/core.js').then(c => c.toast('Test message', [])));
await A.locator('#toast:not([hidden])').waitFor();
await sleep(300); const t2 = await box('#toast'), tb = await box('.tabbar') || await box('nav.tabbar');
if (!tb) console.log('no tabbar', await A.locator('#app').innerHTML().then(h => h.slice(0, 200)));
check(tb && t2.y + t2.height <= tb.y + 1 && tb.y - (t2.y + t2.height) <= 16, 'Health: pop-up sits right on top of the tab bar');

// 🔄 for "not synced yet" (offline, then a record).
await toHome();
await A.context().setOffline(true);
await A.click('[data-act="diaper"]'); await A.click('[data-diaper="dirty"]');
await A.click('[data-tab="more"]'); await A.click('[data-nav="activity"]'); await sleep(300);
check(await until(() => visible('.waiting-mark:has-text("🔄")')), 'Offline record shows 🔄');
check(!(await A.locator('.what').filter({ hasText: '⏳' }).count()), 'No ⏳ on records');
await A.context().setOffline(false);
check(await until(async () => !(await visible('.waiting-mark'))), '🔄 goes away once synced');

// Milestones: its own tab, off the Health tab.
await toHome();
check(await visible('[data-tab="milestones"]'), 'Milestones tab in the tab bar');
const labels = await A.locator('.tabbar .tab').evaluateAll(b => b.map(x => x.dataset.tab));
check(JSON.stringify(labels) === JSON.stringify(['home', 'health', 'milestones', 'stock', 'more']), `Tab order (${labels})`);
await A.click('[data-tab="milestones"]'); await sleep(200);
check(await visible('.tabbar .tab.on[data-tab="milestones"]') && !(await visible('.topbar [data-nav="home"]')), 'Milestones tab opens as a tab (no back button)');
await A.click('[data-tab="health"]'); await sleep(200);
check(!(await A.locator('#app').filter({ hasText: 'Milestones' }).locator('[data-nav="milestones"]').count()), 'Health has no Milestones line while it is a tab');

// Settings → ✨ Personalize → Tab bar: switch Milestones off = back into Health.
await settings();
check(await visible('.switch.on[data-tabon="milestones"]'), 'Personalize: Tab bar → Milestones switched on');
await A.click('[data-tabon="milestones"]'); await sleep(200);
check(await visible('.ar-row.off[data-id="milestones"]:has-text("Inside Health")'), 'Switched off: "Inside Health"');
check(!(await visible('[data-tab="milestones"]')), 'Moved: no Milestones tab');
await toHome(); await A.click('[data-tab="health"]'); await sleep(200);
check(await visible('[data-nav="milestones"]'), 'Moved: Milestones is back on Health');
await settings(); await A.click('[data-tabon="milestones"]'); await sleep(200); await toHome();
check(await visible('[data-tab="milestones"]'), 'Moved back to its own tab');

// Tab bar: Milk stock off = a row on More; order left to right saved on this phone; Today and More locked.
await settings();
check(await A.locator('.ar-row[data-id="home"] .switch[disabled]').count() === 1 && await A.locator('.ar-row[data-id="more"] .switch[disabled]').count() === 1, 'Today and More can\'t be switched off');
check(JSON.stringify(await A.locator('.tb-prev span').allTextContents()) === JSON.stringify(['🏠Today', '🩺Health', '⭐Milestones', '🥛Milk stock', '☰More']), 'Preview shows the tab bar');
await A.click('[data-tabon="stock"]'); await sleep(200);
check(!(await visible('[data-tab="stock"]')) && (await A.locator('.tb-prev span').count()) === 4, 'Milk stock off: gone from the preview and the tab bar');
await toHome(); await A.click('[data-tab="more"]'); await sleep(200);
check(await visible('.off-tabs [data-nav="stock"]'), 'Milk stock is a row at the top of More');
await A.click('.off-tabs [data-nav="stock"]'); await sleep(300);
check(await visible('#app .topbar [data-nav="home"]'), 'Milk stock opens as a page with ←');
await toHome(); await settings(); await A.click('[data-tabon="stock"]'); await sleep(200);
await A.evaluate(() => localStorage.setItem('picos.tabOrder', JSON.stringify(['home', 'stock', 'health', 'milestones', 'more'])));
await toHome();
const lab2 = await A.locator('.tabbar .tab').evaluateAll(b => b.map(x => x.dataset.tab));
check(JSON.stringify(lab2) === JSON.stringify(['home', 'stock', 'health', 'milestones', 'more']), `Saved order is the tab bar order (${lab2})`);
await A.evaluate(() => localStorage.removeItem('picos.tabOrder')); await toHome();

// Units: Imperial.
await toHome(); await settings();
check(await visible('[data-units="metric"].on'), 'Units: Metric by default');
await A.click('[data-units="imperial"]'); await sleep(200);
check(await visible('[data-units="imperial"].on') && (await text('#app')).includes('oz for milk'), 'Imperial picked, explained');

// Growth typed in lb + oz and inches; stored in grams and cm.
await toHome();
await A.click('[data-tab="health"]'); await A.click('[data-act="addgrowth"]');
await A.locator('#gr-weight').waitFor();
check((await text('#sheet')).includes('Weight (lb)') && (await text('#sheet')).includes('Length (in)'), 'Growth form asks lb and in');
await A.fill('#gr-weight', '9 lb 4 oz'); await A.fill('#gr-length', '21.5');
await A.click('[data-act="savegrowth"]');
check(await until(async () => (await text('#toast')).includes('9 lb 4 oz')), `Saved shows 9 lb 4 oz (${await text('#toast')})`);
const g = await A.evaluate(() => import('./js/core.js').then(c => c.all().find(e => e.type === 'growth')));
check(g && Math.abs(g.weightG - 4196) <= 2 && Math.abs(g.lengthCm - 54.6) < 0.06, `Stored metric: ${g?.weightG} g, ${g?.lengthCm} cm`);

// Milk in oz: bottle target stepper moves by 1 oz.
await toHome();
await A.click('[data-act="feed"]'); await sleep(200);
const bottleBtn = A.locator('[data-act="bottle"]');
if (await bottleBtn.count()) { await bottleBtn.first().click(); await sleep(200); }
const before = await text('.stepper .val');
check(/oz$/.test(before), `Bottle target in oz (${before})`);
await A.click('[data-step="target:10"]'); await sleep(150);
const after = await text('.stepper .val');
check(Math.abs(parseFloat(after) - parseFloat(before) - 1) < 0.15, `+ adds 1 oz (${before} → ${after})`);

// Temperature in °F for illness.
const unit = await A.evaluate(() => import('./js/units.js').then(u => [u.temp(38), u.tempIn(100.4), u.vol(120), u.weight(3500), u.length(50)]));
check(JSON.stringify(unit) === JSON.stringify(['100.4 °F', 38, '4.1 oz', '7 lb 11 oz', '19.7 in']), `Conversions (${unit})`);

// Last 24 hours: tapping the Handoff card opens every record of the past 24 h, newest first, the counts in a
// strip on top, and a record opens to edit with a summary on top.
await toHome(); await settings(); await A.click('[data-units="metric"]'); await sleep(200); await toHome();
await A.evaluate(async () => { const db = await import('./js/db.js'); const now = Date.now(), H = 36e5;
  await db.saveEntry('old1', { type: 'diaper', kind: 'wet', start: now - 30 * H, by: 'Sergio', note: '', deleted: false });
  await db.saveEntry('n1', { type: 'diaper', kind: 'dirty', start: now - 2 * H, by: 'Sergio', note: 'after the bath', deleted: false });
  await db.saveEntry('fut1', { type: 'visit', kind: 'checkup', title: 'Check-up', start: now + 48 * H, end: now + 48 * H, by: 'Sergio', note: '', deleted: false }); });
await sleep(800);
await A.click('.now.handoff .today'); await sleep(400);
check(await visible('.last24-screen h1:has-text("Last 24h")'), 'Handoff card opens Last 24 hours');
const times = await A.locator('.last24-list .l24-r').evaluateAll(r => r.length);
check(times >= 2 && !(await A.locator('.last24-list .l24-r[data-edit="old1"]').count()) && !(await A.locator('.last24-list .l24-r[data-edit="fut1"]').count()), `Only the last 24 h listed, no future visits (${times} rows, the 30 h old one left out)`);
check(await visible('.last24-list .l24-r[data-edit="n1"] .notemark'), 'Notes show as 📝 in the list');
check(await A.locator('.l24-tot > div').count() >= 4, 'Counts strip on top');
await A.click('.last24-list .l24-r[data-edit="n1"]'); await sleep(300);
check(await visible('#sheet .rec-sum:has-text("Logged by S")'), 'Record opens with a summary on top');
// App-styled pickers: a tap on a time box opens our card (chips, columns, Done) instead of the phone's dial.
const pkBefore = await A.inputValue('#ed-start');
await A.click('#ed-start'); await sleep(200);
check(await visible('.pk .pk-card') && await visible('.pk [data-pkago="15"]') && await visible('.pk [data-pkcol="ap"]'), 'Time box opens the app picker');
await A.click('.pk [data-pkago="15"]'); await A.click('.pk [data-pk="done"]'); await sleep(200);
const pkAfter = await A.inputValue('#ed-start');
check(!(await visible('.pk')) && pkAfter !== pkBefore && Math.abs(new Date(pkAfter) - (Date.now() - 15 * 6e4)) < 2 * 6e4, `Picker writes the time back (${pkAfter})`);
await A.click('#sheet [data-act="close"]'); await sleep(200);
await A.click('.confirm [data-cf="yes"]'); await sleep(200); // the time changed: "Leave without saving?" → Leave
await A.goBack(); await sleep(300);
check(await visible('.now.handoff'), 'Back returns to Today');

// Milk expiry by place (Dec 8): hot-room tick, Move to fridge, expired bags pickable by hand.
await toHome();
await A.evaluate(async () => { const db = await import('./js/db.js'); const now = Date.now(), H = 36e5, D = 24 * H;
  const bag = (id, f) => db.saveMilk(id, { side: 'left', container: 'bag', note: '', deleted: false, discarded: false, ...f });
  await bag('mr1', { code: 'L-101', place: 'room', ml: 60, left: 60, pumpedAt: now - 30 * 60e3 });
  await bag('mx1', { code: 'L-102', place: 'fridge', ml: 70, left: 70, pumpedAt: now - 4.5 * D }); });
await sleep(800);
await A.click('[data-tab="stock"]'); await sleep(400);
check(await visible('.milkrow:has-text("L-102") :text("Expired · check first")'), 'Expired bag says "Expired · check first"');
await A.click('[data-milk="mr1"]'); await sleep(300);
await A.check('#sheet [data-hot="mr1"]'); await sleep(400);
check(await visible('#sheet .expiry.soon, #sheet .expiry.ok') && (await text('#sheet .expiry b')).length > 0 && await A.evaluate(async () => { const L = await import('./js/logic.js'); const { S } = await import('./js/core.js'); const p = S.milk.find(x => x.id === 'mr1'); return p.hot === true && L.milkExpiry(p) - p.pumpedAt === 36e5; }), 'Hot room tick: 1 hour from pumping');
await A.click('#sheet [data-tofridge="mr1"]'); await sleep(400);
check(await A.evaluate(async () => { const { S } = await import('./js/core.js'); const p = S.milk.find(x => x.id === 'mr1'); return p.place === 'fridge'; }), 'Move to fridge');
await toHome(); await A.click('.bar [data-act="feed"]'); await sleep(300); await A.click('#sheet [data-act="bottle"]').catch(() => {}); await sleep(300);
const exRow = A.locator('.milkpick.expired [data-pick="mx1"]');
check(await exRow.count() === 1 && await exRow.isEnabled(), 'Bottle: expired bag can be picked by hand');
await A.click('#sheet [data-act="close"]').catch(() => {}); await sleep(200);

// Sleep: "Pick a time" opens the picker; chips are 5 / 10 / 15 min.
await toHome(); await A.click('.bar [data-act="sleep"]'); await sleep(400);
if (!(await A.isVisible('#sheet'))) { await A.click('.bar [data-act="sleep"]'); await sleep(400); } // first tap starts, second opens the card
check(JSON.stringify(await A.locator('#sheet [data-sback]').allTextContents()) === '["5 min","10 min","15 min"]', 'Sleep chips 5 / 10 / 15 min');
await A.click('#sheet [data-spick]'); await sleep(200);
await A.evaluate(() => { const c = document.querySelector('.pk [data-pkcol="m"]'), cells = [...c.querySelectorAll('.pk-cell')], i = cells.findIndex((b, k) => b.dataset.pkv === '0' && k * 40 > c.scrollTop - 1200); c.scrollTop = i * 40; c.dispatchEvent(new Event('scrollend')); }); await sleep(200); await A.click('.pk [data-pk="done"]'); await sleep(400);
check(/:00$/.test(await A.inputValue('#sl-pick')), `Pick a time sets the start (${await A.inputValue('#sl-pick')})`);
await A.click('#sheet [data-act="close"]').catch(() => {}); await sleep(200);

// Back to metric: same records, metric again.
await toHome(); await settings(); await A.click('[data-units="metric"]'); await sleep(200);
const m = await A.evaluate(() => import('./js/units.js').then(u => [u.temp(38), u.vol(120), u.weight(3500), u.length(50)]));
check(JSON.stringify(m) === JSON.stringify(['38.0 °C', '120 ml', '3.50 kg', '50 cm']), `Metric again (${m})`);

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
