// Every row of time chips (5 / 10 / 15 min / Pick a time) has its question right above it.
// Opens each card that has the chips, on a simulated phone with the local emulator.
import { chromium } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light' })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.evaluate(async () => { // the cards that are off or empty on a new phone
  const F = await import('./js/features.js'), db = await import('./js/db.js');
  for (const id of ['solid', 'colostrum', 'illness']) F.setOn(id, true);
  const d = new Date(), day = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  db.saveItem('illnesses', 't-ill', { name: 'Cold', startDay: day, endDay: '', symptoms: [], deleted: false, createdAt: Date.now(), plan: [{ name: 'Test medicine', dose: '1 ml', everyH: 6, medId: '' }] });
});
await sleep(800);

const act = a => A.evaluate(a => { const b = document.createElement('button'); b.dataset.act = a; document.querySelector('#app').append(b); b.click(); b.remove(); }, a);
const close = async () => { await A.evaluate(async () => { const c = await import('./js/core.js'); if (c.S.sheet) c.closeSheet(); }); await sleep(300); };
const question = () => A.evaluate(() => {
  const row = document.querySelector('#sheet [data-offset], #sheet [data-sback]')?.closest('.timeline-chips');
  const q = row?.previousElementSibling;
  return q?.matches('.section-label') ? q.textContent.trim() : null;
});
const asks = async (card, want) => { await sleep(400); const got = await question(); check(got === want, `${card}: "${want}"${got === want ? '' : ` (got ${got})`}`); };

await A.click('.act.feed'); await asks('Feed', 'Started feeding earlier?');
await A.click('#sheet [data-offset="10"]'); await asks('Feed with a chip picked', 'Started feeding earlier?');
await A.click('#sheet [data-feed="left"]'); await sleep(500);
check(await question() === null && !(await A.locator('#sheet').innerText()).includes('earlier?'), 'While feeding, the question goes with the chips');
await close();
for (const [card, a, want] of [
  ['Solid food', 'solid', 'Ate earlier?'],
  ['Colostrum', 'colo', 'Collected earlier?'],
  ['Give medicine', 'illgive', 'Gave medicine earlier?'],
  ['Past feed', 'pastfeed', 'When did the feed start?'],
  ['Past pump', 'pastpump', 'When did the pump start?'],
  ['Diaper', 'diaper', 'Changed diaper earlier?'],
]) { await act(a); await asks(card, want); await close(); }

await browser.close();
console.log(fails ? `${fails} failed` : 'All passed'); process.exit(fails ? 1 : 0);
