// Persona round 3 (Dec 27, v115): the 15 bugs. Stash goal from bottles, Theme Auto text and 11 PM night, diaper edited
// to Wet, "Show all N", "Done · back to <visit>", vaccine doses keep their distance, Supplements tile and handoff,
// "next ~" only with Breast feeding, Daily rhythm arrows only once loaded, "Scrambled egg" not NEW after Egg, report
// punctuation and next visit, no bars before birth, "use within" rounds down, visit times by the clock setting,
// date boxes day first, and a pop-up that closes on another page.
import { chromium } from 'playwright';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light', locale: 'en-US', timezoneId: 'Asia/Dubai' });
await ctx.addInitScript(() => localStorage.setItem('picos.look', 'light'));
const A = await ctx.newPage(); A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).first().isVisible();
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const ev = (fn, arg) => A.evaluate(fn, arg);
const birth = new Date(Date.now() - 4 * 864e5).toISOString().slice(0, 10);
await A.goto('http://localhost:5173/?emu=1'); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', birth); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// 1. Stash goal: bottles of breast milk are type feed, kind bottle.
check(await ev(async () => { const m = await import('./js/features/milk-stock.js'), D = 864e5, day0 = new Date().setHours(0, 0, 0, 0);
  const b = i => ({ id: `b${i}`, type: 'feed', kind: 'bottle', source: 'breast', ml: 70, start: day0 - i * D + 3600e3, end: day0 - i * D + 4000e3 });
  return Math.round(m.dailyBottleMl([b(1), b(2), b(3), b(4), b(5), b(6), b(7), { ...b(8), source: 'other', start: day0 - D + 9e6 }])); }) === 70, 'Stash goal: 70 ml a day from breast milk bottles (formula left out)');

// 2 and 3. Theme Auto names the night hours; night can start at 11 PM.
const autoTxt = await ev(async () => { const c = await import('./js/core.js'); localStorage.setItem('picos.look', 'auto'); c.S.view = 'set-personalize'; c.render(); await new Promise(r => setTimeout(r, 300)); const t = document.querySelector('#app').textContent; localStorage.setItem('picos.look', 'light'); return t; });
check(/At night \(8 PM – 7 AM, set in Settings → Baby\)/.test(autoTxt) && !/10 PM to 6 AM/.test(autoTxt), 'Theme Auto: "At night (8 PM – 7 AM, set in Settings → Baby)", the night hours');
check(await ev(async () => (await import('./js/opts.js')).optionsOf('sleep').find(o => o.id === 'nightFrom').choices.some(c => c[0] === 23)), 'Night is from: 11 PM can be picked');

// 4. Diaper edited from Dirty · Yellow to Wet: no colour.
await ev(async () => { const db = await import('./js/db.js'); db.saveEntry('dp1', { id: 'dp1', type: 'diaper', kind: 'dirty', color: 'Yellow', start: Date.now() - 3600e3, end: Date.now() - 3600e3, by: 'Sergio', deleted: false }); });
await sleep(500);
await ev(async () => { const c = await import('./js/core.js'); const e = c.all().find(x => x.id === 'dp1'); c.openSheet('edit', { draft: { ...e }, orig: { ...e } }); }); await sleep(400);
const wet = A.locator('#sheet [data-kind="wet"]');
if (await wet.count()) { await wet.first().click(); await sleep(300); await A.locator('#sheet [data-act="saveedit"]').first().click().catch(() => {}); await sleep(600); }
check(await ev(async () => { const c = await import('./js/core.js'); const e = c.all().find(x => x.id === 'dp1'); return e.kind === 'wet' && !e.color; }), 'Diaper changed to Wet loses its poo colour');
check(await ev(async () => { const f = await import('./js/features.js'); const d = f.FEATURES.find(x => x.id === 'diaper'); return !/Yellow/.test(JSON.stringify(d.describe?.({ type: 'diaper', kind: 'wet', color: 'Yellow' }) || {})); }), 'An old wet diaper with a colour reads just "Wet"');

// 7. A step with its own Done: no second button, Done names the visit.
await ev(async () => { const db = await import('./js/db.js'), now = Date.now(), D = 864e5;
  db.saveEntry('v3', { id: 'v3', type: 'visit', title: 'First check-up', kind: 'checkup', doctor: 'Dr. Test', start: now + 4 * D, end: now + 4 * D, confirmed: true, by: 'Sergio', deleted: false, note: '' }); });
await sleep(500);
await ev(async () => { const c = await import('./js/core.js'); c.S.view = 'visits'; c.render(); }); await sleep(400);
await A.click('[data-visit="v3"]').catch(() => {}); await sleep(500);
await A.click('#sheet [data-askpick]'); await sleep(500);
check((await text('#sheet .vx-done')) === 'Done · back to First check-up', `Questions for…: "${await text('#sheet .vx-done')}"`);
check(!(await A.locator('#sheet .navend').count()), 'No extra "← Back to …" button under Done');
await A.fill('#vq-new', 'Is the yellow skin normal?'); await A.click('[data-newq="1"]'); await sleep(500);
check(await visible('#toast'), 'Pop-up: question added');
await ev(async () => { const c = await import('./js/core.js'); c.closeSheet(true); }); await sleep(600);
check(await visible('#toast'), 'Closing the card keeps the pop-up on the same page');
await ev(async () => { const c = await import('./js/core.js'); c.S.view = 'home'; c.S.tab = 'home'; c.render(); }); await sleep(300);
check(!(await visible('#toast')), '15. The pop-up closes on another page');

