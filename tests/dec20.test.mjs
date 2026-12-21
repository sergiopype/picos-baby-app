// Dec 20 2026 batch (Sergio's Todoist notes): "Happened today" (was Handoff), Diaper buttons in the Feed-button look
// with "Changed diaper earlier?", 🥣 Solids inside the Feed card (no 5th big button), Feeds close together with the
// parents' own minutes, Formula used (formula types like diaper types: line, card, new, stamp, scoops, opened tin,
// Supplies, edit), and 🍯 Colostrum feeding settings on Feed settings.
// Run: emulator + `node scripts/serve.mjs` must be running.
import { chromium } from 'playwright';
import * as L from '../app/js/logic.js';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };

// ---------- Rules (no browser) ----------
const M = 60e3;
L.setFeedGap(true, 45); check(L.FEED.gap === 45 * M, 'Count as one: own minutes (45)');
L.setFeedGap(true, 500); check(L.FEED.gap === 90 * M, 'Own minutes kept at 90 at most');
L.setFeedGap(true, 1); check(L.FEED.gap === 5 * M, '… and 5 at least');
L.setFeedGap(true); check(L.FEED.gap === 30 * M, 'Default 30 min');
L.setFeedGap(false, 60); check(L.FEED.gap === 5 * M, 'Keep separate ignores the minutes');

// ---------- In the app ----------
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 384, height: 832 }, colorScheme: 'light' });
const A = await ctx.newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
const text = async sel => ((await A.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const set = (fid, id, v) => A.evaluate(async ([f, i, x]) => { (await import('./js/opts.js')).setOpt(f, i, x); (await import('./js/core.js')).render(); }, [fid, id, v]);
const entries = () => A.evaluate(async () => (await import('./js/core.js')).all().filter(e => !e.deleted).map(e => ({ ...e })));
const feedPage = () => A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = 'feature'; c.S.featPage = 'p:feed'; c.render(); });
const home = () => A.evaluate(async () => { const c = await import('./js/core.js'); c.S.sheet = null; document.querySelector('#sheet').hidden = true; c.S.view = 'home'; c.render(); });
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// 1. Happened today
check((await text('#app .section-label')).startsWith('Happened today'), 'Today: the first block is "Happened today"');
check(!(await A.locator('#app .section-label', { hasText: /^Handoff/ }).count()), 'No "Handoff" title left on Today');

// 2. Diaper buttons + "Changed diaper earlier?"
await A.click('.bar [data-act="diaper"]'); await sleep(300);
check(await A.locator('#sheet .diaper-go .big-choice.suggested').count() === 3 && !(await visible('#sheet .diaper-go .big-choice.primary')), 'Wet, Dirty, Both: Feed-button look (outline + faded fill), not solid green');
check((await text('#sheet .diaper-go [data-diaper="wet"]')).includes('saves now'), 'Each says "saves now"');
const labels = await A.locator('#sheet .section-label').allTextContents();
check(labels[0]?.trim() === 'Changed diaper earlier?', `"Changed diaper earlier?" sits right before the time chips (${labels[0]})`);
await A.click('#sheet [data-diaper="wet"]'); await sleep(400);
check((await entries()).some(e => e.type === 'diaper' && e.kind === 'wet'), 'One tap still saves');

// 3. Solids inside the Feed card
await home(); await A.click('.bar [data-act="feed"]'); await sleep(300);
check(!(await visible('#sheet .solid-btn')), 'Solid food off: no Solids in the Feed card');
await A.evaluate(async () => (await import('./js/features.js')).setOn('solid', true)); await sleep(300);
await home(); await sleep(200);
check(await A.locator('.bar .act').count() === 4 && !(await visible('.bar .act.solid')), 'Solid food on: still 4 big buttons, none for Solids');
await A.click('.bar [data-act="feed"]'); await sleep(300);
check(await visible('#sheet .solid-btn'), 'Feed card: 🥣 Solids under Bottle');
await A.click('#sheet [data-act="solid"]'); await sleep(300);
check(await visible('#sheet h2:has-text("Solid food")'), 'It opens the meal card');
await home();

