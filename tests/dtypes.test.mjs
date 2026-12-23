// Diaper used (brand and size): the one line on the Diaper card, the Diaper used card, New diaper type, picking,
// outgrown, the stamp on each record, the edit card, Blowout / Red marks, the rash nudge → Ask the doctor,
// the Diaper settings switch, the Diaper brands card on Reports, the Supplies hint and the other phone.
import { chromium } from 'playwright';
const openNote = async p => { const b = p.locator('#sheet [data-opennote]'); if (await b.count() && await b.first().isVisible()) await b.first().click(); };
const URL0 = 'http://localhost:5173/?emu=1';
const SHOTS = process.env.SHOTS;
// Anything else? folds in one row (batch 1): open it when it is folded.
const extras = async () => { await sleep(150); const m = A.locator('#sheet [data-dmore]'); if (await m.count() && await m.first().isVisible()) { await m.first().click(); await sleep(150); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const ctxA = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: SHOTS ? 2 : 1, colorScheme: 'light', isMobile: true, hasTouch: true });
const A = await ctxA.newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
const text = sel => A.locator(sel).first().textContent().then(s => (s || '').replace(/\s+/g, ' ').trim());
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const shot = async n => { if (SHOTS) await A.screenshot({ path: `${SHOTS}/${n}.png`, fullPage: true }); };
const hideToast = () => A.evaluate(() => { const t = document.querySelector('#toast'); if (t) t.hidden = true; });
const diapers = () => A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.entries.filter(e => e.type === 'diaper' && !e.deleted).sort((a, b) => b.createdAt - a.createdAt); });
const toHome = async () => { await A.goto(URL0); await A.locator('.now').waitFor(); };

await A.goto(URL0); await A.evaluate(() => localStorage.setItem('picos.look', 'light'));
await A.fill('#su-name', 'Baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// 1. First time: the empty line, five extras.
await A.click('[data-act="diaper"]'); await sleep(300);
check(await visible('.dt-line.empty:has-text("Which diapers?")'), 'First time: "Which diapers? Set ›" line');
await A.click('#sheet [data-dmore]'); await sleep(200); // Anything else? folds in one row (batch 1, Dec 23)
check((await A.locator('[data-dflag]').count()) === 5 && await visible('[data-dflag="blowout"]') && await visible('[data-dflag="marks"]'), 'Extras: Leak, Blowout, Rash, Red marks, Accident');
await shot('1-first');
await A.click('.dt-line'); await sleep(300);
check(await visible('.sheet-title h2:has-text("Diaper used")') && await visible('.dt-add'), 'Line opens the Diaper used card with + Add a new type');

// 2. Add a type: brand typed once, size, Save → back on the Diaper card with it set.
await A.click('[data-act="dtnew"]'); await sleep(300);
check(await visible('.sheet-title h2:has-text("New diaper type")') && (await A.locator('[data-dtsize]').count()) === 7, 'New diaper type: brand, line, 7 sizes');
await A.click('[data-act="dtsave"]'); await sleep(200);
check(await visible('#toast:has-text("Type the brand first")'), 'Save without a brand asks for it');
await A.fill('#dt-brand', '  pampers '); await A.click('[data-act="dtsave"]'); await sleep(200);
check(await visible('#toast:has-text("Pick a size")'), 'Save without a size asks for one');
check((await A.inputValue('#dt-brand')).includes('pampers'), 'Typed brand kept after the size tap');
await A.click('[data-dtsize="2"]'); await sleep(150);
await shot('2-new');
await A.click('[data-act="dtsave"]'); await sleep(400);
check(await visible('.sheet-title h2:has-text("Diaper")') && (await text('.dt-line')).includes('Pampers · Size 2'), `Back on the Diaper card: line shows Pampers · Size 2 (${await text('.dt-line')})`);
check(await visible('#toast:has-text("Pampers 2 saved")'), 'Toast: Pampers 2 saved');
await shot('3-card');

// 3. A change saves the type in use.
await extras(); await A.click('[data-dflag="leak"]'); await A.click('[data-diaper="wet"]'); await sleep(400);
let d = (await diapers())[0];
check(d.dbrand === 'Pampers' && d.dsize === '2' && d.dtype && (d.flags || []).includes('leak'), `Wet diaper saved with Pampers 2 and Leak (${d.dbrand} ${d.dsize})`);

// Reports before a 2nd type: one slim row instead of the card.
await A.click('[data-tab="more"]'); await sleep(200); await A.click('[data-nav="reports"]'); await sleep(600);
check(await visible('.li.dt-soon:has-text("Starts once you\'ve used 2 types · using Pampers 2")') && !(await visible('.dt-report')), 'Reports: "Diaper brands · Starts once you\'ve used 2 types" row');
await toHome();

// 4. A second type, picking, outgrown.
await hideToast();
await A.click('[data-act="diaper"]'); await A.click('.dt-line'); await A.click('[data-act="dtnew"]'); await sleep(200);
check(await visible('[data-dtbrand="Pampers"]'), 'Brands you saved before: Pampers chip');
await A.fill('#dt-brand', 'Huggies'); await A.fill('#dt-lineinp', 'little snugglers'); await A.click('[data-dtsize="1"]'); await A.click('[data-act="dtsave"]'); await sleep(400);
check((await text('.dt-line')).includes('Huggies Little snugglers · Size 1'), `Huggies is now in use (${await text('.dt-line')})`);
await A.click('.dt-line'); await sleep(300);
check((await A.locator('.dt-row').count()) === 2 && await visible('.dt-row.on:has-text("Huggies")'), 'Diaper used card: 2 types, Huggies ticked');
await shot('4-picker');
await A.click('.dt-row:has-text("Pampers") [data-dtpick]'); await sleep(300);
check((await text('.dt-line')).includes('Pampers · Size 2'), 'Tap Pampers → back with Pampers in use');
await A.click('.dt-line'); await sleep(200);
await A.click('.dt-row:has-text("Huggies") [data-dthide]'); await sleep(300);
check(await visible('.confirm-box:has-text("away as outgrown")'), 'Outgrown asks first');
await A.click('.confirm [data-cf="no"]'); await sleep(200);
check((await A.locator('.dt-row').count()) === 2, 'Cancel keeps it');
await A.click('.dt-row:has-text("Huggies") [data-dthide]'); await sleep(200); await A.click('.confirm [data-cf="yes"]'); await sleep(300);
check((await A.locator('.dt-row').count()) === 1 && !(await visible('.section-label:has-text("Outgrown")')), 'Outgrown takes Huggies off the card');
await A.click('#toast [data-toast="0"]'); await sleep(300);
check((await A.locator('.dt-row').count()) === 2, 'Undo brings it back');
check(await visible('.dt-manage [data-act="dtmanage"]:has-text("Edit or delete diaper types")'), 'Card ends with "Edit or delete diaper types"');
// Same type again → no duplicate.
await A.click('[data-act="dtnew"]'); await A.fill('#dt-brand', 'PAMPERS'); await A.click('[data-dtsize="2"]'); await A.click('[data-act="dtsave"]'); await sleep(300);
check(await visible('#toast:has-text("already saved")'), 'Same brand and size again: "already saved", no duplicate');
const nTypes = await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.dtypes.filter(t => !t.deleted).length; });
check(nTypes === 2, `Still 2 types (${nTypes})`);
await A.click('[data-act="close"]'); await sleep(200);

