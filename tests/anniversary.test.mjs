// The anniversary card on Today (Dec 26 2026): which days, the words, the night line, the gentler card while the baby is
// ill, Close per phone, Add a memory, the confetti once, the switch on Arrange Today, and the age in calendar months.
import { chromium } from 'playwright';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();
const noon = new Date(2026, 11, 23, 12, 0).getTime();
async function phone(opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light', serviceWorkers: 'block', ...opts });
  await ctx.addInitScript(() => localStorage.setItem('picos.look', 'light'));
  const p = await ctx.newPage(); p.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
  await p.clock.setFixedTime(noon);
  await p.goto('http://localhost:5173/?emu=1'); await p.fill('#su-name', 'Test baby'); await p.fill('#su-birth', '2026-12-16'); await p.click('[data-setup="Sergio"]'); await p.locator('.now').waitFor();
  return p;
}
const A = await phone();
const draw = (p = A) => p.evaluate(async () => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(); c.S.view = 'home'; c.render(); });
const born = (d, p = A) => p.evaluate(async d => { const c = await import('./js/core.js'); (await import('./js/db.js')).saveBaby({ name: 'Test baby', birth: d }); c.S.baby = { ...c.S.baby, birth: d }; c.S.view = 'home'; c.render(); }, d);
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const n = sel => A.locator(sel).count();
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };

// ── Which days ──
const keys = await A.evaluate(async () => { const { anniversary } = await import('./js/anniversary.js'), at = (b, y, m, d, h = 9) => anniversary(b, new Date(y, m - 1, d, h).getTime())?.key || '';
  return { wk: [at('2026-12-16', 2026, 12, 16), at('2026-12-16', 2026, 12, 22), at('2026-12-16', 2026, 12, 23, 0), at('2026-12-16', 2026, 12, 23, 23), at('2026-12-16', 2026, 12, 24), at('2026-12-16', 2026, 12, 30), at('2026-12-16', 2027, 1, 6), at('2026-12-16', 2027, 1, 13)],
    mo: [at('2026-09-23', 2026, 10, 23), at('2026-09-23', 2026, 12, 22), at('2026-09-23', 2026, 12, 23), at('2026-09-23', 2026, 12, 24), at('2026-09-23', 2027, 8, 23)],
    yr: [at('2026-09-23', 2027, 9, 23), at('2026-09-23', 2027, 10, 23), at('2026-09-23', 2029, 9, 23), at('2026-09-23', 2031, 9, 23)],
    end: [at('2026-10-31', 2026, 11, 30), at('2026-10-31', 2026, 12, 1), at('2026-10-31', 2026, 12, 31), at('2026-10-31', 2027, 2, 28), at('2026-10-31', 2027, 3, 1), at('2028-02-29', 2029, 2, 28), at('2028-02-29', 2029, 3, 1)],
    due: [at('2027-04-10', 2026, 12, 23), at('', 2026, 12, 23)] }; });
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// Persona round 3 (Sergio: yes): the card also shows the day after, as "yesterday".
check(same(keys.wk, ['', '', 'w1', 'w1', 'w1', 'w2', 'w3', '']), `Weeks 1 to 3, all day and the day after, no week 4 (${keys.wk})`);
check(same(keys.mo, ['m1', '', 'm3', 'm3', 'm11']), `Months on the day and the day after (${keys.mo})`);
check(same(keys.yr, ['y1', '', 'y3', 'y5']), `Birthdays, no months after the first year (${keys.yr})`);
check(same(keys.end, ['m1', 'm1', 'm2', 'm4', 'm4', 'y1', 'y1']), `Born on the 31st or Feb 29: the last day of a shorter month, and the day after (${keys.end})`);
check(same(keys.due, ['', '']), 'Nothing before the birth, or without a date');
const words = await A.evaluate(async () => { const { WORDS } = await import('./js/anniversary.js'); return Object.values(WORDS); });
check(words.length === 18 && new Set(words.map(w => w[1])).size === 18, 'Every date has its own note');

const couple = await A.evaluate(async () => { const { WORDS, GENTLE } = await import('./js/anniversary.js'); return [...Object.values(WORDS).flat(), ...GENTLE].filter(t => /together|each other|two of you|both of you|yourselves|team|partner/i.test(t.replace('getting to know each other', ''))); }); // that one is you and the baby
check(!couple.length, `The words speak to one person, not to a couple (${couple.join(' | ')})`);

// ── A due date that has passed is not a birth ──
check(!(await n('.anniv')), 'Week 1 with nothing logged yet: no card (it may still be a due date)');
await A.evaluate(async t => (await import('./js/db.js')).saveEntry('an1', { id: 'an1', type: 'diaper', kind: 'wet', start: t, end: t, by: 'Sergio', deleted: false }), noon - 36e5);
check(await until(() => n('.anniv')), 'After the first diaper the card is there');
check(/1 ?week ?One week in the world! The first week is the steepest, and you got through it/.test(await text('.anniv')), `Its words (${await text('.anniv')})`);

