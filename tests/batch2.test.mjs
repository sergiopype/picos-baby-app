// Design batch 2 from the persona pilot (Dec 23): a "Same as last bottle" row on top of the Feed card (Bottle settings →
// Show, this phone, off at first), colostrum no longer offered past 2 weeks, "How long?" chips on the edit card with an
// "Other…" 1 minute stepper, "Edited by" when the other parent changes a record, and tap targets of at least 44 px.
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
const ev = (fn, arg) => A.evaluate(fn, arg);
const home = () => ev(async () => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(); await new Promise(r => setTimeout(r, 150)); c.S.view = c.S.tab = 'home'; c.render(); });
const entry = id => ev(async id => (await import('./js/core.js')).all().find(e => e.id === id), id);
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', new Date(Date.now() - 40 * 864e5).toISOString().slice(0, 10)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// ── Same as last bottle ──
const H = 36e5;
await ev(async H => { const db = await import('./js/db.js'), t = Date.now() - 3 * H;
  db.saveEntry('b2f1', { type: 'feed', kind: 'bottle', source: 'other', fname: 'Nutramigen', start: t, end: t + 15 * 6e4, preparedMl: 120, ml: 110, leftoverMl: 10, targetMl: 120, by: 'Ana Rita', deleted: false }); }, H);
await until(async () => !!(await entry('b2f1'))); await home();
await A.click('[data-act="feed"]'); await sleep(300);
check(!(await A.locator('#sheet .same-row').count()), 'Off at first: no row on the Feed card');
await ev(async () => { (await import('./js/opts.js')).setOpt('bottle', 'same', true); });
await home(); await A.click('[data-act="feed"]'); await sleep(300);
check(await visible('#sheet .same-row') && /Same as last · 120 ml/.test(await text('#sheet .same-row')), `Ticked: one line with the last bottle (${await text('#sheet .same-row')})`);
const rowH = await ev(() => document.querySelector('#sheet .same-row').getBoundingClientRect().height);
check(rowH <= 64, `The row stays compact (${Math.round(rowH)} px)`);
await A.click('#sheet [data-act="samebottle"]'); await sleep(500);
const run = await ev(async () => { const L = await import('./js/logic.js'), c = await import('./js/core.js'); return L.runningBottle(c.all()); });
check(run && run.source === 'other' && run.preparedMl === 120, 'One tap starts the same formula bottle (120 ml)');
await ev(async () => { const db = await import('./js/db.js'), L = await import('./js/logic.js'), c = await import('./js/core.js'); const r = L.runningBottle(c.all()); db.saveEntry(r.id, { deleted: true }); });
await sleep(300);
// Breast milk: the bag list opens with the same amount.
await ev(async () => { const db = await import('./js/db.js'), t = Date.now() - 60e3; db.saveEntry('b2f2', { type: 'feed', kind: 'bottle', source: 'breast', uses: [], start: t - 6e5, end: t, preparedMl: 90, ml: 90, leftoverMl: 0, targetMl: 90, by: 'Sergio', deleted: false }); });
await until(async () => !!(await entry('b2f2'))); await home(); await A.click('[data-act="feed"]'); await sleep(300);
check(/Same as last · 90 ml/.test(await text('#sheet .same-row')) && /Pick bags/.test(await text('#sheet [data-act="samebottle"]')), 'Breast milk: "Pick bags ›"');
await A.click('#sheet [data-act="samebottle"]'); await sleep(300);
check(await ev(async () => { const { S } = await import('./js/core.js'); return S.sheet.bottleOpen && S.sheet.source === 'breast' && S.sheet.target === 90; }), 'It opens the Bottle part with Breast milk and 90 ml');
await ev(async () => { (await import('./js/opts.js')).setOpt('bottle', 'same', false); });

// ── Colostrum past 2 weeks ──
await ev(async () => { const db = await import('./js/db.js'); db.saveMilk('b2c1', { colostrum: true, side: 'left', container: 'syringe', place: 'fridge', ml: 1, left: 1, pumpedAt: Date.now() - 36e5, code: 'CL-1', note: '', deleted: false, discarded: false }); });
await sleep(600); await home(); await A.click('[data-act="feed"]'); await sleep(300);
check(!(await A.locator('#sheet [data-act="colofeed"]').count()), 'Baby 40 days old: the Feed card no longer offers colostrum');

