// One way to close, go back and leave (nav.js, Sergio 2026-12-20): ← top left on every page and card (no ✕),
// frozen header that slims on scroll, bottom buttons in thumb reach (Cancel | Save, ← Back, ← Back to Diaper,
// Close · keep timer running, ← Back at the end of pages), and Android back closes only the top layer.
// Needs the Firestore emulator + npm run serve.
import { chromium } from 'playwright';

const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };

const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
const S = () => A.evaluate(async () => { const { S } = await import('./js/core.js'); return { view: S.view, kind: S.sheet?.kind || null, back: !!S.sheet?.back }; });
const go = async view => { await A.evaluate(async v => { const { S, hooks, closeSheet } = await import('./js/core.js'); if (S.sheet) closeSheet(true); S.view = v; if (['home', 'health', 'more'].includes(v)) S.tab = v; hooks.render(); window.scrollTo(0, 0); }, view); await sleep(400); };
const head = () => A.evaluate(() => [...document.querySelectorAll('#sheet:not([hidden]) .sheet-title > *')].map(e => e.matches('.navback') ? '←' : e.matches('.dotsbtn') ? '⋮' : e.tagName === 'H2' ? 'title' : e.textContent.trim()));
const box = sel => A.evaluate(s => { const r = document.querySelector(s)?.getBoundingClientRect(); return r ? { x: Math.round(r.left), w: Math.round(r.width) } : null; }, sel);

