// Baby care, Supplements, Growth, Medicine cabinet, Allergies and Contacts settings (PR 4 of the settings plan), on a
// simulated phone against the local emulator: your own care items (add, Twice a day, When needed,
// remove), Only when due, the 🦷 first-tooth suggestion, time of day tag; supplement Who gave it, Vitamin D
// suggestion, drops left; growth What you measure, back to birth weight, WHO lines; cabinet warn months, expired →
// Supplies, opened on; allergy warning off; contacts emergency numbers, pinned, opening hours.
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
const visible = sel => A.locator(sel).count().then(n => n > 0);
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const set = (fid, id, v) => A.evaluate(async ([f, i, x]) => { (await import('./js/opts.js')).setOpt(f, i, x); (await import('./js/core.js')).render(); }, [fid, id, v]);
const entries = () => A.evaluate(async () => (await import('./js/core.js')).all().filter(e => !e.deleted));
const page = id => A.evaluate(async id => { const c = await import('./js/core.js'); c.S.featPage = id; c.S.view = 'feature'; c.render(); }, id);
const view = v => A.evaluate(async v => { const c = await import('./js/core.js'); c.S.view = v; c.render(); }, v);
const home = () => A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = c.S.tab = 'home'; c.render(); });
const ymd = days => { const d = new Date(); d.setDate(d.getDate() + days); return d.toLocaleDateString('en-CA'); };
const app = () => text('#app');

await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', ymd(-6)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// ── Baby care: your own item ──
await page('p:care'); await sleep(200);
check(await visible('[data-act="ownadd"]'), 'Baby care settings: ＋ Add a care item');
await A.click('[data-act="ownadd"]'); await sleep(200);
await A.fill('#oc-e', '💧'); await A.fill('#oc-n', 'Eye drops'); await A.click('#sheet [data-ownoften="twice"]'); await sleep(100);
await A.fill('#oc-how', 'One drop each eye'); await A.click('#sheet [data-act="ownsave"]'); await sleep(400);
check((await app()).includes('Eye drops') && (await app()).includes('Twice a day'), 'Own item listed with Twice a day');
await A.screenshot({ path: shots + '/set4-care-own.png', fullPage: true });
await home(); await sleep(200);
const eye = A.locator('.wk', { hasText: 'Eye drops' });
check(await eye.count() === 1, 'Own item tile on Today');
await eye.click(); await sleep(400);
let e1 = (await entries()).find(e => e.type === 'care' && String(e.kind).startsWith('own:'));
check(e1 && e1.name === 'Eye drops', 'Logged as a care record with its name');
check((await text('.wk:has-text("Eye drops")')).includes('1 of 2 today'), `Twice a day: "1 of 2 today" (${await text('.wk:has-text("Eye drops")')})`);
await A.screenshot({ path: shots + '/set4-care-today.png' });
// When needed never turns amber.
const need = await A.evaluate(async () => { const c = await import('./js/features/care.js'); const old = Date.now() - 30 * 864e5;
  return c.ownStatus({ id: 'x', often: 'need' }, [{ type: 'care', kind: 'own:x', start: old, end: old }]).due; });
check(need === false, 'When needed: never due');
// Only when due (this phone): done tiles go.
await set('care', 'when', 'due'); await sleep(200);
check(!(await visible('.wk:has-text("Eye drops")')) || (await A.locator('.wk.due', { hasText: 'Eye drops' }).count()) === 1, 'Only when due: tiles that are not due are hidden');
await set('care', 'when', 'always');
// Remove it: tile goes, record kept.
await page('p:care'); await sleep(200);
await A.click('[data-ownedit]'); await sleep(200); await A.click('#sheet [data-act="owndel"]'); await A.click('#sheet [data-act="owndel"]'); await sleep(400);
check(!(await app()).includes('Eye drops'), 'Removed from the list');
check((await entries()).some(e => e.id === e1.id), 'Its record is kept');

// 🦷 First tooth suggestion.
await A.evaluate(async () => { const c = await import('./js/core.js'); c.logEntry({ type: 'milestone', start: Date.now(), end: Date.now(), note: '', more: { key: 'tooth', title: 'First tooth' } }, { toastText: 'x', extra: () => [] }); });
await home(); await sleep(500);
check(await visible('.wk.teeth-sug'), '🦷 First tooth tile offers Brush teeth');
await A.click('.wk.teeth-sug'); await sleep(400);
check(await visible('.wk:has-text("Brush teeth")') && !(await visible('.wk.teeth-sug')), 'Brush teeth added, suggestion gone');

// Time of day tag.
await set('care', 'tod', true); await set('bath', 'tod', 'evening');
const tod = await A.evaluate(async () => (await import('./js/features/care.js')).dueWord('evening'));
check(tod === 'this evening', 'Time of day: "this evening"');

