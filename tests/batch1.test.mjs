// Design batch 1 from the persona pilot (Dec 23): a plain summary line and a who-is-who key on Happened today, a
// running timer strip off Today, questions that go on a visit within 7 days by themselves, the round + only on pages
// (a link on cards), a dimmer night look where Baby care waits for the morning, and the diaper colours in two rows
// (the "tell your doctor" ones never folded) with Anything else? folded.
import { chromium } from 'playwright';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light' });
await ctx.addInitScript(() => localStorage.setItem('picos.look', 'light'));
const A = await ctx.newPage(); A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const URL0 = 'http://localhost:5173/?emu=1';
const visible = sel => A.locator(sel).first().isVisible();
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };
const view = v => A.evaluate(async v => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(); await new Promise(r => setTimeout(r, 150)); c.S.view = v; c.render(); }, v);
const home = () => view('home');
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// ── Happened today: plain line + who is who ──
check(/No feeds yet today/.test(await text('.handoff .ho-sum')), 'Plain line before any feed: "No feeds yet today"');
await A.evaluate(async () => { const db = await import('./js/db.js'), t = Date.now() - 50 * 6e4; db.saveEntry('b1feed', { type: 'feed', kind: 'left', start: t, end: t + 12 * 6e4, by: 'Sergio', deleted: false }); });
await until(() => A.evaluate(async () => (await import('./js/core.js')).S.entries.some(e => e.id === 'b1feed'))); await home();
check(/^Fed 1 time today · last 50 min ago$/.test(await text('.handoff .ho-sum')), `Plain line after a feed (${await text('.handoff .ho-sum')})`);
check(/S = Sergio/.test(await text('.handoff .ho-key')) && !/AR =/.test(await text('.handoff .ho-key')), 'Who is who: only the initials in the card');

// ── Timer strip ──
await A.click('[data-act="sleep"]'); await sleep(500); await home();
check(!(await A.locator('.run-strip').count()), 'No strip on Today (the big button shows it)');
await A.click('[data-tab="health"]'); await sleep(300);
check(!(await A.locator('.run-strip').count()), 'Health: no strip while the Sleep tick is off (off at first)');
await A.evaluate(async () => { (await import('./js/opts.js')).setOpt('sleep', 'strip', true); (await import('./js/core.js')).render(); }); await sleep(300);
check(await visible('.run-strip.sleep') && /Sleeping · \d+ min/.test(await text('.run-strip')), 'Health, tick on: the strip says Sleeping · N min');
await A.click('.run-strip'); await sleep(400);
check(await A.evaluate(async () => (await import('./js/core.js')).S.sheet?.kind === 'sleep'), 'Tapping the strip opens the Sleep card');

// ── Past record: a link on cards, the round + on pages ──
check(await A.locator('#sheet .pastlink').count() === 1 && !(await A.locator('#sheet .pastfab').count()), 'Sleep card: + Add a past sleep link, no floating button');
check(/Add a past sleep/.test(await text('#sheet .pastlink')), 'The link says what it adds');
await view('last24'); await sleep(200);
check(await visible('#app .pastfab') && !(await A.locator('#app .pastfab .lab').count()), 'Last 24 hours: the round + only, no "Past record" label');

// ── Questions go on a visit within 7 days ──
await A.evaluate(async () => { const db = await import('./js/db.js'), soon = Date.now() + 3 * 864e5, far = Date.now() + 20 * 864e5;
  db.saveEntry('b1visit', { type: 'visit', kind: 'checkup', title: '2-month check', note: '', time: '10:00', start: soon, end: soon, by: 'Sergio', deleted: false });
  db.saveEntry('b1q1', { type: 'diaper', kind: 'wet', note: 'Smells odd', askDoc: true, start: Date.now() - 6e4, end: Date.now() - 6e4, by: 'Sergio', deleted: false });
  db.saveEntry('b1q2', { type: 'question', note: 'Kept for later', askDoc: true, askVisit: '', askDone: false, start: Date.now(), end: Date.now(), by: 'Sergio', deleted: false }); void far; });
