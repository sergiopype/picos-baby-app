// Persona round 2 fixes (Dec 23): double taps (the second tap within 0.4 s on the same spot is dropped, so the pop-up's
// Undo can't undo the diaper just saved), Night shifts "Together" never above "Up", the running-timer strip on pages
// without a tab bar, pale poo on the Health handoff / Health only filter, Done clears every flagged diaper, one
// pale-poo question (not one per diaper), "＋ Add" on the question list says where it went, the Download everything
// pop-up says when Test baby records are left out, Last 24h night label from the night hours, vaccine "Due Dec 28" on
// a visit, and the Milk stock total with room-temperature bags.
import { chromium } from 'playwright';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light', acceptDownloads: true });
await ctx.addInitScript(() => { localStorage.setItem('picos.look', 'light'); window.__tapGuard = true; }); // the double-tap guard, as on a real phone
const A = await ctx.newPage(); A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const URL0 = 'http://localhost:5173/?emu=1';
const visible = sel => A.locator(sel).first().isVisible();
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };
const ev = (fn, arg) => A.evaluate(fn, arg);
const go = v => ev(async v => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(true); await new Promise(r => setTimeout(r, 150)); c.S.view = v; if (['home', 'health', 'more'].includes(v)) c.S.tab = v; c.render(); window.scrollTo(0, 0); }, v);
const diapers = () => ev(async () => (await import('./js/core.js')).all().filter(e => e.type === 'diaper' && !e.deleted));
const birth = new Date(Date.now() - 20 * 864e5).toISOString().slice(0, 10);
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', birth); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// ── Double tap: the second tap lands on the pop-up's Undo, and is dropped ──
await A.click('[data-act="diaper"]'); await sleep(400);
await A.click('#sheet [data-diaper="both"]'); await sleep(150);
await A.locator('#toast [data-toast="0"]').click(); await sleep(500);
check((await diapers()).length === 1, 'A tap on Undo 0.15 s after it appeared (the second tap of a double tap) is dropped: the diaper stays saved');
await sleep(500); await A.click('#toast [data-toast="0"]'); await sleep(600);
check((await diapers()).length === 0, 'A real tap on Undo a moment later still works');
// − / + steppers still take quick taps.
await A.evaluate(async () => { const b = document.createElement('button'); b.dataset.xstep = '1'; b.className = 'chip'; b.textContent = '+'; b.style.cssText = 'position:fixed;left:150px;top:300px;width:60px;height:60px;z-index:99'; let n = 0; b.addEventListener('click', () => n++); document.body.append(b); window.__steps = () => n; return true; });
for (let i = 0; i < 3; i++) await A.mouse.click(180, 330);
check(await A.evaluate(() => window.__steps()) === 3, 'Quick taps on a − / + stepper all count');
await A.evaluate(() => document.querySelector('[data-xstep]').remove());
await sleep(500); await A.evaluate(() => { const b = document.createElement('button'); b.id = 'tgx'; b.className = 'chip'; b.textContent = 'x'; b.style.cssText = 'position:fixed;left:150px;top:300px;width:60px;height:60px;z-index:99'; let n = 0; b.addEventListener('click', () => n++); document.body.append(b); window.__taps = () => n; });
await A.mouse.click(180, 330); await A.mouse.click(180, 330); await sleep(500); await A.mouse.click(180, 330);
check(await A.evaluate(() => window.__taps()) === 2, 'A chip (or tick, switch, Delete link): a double tap counts once, a tap half a second later counts again');
await A.evaluate(() => document.querySelector('#tgx').remove());

// ── Night shifts: Together never more than Up ──
const nt = await ev(async () => {
  const N = await import('./js/features/nights.js'), L = await import('./js/logic.js');
  const ns = N.lastNights([], [], Date.now(), 1)[0].ns, M = L.MIN, at = h => ns + h * 60 * M;
  // One long wake-up of the team: S taps 3 times 10 min apart, AR twice in between: Up 1, Together 1.
  const rec = (id, by, t) => ({ id, type: 'diaper', kind: 'wet', start: t, end: t, createdAt: t, by, deleted: false });
  const list = [rec('a', 'Sergio', at(5)), rec('b', 'Ana Rita', at(5.1)), rec('c', 'Sergio', at(5.3)), rec('d', 'Ana Rita', at(5.4)), rec('e', 'Sergio', at(5.55))];
  const s = N.nightSummary([], list, ns, ['Sergio', 'Ana Rita'], ns + 12 * L.HOUR);
  return [s.up, s.together];
});
check(nt[1] <= nt[0] && nt[0] === 1 && nt[1] === 1, `Night shifts: Up ${nt[0]}, Together ${nt[1]} (never more than Up)`);

