// Solid food on two simulated phones (local emulator): off by default, its big button (swapped in for Pump), logging meals (typed and
// recent foods, NEW, the 2–3 day note, reactions → Add allergy, allergy warning), the Today card and box, Foods tried,
// Activity (chip, edit), the Pediatrician report, switch off.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, colorScheme: 'light' };
const browser = await chromium.launch();
const A = await (await browser.newContext(phone)).newPage(), B = await (await browser.newContext(phone)).newPage();
for (const [n, p] of [['A', A], ['B', B]]) p.on('pageerror', e => { console.log(n, 'pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
const toSettings = async p => { await toHome(p); await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-features"]'); };
const toReports = async p => { await toHome(p); await p.click('[data-tab="more"]'); await p.click('[data-nav="reports"]'); await p.locator('.reports-screen').waitFor(); };
const hideToast = async p => { await p.evaluate(() => document.querySelector('#toast')?.setAttribute('hidden', '')); await sleep(300); };
const ymd = d => { const t = new Date(); t.setDate(t.getDate() + d); return t.toLocaleDateString('en-CA'); };

// A 7-month-old baby.
await A.goto(URL0);
await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', ymd(-230)); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
check(await A.locator('.bar .act').count() === 4 && !(await A.isVisible('.act.solid')), 'Off by default: 4 big buttons, no Solids');
await toSettings(A);
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
check(await A.locator('[data-feat="solid"][aria-checked="false"]').count() === 1, 'Solid food is in Settings → Features, switched off');
await A.click('[data-feat="solid"]');
await toHome(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor();
// Since Arrange Today (Dec 13): up to 4 big buttons, so Solids waits for a place; each phone swaps it in for Pump.
await sleep(800);
check(await B.locator('.bar .act').count() === 4 && !(await B.isVisible('.act.solid')), 'Switched on: still 4 big buttons (Solids not added as a 5th)');
for (const P of [A, B]) await P.evaluate(async () => { localStorage.setItem('picos.bigBtns', JSON.stringify(['feed', 'diaper', 'sleep', 'solid'])); (await import('./js/core.js')).hooks.render(); });
await sleep(200);
const btns = await A.locator('.bar .act').allTextContents();
check(btns.length === 4 && btns[3].includes('Solids'), `Swapped in for Pump: ${btns.map(b => b.replace(/\s+/g, ' ').trim()).join(' | ')}`);
check(await until(() => B.isVisible('.act.solid')), 'The other phone shows Solids once it picks it');
check((await text(A, '.solidcard')).includes('No meal yet today'), 'Daily checks card: "No meal yet today"');

// First meal: carrot, typed.
await A.click('.act.solid');
check(await A.isVisible('#sheet h2:has-text("Solid food")'), 'Solids opens the meal card');
await A.click('[data-act="savesolid"]');
check((await text(A, '#toast')).includes('Add what the baby ate first'), 'Nothing picked: "Add what the baby ate first"');
await A.fill('#so-food', 'carrot'); await A.click('[data-act="soadd"]');
check((await text(A, '.so-picked')).includes('Carrot NEW'), 'Typed "carrot" → chip "Carrot NEW"');
await A.click('[data-soamount="spoons"]'); await A.click('[data-soliked="loved"]');
await A.screenshot({ path: shots + '/solids-card.png' });
await A.click('[data-act="savesolid"]');
check((await text(A, '#toast')).includes('🥣 Carrot saved'), '"🥣 Carrot saved"');
check(await until(async () => (await text(A, '.solidcard')).includes('1 meal today · Carrot new') && (await text(A, '.solidcard')).includes('1 food tried')), `Card: "${await text(A, '.solidcard')}"`);
check(await until(async () => (await text(A, '.today-grid')).includes('1solid meal')), 'Today box: "1 solid meal"');
await hideToast(A);
await A.screenshot({ path: shots + '/solids-today.png' });

// Second meal on the other phone: carrot again (recent chip) and pea, typed with a comma. A reaction.
await B.click('.act.solid');
check(await until(() => B.isVisible('[data-sofood="Carrot"]')), 'Recent foods: Carrot');
await B.click('[data-sofood="Carrot"]');
await B.locator('#so-food').pressSequentially('pea,');
check(await until(async () => (await text(B, '.so-picked')).includes('Pea NEW')), 'A comma adds the typed food: "Pea NEW"');
check(!(await text(B, '.so-picked')).includes('Carrot NEW'), 'Carrot is not new any more');
check((await text(B, '.so-wait')).includes('Carrot was a new food today'), `2–3 day note: "${await text(B, '.so-wait')}"`);
check(!(await B.isVisible('[data-soreact]')), 'Reactions are folded inside + Add a note');
await B.click('[data-act="soshownote"]'); await B.click('[data-soreact="rash"]'); await B.fill('#so-rnote', 'red cheeks');
await B.click('[data-soamount="half"]');
await B.click('[data-act="savesolid"]');
check(await until(async () => (await text(B, '#toast')).includes('Pea added to Allergies / Reactions')), `With a reaction, the food goes to Allergies / Reactions by itself: "${await text(B, '#toast')}"`);
const pea = () => B.evaluate(async () => (await import('./js/core.js')).S.allergies.filter(a => !a.deleted && a.name === 'Pea'));
check(await until(async () => { const p = await pea(); return p.length === 1 && p[0].kind === 'food' && p[0].reaction.includes('rash, red cheeks') && !p[0].serious; }), 'Allergy item: Pea, food, "rash, red cheeks", not serious');
// Honey before 12 months: a gentle line.
check(await B.evaluate(async () => { const S = await import('./js/features/solids.js'); const b = new Date(Date.now() - 200 * 864e5).toISOString().slice(0, 10), b2 = new Date(Date.now() - 400 * 864e5).toISOString().slice(0, 10);
  return S.honeyEarly(['Honey'], Date.now(), b) && !S.honeyEarly(['Honey'], Date.now(), b2) && !S.honeyEarly(['Banana'], Date.now(), b); }), 'Honey line only for honey and under 12 months');
// Third meal: pea now shows the allergy warning.
await A.click('.act.solid');
await until(() => A.isVisible('[data-sofood="Pea"]'));
await A.click('[data-sofood="Pea"]');
check(await until(async () => (await text(A, '#sheet')).includes('Pea: allergy')), 'A food with a known allergy shows a warning');
await A.click('#sheet [data-act="close"]');

// Foods tried.
await A.click('.solidcard');
check(await until(async () => (await A.locator('.so-food').count()) === 2), 'Foods tried: 2 foods');
check((await text(A, '.so-food')).includes('Pea') && (await text(A, '.so-food')).includes('rash, red cheeks'), `Pea first (newest) with its reaction: "${await text(A, '.so-food')}"`);
check((await text(A, '.so-food:has-text("Carrot")')).includes('2×') && (await text(A, '.so-food:has-text("Carrot")')).includes('at 7 months'), `Carrot: "${await text(A, '.so-food:has-text("Carrot")')}"`);
await A.screenshot({ path: shots + '/solids-foods.png', fullPage: true });

// Activity: its chip, its rows, edit.
await toHome(A); await A.click('[data-tab="more"]'); await A.click('.actbtn[data-nav="activity"]');
await A.click('[data-act="filters"]');
check(await A.isVisible('[data-ftype="solid"]'), 'Activity filter has a 🥣 Solids chip');
await A.click('[data-ftype="solid"]');
check(await until(async () => (await A.locator('.row').count()) === 2), 'Filtered: the 2 meals');
await A.click('.row:has-text("Pea")');
check(await A.isVisible('#sheet h2:has-text("Edit meal")'), 'Tap a meal: Edit meal');
await A.click('[data-soliked="refused"]'); await A.click('[data-act="savesolid"]');
check(await until(async () => (await text(A, '.row:has-text("Pea")')).includes('😖')), `Edited: "${await text(A, '.row:has-text("Pea")')}"`);
check(await A.evaluate(async () => { const a = (await import('./js/core.js')).S.allergies.filter(x => !x.deleted && x.name === 'Pea'); return a.length === 1 && (a[0].reaction.match(/rash/g) || []).length === 1; }), 'Saving the meal again doesn\'t add or repeat the allergy');

// Pediatrician report.
await toReports(A); await A.click('[data-nav="pedreport"]');
const sec = await text(A, '.ped-sec:has-text("Solid food")');
check(sec.includes('Foods tried: 2 in total') && sec.includes('New in this period: Carrot') && sec.includes('Reaction: rash, red cheeks after Carrot, Pea'), `Pediatrician report: "${sec}"`);

// Switch off.
await toSettings(A); await A.click('[data-feat="solid"]'); await toHome(A);
check(await until(async () => !(await A.isVisible('.act.solid')) && !(await A.isVisible('.solidcard'))), 'Off again: no button, no card');
check(await until(async () => !(await B.isVisible('.act.solid'))), 'Off on the other phone too');

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL SOLID FOOD TESTS PASSED'); process.exit(fails ? 1 : 0);
