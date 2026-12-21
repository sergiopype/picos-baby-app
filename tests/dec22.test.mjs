// Dec 22 batch: supplements by time of day (slots, day turn, order; pure rules first), then on a simulated phone with
// the local emulator: the Supplements page (List, Tiles, Now/Next), the bag card, chips that hold their text,
// "Show on Today" only on Arrange Today (old switches carried over) and the Supplies card.
import { chromium } from 'playwright';
import * as L from '../app/js/logic.js';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const at = (h, m = 0, d = 10) => new Date(2026, 11, d, h, m).getTime();
const dose = (start, slot) => ({ id: `${start}`, start, ...(slot ? { slot } : {}) });
const n = (times, doses, now) => L.supSlots(times, doses, now).doses.length;

// ── The supplement day ──
check(L.supDayStart(at(6, 59)) === at(7, 0, 9) && L.supDayStart(at(7)) === at(7), 'The day turns at 7 AM (end of the night)');
check(n(['21:00'], [dose(at(21))], at(0, 1, 11)) === 1, 'A 9 PM dose still counts at 00:01 (no double dose)');
check(n(['21:00'], [dose(at(21))], at(7, 5, 11)) === 0, 'After 7 AM it is a new day');
check(n(['09:00'], [dose(at(6, 50, 11))], at(9, 0, 11)) === 1, 'Given at 6:50 AM: not due again at 9 AM');
check(n(['09:00'], [dose(at(0, 30, 11), '09:00')], at(9, 0, 11)) === 0, 'Yesterday\'s late dose at 00:30 does not hide today\'s');
check(n([''], [dose(at(6, 50, 11))], at(8, 0, 11)) === 1, 'No due time, given at 6:50 AM: counts for the new day');
check(n(['06:30'], [dose(at(6, 35, 11))], at(8, 0, 11)) === 1 && n(['06:30'], [dose(at(6, 35, 10))], at(5, 0, 11)) === 0, 'Due 6:30 AM: its day turns before it');
check(n(['09:00', '21:00'], [dose(at(5, 0, 11), '21:00')], at(9, 0, 11)) === 0, 'A late night dose at 5 AM stays with the night');
L.setNight(22, 6); check(L.supDayStart(at(6, 30)) === at(6) && L.supGroup('21:00') === 'evening', 'Night hours from Sleep settings move both'); L.setNight(20, 7);

// ── Which dose ──
const two = L.supSlots(['09:00', '21:00'], [dose(at(20, 30))], at(21)).slots;
check(!two[0].dose && !!two[1].dose, 'One dose at 8:30 PM fills the 9 PM one, not the morning');
check(!!L.supSlots(['09:00', '21:00'], [dose(at(16), '09:00')], at(17)).slots[0].dose, 'Give on the Morning row fills Morning, even in the afternoon');
check(['09:00', '12:00', '19:59', '20:00', '03:00', '05:00', ''].map(L.supGroup).join() === 'morning,evening,evening,night,night,morning,any', 'Morning · Evening · Night · Any time');

// ── Order ──
const order = (defs, now) => L.supOrder(defs.flatMap(([times, doses]) => L.supSlots(times, doses, now).slots.map(slot => ({ slot }))), now).map(g => (g.tag ? `${g.tag}:` : '') + g.key + (g.missed ? '!' : '')).join(' ');
const am = [dose(at(9, 5))];
check(order([[['09:00'], am], [['09:00', '21:00'], am], [['18:00'], []]], at(17, 30)) === 'now:evening night morning', '5:30 PM: Now Evening, Night, finished Morning last');
check(order([[['09:00'], []], [['09:00', '21:00'], am], [['18:00'], []]], at(17, 30)) === 'now:evening morning! night', 'A morning dose not given stays right under Now');
check(order([[['09:00'], am], [['09:00', '21:00'], am], [['18:00'], [dose(at(18, 2))]]], at(19)) === 'next:night morning evening', '7 PM, Evening done: Next is Night');
check(order([[[''], []], [['09:00'], am]], at(10)) === 'any morning', 'Any time before the finished ones');

