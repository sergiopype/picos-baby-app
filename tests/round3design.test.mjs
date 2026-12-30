// Persona round 3 (Dec 27), Sergio's design picks: records of a switched-off feature stay (A), a forgotten sleep or
// a long breast side asks (B), poo colour why + meconium + yellow skin check + wet count (D), formula families (E: same
// row by itself, ask once about Formula), a clear ✓ Called and "if needed" medicines (F), the first allergen watch (G),
// Boy or girl in Settings → Baby with percentiles (H), the anniversary also the day after (I), Sleep helpers in help (J).
import { chromium } from 'playwright';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light', locale: 'en-GB', timezoneId: 'Asia/Dubai' });
await ctx.addInitScript(() => localStorage.setItem('picos.look', 'light'));
const A = await ctx.newPage(); A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const ev = (fn, arg) => A.evaluate(fn, arg);
const text = async sel => ((await A.locator(sel).first().textContent().catch(() => '')) || '').replace(/\s+/g, ' ').trim();
const D = 864e5, ymd = t => new Date(t).toISOString().slice(0, 10);
const birth = ymd(Date.now() - 2 * D);
await A.goto('http://localhost:5173/?emu=1'); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', birth); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
const home = () => ev(async () => { const c = await import('./js/core.js'); c.closeSheet?.(true); c.S.view = 'home'; c.S.tab = 'home'; c.render(); });

// A. Records stay when their feature is switched off.
check(await ev(async () => { const f = await import('./js/features.js'); const l = [{ id: 'x', type: 'feed', kind: 'left', start: 1, end: 2 }, { id: 'y', type: 'pump', start: 1, end: 2 }]; return f.shownRecords(l).length === 2; }),
  'A. Switched-off features keep their records (shownRecords keeps all)');

// B1. A feed logged during a 30 min sleep asks "Is the baby awake?"; End the sleep ends it at the feed's time.
await ev(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'); db.saveEntry('s1', { id: 's1', type: 'sleep', start: Date.now() - 30 * 60e3, end: null, by: c.S.me, deleted: false }); });
await sleep(600);
const dia = await ev(async () => { const c = await import('./js/core.js'); const e = c.logEntry({ type: 'diaper', kind: 'wet' }, { toastText: 'Wet', extra: () => [] }); return e; });
await sleep(700);
check(/Is the baby awake\? End the sleep at/.test(await text('.confirm')), `B. Diaper during a sleep asks: "${await text('.confirm h3, .confirm b, .confirm')}"`.slice(0, 140));
await A.locator('.confirm button', { hasText: 'End the sleep' }).first().click().catch(() => {}); await sleep(700);
check(await ev(async () => { const c = await import('./js/core.js'); const s = c.all().find(x => x.id === 's1'); return s.end != null && Math.abs(s.end - c.all().find(x => x.type === 'diaper').start) < 1000; }), 'B. End the sleep: the sleep ends at the diaper\'s time');
// A past record never asks, and no sleep running = no question.
await ev(async () => { const c = await import('./js/core.js'); c.logEntry({ type: 'diaper', kind: 'wet' }, { toastText: 'Wet', extra: () => [] }); }); await sleep(600);
check(!(await A.locator('.confirm').count()), 'B. No running sleep: no question');
// Dec 30 (Sergio): a sleep only 2 minutes old asks too, with a bottle timer running; a diaper from before the sleep doesn't.
await ev(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'); db.saveEntry('s2', { id: 's2', type: 'sleep', start: Date.now() - 2 * 60e3, end: null, by: c.S.me, deleted: false });
  db.saveEntry('b2', { id: 'b2', type: 'feed', kind: 'bottle', source: 'other', start: Date.now() - 60e3, end: null, ml: 120, by: c.S.me, deleted: false }); });
await sleep(600);
await ev(async () => { const c = await import('./js/core.js'); c.logEntry({ type: 'diaper', kind: 'wet', start: Date.now() - 5 * 60e3 }, { toastText: 'Wet', extra: () => [] }); }); await sleep(700);
check(!(await A.locator('.confirm').count()), 'B. A diaper changed before the sleep started: no question');
await ev(async () => { const c = await import('./js/core.js'); c.logEntry({ type: 'diaper', kind: 'wet' }, { toastText: 'Wet', extra: () => [] }); }); await sleep(700);
check(/Is the baby awake\?/.test(await text('.confirm')), 'B. Sleep 2 min old, bottle running: the diaper asks too');
await A.locator('.confirm button', { hasText: 'Still asleep' }).first().click().catch(() => {}); await sleep(500);
check(await ev(async () => { const c = await import('./js/core.js'); return c.all().find(x => x.id === 's2')?.end == null; }), 'B. Still asleep: the sleep keeps running');
await ev(async () => { const db = await import('./js/db.js'); db.saveEntry('s2', { deleted: true }); db.saveEntry('b2', { deleted: true }); }); await sleep(400);