await A.goto(URL0); await A.fill('#su-name', 'Baby'); await A.fill('#su-birth', '2026-11-01'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor(); await sleep(800);

// ---------- Cards: ← top left, ⋮ top right, no ✕ ----------
await A.click('.bar [data-act="diaper"]'); await sleep(400);
const h = await head();
check(h[0] === '←' && h[h.length - 1] === '⋮' && !h.includes('✕'), `Diaper card title: ← · title · ⋮, no ✕ (${h.join(' ')})`);
check(await visible('#sheet .navend:has-text("← Back")'), 'Diaper card (nothing to save) ends with a full-width ← Back');
// Step: Diaper used → ← Back to Diaper, and Android back goes back one step only.
await A.evaluate(async () => { (await import('./js/features/dtypes.js')).openPicker(); }); await sleep(400);
check(await visible('#sheet .navend:has-text("← Back to Diaper")'), 'Diaper used (a step) ends with "← Back to Diaper"');
await A.goBack(); await sleep(400);
let s = await S();
check(s.kind === 'diaper', `Android back on Diaper used → back to the Diaper card, not closed (${s.kind})`);
await A.evaluate(async () => { (await import('./js/features/dtypes.js')).openPicker(); }); await sleep(400);
await A.click('#sheet .navend'); await sleep(400);
check((await S()).kind === 'diaper', '← Back to Diaper → the Diaper card');
// New diaper type: ← Back | Save, 50/50, full width.
await A.evaluate(async () => { (await import('./js/features/dtypes.js')).openPicker(); }); await sleep(300);
await A.click('#sheet [data-act="dtnew"]'); await sleep(400);
const p1 = await box('#sheet .navpair > :first-child'), p2 = await box('#sheet .navpair > :last-child'), row = await box('#sheet .navpair');
check(await visible('#sheet .navpair > .navbottom:has-text("← Back") + [data-act="dtsave"]'), 'New diaper type: ← Back | Save');
check(p1 && p2 && Math.abs(p1.w - p2.w) <= 1 && row.w >= 320, `The two buttons share the full width 50/50 (${p1?.w} / ${p2?.w} of ${row?.w})`);
check(await A.evaluate(() => getComputedStyle(document.querySelector('#sheet [data-act="dtsave"]')).backgroundColor) === await A.evaluate(() => getComputedStyle(document.body).color), 'Save is black (the text colour), not green');
await A.goBack(); await sleep(300); await A.goBack(); await sleep(300);
check((await S()).kind === 'diaper', 'Back, back: New diaper type → Diaper used → Diaper card');
// Picker and "Are you sure": back closes only them.
await A.evaluate(() => [...document.querySelectorAll('#sheet button')].find(b => /pick a time/i.test(b.textContent))?.click()); await sleep(400);
check(await visible('.pk'), 'Pick a time opens the picker');
await A.goBack(); await sleep(400);
check(!(await visible('.pk')) && (await S()).kind === 'diaper', 'Android back closes only the picker; the Diaper card stays');
await A.evaluate(async () => { const { confirmBox } = await import('./js/core.js'); confirmBox('Delete this record?', 'Delete', () => { window.__deleted = true; }); }); await sleep(200);
await A.goBack(); await sleep(400);
check(!(await visible('.confirm')) && (await S()).kind === 'diaper' && !(await A.evaluate(() => window.__deleted)), 'Android back closes only the "Are you sure" box (nothing deleted); the card stays');
await A.goBack(); await sleep(400);
check((await S()).kind === null, 'Android back once more closes the card');

// ---------- Log card: Cancel | Save ----------
await go('growth'); await A.click('#app .fab'); await sleep(400);
check(await visible('#sheet .navpair > .navbottom:has-text("Cancel") + [data-act="savegrowth"]'), 'Add measurement: Cancel | Save');
await A.fill('#sheet input[inputmode="decimal"], #sheet input[type="number"]', '4.2').catch(() => {});
await A.click('#sheet .navpair .navbottom'); await sleep(400);
check((await S()).kind === null && (await S()).view === 'growth', 'Cancel closes the card and stays on Growth');

// ---------- Running timer ----------
await go('home'); await A.click('.bar [data-act="feed"]'); await sleep(400);
await A.click('#sheet [data-feed="left"]'); await sleep(600);
if (!(await visible('#sheet [data-act="stopfeeding"]'))) { await A.click('.bar [data-act="feed"]'); await sleep(400); }
check(await visible('#sheet [data-act="stopfeeding"] + .navone:has-text("Close · keep timer running")'), 'Running feed: ⏹ Stop feeding, then "Close · keep timer running" under it');
await A.click('#sheet .navone'); await sleep(400);
check((await S()).kind === null, 'Close · keep timer running closes the card');
await A.click('.bar [data-act="feed"]'); await sleep(400);
check(await visible('#sheet [data-act="stopfeeding"]'), 'The feed is still running');
await A.click('#sheet [data-act="stopfeeding"]'); await sleep(600);

// ---------- Pages: ← Back at the end, frozen header ----------
await go('home');
await A.evaluate(async () => { const { S, hooks } = await import('./js/core.js'); S.featPage = 'breast'; S.featFrom = 'home'; S.view = 'feature'; history.pushState({ view: 'feature' }, ''); hooks.render(); }); await sleep(500);
check(await visible('#app .screen > .navend:has-text("← Back")'), 'Breast feeding settings: full-width ← Back at the end of the page');
check(await A.evaluate(() => { const b = document.querySelector('.screen > .navend'); return getComputedStyle(b).position !== 'fixed' && b === [...b.parentElement.children].pop(); }), 'It is not pinned: it is the last thing on the page');
check(await visible('#app .topbar .t-main') && await visible('#app .topbar .t-kind'), 'The title is split: name · settings');
check(await A.evaluate(() => getComputedStyle(document.querySelector('#app .topbar')).position) === 'sticky', 'The header is frozen (sticky)');
await A.evaluate(() => window.scrollTo(0, 600)); await sleep(300);
check(await A.evaluate(() => document.documentElement.classList.contains('page-slim') && getComputedStyle(document.querySelector('.topbar .t-kind')).display === 'block' && getComputedStyle(document.querySelector('.topbar .sub')).display === 'none'),
  'Scrolled: the header slims (name, "Settings" small under it, no subtitle)');
const tr = await box('#app .topbar');
check(tr && tr.w >= 350, 'The frozen header spans the full width');
await A.evaluate(() => window.scrollTo(0, 0)); await sleep(300);
check(await A.evaluate(() => !document.documentElement.classList.contains('page-slim')), 'Back at the top: full header again');
await A.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await sleep(200);
await A.click('#app .navend'); await sleep(500);
check((await S()).view === 'home', 'The bottom ← Back does what the top ← does (back to Today)');
await go('last24');
check(await A.evaluate(() => document.querySelector('#app .topbar h1').textContent.trim()) === 'Last 24h', 'Last 24 hours page is titled "Last 24h"');
await go('arrange');
check(!(await visible('#app .navend')), 'Arrange Today ends with its own Done (no second ← Back)');
await go('health');
check(!(await visible('#app .navend')) && !(await visible('#app .topbar .navback')), 'Tabs: no ← and no bottom ← Back');

// ---------- Contact view: ← Back | Edit 50/50 ----------
await go('contacts'); await A.click('#app .fab'); await sleep(400);
await A.fill('#c-name', 'Clinic'); await A.fill('#c-phone', '+1 555 0100'); await A.click('#sheet [data-act="savecontact"]'); await sleep(600);
await A.click('#app [data-cview]'); await sleep(400);
const c1 = await box('#sheet .cv-btns > :first-child'), c2 = await box('#sheet .cv-btns > :last-child');
check(c1 && c2 && Math.abs(c1.w - c2.w) <= 1 && c1.w + c2.w >= 310, `Contact: ← Back | Edit share the full width (${c1?.w} / ${c2?.w})`);

await browser.close();
console.log(fails ? `\n${fails} check(s) failed` : '\nAll nav checks passed');
process.exit(fails ? 1 : 0);