// ── Running-timer strip on a page without the tab bar ──
await go('home'); await A.click('[data-act="sleep"]'); await sleep(500);
await ev(async () => (await import('./js/core.js')).closeSheet()); await sleep(200);
await go('visits'); await sleep(300);
check(!(await A.locator('.run-strip').count()), 'Sleep tick off (at first): no strip on Doctor visits');
await ev(async () => { (await import('./js/opts.js')).setOpt('sleep', 'strip', true); (await import('./js/core.js')).render(); }); await sleep(300);
check(!(await A.locator('.tabbar').count()) && await visible('.run-strip.sleep'), 'Doctor visits (no tab bar): the Sleeping strip shows at the bottom');
const rs = await A.locator('.run-strip').evaluate(el => { const c = getComputedStyle(el); return { h: el.getBoundingClientRect().height, anim: c.animationName, ol: c.outlineStyle }; });
check(rs.h <= 40 && rs.anim === 'run-pulse' && rs.ol === 'solid', `Compact (${Math.round(rs.h)} px) with the pulsing outline (${rs.anim})`);
const sb = await A.locator('.run-strip').boundingBox();
check(sb && sb.y + sb.height > 700, `It sits at the very bottom (${Math.round(sb?.y)} px)`);
await A.click('.run-strip'); await sleep(400);
check(await visible('#sheet [data-act="stopsleep"]'), 'Tapping it opens the Sleep card');
await A.click('#sheet [data-act="stopsleep"]'); await sleep(500);
await ev(async () => { (await import('./js/db.js')).saveEntry('tm-r2', { id: 'tm-r2', type: 'tummy', start: Date.now() - 4 * 60e3, end: null, by: 'Sergio', deleted: false }); }); await sleep(500);
await go('health'); await sleep(300);
check(!(await A.locator('.run-strip').count()), 'Tummy time running, its tick off: no strip');
await ev(async () => { (await import('./js/opts.js')).setOpt('tummy', 'strip', true); (await import('./js/core.js')).render(); }); await sleep(300);
check(/Tummy time · 4 min/.test(await A.locator('.run-strip.tummy').innerText().catch(() => '')), 'Tummy tick on: "Tummy time · 4 min" strip on Health');
await ev(async () => { (await import('./js/db.js')).saveEntry('tm-r2', { id: 'tm-r2', type: 'tummy', start: Date.now() - 4 * 60e3, end: Date.now(), by: 'Sergio', deleted: false }); }); await sleep(500);

// ── Pale poo: Health handoff, Health only, Done clears all, one question ──
await ev(async () => { const db = await import('./js/db.js'); const now = Date.now(), H = 36e5;
  db.saveEntry('p1', { id: 'p1', type: 'diaper', kind: 'dirty', color: 'White', start: now - 8 * H, end: now - 8 * H, by: 'Ana Rita', deleted: false, note: 'Pale or white poo', askDoc: true }); });
await sleep(500); await go('home');
await A.click('[data-act="diaper"]'); await sleep(400); await A.click('#sheet [data-color="White"]'); await sleep(500); await A.click('#sheet [data-diaper="dirty"]'); await sleep(600);
check(/already on Ask the doctor/.test(await text('#toast')), `Second pale diaper: "${await text('#toast .msg')}"`);
const ds = await diapers();
check(ds.filter(d => d.askDoc).length === 1, 'Only one pale-poo question for the doctor, not one per diaper');
await go('health'); await sleep(300);
check(await until(() => visible('.hrow:has-text("Pale or white poo")')), `Health handoff shows it (${await text('.hrow:has-text("Pale")').catch(() => '')})`);
await ev(async () => { const c = await import('./js/core.js'); c.S.view = 'last24'; c.S.af = { ...(c.S.af || {}), types: ['supplement', 'illness', 'growth', 'visit', 'vaccine'], health: true, who: 'any', when: 'all', order: 'new' }; c.render(); }); await sleep(300);
check(await visible('.l24-r:has-text("White")') || await visible('.l24-r:has-text("Pale")'), 'Last 24h → 🩺 Health only keeps the pale poo');
await go('home'); await sleep(300);
check(/2 diapers/.test(await text('.poo-warn')), `Today's line counts both (${await text('.poo-warn span')})`);
await A.click('.poo-warn [data-poodone]'); await sleep(700);
check(!(await A.locator('.poo-warn').count()), 'Done clears both: the line does not come back for the older one');