// 5. Edit a change: fix the type on that record only.
await A.evaluate(async id => { const { openEdit } = await import('./js/core.js'); openEdit(id); }, d.id); await sleep(300);
check((await text('.dt-line')).includes('Pampers · Size 2'), 'Edit card shows the Diaper used line');
await openNote(A); await A.fill('#note', 'kept while switching'); await A.click('.dt-line'); await sleep(300);
check(await visible('.dt-row.on:has-text("Pampers")') && await visible('.fine:has-text("this one record only")'), 'From edit: Pampers ticked, "Changes this one record only"');
await A.click('.dt-row:has-text("Huggies") [data-dtpick]'); await sleep(300);
check(await visible('.sheet-title h2:has-text("Edit diaper")') && (await text('.dt-line')).includes('Huggies') && (await A.inputValue('#note')) === 'kept while switching', 'Back on the edit card with Huggies and the note kept');
await A.click('[data-act="saveedit"]'); await sleep(400);
d = (await diapers()).find(x => x.id === d.id);
check(d.dbrand === 'Huggies' && d.dsize === '1' && d.note === 'kept while switching', 'Edit saved Huggies 1 on that record');
const curNow = await A.evaluate(async () => { const m = await import('./js/features/dtypes.js'); return m.current()?.brand; });
check(curNow === 'Pampers', 'The type in use is still Pampers');

