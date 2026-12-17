// Baby care (Bath, Massage, Nails) on two simulated phones (local emulator, like growth.test.mjs):
// the row on Today, one-tap log, "due" after the gap, an old bath outside the live week, the settings
// page (tap a feature's name), Activity chip, edit, and switching one off.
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
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const toHome = async p => { for (let i = 0; i < 4 && !(await p.isVisible('.tabbar')) && await p.isVisible('.topbar [data-nav="home"]'); i++) { await p.click('.topbar [data-nav="home"]'); await new Promise(r => setTimeout(r, 250)); } await p.locator('.tabbar').waitFor(); if (!(await p.isVisible('.now'))) await p.click('[data-tab="home"]'); await p.locator('.now').waitFor(); };
const toSettings = async p => { await p.click('[data-tab="more"]'); await p.click('[data-nav="settings"]'); await p.click('[data-nav="set-features"]'); };

// The status words, checked in the real browser.
await A.goto(URL0);
const unit = await A.evaluate(async () => {
  const C = await import('./js/features/care.js'), D = 86400e3, now = new Date(2026, 11, 4, 18, 0).getTime();
  const at = d => ({ start: now - d * D });
  return [C.careStatus(null, 2, now), C.careStatus(at(0), 2, now), C.careStatus(at(1), 2, now), C.careStatus(at(2), 2, now), C.careStatus(at(1), 1, now)].map(s => `${s.text}${s.due ? '!' : ''}`);
});
check(JSON.stringify(unit) === JSON.stringify(['not yet', 'today ✓', 'yesterday', '2 days ago!', 'yesterday!']), `Status: not yet / today ✓ / yesterday / 2 days ago (due) / daily massage due yesterday (${unit})`);

await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]');
await toSettings(A);
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
check(['bath', 'massage', 'nails'].every(id => true) && await A.locator('[data-feat="bath"][aria-checked="true"]').count() === 1
  && await A.locator('[data-feat="massage"][aria-checked="true"]').count() === 1 && await A.locator('[data-feat="nails"][aria-checked="true"]').count() === 1,
  'Bath, Massage and Nails are in Settings → Features, switched on');
await toHome(A);
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await B.click('[data-setup="Ana Rita"]');
await B.locator('.now').waitFor();

// The row on Today: six cells, nothing logged yet.
check(await A.locator('.weekly .wk').count() === 6, 'Today has a Baby care row with six cells');
check((await text(A, '.wk.care-bath')).includes('not yet') && !(await visible(A, '.wk.due')), 'Nothing logged: "not yet", nothing due');
const order = await A.locator('.wk b').allTextContents();
check(JSON.stringify(order) === JSON.stringify(['Bath', 'Massage', 'Nails', 'Face', 'Ear & nose', 'Cord']), `Order: Bath, Massage, Nails, Face, Ear & nose, Cord (${order})`);

// A bath 3 days ago (older records come from the all-time listener), then the row says due.
await A.evaluate(async () => {
  const db = await import('./js/db.js'), t = Date.now() - 3 * 86400e3;
  db.saveEntry('oldbath', { type: 'care', kind: 'bath', start: t, end: t, by: 'Ana Rita', note: '', deleted: false });
});
check(await until(async () => (await text(A, '.wk.care-bath')).includes('3 days ago · due')), 'A bath 3 days ago: "3 days ago · due"');
check(await A.locator('.wk.care-bath.due').count() === 1, 'Bath cell is amber (due) after 2 days');

// One tap logs it now, on both phones.
await B.click('[data-care="nails"]');
check((await text(B, '#toast')).includes('Nails logged'), 'One tap: "Nails logged" with Undo');
check(await until(async () => (await text(A, '.wk.care-nails')).includes('today ✓')), 'The other phone shows Nails "today ✓"');
await A.click('[data-care="bath"]');
check(await until(async () => (await text(A, '.wk.care-bath')).includes('today ✓') && !(await visible(A, '.wk.care-bath.due'))), 'Bath logged: "today ✓", no longer due');
await A.click('#toast [data-toast="0"]'); // Undo
check(await until(async () => (await text(A, '.wk.care-bath')).includes('3 days ago')), 'Undo takes it back to "3 days ago"');
await sleep(400); await A.screenshot({ path: shots + '/care-home.png' });

// Reports: a 🛁 Baby care chip; the record opens the edit card.
await A.click('[data-tab="more"]'); await A.click('[data-nav="activity"]'); await A.locator('.activity-screen').waitFor();
check(await A.locator('.row:has-text("Nails trimmed")').count() === 1, 'Reports shows "Nails trimmed"');
await A.click('[data-act="filters"]');
check(await visible(A, '[data-ftype="care"]'), 'Reports filter has a 🛁 Baby care chip');
await A.click('.row:has-text("Nails trimmed")');
check(await A.isVisible('#sheet h2:has-text("Edit nails")') && await A.isVisible('#ed-start') && !(await visible(A, '#ed-end')), 'Edit card: time and note, no end time');
await A.click('[data-act="close"]');
await toHome(A);

// Settings → tap the name: the feature's page, with how often. Change Bath to every 4 days.
await toSettings(A); await A.click('[data-featpage="bath"]');
check(await A.isVisible('h1:has-text("Bath")') && await A.isVisible('[data-opt="bath|gap|2"].on'), 'Tapping "Bath" opens its page, set to every 2 days');
await A.click('[data-opt="bath|gap|4"]');
check(await A.isVisible('[data-opt="bath|gap|4"].on'), 'Picked every 4 days');
await A.screenshot({ path: shots + '/care-settings.png' });
await A.goBack(); await sleep(300);
check(await A.isVisible('.panel.features'), 'Back from the feature page returns to Settings');
await A.click('[data-featpage="contacts"]');
check(await A.isVisible('h1:has-text("Contacts settings")') && await A.isVisible('.opt-sec'), 'Other features have a settings page too (Contacts)');
await A.goBack(); await sleep(300);
await toHome(A);
check(await until(async () => !(await visible(A, '.wk.care-bath.due'))), 'Every 4 days: the 3-day-old bath is no longer due');
check(await until(async () => !(await visible(B, '.wk.care-bath.due'))), 'The gap is shared: not due on the other phone either');

// Switch Massage off: its cell goes, the other two stay.
await toSettings(A); await A.click('[data-feat="massage"]'); await toHome(A);
check(await A.locator('.weekly .wk').count() === 5 && !(await visible(A, '.wk.care-massage')), 'Massage off: five cells left');
for (const id of ['bath', 'nails', 'face', 'earnose', 'cord']) { await toSettings(A); await A.click(`[data-feat="${id}"]`); await toHome(A); }
check(!(await visible(A, '.weekly')) && await A.locator('.now > .tile').count() === 4, 'All off: no Baby care row, rest of Today unchanged');

console.log(fails ? `\n${fails} FAILED` : '\nALL CARE TESTS PASSED');
await browser.close();
process.exit(fails ? 1 : 0);