// ── Supplements ──
await A.evaluate(async () => { const db = await import('./js/db.js'); const id = db.newSupplementId(); db.saveSupplement(id, { name: 'Vitamin D', dose: '400 IU', perDay: 1, times: [''], createdAt: Date.now(), by: 'Sergio', deleted: false, bottleDoses: 10 }); });
await sleep(500); await home(); await sleep(200);
await A.click('.supcard [data-give]'); await sleep(500);
check((await text('.supcard')).includes('by S'), 'Who gave it: "by S" by default');
await set('supplement', 'who', false); await sleep(200);
check(!(await text('.supcard')).includes('by S'), 'Who gave it off: no initials');
await set('supplement', 'who', true);
await set('supplement', 'left', true);
await view('supplements'); await sleep(300);
check(/About 9 days left/.test(await app()), `Drops left: "About 9 days left" (${(await app()).match(/About \d+ days? left|Bottle probably empty/)?.[0]})`);
const sugg = await A.evaluate(async () => { const o = await import('./js/opts.js'); return o.opt('supplement', 'suggest'); });
check(sugg === true, 'Vitamin D suggestion on by default');

// ── Growth ──
await A.evaluate(async () => { const c = await import('./js/core.js'), b = new Date(c.S.baby.birth + 'T12:00').getTime();
  c.logEntry({ type: 'growth', start: b, weightG: 3500, lengthCm: 50, headCm: 35 }, { toastText: 'x', extra: () => [] });
  c.logEntry({ type: 'growth', start: Date.now(), weightG: 3300, lengthCm: null, headCm: null }, { toastText: 'x', extra: () => [] }); });
await sleep(500);
const bb = await A.evaluate(async () => { const g = await import('./js/features/growth.js'), c = await import('./js/core.js'); return g.birthBack(c.all()); });
check(bb === '200 g to go to birth weight', `Back to birth weight: "${bb}"`);
await set('growth', 'measure', 'w');
await A.evaluate(async () => { const c = await import('./js/core.js'); c.openSheet('growthadd', { draft: { date: '', weight: '', length: '', head: '', place: 'clinic' } }); }); await sleep(200);
check(await visible('#gr-weight') && !(await visible('#gr-length')) && !(await visible('#gr-head')), 'What you measure = Weight: only the weight box');
await A.evaluate(async () => (await import('./js/core.js')).closeSheet()); await sleep(200);
await set('growth', 'measure', 'all'); await set('growth', 'who', true); await set('growth', 'sex', 'g');
await view('growthcharts'); await sleep(300);
check(await visible('.gg-who'), 'WHO lines drawn on the graphs');
await A.screenshot({ path: shots + '/set4-growth-who.png', fullPage: true });

// ── Medicine cabinet ──
const cab = await A.evaluate(async () => {
  const c = await import('./js/features/cabinet.js'), o = await import('./js/opts.js'), d = new Date(); d.setMonth(d.getMonth() + 3);
  const m = { expiry: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}` };
  const r = [c.status(m)]; o.setOpt('cabinet', 'warn', 3); r.push(c.status(m)); o.setOpt('cabinet', 'warn', 2);
  o.setOpt('cabinet', 'opened', true); const op = new Date(); op.setMonth(op.getMonth() - 7);
  r.push(c.status({ expiry: '2099-01', openedOn: op.toISOString().slice(0, 10), useMonths: 6 })); o.setOpt('cabinet', 'opened', false);
  return r;
});
check(cab.join() === 'ok,soon,expired', `Warn 3 months: soon; opened 7 months ago, use within 6: expired (${cab})`);
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveItem('medicines', db.newItemId('medicines'), { name: 'Old syrup', form: 'syrup', expiry: '2020-01', deleted: false, createdAt: Date.now() }); });
await sleep(500); await view('cabinet'); await sleep(300);
check(await visible('[data-medbuy]'), 'Expired medicine offers ＋ Add to Supplies to rebuy');
await A.click('[data-medbuy]'); await sleep(500);
check(await A.evaluate(async () => (await import('./js/core.js')).S.supplies.some(x => !x.deleted && x.name === 'Old syrup')), 'Added to the Supplies list');

// ── Allergies: warn off ──
const al = await A.evaluate(async () => { const a = await import('./js/features/allergies.js'), o = await import('./js/opts.js'), c = await import('./js/core.js');
  c.S.allergies = [{ id: 'a1', name: 'Peanut', kind: 'food' }]; const r = [!!a.matchMedicine('peanut butter')]; o.setOpt('allergies', 'warn', 'off'); r.push(!!a.matchMedicine('peanut butter')); o.setOpt('allergies', 'warn', 'on'); return r; });
check(al.join() === 'true,false', `Allergy warning on by default, off silences it (${al})`);

// ── Contacts ──
await view('contacts'); await sleep(300);
check(await visible('.sos') && (await text('.sos')).includes('998'), 'Emergency numbers on top (UAE 998)');
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveContact(db.newId(), { name: 'Dr Test', role: 'Pediatrician', phone: '+971 4 000 0000', pinned: true, opens: '08:00', closes: '20:00', deleted: false }); });
await set('contacts', 'hours', true); await sleep(500);
check(/(Open now|Closed) ·/.test(await app()), 'Opening hours line');
await A.screenshot({ path: shots + '/set4-contacts.png', fullPage: true });
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = c.S.tab = 'health'; c.render(); }); await sleep(300);
check(await visible('.pin-call'), 'Pinned contact on Health');
await home(); await sleep(300);
check(!(await visible('.pin-call')), 'Not on Today to start with');
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = 'arrange'; c.render(); }); await sleep(200);
await A.click('[data-blkon="contacts"]'); await home(); await sleep(300);
check(await visible('.pin-call'), 'Pinned contact on Today once Arrange Today switches it on');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'All passed');
process.exit(fails ? 1 : 0);