// 4. Feeds close together: own minutes
await feedPage(); await sleep(200); await A.click('[data-pgfold="breast"]'); await sleep(200);
check(await visible('[data-optin="breast|clusterMin"]'), 'Breast settings: "Within" minutes under Count as one');
await A.click('[data-optstep="breast|clusterMin|1"]'); await sleep(300);
check(await A.evaluate(async () => (await import('./js/logic.js')).FEED.gap / 60000) === 35, '+ adds 5 min (35), used by the feed count');
await A.fill('[data-optin="breast|clusterMin"]', '200'); await A.press('[data-optin="breast|clusterMin"]', 'Enter'); await sleep(300);
check(await A.evaluate(async () => (await import('./js/logic.js')).FEED.gap / 60000) === 90, 'Typed 200: kept at 90');
await A.click('[data-opt="breast|cluster|separate"]'); await sleep(200);
check(!(await visible('[data-optin="breast|clusterMin"]')), 'Keep separate: no minutes box');
await A.click('[data-opt="breast|cluster|one"]'); await sleep(200);

// 5. Formula used
await A.click('[data-pgfold="bottle"]'); await sleep(200);
check(await visible('.pf-part.opt-formula') && !(await A.locator('#app :text("Formula details")').count()), 'Bottle settings: a Formula section, no old Formula details');
await set('bottle', 'tin', true);
await home(); await A.click('.bar [data-act="feed"]'); await sleep(300);
await A.click('#sheet [data-act="bottle"]'); await sleep(200); await A.click('#sheet [data-src="other"]'); await sleep(200);
check((await text('#sheet .ft-line')).includes('Which formula?'), 'Formula: "Which formula? Set ›" until one is saved');
await A.click('#sheet [data-act="ftopen"]'); await sleep(300);
await A.click('#sheet [data-act="ftnew"]'); await sleep(300);
await A.fill('#ft-brand', 'aptamil'); await A.fill('#ft-name', 'first infant milk');
await A.click('[data-ftkind="comfort"]'); await sleep(100);
await A.click('[data-ftscoop="1"]'); await sleep(100); // 35 ml a scoop
await A.click('[data-act="ftsave"]'); await sleep(600);
check((await text('#sheet .ft-line')).includes('Aptamil · First infant milk · Stage 1'), `Saved and in use: ${await text('#sheet .ft-line')}`);
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.sheet.target = 70; c.drawSheet(); }); await sleep(200);
check((await text('#sheet .formula-det')).includes('About 2 scoops') && (await text('#sheet .formula-det')).includes('1 scoop per 35 ml'), 'Scoops from the formula\'s own scoop size (70 ml / 35)');
await A.click('#sheet [data-act="ftopen"]'); await sleep(300);
await A.click('#sheet [data-act="fttin"]'); await sleep(400);
check((await text('#sheet .dt-row.on')).includes('Tin opened'), 'Opened a new tin: the row shows its use-by');
await A.click('#sheet [data-act="ftback"]'); await sleep(300);
await A.click('#sheet [data-act="startbottle"]'); await sleep(500);
const b = (await entries()).find(e => e.kind === 'bottle' && e.source === 'other');
check(b && b.ftype && b.fname === 'Aptamil · First infant milk · Stage 1' && b.fkind === 'comfort', 'The formula bottle keeps the formula (id, name, kind)');
// Tin over a month old: red line on the card.
await A.evaluate(async () => { const c = await import('./js/core.js'); const t = c.S.ftypes.find(x => !x.deleted); t.openedAt = Date.now() - 32 * 864e5; });
await A.click('#sheet [data-act="stopbottle"]').catch(() => {}); await sleep(300); await A.click('#sheet [data-act="savebottle"]').catch(() => {}); await sleep(400);
await home(); await A.click('.bar [data-act="feed"]'); await sleep(300); await A.click('#sheet [data-act="bottle"]'); await sleep(200);
if (!(await visible('#sheet [data-src="other"].on'))) { await A.click('#sheet [data-src="other"]'); await sleep(200); }
check(await visible('#sheet .ft-tin.over'), 'Tin opened over a month ago: a red check-it line, never a block');
await home();