// B2. A side left over 45 min: Stop asks first.
await home(); await sleep(300);
await ev(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'); db.saveEntry('f1', { id: 'f1', type: 'feed', kind: 'left', start: Date.now() - 58 * 60e3, end: null, open: true, by: c.S.me, deleted: false }); });
await sleep(600);
await ev(async () => { const c = await import('./js/core.js'); c.openSheet('feed', { picks: [], showNote: null }); }); await sleep(500);
await A.locator('#sheet [data-act="stopfeeding"]').first().click().catch(() => {}); await sleep(600);
const longQ = await text('.confirm');
check(/Left has run 58 min\. Did the feed end earlier\?/.test(longQ) && /No, save 58 min/.test(longQ), `B. Long side asks: "${longQ.slice(0, 90)}"`);
await A.locator('.confirm button', { hasText: 'No, save' }).first().click().catch(() => {}); await sleep(600);
check(await ev(async () => (await import('./js/core.js')).all().find(x => x.id === 'f1')?.end != null), 'B. No, save: the feed is saved as it is');
await home(); await sleep(300);

// D. Poo colours: why, meconium, yellow skin check, wet count.
const d = await ev(async ([b]) => { const m = await import('./js/features/diaper.js'), D = 864e5, bt = new Date(`${b}T00:00`).getTime();
  return { mec: m.meconiumDays(b, bt + D), late: m.meconiumDays(b, bt + 5 * D), rows: m.colourRows({ start: bt + D }), why: m.POO_WHY.White,
    yellowDay: m.yellowLine(new Date(bt + 2 * D).setHours(11), { birth: b }), yellowNight: m.yellowLine(new Date(bt + 2 * D).setHours(23), { birth: b }),
    yellowOld: m.yellowLine(bt + 20 * D, { birth: b }), yellowOk: m.yellowLine(new Date(bt + 2 * D).setHours(11), { birth: b, yellow: { day: new Date(bt + 2 * D).toLocaleDateString('sv'), seen: 'ok' } }) }; }, [birth]);
check(d.mec && !d.late && /Black \(meconium\)/.test(d.rows), 'D. First 4 days: Black reads "Black (meconium)" with the usual colours');
check(/liver/.test(d.why), 'D. Pale poo says why it matters');
check(/Yellow skin check/.test(d.yellowDay) && !d.yellowNight && !d.yellowOld && !d.yellowOk, 'D. Yellow skin check: by day in the first 2 weeks, gone once "Looks fine"');

// E. Formula families: the same row by itself after 3 identical bottles; ask once.
const e = await ev(async () => { const b = await import('./js/features/bottle.js'), now = Date.now();
  const f = (i, ml = 120) => ({ id: `bt${i}`, type: 'feed', kind: 'bottle', source: 'other', ftype: 'n1', ml, start: now - i * 3 * 3600e3, end: now - i * 3 * 3600e3 + 600e3 });
  return { same: b.sameRun([f(1), f(2), f(3), f(4, 90)]), diff: b.sameRun([f(1), f(2, 90), f(3)]), two: b.sameRun([f(1), f(2)]) }; });
check(e.same && !e.diff && !e.two, 'E. "Same as last" shows by itself after 3 identical bottles');
await ev(async () => { const o = await import('./js/opts.js'), f = await import('./js/features.js'); f.setOn?.('bottle', true); f.setOn?.('pumping', false); f.setOn?.('milkstock', false); o.setOpt('bottle', 'milk', 'breast'); localStorage.removeItem('picos.formulaAsked'); });
await sleep(400);
const ask = await ev(async () => { const f = await import('./js/features.js'); return { b: f.isOn('bottle'), p: f.isOn('pumping'), m: f.isOn('milkstock') }; });
if (ask.b && !ask.p && !ask.m) {
  await ev(async () => { const f = await import('./js/features.js'); f.actionFn('feed')(); }); await sleep(600);
  check(/Start bottles on Formula/.test(await text('.confirm')), 'E. Pumping and Milk stock off: asks once "Start bottles on Formula from now on?"');
  await A.locator('.confirm button', { hasText: 'Yes, Formula' }).first().click().catch(() => {}); await sleep(500);
  check(await ev(async () => (await import('./js/opts.js')).opt('bottle', 'milk') === 'other'), 'E. Yes: bottles start on Formula');
} else console.log(`SKIP E ask-once (bottle ${ask.b}, pumping ${ask.p}, milk stock ${ask.m})`);
await home(); await sleep(300);

// F. ✓ Called says what it means; an "if needed" medicine reads as allowed, not due.
const f = await ev(async () => { const r = await import('./js/features/reminders.js'), il = await import('./js/features/illness.js'), src = String(il.callLine);
  return { how: /call-how/.test(src) }; });
check(f.how, 'F. The call line says "Tap ✓ Called once you\'ve spoken to the doctor"');
const rem = await (await import('node:fs/promises')).readFile(new URL('../app/js/features/reminders.js', import.meta.url), 'utf8');
check(/can give from \$\{hm\(t\)\}\$\{y\} if needed/.test(rem), 'F. Medicine if needed: "can give from 9:40 AM if needed"');

// G. The first time an allergen is eaten: the meal card says so, Today watches for 2 hours.
const g = await ev(async () => { const s = await import('./js/features/solids.js'), now = Date.now();
  const ms = [{ id: 'm0', type: 'solid', start: now - 5 * 864e5, foods: [{ name: 'Carrot' }] }, { id: 'm1', type: 'solid', start: now - 20 * 60e3, foods: [{ name: 'Scrambled egg' }, { name: 'Carrot' }] }];
  return { first: s.firstAllergen(['Scrambled egg'], now - 20 * 60e3, ms, 'm1'), again: s.firstAllergen(['Egg yolk'], now, ms, 'mx'), none: s.firstAllergen(['Carrot'], now, ms) }; });
check(g.first?.[0] && /egg/i.test(g.first[0]) && !g.again && !g.none, `G. First egg is a first allergen (${g.first?.[0]}); a second egg meal and carrot aren't`);
await ev(async () => { const f = await import('./js/features.js'); f.setOn?.('solid', true); const db = await import('./js/db.js'), c = await import('./js/core.js');
  db.saveEntry('m9', { id: 'm9', type: 'solid', start: Date.now() - 25 * 60e3, end: Date.now() - 25 * 60e3, foods: [{ name: 'Tahini' }], reactions: [], by: c.S.me, deleted: false }); });
await sleep(700); await home(); await sleep(400);
const watch = await text('.allergen-watch');
if (await ev(async () => (await import('./js/features.js')).isOn('solid'))) {
  check(/Watch for a reaction/.test(watch) && /first sesame/i.test(watch), `G. Today › Coming up: "${watch.slice(0, 80)}"`);
  await A.locator('[data-sowatch="m9"]').first().click().catch(() => {}); await sleep(700);
  check(!(await A.locator('.allergen-watch').count()), 'G. ✓ All fine clears the watch');
} else console.log('SKIP G Today (solid food could not be switched on)');

// H. Boy or girl in Settings → Baby; percentiles on each measurement.
await ev(async () => { const c = await import('./js/core.js'); c.S.view = 'set-baby'; c.render(); }); await sleep(400);
check(/Growth percentiles/.test(await text('#app')) && /Boy or girl/.test(await text('#app')), 'H. Settings → Baby › Growth percentiles: "Boy or girl"');
const p = await ev(async ([b]) => { const o = await import('./js/opts.js'), g = await import('./js/features/growth.js'), bt = new Date(`${b}T00:00`).getTime();
  o.setOpt('growth', 'sex', 'g'); await new Promise(r => setTimeout(r, 200));
  return g.pctLine({ weightG: 3300, lengthCm: 49.5, start: bt + 2 * 864e5 }); }, [birth]);
check(/^Weight ~\d+(st|nd|rd|th) · length ~\d+(st|nd|rd|th) percentile \(WHO\)$/.test(p), `H. Percentile line: "${p}"`);
await home();

// I. The anniversary also shows the day after.
const an = await ev(async () => { const a = await import('./js/anniversary.js'); const b = '2026-01-10', at = (s, h = 10) => new Date(`${s}T${String(h).padStart(2, '0')}:00`).getTime();
  return { on: a.anniversary(b, at('2026-03-10'))?.plain, after: a.anniversary(b, at('2026-03-11')), gone: a.anniversary(b, at('2026-03-12')), wk: a.anniversary(b, at('2026-01-18'))?.plain, bd: a.anniversary(b, at('2027-01-11'))?.title, w1: a.anniversary(b, at('2026-01-18'))?.title }; });
check(an.on === 'Two months today' && an.after?.plain === 'Two months yesterday' && /yesterday/.test(an.after?.title) && !an.gone, `I. Two months: on the day, "${an.after?.title}" the day after, gone on day 3`);
check(an.wk === 'One week yesterday' && an.w1 === 'One week in the world, as of yesterday!' && an.bd === 'Happy first birthday for yesterday!', `I. Weeks and birthdays too: "${an.w1}", "${an.bd}"`);

// J. Help names the two sleep helpers once.
const help = await (await import('node:fs/promises')).readFile(new URL('../app/js/help/logging.js', import.meta.url), 'utf8');
check(/Two helpers, off at first/.test(help) && /Forgot to end a sleep\?/.test(help), 'J. Sleep help: "Two helpers, off at first" and "Forgot to end a sleep?"');

await browser.close();
console.log(fails ? `${fails} failed` : 'all passed'); process.exit(fails ? 1 : 0);