// ── Confetti: once ──
check(await until(() => A.evaluate(() => document.getAnimations().some(a => a.effect.target?.closest('.an-conf'))), 3000), 'The confetti falls the first time');
await draw(); check(await n('.an-conf i') > 8, 'A redraw in the middle carries on with it');
await A.clock.setFixedTime(noon + 5000); await draw();
check(await n('.an-conf i') === 8 && await A.evaluate(() => !document.getAnimations().some(a => a.effect.target?.closest('.an-conf'))), 'Afterwards eight pieces rest, nothing moves');
const calm = await phone({ reducedMotion: 'reduce' }); await born('2026-10-23', calm); await sleep(300);
check(await calm.locator('.anniv').count() === 1 && await calm.evaluate(() => !document.getAnimations().some(a => a.effect.target?.closest('.an-conf'))), 'Phone animations off: the card, no movement');
await calm.context().close();

// ── The 3-month day ──
await born('2026-09-23');
check(/3 months old/.test(await text('.topbar .sub')) && /Three months today!/.test(await text('.anniv h3')), `The age and the card agree (${await text('.topbar .sub')})`);
const ages = await A.evaluate(async () => { const { ageAt } = await import('./js/features/milestones.js'), f = (b, y, m, d) => ageAt(new Date(y, m - 1, d, 12).getTime(), b);
  return [f('2026-12-01', 2027, 3, 1), f('2026-09-23', 2026, 12, 22), f('2026-10-31', 2027, 2, 28)]; });
check(same(ages, ['3 months', '12 weeks', '4 months']), `Milestone ages turn on the same day (${ages})`);

// ── Add a memory ──
await A.click('[data-act="annivmem"]'); await A.locator('#mi-title').waitFor();
check(await A.inputValue('#mi-title') === '3 months old' && await A.inputValue('#mi-date') === '2026-12-23', 'Add a memory: title and day filled in');
await A.click('[data-act="savemile"]');
check(await until(() => A.evaluate(async () => (await import('./js/features/milestones.js')).milestones().some(m => m.title === '3 months old'))), 'It is saved as a milestone');
await draw();
await A.evaluate(async () => { (await import('./js/features.js')).setOn('milestones', false); }); await until(async () => !(await n('[data-act="annivmem"]')));
check(!(await n('[data-act="annivmem"]')) && await n('[data-act="annivclose"]') === 1, 'Milestones off: only Close');
await A.evaluate(async () => { (await import('./js/features.js')).setOn('milestones', true); }); await until(() => n('[data-act="annivmem"]'));

// ── Night: one quiet line ──
await A.clock.setFixedTime(new Date(2026, 11, 23, 3, 0).getTime()); await draw();
check(await n('.anniv-line') === 1 && !(await n('.anniv')) && /Three months today/.test(await text('.anniv-line')), 'At 3 AM: one quiet line');
await A.click('.anniv-line');
check(await n('.anniv') === 1 && !(await n('.anniv[data-party]')), 'A tap opens the card, without movement');
await A.clock.setFixedTime(noon); await draw();

// ── Baby ill ──
await A.evaluate(async t => (await import('./js/db.js')).saveItem('illnesses', 'ill1', { id: 'ill1', title: 'Cold', symptoms: ['Cough'], startDay: '2026-12-22', endDay: '', createdAt: t, by: 'Sergio', deleted: false }), noon);
if (await until(() => n('.ill-pin'), 4000)) {
  check(await A.evaluate(() => document.querySelector('.ill-pin').nextElementSibling?.matches('.anniv.soft')), 'Ill: the card sits right under the Illness card');
  check(!(await n('.an-conf')) && /^3 ?months ?Three months today (Not the day|The party)/.test(await text('.anniv')), `Ill: no confetti, a gentler note (${await text('.anniv')})`);
  await A.evaluate(async () => (await import('./js/db.js')).saveItem('illnesses', 'ill1', { deleted: true })); await until(async () => !(await n('.ill-pin')));
} else check(false, 'Illness card shows');

// ── A poo colour to call about ──
await A.evaluate(async t => (await import('./js/db.js')).saveEntry('an2', { id: 'an2', type: 'diaper', kind: 'dirty', color: 'White', start: t, end: t, by: 'Sergio', deleted: false }), noon - 18e5);
check(await until(() => n('.poo-warn')), 'A pale poo: the "call your pediatrician" line shows');
check(await n('.anniv.soft') === 1 && !(await n('.an-conf')), 'With it: the gentler card, no confetti');
await A.evaluate(async () => (await import('./js/db.js')).saveEntry('an2', { deleted: true })); await until(async () => !(await n('.poo-warn')));

// ── Arrange Today and Close ──
const arr = v => A.evaluate(async v => { const c = await import('./js/core.js'); c.S.view = v; c.render(); }, v);
await arr('arrange'); check(/Anniversaries/.test(await text('.ar-row:has([data-blkon="anniv"])')), 'Arrange Today has an Anniversaries row');
await A.click('[data-blkon="anniv"]'); await arr('home'); check(!(await n('.anniv')), 'Switched off: no card');
await arr('arrange'); await A.click('[data-blkon="anniv"]'); await arr('home'); check(await n('.anniv') === 1, 'Switched on again: it is back');
await A.click('[data-act="annivclose"]'); check(!(await n('.anniv')), 'Close puts it away');
await A.reload(); await A.locator('.now').waitFor(); await sleep(800); check(!(await n('.anniv')), 'It stays away after reopening the app');
await born('2026-08-23'); check(/Four months of firsts/.test(await text('.anniv h3')), 'The next date shows again');

await browser.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
