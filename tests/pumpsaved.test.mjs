// Pump saved (Sergio, Dec 20): with bag codes on, a tidy "Pump saved" page (codes, side · place · ml, use-by,
// ← Back | Done); with codes off (Milk stock settings → Code, this phone) no page, just a pop-up with Undo.
// Run: emulator + `node scripts/serve.mjs` must be running.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, colorScheme: 'light' };
const browser = await chromium.launch();
const A = await (await browser.newContext(phone)).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).first().isVisible().catch(() => false);
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const set = (fid, id, v) => A.evaluate(async ([f, i, x]) => { (await import('./js/opts.js')).setOpt(f, i, x); (await import('./js/core.js')).render(); }, [fid, id, v]);
const ymd = days => { const d = new Date(); d.setDate(d.getDate() + days); return d.toLocaleDateString('en-CA'); };
const milk = () => A.evaluate(async () => (await import('./js/core.js')).S.milk.filter(p => !p.deleted));
const sheetKind = () => A.evaluate(async () => (await import('./js/core.js')).S.sheet?.kind || null);

await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', ymd(-60)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.evaluate(async () => { const f = await import('./js/features.js'); f.setOn?.('pumping', true); });
const savePump = (leftBags, right = 0) => A.evaluate(async ([lb, r]) => { const p = (await import('./js/features/pumping.js')).default, c = await import('./js/core.js');
  const ml = lb.reduce((a, b) => a + b.ml, 0);
  c.openSheet('pump', { past: true, sessionId: null, pStart: Date.now() - 900e3, pEnd: Date.now(), sides: { left: { ml, min: 15, open: true, bags: lb }, right: { ml: r, min: 15, open: r > 0, bags: [{ ml: r, place: 'fridge', container: 'bag' }] } }, combo: { open: false, bags: [{ ml: 0, place: 'fridge', container: 'bag' }] }, note: '' });
  await p.actions.savepump(); }, [leftBags, right]);

// ── Codes on (default): the Pump saved page ──
await savePump([{ ml: 60, place: 'fridge', container: 'bag' }], 40); await sleep(2500);
check(await sheetKind() === 'pumped', 'Codes on: Pump saved page opens');
check(/^Pump saved · 100\s*ml/.test(await text('#sheet .sheet-title h2')), `Title "Pump saved · 100 ml" (${await text('#sheet .sheet-title h2')})`);
check(/15 min/.test(await text('#sheet .pumped-sum')) && /\bS\b/.test(await text('#sheet .pumped-sum')), `Summary line with minutes and who (${await text('#sheet .pumped-sum')})`);
check(await visible('#sheet .section-label:has-text("Write on the bags")') && await A.locator('#sheet .label-card').count() === 2, 'Write on the bags: 2 bag cards');
check(/Left · Fridge · 60\s*ml/.test(await text('#sheet .label-card')) && /use by /.test(await text('#sheet .label-card small')), `Bag card: side · place · ml and use-by (${await text('#sheet .label-card')})`);
check((await text('#sheet [data-act="pumpback"]')) === '← Back' && (await text('#sheet .sheet-foot .btn.primary')) === 'Done', '← Back | Done at the bottom');
await A.screenshot({ path: shots + '/ps-1-codes-on.png' });
await A.click('#sheet .sheet-foot .btn.primary'); await sleep(300);

// ── Codes off: no page, a pop-up ──
await set('milkstock', 'code', false); await sleep(200);
const before = (await milk()).length;
await savePump([{ ml: 60, place: 'fridge', container: 'bag' }], 40); await sleep(2500);
check(await sheetKind() === null && !(await visible('#sheet .pumped-page')), 'Codes off: no Pump saved page, the card closes');
const t = await text('#toast .msg');
check(/^Pump saved · 100\s*ml · 2 bags in Fridge$/.test(t) && !/L-|R-/.test(t), `Pop-up says amount and where, no codes (${t})`);
check(await visible('#toast button:has-text("Undo")'), 'Pop-up has Undo');
check((await milk()).length === before + 2, 'Both bags are in Milk stock');
await A.screenshot({ path: shots + '/ps-2-codes-off.png' });
await A.click('#toast button:has-text("Undo")'); await sleep(800);
check((await milk()).length === before, 'Undo removes the bags again');
await savePump([{ ml: 60, place: 'fridge', container: 'bag' }, { ml: 50, place: 'freezer', container: 'bag' }]); await sleep(2500);
check(/2 bags in Milk stock$/.test(await text('#toast .msg')), `Different places: "2 bags in Milk stock" (${await text('#toast .msg')})`);
await set('milkstock', 'code', true);

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASSED');
process.exit(fails ? 1 : 0);