// ── On a phone ──
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light' });
const A = await ctx.newPage(); A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const URL0 = 'http://localhost:5173/?emu=1';
const visible = sel => A.locator(sel).first().isVisible();
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };
const view = v => A.evaluate(async v => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(); await new Promise(r => setTimeout(r, 150)); c.S.view = v; c.render(); }, v);
const set = (f, id, v) => A.evaluate(async a => { const o = await import('./js/opts.js'), c = await import('./js/core.js'); o.setOpt(...a); c.render(); }, [f, id, v]);
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.evaluate(async () => { const db = await import('./js/db.js');
  const mk = (id, f) => db.saveSupplement(id, { deleted: false, paused: false, until: '', medId: '', perDay: 1, times: [''], ...f });
  mk('t1', { name: 'Vitamin D', dose: '1 drop', perDay: 2, times: ['09:00', '21:00'], createdAt: 1 }); mk('t2', { name: 'Iron', dose: '1 pill', times: ['18:00'], createdAt: 2 });
  mk('t3', { name: 'Old one', paused: true, createdAt: 3 }); });
await view('supplements');
check(await until(async () => await A.locator('.sp-row[data-sup]').count() === 3), 'List: twice a day shows two rows, once a day one');
check((await A.locator('[data-spg]').evaluateAll(l => l.map(x => x.dataset.spg).sort().join())) === 'evening,morning,night' && await A.locator('.sp-now').count() === 1, 'Three groups, one Now or Next tag');
await A.click('[data-spg="night"] [data-give="t1"]');
check(await until(() => visible('[data-spg="night"] .sp-give.done')) && await A.locator('[data-spg="morning"] .sp-give.done').count() === 0, 'Give on Night fills Night only');
await A.click('[data-spg="night"] .sp-give.done'); await sleep(200);
check((await text('#sheet h2')).includes('Edit supplement') && await visible('#ed-dose'), '✓ Given opens that record');
await view('supplements'); await A.click('[data-spg="evening"] .sp-row .m'); await sleep(200);
check(await visible('#sp-dose'), 'Tapping a supplement opens its set-up card');
await view('supplements');
check(!(await A.locator('.sp-rest').count()) && (await text('.sp-fold')).includes('1'), 'Paused and ended is folded');
await A.click('.sp-fold'); check((await text('.sp-rest')).includes('Paused'), 'It opens');
await A.evaluate(async () => { const db = await import('./js/db.js'); const c = await import('./js/core.js'); await c.store.set('opt.supplement.view', '"tiles"'); c.render(); });
check(await A.locator('.sp-tile').count() === 3, 'Tiles view');
await A.click('.sp-cab'); await sleep(250); check((await text('h1')).includes('Medicine cabinet'), 'Medicine cabinet button opens the cabinet');

// The bag card
await A.evaluate(async () => { const db = await import('./js/db.js'); const now = Date.now(), H = 36e5;
  const bag = (id, f) => db.saveMilk(id, { side: 'left', container: 'bag', place: 'fridge', note: '', deleted: false, discarded: false, ...f });
  bag('k1', { code: 'L-1', ml: 90, left: 60, pumpedAt: now - 5 * H }); bag('k2', { code: 'L-2', ml: 90, left: 90, pumpedAt: now - 80 * H }); bag('k3', { code: 'L-3', ml: 90, left: 90, pumpedAt: now - 97 * H }); });
await until(() => A.evaluate(async () => (await import('./js/core.js')).S.milk.length === 3)); await view('stock');
await A.click('[data-milk="k3"]'); check(await visible('.expiry.expired:has-text("Expired")') && (await text('.expiry')).includes('Check before using'), 'Expired bag: red, check before using');
await view('stock'); await A.click('[data-milk="k2"]'); check((await text('.expiry.soon b')).startsWith('Use within 1'), 'Close to its limit: amber, "Use within 15 hours"');
await view('stock'); await A.click('[data-milk="k1"]'); check((await text('.expiry.ok b')) === 'Good for 3 more days', 'Good bag: green, Good for 3 more days');
await A.click('[data-mkstep="-1"]'); check(await A.inputValue('#mk-left') === '50', '− takes 10 ml off');
for (let i = 0; i < 6; i++) await A.click('[data-mkstep="1"]'); check(await A.inputValue('#mk-left') === '90', '+ stops at what was pumped');
await A.fill('#mk-left', '35'); await A.click('[data-act="savemilk"]');
check(await until(() => A.evaluate(async () => (await import('./js/core.js')).S.milk.find(x => x.id === 'k1').left === 35)), 'Typed amount saves');

