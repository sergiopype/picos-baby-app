// Allergies on two simulated phones (local emulator): the Health row, add a food and a serious medicine allergy,
// serious first and red, the banner on the Medicine cabinet, the warning when giving that medicine in Illness,
// edit, remove with Undo, switch off.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, colorScheme: 'light' };
const browser = await chromium.launch();
// These checks read Health's rows in List view; Tiles (the default since Dec 13) is tested in layout.test.mjs.
{ const nc = browser.newContext.bind(browser); browser.newContext = async o => { const c = await nc(o); await c.addInitScript(() => localStorage.setItem('picos.healthView', 'list')); return c; }; }
const A = await (await browser.newContext(phone)).newPage(), B = await (await browser.newContext(phone)).newPage();
for (const [n, p] of [['A', A], ['B', B]]) p.on('pageerror', e => { console.log(n, 'pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
const toHealth = async p => { await toHome(p); await p.click('[data-tab="health"]'); await p.locator('.tab.on[data-tab="health"]').waitFor(); };
const toSettings = async p => { await toHome(p); await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-features"]'); };
const hideToast = async p => { await p.evaluate(() => document.querySelector('#toast')?.setAttribute('hidden', '')); await sleep(300); };

await A.goto(URL0);
await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
await toSettings(A);
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
check(await A.locator('[data-feat="allergies"][aria-checked="true"]').count() === 1, 'Allergies is in Settings → Features, switched on');
await toHome(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor();
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveItem('medicines', 'm1', { name: 'Amoxicillin syrup', strength: '', form: 'syrup', expiry: '', note: '', deleted: false }); db.saveItem('medicines', 'm2', { name: 'Saline drops', strength: '', form: 'drops', expiry: '', note: '', deleted: false }); });

// Health row, the last one, as in the mockup.
await toHealth(A);
const rows = await A.locator('.list .li b, .daily .htile .dc-t').allTextContents();
check(rows[rows.length - 1] === 'Allergies / Reactions', `Allergies / Reactions is the last Health row (${rows})`);
check((await text(A, '.li:has-text("Allergies") small')) === 'None known', 'Allergies row: "None known"');

// Add a mild food allergy, then a serious medicine one.
await A.click('.li:has-text("Allergies")');
check(await A.isVisible('text=None known. If the baby reacts'), 'Its page starts empty');
await A.click('[data-act="addallergy"]');
await A.click('[data-act="saveallergy"]');
check((await text(A, '#toast')).includes('Add what the baby is allergic to'), 'No name: asks for one');
await A.fill('#al-name', "Cow's milk"); await A.fill('#al-reaction', 'Rash and fussy'); await A.click('[data-act="saveallergy"]');
check((await text(A, '#toast')).includes("Cow's milk added"), '"Cow\'s milk added"');
await A.click('[data-act="addallergy"]');
await A.fill('#al-name', 'Amoxicillin'); await A.click('[data-alkind="medicine"]'); await A.fill('#al-reaction', 'Hives'); await A.click('[data-alsev="serious"]');
await A.screenshot({ path: shots + '/allergies-add.png' });
await A.click('[data-act="saveallergy"]');
check(await until(async () => (await A.locator('.allergy-row').count()) === 2), 'Two allergies');
const names = await A.locator('.allergy-row .name').allTextContents();
check(names[0] === 'Amoxicillin' && await visible(A, '.allergy-row.serious:has-text("Amoxicillin")'), `Serious first, in red (${names})`);
check((await A.locator('.allergy-row.serious .tg').allTextContents()).join('|') === 'Medicine|Serious', 'Its tags: Medicine, Serious');
await hideToast(A);
await A.screenshot({ path: shots + '/allergies-page.png' });

// Other phone: the Health row with a red "serious" badge.
await toHealth(B);
check(await until(async () => (await text(B, '.li:has-text("Allergies") small')) === "2 known · Amoxicillin, Cow's milk"), `Other phone, Health row: "${await text(B, '.li:has-text("Allergies") small')}"`);
check(await visible(B, '.li:has-text("Allergies") .badge.danger'), 'With a red "serious" badge');
await B.screenshot({ path: shots + '/allergies-health.png' });

// Medicine cabinet: the banner on top (medicine + serious ones only), and ⚠️ next to the matching medicine.
await toHealth(A); await A.click('.li:has-text("Medicine cabinet")');
check(await until(async () => (await text(A, '.allergy-banner')).includes('Amoxicillin: Hives serious') && !(await text(A, '.allergy-banner')).includes("Cow's milk")), `Cabinet banner: "${await text(A, '.allergy-banner')}"`);
check((await text(A, '.med-row:has-text("Amoxicillin") .name')) === '⚠️ Amoxicillin syrup' && !(await text(A, '.med-row:has-text("Saline") .name')).includes('⚠️'), '⚠️ next to the matching medicine only');
await A.screenshot({ path: shots + '/allergies-cabinet.png' });

// Illness: giving it warns.
await toHealth(A); await A.click('.li:has-text("Illness")'); await A.click('[data-act="addmedgiven"]');
check(!(await visible(A, '#ir-allergy .allergy-banner')), 'Medicine card: no warning yet');
await A.fill('#ir-med', 'amoxi');
check(await until(async () => (await text(A, '#ir-allergy')).includes('Allergy: Amoxicillin')), 'Typing "amoxi": "⚠️ Allergy: Amoxicillin" shows straight away');
await A.fill('#ir-med', 'Saline drops');
check(!(await visible(A, '#ir-allergy .allergy-banner')), 'Another medicine: the warning goes');
await A.click('[data-irmed="Amoxicillin syrup"]');
check(await visible(A, '#ir-allergy .allergy-banner'), 'Picking it from the cabinet chips: the warning shows');
await A.screenshot({ path: shots + '/allergies-illness.png' });
await A.click('[data-act="close"]');

// Edit to mild, remove with Undo.
await toHealth(A); await A.click('.li:has-text("Allergies")');
await A.click('.allergy-row:has-text("Amoxicillin")');
check(await A.isVisible('#sheet h2:has-text("Edit allergy")') && (await A.inputValue('#al-reaction')) === 'Hives', 'Tap one: Edit allergy');
await A.click('[data-alsev="mild"]'); await A.click('[data-act="saveallergy"]');
check(await until(async () => !(await visible(A, '.allergy-row.serious'))), 'Now mild: not red');
check(await until(async () => !(await visible(B, '.li:has-text("Allergies") .badge'))), 'Other phone: no badge');
await A.click('.allergy-row:has-text("Cow")'); await A.click('[data-act="delallergy"]');
check((await text(A, '[data-act="delallergy"]')) === 'Tap again to remove', 'Remove asks twice');
await A.click('[data-act="delallergy"]');
check(await until(async () => (await A.locator('.allergy-row').count()) === 1), 'Removed');
await A.click('#toast [data-toast="0"]');
check(await until(async () => (await A.locator('.allergy-row').count()) === 2), 'Undo brings it back');

// Switch off: no row, and the cabinet has no banner.
await toSettings(A); await A.click('[data-feat="allergies"]'); await toHealth(A);
check(!(await visible(A, '.li:has-text("Allergies")')), 'Switched off: no Allergies row');
await A.click('.li:has-text("Medicine cabinet")');
check(!(await visible(A, '.allergy-banner')) && !(await text(A, '.med-row:has-text("Amoxicillin") .name')).includes('⚠️'), 'Switched off: no banner on the cabinet');

console.log(fails ? `\n${fails} FAILED` : '\nALL ALLERGY TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