// 6. Rash nudge: the 3rd rash in 7 days.
for (let i = 0; i < 2; i++) { await hideToast(); await A.click('[data-act="diaper"]'); await extras(); await A.click('[data-dflag="rash"]'); check(!(await visible('.dt-nudge')), `Rash ${i + 1}: no nudge yet`); await A.click('[data-diaper="dirty"]'); await sleep(300); }
await hideToast(); await A.click('[data-act="diaper"]'); await sleep(200);
check(!(await visible('.dt-nudge')), 'No nudge until Rash is ticked');
await extras(); await A.click('[data-dflag="rash"]'); await sleep(200);
check(await visible('.dt-nudge:has-text("Rash 3 times this week")') && await visible('.dt-nudge:has-text("all in Pampers 2")'), 'Rash 3rd time: nudge "Rash 3 times this week · all in Pampers 2"');
await shot('5-nudge');
await A.click('[data-act="dtrashask"]'); await sleep(400);
check(!(await visible('.dt-nudge')) && await visible('#toast:has-text("Ask the doctor")'), 'Ask the doctor: nudge goes, toast');
const q = await until(() => A.evaluate(async () => { const { S } = await import('./js/core.js'); return (S.asks || []).some(e => e.from === 'diaperrash' && e.note === 'Diaper rash 3 times in 7 days (Pampers 2)'); }));
check(q, 'Question added: "Diaper rash 3 times in 7 days (Pampers 2)"');
await A.click('[data-diaper="dirty"]'); await sleep(300); await hideToast();
await A.click('[data-act="diaper"]'); await extras(); await A.click('[data-dflag="rash"]'); await sleep(200);
check(!(await visible('.dt-nudge')), 'Already asked this week: no nudge again');
await A.click('[data-act="close"]'); await sleep(200);

// 7. Reports: Diaper brands card (2 types used).
await A.click('[data-tab="more"]'); await sleep(200); await A.click('[data-nav="reports"]'); await sleep(800);
check(await until(() => visible('.dt-report')) && !(await visible('.dt-soon')), 'Reports shows the Diaper brands card (no placeholder row)');
check((await A.locator('.dt-table tr').count()) === 3 && (await text('.dt-table')).includes('Pampers 2') && (await text('.dt-table')).includes('Huggies Little snugglers 1'), 'Two rows: Pampers 2 and Huggies 1');
await shot('6-reports');

// 8. Supplies: hint, the Diapers fold with the types, ＋ to buy, Edit diaper type (rename everywhere, delete + Undo).
await A.goto(URL0); await A.locator('.now').waitFor();
await A.click('[data-tab="more"]'); await A.click('[data-nav="supplies"]'); await sleep(300);
await A.fill('#sup-new', 'Diapers'); await A.click('[data-act="supadd"]'); await sleep(300);
check(await visible('.sup-row:has-text("Diapers") .sup-hint:has-text("Mostly Pampers 2 lately")'), `Supplies: Diapers shows "Mostly Pampers 2 lately"`);
await A.click('[data-supfold="Diapers"]'); await sleep(300);
check(await visible('.sup-item:has-text("Pampers · Size 2") .sup-pill:has-text("using now")') && await visible('.sup-item:has-text("Huggies Little snugglers · Size 1")'), 'Diapers fold lists both types, Pampers using now');
await A.click('.sup-item:has-text("Pampers · Size 2") [data-supdt]'); await sleep(300);
check(await visible('.sup-row:has-text("Diapers · Pampers 2")') && await visible('.sup-item:has-text("Pampers · Size 2") [data-supoff]'), '＋ on a type: "Diapers · Pampers 2" on To buy, ✓ on the type');
await shot('7-supplies');
const hug = await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.dtypes.find(t => t.brand === 'Huggies').id; });
const hugRecs = async () => (await diapers()).filter(e => e.dtype === hug);
const nHug = (await hugRecs()).length;
await A.click('.sup-item:has-text("Huggies") [data-dtform]'); await sleep(300);
check(await visible('#sheet h2:has-text("Edit diaper type")') && (await A.inputValue('#dt-brand')) === 'Huggies', 'Tap a type: Edit diaper type');
await A.click('#sheet [data-dtsize="2"]'); await A.click('[data-act="dtformsave"]'); await sleep(800);
const fixed = await hugRecs();
check(nHug > 0 && fixed.every(e => e.dsize === '2'), `Save fixes the size on its ${nHug} logged change(s)`);
check(await visible('.sup-item:has-text("Huggies Little snugglers · Size 2")'), 'Supplies shows the new size');
await A.click('.sup-item:has-text("Huggies") [data-dtform]'); await sleep(300);
await A.click('[data-dtout]'); await A.click('[data-act="dtformsave"]'); await sleep(400);
check(await visible('.sup-item.old:has-text("Huggies") .sup-pill.old'), 'Outgrown switch: marked outgrown in Supplies');
await A.click('.sup-item:has-text("Huggies") [data-dtform]'); await sleep(300);
await A.click('[data-act="dtformdel"]'); await sleep(600);
check(await visible('.confirm-box:has-text("Delete Huggies")'), 'Delete asks first');
await A.click('.confirm [data-cf="yes"]'); await sleep(600);
check(!(await visible('.sup-item:has-text("Huggies")')) && (await hugRecs()).length === 0, 'Deleted: gone, its changes lose the brand');
await A.click('#toast [data-toast="0"]'); await sleep(600);
check(await visible('.sup-item:has-text("Huggies")') && (await hugRecs()).length === nHug, 'Undo brings the type and its changes back');
await A.click('.sup-item:has-text("Huggies") [data-dtform]'); await sleep(300); await A.click('[data-dtout]'); await A.click('[data-act="dtformsave"]'); await sleep(300);
// From the Diaper used card: Edit or delete diaper types → Supplies → Back → the card again.
await toHome(); await A.click('[data-act="diaper"]'); await A.click('.dt-line'); await sleep(300);
await A.click('[data-act="dtmanage"]'); await sleep(400);
check(await visible('.supplies-screen') && await visible('.sup-fold.open:has-text("Diapers")'), 'Edit or delete diaper types opens Supplies, Diapers open');
await A.goBack(); await sleep(500);
check(await visible('#sheet h2:has-text("Diaper used")'), 'Back returns to the Diaper used card');
await A.click('[data-act="dtback"]'); await sleep(200); await A.click('[data-act="close"]').catch(() => {}); await sleep(200);

