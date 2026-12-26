// Dec 26 (Sergio, mockup v2): the questions list shows every open question with where it goes ("🩺 On the 2-month
// check · date" + Change ›, or "⏸ Waiting" + Pick a visit ›), a small red Delete only on questions written here, and
// the Health bar counts every question to ask. Night hours moved to Settings → Baby (Sleep settings points there).
import { chromium } from 'playwright';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light' });
await ctx.addInitScript(() => localStorage.setItem('picos.look', 'light'));
const A = await ctx.newPage(); A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).first().isVisible();
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };
const ev = (fn, arg) => A.evaluate(fn, arg);
const birth = new Date(Date.now() - 50 * 864e5).toISOString().slice(0, 10);
await A.goto('http://localhost:5173/?emu=1'); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', birth); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// A check-up in 5 days, and a diaper note ticked 🩺 Ask the doctor.
await ev(async () => { const db = await import('./js/db.js'), now = Date.now(), D = 864e5;
  db.saveEntry('v26', { id: 'v26', type: 'visit', title: '2-month check', kind: 'checkup', doctor: 'Dr. Test', start: now + 5 * D, end: now + 5 * D, confirmed: true, by: 'Sergio', deleted: false, note: '' });
  db.saveEntry('d26', { id: 'd26', type: 'diaper', kind: 'dirty', start: now - 3600e3, end: now - 3600e3, by: 'Sergio', deleted: false, note: 'Pale or white poo', askDoc: true }); });
await sleep(600);
await ev(async () => (await import('./js/core.js')).openSheet('asklist', {})); await sleep(300);
await A.fill('#vq-new', 'Hiccups a lot, is that normal?'); await A.click('[data-newq="1"]'); await sleep(500);
await A.fill('#vq-new', 'When can we start tummy time on the play mat?'); await A.click('[data-newq="1"]'); await sleep(500);
await ev(async () => { const c = await import('./js/core.js'); c.closeSheet(); c.S.view = 'visits'; c.render(); }); await sleep(400);
check(/3 questions to ask/.test(await text('.vx-bar')) && /All on a visit/.test(await text('.vx-bar')), `Bar counts every open question (${await text('.vx-bar')})`);

await A.click('[data-asklist]'); await sleep(400);
check(/3 to ask · 0 asked/.test(await text('#sheet .sheet-title small')), 'Header: "3 to ask · 0 asked"');
check(await A.locator('#sheet .vx-qq').count() === 3, 'All 3 open questions are on the list (none hidden because it is on a visit)');
const row = q => `#sheet .vx-qq:has(.qt:text("${q}"))`;
check(/On the 2-month check/.test(await text(`${row('Pale or white poo')} .qw.on`)) && /Change ›/.test(await text(`${row('Pale or white poo')} .qw .ch`)), 'Each one says where it goes: "🩺 On the 2-month check" with Change › under it');
check(!(await A.locator(`${row('Pale or white poo')} .qdel`).count()) && await visible(`${row('Hiccups a lot')} .qdel`), 'Delete only on a written question, none on the diaper one');
check(!(await A.locator('#sheet .vx-x[data-qdel]').count()), 'No ✕ on the list any more');

// Change › → Keep it waiting.
await A.click(`${row('When can we start')} .qw`); await sleep(400);
check(await visible('#sheet [data-askto="none"]'), 'Change › opens the list of visits plus Keep it waiting');
await A.click('#sheet [data-askto="none"]'); await sleep(500);
if (!(await A.locator('#sheet .vx-qq').count())) { await A.click('[data-asklist]'); await sleep(400); }
check(/Waiting/.test(await text(`${row('When can we start')} .qw`)) && /Pick a visit ›/.test(await text(`${row('When can we start')} .qw`)), 'Kept waiting: grey "⏸ Waiting" with Pick a visit ›');
check(await A.locator('#sheet .vx-qq').count() === 3, 'It stays on the list');

// Delete.
await A.click(`${row('Hiccups a lot')} .qdel`); await sleep(500);
check(/Question deleted/.test(await text('#toast .msg')) && await A.locator('#sheet .vx-qq').count() === 2, 'Delete removes it, with Undo');
await A.screenshot({ path: '/tmp/dec26-list.png' });

// ── Night hours on Settings → Baby ──
await ev(async () => { const c = await import('./js/core.js'); c.closeSheet(true); c.S.view = 'set-baby'; c.render(); }); await sleep(400);
check(await visible('.night-hours [data-opt="sleep|nightFrom|20"].on') && await visible('.night-hours [data-opt="sleep|nightTo|7"].on'), 'Settings → Baby: 🌙 Night hours, 8 PM to 7 AM');
await A.click('.night-hours [data-opt="sleep|nightFrom|22"]'); await sleep(400);
check(await until(() => ev(async () => (await import('./js/logic.js')).nightText() === '10 PM – 7 AM')), 'Picking 10 PM moves the whole app\'s night');
await ev(async () => { const c = await import('./js/core.js'); c.S.featPage = 'sleep'; c.S.view = 'feature'; c.render(); }); await sleep(400);
check(/Night hours: 10 PM – 7 AM\. Change them in Settings → Baby\./.test(await text('.screen')) && !(await A.locator('[data-opt^="sleep|nightFrom"]').count()), 'Sleep settings: a line with the hours, pointing to Settings → Baby');
await ev(async () => { const o = await import('./js/opts.js'); o.setOpt('sleep', 'nightFrom', 20); });
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED'); process.exit(fails ? 1 : 0);
