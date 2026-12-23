// ⭐ Milestone tick under notes (Dec 10): beside 🩺 Ask the doctor on one slim row (no description line). Ticking it
// shows "Milestone name", filled from the note; saving adds a milestone on the record's day ("from Diaper").
// Untick on the edit card removes it; deleting the record removes it; Pump has no ⭐; Milestones off hides it.
import { chromium } from 'playwright';
import fs from 'node:fs';
const openNote = async p => { const b = p.locator('#sheet [data-opennote]'); if (await b.count() && await b.first().isVisible()) await b.first().click(); };
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, colorScheme: 'light' })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
const until = async (fn, ms = 6000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const miles = () => A.evaluate(async () => { const M = await import('./js/features/milestones.js'); return M.milestones().map(m => ({ id: m.id, title: m.title, note: m.note, fromType: m.fromType, fromId: m.fromId })); });
const entry = id => A.evaluate(async id => { const { S } = await import('./js/core.js'); return S.entries.find(e => e.id === id); }, id);
const home = async () => { await A.goto(URL0); await A.locator('.now').waitFor(); };

await A.goto(URL0);
const titles = await A.evaluate(async () => { const { mileTitle } = await import('./js/core.js');
  return [mileTitle('first full night without waking. So proud'), mileTitle('rolled over on the play mat while Mum was watching closely today'), mileTitle('  '), mileTitle('smiled at dad,\nthen slept')]; });
check(JSON.stringify(titles) === JSON.stringify(['First full night without waking', 'Rolled over on the play mat', '', 'Smiled at dad']), `Names from notes: ${titles.join(' | ')}`);

await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// Diaper card: the slim row
await A.click('.bar [data-act="diaper"]'); await sleep(300);
await A.click('#sheet [data-act="shownote"]'); await sleep(200);
check(await visible('#sheet .noteticks #askdoc') && await visible('#sheet .noteticks #mile:not(:checked)'), 'Note box: 🩺 Ask the doctor and ⭐ Milestone on one row, off');
check(!(await visible('#sheet .askdoc small')), 'No description line under Ask the doctor');
const [b1, b2] = await Promise.all(['#sheet .noteticks label:nth-child(1)', '#sheet .noteticks label:nth-child(2)'].map(s => A.locator(s).boundingBox()));
check(Math.abs(b1.y - b2.y) < 2 && b1.height <= 40, `Both ticks side by side, slim (h ${b1.height})`);
check(!(await A.isVisible('#sheet #mile-name')), 'Milestone name hidden until ⭐ is ticked');
await openNote(A); await A.fill('#note', 'First poo in the potty. Amazing'); await openNote(A); await A.check('#mile'); await sleep(150);
check(await A.isVisible('#sheet #mile-name') && (await A.inputValue('#mile-name')) === 'First poo in the potty', 'Ticking ⭐ shows the name, filled from the note');
await A.screenshot({ path: `${shots}/milenote-card.png` });
await A.click('#sheet [data-diaper="dirty"]'); await sleep(700);
let ms = await miles();
const d1 = ms.find(m => m.title === 'First poo in the potty');
check(!!d1 && d1.fromType === 'diaper' && d1.note === 'First poo in the potty. Amazing', 'Saved: a milestone with the note, from Diaper');
check(await visible('#toast:has-text("milestone added")'), 'Pop-up says ⭐ milestone added');
const rec = await entry(d1.fromId);
check(rec?.mileId === d1.id, 'The diaper record links to it');

// Milestones page shows "from Diaper"
await A.click('[data-tab="milestones"]'); await sleep(400);
check(await until(() => visible(`[data-mile="${d1.id}"]:has-text("from Diaper")`)), 'Milestones page: "from Diaper"');
await A.screenshot({ path: `${shots}/milenote-page.png` });

// Edit card: ticked with the name; rename; then untick removes it
await A.evaluate(async id => { const { openEdit } = await import('./js/core.js'); openEdit(id); }, rec.id); await sleep(300);
check(await visible('#sheet #mile:checked') && (await A.inputValue('#mile-name')) === 'First poo in the potty', 'Edit card: ⭐ ticked with its name');
await openNote(A); await A.fill('#mile-name', 'First potty'); await A.click('#sheet [data-act="saveedit"]'); await sleep(500);
check((await miles()).some(m => m.id === d1.id && m.title === 'First potty'), 'Renamed from the edit card');
await A.evaluate(async id => { const { openEdit } = await import('./js/core.js'); openEdit(id); }, rec.id); await sleep(300);
await openNote(A); await A.uncheck('#mile'); await A.click('#sheet [data-act="saveedit"]'); await sleep(500);
check(!(await miles()).some(m => m.id === d1.id) && !(await entry(rec.id)).mileId, 'Untick: milestone removed, link cleared');

// Edit card: tick it again on an old record, typed name wins
await A.evaluate(async id => { const { openEdit } = await import('./js/core.js'); openEdit(id); }, rec.id); await sleep(300);
await openNote(A); await A.check('#mile'); await openNote(A); await A.fill('#mile-name', 'Potty hero'); await A.click('#sheet [data-act="saveedit"]'); await sleep(500);
ms = await miles(); const d2 = ms.find(m => m.title === 'Potty hero');
check(!!d2 && (await entry(rec.id)).mileId === d2.id, 'Ticked on the edit card: new milestone with the typed name');
// Delete the record: its milestone goes, Undo brings both back
await A.evaluate(async id => { const { openEdit } = await import('./js/core.js'); openEdit(id); }, rec.id); await sleep(300);
await A.click('#sheet [data-act="delete"]'); await sleep(450); await A.click('#sheet [data-act="delete"]'); await sleep(500);
check(!(await miles()).some(m => m.id === d2.id), 'Deleting the record deletes its milestone');
await A.click('#toast button:has-text("Undo")'); await sleep(500);
check((await miles()).some(m => m.id === d2.id), 'Undo brings the milestone back');

// Undo right after logging removes the milestone too
await home(); await A.click('.bar [data-act="diaper"]'); await sleep(300);
await A.click('#sheet [data-act="shownote"]'); await openNote(A); await A.fill('#note', 'laughed at the diaper change'); await openNote(A); await A.check('#mile');
await A.click('#sheet [data-diaper="wet"]'); await sleep(600);
check((await miles()).some(m => m.title === 'Laughed at the diaper change'), 'Wet diaper with ⭐: milestone added');
await A.click('#toast button:has-text("Undo")'); await sleep(500);
check(!(await miles()).some(m => m.title === 'Laughed at the diaper change'), 'Undo on the pop-up removes it too');

// Allergies (an item) get it too
await A.evaluate(async () => { const { openSheet, S } = await import('./js/core.js'); const db = await import('./js/db.js');
  openSheet('allergy', { draft: { id: db.newItemId('allergies'), isNew: true, name: '', kind: 'food', reaction: '', serious: false, since: '', note: '' }, confirmDelete: false }); }); await sleep(300);
await A.fill('#al-name', 'Egg'); await openNote(A); await A.fill('#al-note', 'first reaction to egg'); await openNote(A); await A.check('#mile'); await sleep(100);
check((await A.inputValue('#mile-name')) === 'First reaction to egg', 'Allergy card: name from its own note box');
await A.click('[data-act="saveallergy"]'); await sleep(600);
check((await miles()).some(m => m.title === 'First reaction to egg' && m.fromType === 'allergy'), 'Allergy: milestone from Allergies');

// Pump card: no ⭐ (its note box is made with noteBlock({ mile: false }))
check(await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.sheet = { showNote: true, note: '' }; const h = c.noteBlock({ mile: false }); c.S.sheet = null; return h.includes('askdoc') && !h.includes('id="mile"'); }), 'Pump note: Ask the doctor only, no ⭐');

// Milestones off: no ⭐
await home(); await A.evaluate(async () => { const F = await import('./js/features.js'); F.setOn('milestones', false); }); await A.click('.bar [data-act="diaper"]'); await sleep(300); await A.click('#sheet [data-act="shownote"]'); await sleep(200);
check(await visible('#sheet #askdoc') && !(await visible('#sheet #mile')), 'Milestones off: no ⭐ tick');
await A.evaluate(async () => { const F = await import('./js/features.js'); F.setOn('milestones', true); });

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