// 9. Diaper settings: hide the line → no line, no stamp. Show again.
await A.evaluate(async () => { const { S, render } = await import('./js/core.js'); S.featPage = 'diaper'; S.view = 'featpage'; render(); }); await sleep(300);
if (!(await visible('[data-opt^="diaper|line"]'))) { await toHome(); await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]').catch(() => {}); await A.click('[data-nav="set-features"]'); await A.click('[data-featpage="diaper"]'); await sleep(300); }
check(await visible('b:has-text("Diaper used line")'), 'Diaper settings: Diaper used line');
await A.click('[data-opt="diaper|line|false"]'); await sleep(300);
await toHome(); await A.click('[data-act="diaper"]'); await sleep(200);
check(!(await visible('.dt-line')), 'Hidden: no line on the Diaper card');
await A.click('[data-diaper="wet"]'); await sleep(400);
check(!(await diapers())[0].dbrand, 'Hidden: the change has no brand');
await A.evaluate(async () => { const { setGoal } = await import('./js/features.js'); setGoal('dtLine', 1); });

// 10. The other phone sees the type in use.
const fid = await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.fid; });
const B = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
B.on('pageerror', e => { console.log('B pageerror', e.message); fails++; });
await B.goto(`${URL0}#join=${fid}`); await sleep(800);
if (await B.locator('[data-setup="Ana Rita"]').count()) await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor(); await sleep(800);
await B.click('[data-act="diaper"]'); await sleep(300);
check(await until(async () => ((await B.locator('.dt-line').first().textContent()) || '').includes('Pampers · Size 2')), 'Other phone: line shows Pampers · Size 2');

// 11. The numbers behind Reports.
const r = await A.evaluate(async () => {
  const m = await import('./js/features/dtypes.js'); const DAY = 864e5, now = Date.now();
  const mk = (i, t, flags = []) => ({ id: 'x' + i, type: 'diaper', dtype: t, dbrand: t === 'a' ? 'Pampers' : 'Huggies', dline: '', dsize: '2', start: now - i * 3600e3, flags });
  const list = []; for (let i = 0; i < 20; i++) list.push(mk(i, 'a', i < 4 ? ['leak'] : i === 5 ? ['rash'] : [])); for (let i = 0; i < 10; i++) list.push(mk(500 + i, 'b', i < 2 ? ['blowout'] : []));
  const s = m.brandStats(list); const hint = m.sizeUpHint(list, now);
  const old = []; for (let i = 0; i < 40; i++) old.push({ ...mk(300 + i, 'a', i % 4 === 0 ? ['leak'] : []), start: now - 10 * DAY - i * 3600e3 }); // 2.5 per 10 before, 2 per 10 now: not rising
  return { a: s.find(x => x.id === 'a'), b: s.find(x => x.id === 'b'), hint, notRising: m.sizeUpHint([...list.filter(e => e.dtype === 'a'), ...old], now) };
});
check(r.a.n === 20 && r.a.leak === 2 && r.a.rash === 0.5 && r.b.blowout === 2, `Per 10 changes: Pampers leak 2, rash 0.5; Huggies blowout 2 (${JSON.stringify(r.a)})`);
check(r.hint && r.hint.label === 'Pampers 2', 'Size-up hint for the type used last with 2 leaks per 10');
check(r.notRising === null, 'No hint when leaks were already as high before');

console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
await browser.close();
process.exit(fails ? 1 : 0);