await until(() => A.evaluate(async () => { const V = await import('./js/features/visits.js'); return V.asksFor('b1visit').some(e => e.id === 'b1q1'); }));
const q = await A.evaluate(async () => { const V = await import('./js/features/visits.js'); return { on: V.asksFor('b1visit').map(e => e.id), wait: V.waiting().map(e => e.id) }; });
check(q.on.includes('b1q1'), 'A new question goes on the visit 3 days away by itself');
check(q.wait.includes('b1q2') && !q.on.includes('b1q2'), '"Not on a visit yet" ones stay waiting');
await home(); await A.click('[data-act="diaper"]'); await sleep(300); await A.click('#sheet [data-act="shownote"]').catch(() => {}); await sleep(200);
const hint = await A.evaluate(() => { const b = document.querySelector('#askdoc'); if (!b) return null; b.checked = true; const h = document.querySelector('.ask-hint'); return h && getComputedStyle(h).display !== 'none' ? h.textContent : ''; });
check(/Goes on the 2-month check/.test(hint || ''), `Under Ask the doctor: where it goes (${hint})`);
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveEntry('b1visit', { start: Date.now() + 20 * 864e5, end: Date.now() + 20 * 864e5 }); });
await until(() => A.evaluate(async () => { const V = await import('./js/features/visits.js'); return !V.asksFor('b1visit').some(e => e.id === 'b1q1'); }));
check(await A.evaluate(async () => { const V = await import('./js/features/visits.js'); return V.waiting().some(e => e.id === 'b1q1'); }), 'A visit 20 days away: the question waits on the list');
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveEntry('b1visit', { deleted: true }); db.saveEntry('b1q1', { deleted: true }); db.saveEntry('b1q2', { deleted: true }); });

// ── Diaper colours and Anything else? ──
await home(); await A.click('[data-act="diaper"]'); await sleep(300);
const rows = await A.evaluate(() => [...document.querySelectorAll('#sheet .timeline-chips.wrap')].map(r => [...r.querySelectorAll('[data-color]')].map(b => b.dataset.color)).filter(r => r.length));
check(JSON.stringify(rows) === JSON.stringify([['Yellow', 'Green', 'Brown'], ['Black', 'Red', 'White']]), `Colours in two rows: usual, then the doctor ones (${JSON.stringify(rows)})`);
check(/Tell your doctor about these/.test(await text('#sheet .colour-warn-lab')), 'The second row has its label');
check(await visible('#sheet .fold-row') && !(await A.locator('#sheet [data-dflag]').count()), 'Anything else? is one folded row');
await A.click('#sheet .fold-row'); await sleep(300);
check(await A.locator('#sheet [data-dflag]').count() >= 5, 'Tapping it shows the chips');

// ── Night look ──
await A.evaluate(async () => { const db = await import('./js/db.js'), t = Date.now() - 5 * 864e5; db.saveEntry('b1bath', { type: 'care', kind: 'bath', start: t, end: t, by: 'Sergio', deleted: false }); });
await sleep(500); await home();
const dayDue = await A.locator('.wk.due').count();
await A.evaluate(async () => { document.documentElement.dataset.theme = 'dark'; const c = await import('./js/core.js'); c.render(); });
await sleep(200);
check(dayDue > 0 && !(await A.locator('.wk.due').count()), `Night look: Baby care waits for the morning (${dayDue} due by day, none at night)`);
const bg = await A.evaluate(() => { const b = document.querySelector('.act.feed'); return getComputedStyle(b).color; });
check(bg === 'rgb(234, 217, 194)', `Night look: big buttons use the light text on a dimmer colour (${bg})`);
await A.evaluate(() => { document.documentElement.dataset.theme = 'light'; });

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