// Supplies: Feeding fold lists the formula; ＋ puts it on To buy; tap = Edit formula
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.supOpenNext = 'Feeding'; c.S.view = 'supplies'; c.render(); }); await sleep(400);
check(await visible('[data-ftopenform]'), 'Supplies → Feeding: the formula is listed');
await A.click('[data-supft]'); await sleep(500);
check(await A.evaluate(async () => (await import('./js/core.js')).S.supplies.some(x => x.link?.startsWith('ft:') && x.name === 'Formula · Aptamil First infant milk 1' && !x.deleted)), '＋ adds "Formula · Aptamil First infant milk 1" to To buy');
await A.click('[data-ftopenform]'); await sleep(300);
check(await visible('#sheet h2:has-text("Edit formula")'), 'Tap the formula: Edit formula');
await A.click('[data-ftstage="2"]'); await sleep(100); await A.click('[data-act="ftformsave"]'); await sleep(900);
check((await entries()).find(e => e.id === b.id)?.fname === 'Aptamil · First infant milk · Stage 2', 'Save fixes the bottles already logged with it');

// 6. Colostrum feeding fold on Feed settings
await home(); await feedPage(); await sleep(200);
check(!(await visible('[data-fold="colofeed"]')), 'Colostrum off: no Colostrum feeding fold');
await A.evaluate(async () => (await import('./js/features.js')).setOn('colostrum', true)); await sleep(300);
await feedPage(); await sleep(200);
check(await visible('[data-fold="colofeed"]') && !(await visible('[data-fold="colofeed"] .switch[data-feat]')), 'Colostrum on: Colostrum feeding fold, without a switch');
await A.click('[data-pgfold="colofeed"]'); await sleep(200);
check(await visible('[data-opt="colofeed|given|cup"]') && await visible('[data-opt="colofeed|then|breast"]') && await visible('[data-featpage="colostrum"]'), 'Fold: Usually given with, Then top up with, link to Collecting settings');

// 7. Dec 22: Solid food row on Feed settings = the same Solids switch, with its settings in the ▾ fold
await A.evaluate(async () => (await import('./js/features.js')).setOn('solid', false)); await sleep(300);
await home(); await feedPage(); await sleep(200);
check(await visible('.pfold[data-fold="solid"] .switch[data-feat="solid"]') && !(await visible('[data-pgfold="solid"]')), 'Feed settings: Solid food row, off at first (no ▾ while off)');
await A.click('.pfold[data-fold="solid"] .switch[data-feat="solid"]'); await sleep(500);
check(await A.evaluate(async () => (await import('./js/features.js')).isOn('solid')), 'Its switch turns Solid food on (the one Solids switch)');
await A.click('[data-pgfold="solid"]'); await sleep(200);
check(await visible('.pfold[data-fold="solid"] .pf-body [data-opt^="solid|"]'), '▾ opens the Solids settings');
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = 'feature'; c.S.featPage = 'solid'; c.render(); }); await sleep(200);
check(await visible('.switch.on[data-feat="solid"]'), 'Solids settings page shows it on too');
await home(); await A.click('.bar [data-act="feed"]'); await sleep(300);
check(await visible('#sheet [data-act="solid"]'), 'Feed card: 🥣 Solids button');
await home(); await feedPage(); await sleep(200);
await A.click('.pfold[data-fold="solid"] .switch[data-feat="solid"]'); await sleep(500);
check(!(await A.evaluate(async () => (await import('./js/features.js')).isOn('solid'))), 'Switched off again from Feed settings');

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nAll dec20 checks passed');
process.exit(fails ? 1 : 0);