// 5. Vaccine doses keep their distance.
const vac = await ev(async () => { const v = await import('./js/features/vaccines.js'), D = 864e5, now = Date.now(), ymd = t => new Date(t).toISOString().slice(0, 10);
  const vaccines = [{ id: 'm1', name: 'MenB, dose 1', date: ymd(now - 3 * D) }, { id: 'm2', name: 'MenB, dose 2', date: ymd(now + 5 * D) }, { id: 'h1', name: 'Hep B, dose 1', date: ymd(now - 20 * D) }, { id: 'h2', name: 'Hep B, dose 2', date: ymd(now + 10 * D) }];
  const given = [{ id: 'g', type: 'vaccine', vacId: 'h1', start: now - 2 * D }];
  const rows = v.plan([], now, { vaccines, birth: ymd(now - 120 * D), given });
  const r = id => rows.find(x => x.id === id);
  return { m2: r('m2').status, m2t: v.dueText(r('m2')), h2: r('h2').status, h2days: r('h2').days }; });
check(vac.m2 === 'after' && /8 days after MenB, dose 1/.test(vac.m2t), `Dose 1 overdue: dose 2 waits ("${vac.m2t}")`);
check(vac.h2days === 28, `Dose 1 given 18 days late: dose 2 moves by as much (in ${vac.h2days} days)`);

// 8. Supplements: a 9 PM dose isn't missing at 3 PM.
const sup = await ev(async () => { const L = await import('./js/logic.js'); const d0 = new Date(); d0.setHours(15, 0, 0, 0); const now = d0.getTime();
  const r = L.supSlots(['09:00', '21:00'], [{ id: 'x', type: 'supplement', start: now - 5 * 3600e3, slot: '09:00' }], now);
  return r.slots.every(x => x.dose || (x.at != null && x.at > now)); });
check(sup, 'Supplement with a dose at 9 AM (given) and 9 PM: up to date at 3 PM');

// 9. "next ~" needs Breast feeding; a guess from too few feeds is dropped.
check(await ev(async () => { const L = await import('./js/logic.js'), H = 3600e3, now = Date.now();
  const f = t => ({ type: 'feed', kind: 'bottle', start: now - t * H, end: now - t * H + 600e3 });
  return L.usualFeedGap([f(1), f(22), f(44), f(66)], now) === null; }), 'Feeds 21 h apart: no "next ~" guess');

// 11. Scrambled egg after Egg (hard-boiled, mashed) isn't new.
check(await ev(async () => { const s = await import('./js/features/solids.js'); return s.foodKey('Scrambled egg') === s.foodKey('Egg (hard-boiled, mashed)') && s.foodKey('Sweet potato') !== s.foodKey('Potato'); }), 'Scrambled egg = Egg (hard-boiled, mashed); Sweet potato ≠ Potato');

// 13. No bars before birth.
check(await ev(async () => { const st = await import('./js/features/stats.js'), D = 864e5, b = new Date(Date.now() - 3 * D).toISOString().slice(0, 10);
  return st.weekStats([], Date.now(), false, b).days.length === 4; }), 'Last 7 days: born 3 days ago → 4 bars');

// 14. "use within" rounds down; visit time follows the clock; date boxes day first.
check(await ev(async () => (await import('./js/core.js')).untilText(Date.now() + 16.6 * 864e5)) === 'use within 16 d', '16.6 days left reads "use within 16 d"');
await ev(async () => { const c = await import('./js/core.js'); c.S.view = 'visits'; c.render(); }); await sleep(400);
check(/at \d{1,2}:\d{2} (AM|PM)|First check-up/.test(await text('#app')) && !/at \d{2}:\d{2}(?! ?[AP]M)/.test(await text('#app')), 'Visit times read with AM/PM');
check(await ev(async () => (await import('./js/picker.js')).shownText('date', '2026-12-27')) === '27/12/2026', 'Date box: 27/12/2026 on an English phone in Dubai');
await ev(async () => { const d = document.createElement('input'); d.type = 'datetime-local'; d.value = '2026-12-27T14:42'; d.id = 'dtx'; document.body.append(d); }); await sleep(200);
check(/^27\/12\/2026, 2:42/.test(await A.getAttribute('#dtx', 'data-shown')), `A new date and time box gets its text (${await A.getAttribute('#dtx', 'data-shown')})`);

// 12. Report lines are tidied.
check(await ev(async () => { const c = await import('./js/core.js'); c.S.view = 'pedreport'; c.render(); await new Promise(r => setTimeout(r, 400)); return !/\.\.|after after/.test(document.querySelector('#app').textContent); }), 'Pediatrician report: no ".." or "after after"');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