// ── ＋ Add on the question list says where it went ──
await ev(async () => { const c = await import('./js/core.js'); c.openSheet('asklist', {}); }); await sleep(300);
await A.fill('#vq-new', 'Hiccups a lot, is that normal?'); await A.click('[data-newq="1"]'); await sleep(400);
check(/Question (saved|added)/.test(await text('#toast .msg')), `＋ Add says so (${await text('#toast .msg')})`);
await ev(async () => (await import('./js/core.js')).closeSheet()); await sleep(200);

// ── Last 24h: the night label follows the night hours ──
const lab = await ev(async () => { const c = await import('./js/core.js'), db = await import('./js/db.js'); const d = new Date(); d.setHours(d.getHours() < 7 ? 3 : 21, 0, 0, 0); if (d > new Date()) d.setDate(d.getDate() - 1);
  for (let i = 0; i < 14; i++) { const t = Date.now() - (i + 1) * 36e5 * 1.5; db.saveEntry(`n${i}`, { id: `n${i}`, type: 'diaper', kind: 'wet', start: t, end: t, by: 'Sergio', deleted: false }); } await new Promise(r => setTimeout(r, 700));
  c.S.view = 'last24'; c.S.af = { types: [], who: 'any', when: 'all', order: 'new' }; c.render(); return [...document.querySelectorAll('.l24-h small')].map(x => x.textContent).join(' | '); });
check(/8 PM – 7 AM|20:00 – 07:00/.test(lab) && !/10 PM – 6 AM/.test(lab), `Night group says 8 PM – 7 AM (${lab})`);

// ── Download everything: Test baby records left out, said so ──
await ev(async () => { const db = await import('./js/db.js'); db.saveEntry('demo-x', { id: 'demo-x', type: 'diaper', kind: 'wet', start: Date.now() - 864e5, end: Date.now() - 864e5, by: 'Sergio', deleted: false, demo: true }); });
await sleep(400); await go('set-data'); await sleep(300);
if (await A.locator('[data-act="dlall"]').count()) {
  const dl = A.waitForEvent('download', { timeout: 15000 }).catch(() => null); await A.click('[data-act="dlall"]'); await dl;
  check(await until(() => text('#toast .msg').then(t => /Test baby records left out/.test(t))), `The pop-up says Test baby records are left out (${await text('#toast .msg')})`);
} else check(false, 'Data & privacy: Download everything button');

// ── Milk stock total counts room-temperature bags, like Today ──
await ev(async () => { const db = await import('./js/db.js'); const now = Date.now(), H = 36e5;
  const bag = (id, f) => db.saveMilk(id, { side: 'left', container: 'bag', note: '', deleted: false, discarded: false, ml: 50, left: 50, ...f });
  bag('m1', { code: 'L-1', place: 'room', pumpedAt: now - H }); bag('m2', { code: 'L-2', place: 'fridge', pumpedAt: now - H }); });
await sleep(600); await go('stock'); await sleep(300);
check(/^100 ml in 2 bags/.test(await text('.topbar .sub')), `Milk stock header: ${await text('.topbar .sub')}`);

// ── Reports: the oldest full day keeps the sleep that started the evening before ──
const sl = await ev(async () => { const db = await import('./js/db.js'), L = await import('./js/logic.js');
  const d0 = L.startOfDay() - 6 * L.DAY, s = d0 - 2 * L.HOUR, e = d0 + 5 * L.HOUR; // 10 PM the night before → 5 AM
  db.saveEntry('ov1', { id: 'ov1', type: 'sleep', start: s, end: e, by: 'Sergio', deleted: false, period: 'night' }); return [s, e]; });
await A.reload(); await A.locator('.now').waitFor(); await sleep(1500);
const got = await ev(async () => { const c = await import('./js/core.js'); return !!c.all().find(e => e.id === 'ov1'); });
check(got, 'A sleep that started the evening before the oldest day is loaded on opening (Reports counts its night)');
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
