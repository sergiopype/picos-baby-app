// Last 24 hours, compact (Dec 13): counts strip on top, records in white cards by part of the day, one slim line
// per record with the Who tag right next to the time. The Health handoff looks like Today's Handoff and opens the
// same page with health records only (🩺 Health only ✕ shows everything); ← goes back to Health.
import { chromium } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };

const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
await A.addInitScript(() => localStorage.setItem('picos.clock', '12'));
await A.goto(URL0); await A.fill('#su-name', 'Test'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.evaluate(async () => {
  const F = await import('./js/features.js'); F.setOn('supplement', true);
  const db = await import('./js/db.js'); const now = Date.now(), M = 6e4, H = 36e5;
  const put = (id, f) => db.saveEntry(id, { by: 'Sergio', note: '', deleted: false, end: f.start, ...f });
  for (let i = 0; i < 14; i++) await put('d' + i, { type: 'diaper', kind: i % 2 ? 'wet' : 'both', start: now - (i * 100 + 20) * M, by: i % 3 ? 'Sergio' : 'Ana Rita' });
  await put('run', { type: 'sleep', start: now - 15 * M, end: null });
  await put('sup', { type: 'supplement', supId: 'x', name: 'Vitamin D', dose: '1 drop', start: now - 3 * H });
});
await sleep(1000);

// ---------- From Today ----------
await A.click('.now.handoff .today'); await sleep(400);
check(await visible('.last24-screen .l24-tot'), 'Counts strip on top');
check(!(await visible('.last24-screen .sq-grid')), 'The old 2×2 grid is gone');
const heads = await A.locator('.l24-h').allInnerTexts();
check(/^now/i.test(heads[0]) && await visible('.l24-g .l24-r.run[data-edit="run"]'), `Running sleep in Now on top (${heads[0]})`);
check(heads.length >= 3 && heads.slice(1).every(h => /^(this|yesterday|last night|tonight|night before)/i.test(h)), `Cards by part of the day (${heads.map(h => h.split('\n')[0]).join(', ')})`);
check(heads.slice(1).some(h => /(AM|PM)\s*·\s*\d+/.test(h)), 'Each card says its hours and how many records');
const box = await A.locator('.l24-r[data-edit="d1"]').boundingBox();
check(box && box.height <= 46, `Rows are slim (${box && Math.round(box.height)} px)`);
const order = await A.locator('.l24-r[data-edit="d1"]').evaluate(r => [...r.children].map(c => c.className));
check(order.join() === 'i,x,k,t', `Row: icon, what, tags, time on the right (${order.join()})`);
const gap = await A.locator('.l24-r[data-edit="d1"]').evaluate(r => { const w = r.querySelector('.who').getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(r.querySelector('.t')); return g.getBoundingClientRect().left - w.right; });
check(gap >= 0 && gap < 22, `Who tag sits right next to the time (${Math.round(gap)} px)`);
check(await A.locator('.l24-r[data-edit="d1"] .x b').innerText().then(t => t.length > 0), 'First part of the record in bold');
await A.click('.l24-r[data-edit="d1"]'); await sleep(300);
check(await visible('#sheet:not([hidden])'), 'Tap a row: it opens to fix');
await A.evaluate(async () => { const { closeSheet } = await import('./js/core.js'); closeSheet(true); }); await sleep(200);
await A.click('.last24-screen [data-nav="home"]'); await sleep(300);

// ---------- From Health ----------
await A.click('[data-tab="health"]'); await sleep(400);
check(await visible('.section-label:has-text("Health handoff") .sl-hint:has-text("tap for the last 24 h")'), 'Health handoff says tap for the last 24 h');
check(await visible('#app .now.handoff.hhand'), 'Health handoff has the Today Handoff look');
await A.click('#app .now.hhand'); await sleep(400);
check(await visible('.last24-screen [data-act="l24all"]:has-text("Health only")'), 'Opens Last 24 hours with 🩺 Health only');
const ids = await A.locator('.l24-r').evaluateAll(r => r.map(x => x.dataset.edit));
check(ids.join() === 'sup', `Only health records (${ids.join()})`);
check(!(await visible('.last24-screen .l24-tot')), 'No feed/diaper counts on the health view');
check(/1 health record/.test(await A.textContent('.last24-screen .sub')), 'Sub-line says health records');
await A.click('[data-act="l24all"]'); await sleep(300);
check(await A.locator('.l24-r').count() === 16 && await visible('.l24-tot'), 'Tap ✕: everything again');
await A.click('.last24-screen [data-nav="home"]'); await sleep(400);
check(await visible('#app .now.hhand'), '← goes back to Health');

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL LAST 24 HOURS TESTS PASSED'); process.exit(fails ? 1 : 0);