// Chips hold their text, at every text size
await A.evaluate(async () => { const c = await import('./js/core.js'); c.openSheet('careown', { draft: { id: 'x', isNew: true, often: 1 } }); }); await sleep(150);
const spill = await A.evaluate(() => { const bad = []; for (const k of [.85, .92, 1.03, 1.15]) { document.documentElement.style.setProperty('--text-scale', k);
  for (const c of document.querySelectorAll('#sheet .chip')) { const g = document.createRange(); g.selectNodeContents(c); const t = g.getBoundingClientRect(), r = c.getBoundingClientRect(); if (t.left < r.left || t.right > r.right || t.top < r.top || t.bottom > r.bottom || r.right > innerWidth) bad.push(`${c.textContent}@${k}`); } }
  document.documentElement.style.removeProperty('--text-scale'); return bad; });
check(!spill.length, `How often chips hold their text at all 4 sizes ${spill}`);
check(await A.locator('#sheet [data-act="ownshow"]').count() === 0, 'No Show on Today on the care item card');

// Supplies card
await view('home'); check(!(await A.locator('.buycard').count()), 'Nothing to buy: no Supplies card');
await A.evaluate(async () => { const s = await import('./js/features/supplies.js'); s.addToBuy('Wipes', 'Diapers'); await new Promise(r => setTimeout(r, 20)); s.addToBuy('Bottles', 'Feeding'); });
check(await until(async () => (await text('.buycard').catch(() => '')).includes('2 to buy: Wipes, Bottles')), 'Supplies card: 2 to buy: Wipes, Bottles');
await A.click('.buycard'); check((await text('h1')).includes('Supplies'), 'Tapping it opens the list');

// Arrange Today: extras only get a row once on; old switches carry over
const rows = () => A.locator('[data-list="blk"] [data-blkon]').evaluateAll(l => l.map(x => x.dataset.blkon));
await view('arrange'); let r = await rows();
check(!['diaper', 'pumping', 'contacts', 'colostrum'].some(x => r.includes(x)) && r.includes('supplies'), `No rows for extras that are off (${r})`);
await set('diaper', 'cloth', true); check((await text('[data-id="diaper"][data-drag="blk"]')).includes('Cloth diapers'), 'Cloth diapers on: its row shows');
await set('care', 'own', [{ id: 'q1', n: 'Oil hair', e: '✨', often: 1, show: false }, { id: 'q2', n: 'Gums', e: '✨', often: 1, show: true }]);
await sleep(1200);
await A.evaluate(() => { for (const k of ['arrMoved', 'todayHide']) localStorage.removeItem('picos.' + k); localStorage.setItem('picos.supToday', 'off'); localStorage.setItem('picos.opt.milkstock.card', 'false'); localStorage.setItem('picos.opt.contacts.pin', '"today"'); });
await A.reload(); await A.locator('.now').waitFor(); await sleep(600);
const hid = await A.evaluate(() => [localStorage.getItem('picos.todayHide'), localStorage.getItem('picos.healthHide'), localStorage.getItem('picos.supToday')]);
check(JSON.parse(hid[0]).sort().join() === 'milkstock,supplement' && JSON.parse(hid[1]).join() === 'contacts' && !hid[2], `Old switches carried over once (${hid})`);
check(!(await A.locator('.supcard, .supline, .milkcard').count()), 'Both cards stay hidden on Today');
check(await visible('.wk:has-text("Gums")') && !(await A.locator('.wk:has-text("Oil hair")').count()), 'A care item that was off stays off');
await view('arrange'); await A.click('[data-grpopen="care"]'); await A.click('[data-grptick="care:own:q1"]'); await view('home');
check(await visible('.wk:has-text("Oil hair")'), 'Ticking it on Arrange Today shows it');
await A.reload(); await A.locator('.now').waitFor(); await sleep(600); check(await visible('.wk:has-text("Oil hair")'), 'And it stays after reopening');

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL DEC 22 TESTS PASSED');
process.exit(fails ? 1 : 0);
