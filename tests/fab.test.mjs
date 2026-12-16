// Round "+" on feature pages (bottom right, in front, hidden while a card is open, lifted by pop-ups),
// and the "🩺 Ask the doctor" tick on Allergies and Illness joining the doctor list.
import { chromium, devices } from 'playwright';
const openNote = async p => { const b = p.locator('#sheet [data-opennote]'); if (await b.count() && await b.first().isVisible()) await b.first().click(); };
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const A = await (await browser.newContext({ ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, colorScheme: 'light' })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = sel => A.locator(sel).count().then(n => n > 0);
const toPage = async nav => { await A.goto(URL0); await A.locator('.now').waitFor(); await A.click('[data-tab="health"]'); await sleep(250); await A.click(`[data-nav="${nav}"]`); await sleep(400); };
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

check(!(await visible('.fab')), 'No round + on Today');
for (const [nav, act] of [['visits', 'addvisit'], ['vaccines', 'addvac'], ['allergies', 'addallergy'], ['cabinet', 'addmed']]) {
  await toPage(nav);
  const b = await A.locator(`.fab[data-act="${act}"]`).boundingBox();
  check(b && Math.abs(b.width - b.height) < 1 && b.x + b.width > 384 - 40 && b.y + b.height > 832 - 120 && (await A.locator('.fab').textContent()).trim() === '+', `${nav}: round + at the bottom right`);
  check(!(await visible('.topbar .btn.primary')), `${nav}: no "+ Add" at the top`);
}
const label = await A.getAttribute('.fab', 'aria-label');
check(label === 'Add medicine', `Screen readers hear the full name (${label})`);
await toPage('visits');
const y0 = (await A.locator('.fab').boundingBox()).y;
await A.evaluate(() => import('./js/core.js').then(c => c.toast('Test', [])));
await sleep(400);
check((await A.locator('.fab').boundingBox()).y < y0 - 40, 'A pop-up pushes the + up');
await A.click('.fab'); await sleep(300);
check(await visible('#sheet:not([hidden])') && !(await A.locator('.fab').isVisible()), 'Tapping + opens the card and hides the +');
await A.click('#sheet [data-act="close"]'); await sleep(300);
check(await A.locator('.fab').isVisible(), 'Back after the card closes');

// Ask the doctor on Allergies and Illness.
await toPage('allergies'); await A.click('.fab'); await sleep(300);
await A.fill('#al-name', 'Cow milk'); await openNote(A); await A.fill('#al-note', 'Ask about formula'); await openNote(A); await A.check('#askdoc'); await A.click('[data-act="saveallergy"]'); await sleep(500);
await toPage('illness'); await A.click('[data-act="addill"]'); await sleep(300);
await A.fill('#il-note', 'Cold. Is the cough normal?'); await openNote(A); await A.check('#askdoc'); await A.click('[data-act="saveill"]'); await sleep(500);
await toPage('visits');
check(await until(() => visible('.askbox:has-text("Ask about formula"):has-text("Allergy")') ), 'Allergy note on the doctor list');
check(await visible('.askbox:has-text("Is the cough normal?"):has-text("Illness")'), 'Illness note on the doctor list');
await A.check('.askbox .askq:has-text("Ask about formula") input'); await sleep(600);
check(await until(async () => !(await visible('.askbox:has-text("Ask about formula")'))), 'Ticked allergy note leaves the list');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