// ── How long? ──
await ev(async () => { const db = await import('./js/db.js'), t = Date.now() - 2 * 36e5; db.saveEntry('b2b1', { type: 'feed', kind: 'left', start: t, end: t + 8 * 6e4, by: 'Ana Rita', deleted: false }); });
await until(async () => !!(await entry('b2b1')));
await ev(async () => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(); await new Promise(r => setTimeout(r, 150)); c.openEdit('b2b1'); });
await sleep(300);
const lens = await ev(() => [...document.querySelectorAll('#sheet [data-len]')].map(b => b.textContent.trim()));
check(JSON.stringify(lens) === JSON.stringify(['5 min', '10 min', '15 min', '20 min', '30 min', 'Other…']), `How long? chips in round numbers (${lens.join(', ')})`);
check(await visible('#sheet [data-len="other"].on') && /8 min/.test(await text('#sheet .len-step')), '8 min is not a chip: Other… is on, with the stepper at 8 min');
await A.click('#sheet [data-len="15"]'); await sleep(200);
const endV = await A.inputValue('#ed-end'), startV = await A.inputValue('#ed-start');
check(new Date(endV) - new Date(startV) === 15 * 6e4 && await visible('#sheet [data-len="15"].on'), '15 min: Ended moves with it');
await A.click('#sheet [data-len="other"]'); await A.click('#sheet [data-lenstep="1"]'); await A.click('#sheet [data-lenstep="1"]'); await sleep(200);
check(/17 min/.test(await text('#sheet .len-step')), 'Other… + + : 17 min, one minute at a time');
await A.click('#sheet [data-act="saveedit"]'); await sleep(500);
const ed = await entry('b2b1');
check(ed.end - ed.start === 17 * 6e4 && ed.editedBy === 'Sergio' && ed.editedWas === 8 * 6e4, 'Saved: 17 min, Edited by Sergio, was 8 min');
await ev(async () => { (await import('./js/core.js')).openEdit('b2b1'); }); await sleep(300);
check(/Edited by S · .* \(was 8 min\)/.test(await text('#sheet .edited-by')), `The record says who changed it (${await text('#sheet .edited-by')})`);
await ev(async () => (await import('./js/core.js')).closeSheet()); await sleep(200);
// Our own record: no mark.
await ev(async () => { const db = await import('./js/db.js'), t = Date.now() - 3 * 36e5; db.saveEntry('b2b2', { type: 'feed', kind: 'right', start: t, end: t + 10 * 6e4, by: 'Sergio', deleted: false }); });
await until(async () => !!(await entry('b2b2')));
await ev(async () => (await import('./js/core.js')).openEdit('b2b2')); await sleep(300);
await A.click('#sheet [data-len="20"]'); await A.click('#sheet [data-act="saveedit"]'); await sleep(500);
check(!(await entry('b2b2')).editedBy, 'Changing your own record leaves no mark');
// Sleep has no How long? chips (its lengths are hours).
await ev(async () => { const db = await import('./js/db.js'), t = Date.now() - 5 * 36e5; db.saveEntry('b2s1', { type: 'sleep', start: t, end: t + 90 * 6e4, by: 'Sergio', deleted: false }); });
await until(async () => !!(await entry('b2s1')));
await ev(async () => (await import('./js/core.js')).openEdit('b2s1')); await sleep(300);
check(!(await A.locator('#sheet [data-len]').count()), 'Sleep edit: no How long? chips');
await ev(async () => (await import('./js/core.js')).closeSheet()); await sleep(200);

// ── Tap targets: at least 44 px (small round icons keep their look and get a 44 px area around them) ──
const small = where => ev(where => {
  const root = document.querySelector(where);
  return [...root.querySelectorAll('button, [data-act], [data-nav], label:has(input[type=checkbox]), .switch')].filter(el => {
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) return false;
    const bf = getComputedStyle(el, '::before'); const h = bf.content !== 'none' && bf.position === 'absolute' ? r.height - 2 * parseFloat(bf.top || 0) : r.height;
    return h < 44;
  }).map(el => `${el.className || el.tagName} ${Math.round(el.getBoundingClientRect().height)}px "${(el.textContent || '').trim().slice(0, 16)}"`);
}, where);
const go = v => ev(async v => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(true); await new Promise(r => setTimeout(r, 150)); c.S.view = v; if (['home', 'health', 'more'].includes(v)) c.S.tab = v; c.render(); window.scrollTo(0, 0); }, v);
for (const v of ['home', 'health', 'last24', 'activity', 'set-features', 'supplies', 'vaccines']) { await go(v); await sleep(400); const s = await small('#app'); check(!s.length, `${v}: every tap target 44 px or more${s.length ? ` (${s.slice(0, 4).join('; ')})` : ''}`); }
await ev(async () => { const c = await import('./js/core.js'); c.S.featPage = 'sleep'; c.S.featFrom = 'home'; c.S.view = 'feature'; c.render(); }); await sleep(400);
{ const s = await small('#app'); check(!s.length, `Sleep settings: ticks and switches 44 px or more${s.length ? ` (${s.slice(0, 4).join('; ')})` : ''}`); }
await go('home'); await sleep(300); await A.click('[data-act="diaper"]'); await sleep(300); await A.click('#sheet [data-act="shownote"]').catch(() => {}); await sleep(300);
{ const s = await small('#sheet'); check(!s.length, `Diaper card with the note open: 44 px or more${s.length ? ` (${s.slice(0, 4).join('; ')})` : ''}`); }
// Extra large text: the big buttons keep their fixed height (Text size, Dec 16) and nothing in them is cut off.
await go('home'); await ev(async () => { localStorage.setItem('picos.textSize', 'xl'); (await import('./js/textsize.js')).applyTextSize(); }); await sleep(300);
const xl = await ev(() => [...document.querySelectorAll('.bar .act')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.height), b.scrollHeight > b.clientHeight + 1 || [...b.children].some(k => k.getBoundingClientRect().bottom > r.bottom + 0.5)]; }));
check(xl.length && xl.every(([h, clip]) => h >= 44 && !clip), `Extra large text: nothing in the big buttons is cut off (${xl.map(x => x[0]).join(', ')} px)`);
await ev(async () => { localStorage.setItem('picos.textSize', 'standard'); (await import('./js/textsize.js')).applyTextSize(); });

// ── Colostrum in the first 2 weeks: still offered ──
await ev(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'); await db.saveBaby({ ...c.S.baby, birth: new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10) }); });
await until(() => ev(async () => (await import('./js/core.js')).S.baby.birth === new Date(Date.now() - 5 * 864e5).toISOString().slice(0, 10)));
await go('home'); await sleep(300); await A.click('[data-act="feed"]'); await sleep(300);
check(await A.locator('#sheet [data-act="colofeed"]').count() === 1, 'Baby 5 days old: the Feed card offers colostrum');

console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
