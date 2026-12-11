// 🧪 Test baby (Settings → Test baby): one tap loads 9 weeks of test records, one tap removes them and puts the
// baby's name, birth date and feature switches back. Real records logged in between are kept.
// Also checks the made-up data itself (pure, in Node): realistic numbers and every feature touched.
import { chromium } from 'playwright';
import { makeTestData, STORY } from '../app/js/testdata.js';
import * as L from '../app/js/logic.js';

const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };

// ---------- The data (no browser) ----------
const now = Date.now();
const { out, birth, counter } = makeTestData(now);
const again = makeTestData(now);
check(JSON.stringify(again.out.entries.slice(0, 50)) === JSON.stringify(out.entries.slice(0, 50)), 'Same story every time (fixed seed)');
const all = Object.values(out).flat();
check(all.every(d => d.demo === true && d.id.startsWith('demo-')), `Every one of the ${all.length} documents has demo: true and a demo- id`);
check(new Set(all.map(d => d.id)).size === all.length, 'No two documents share an id');
check(out.entries.filter(e => e.type !== 'visit').every(e => e.start <= now && (e.end == null || e.end <= now)), 'Nothing after now except the booked visit');
const types = new Set(out.entries.map(e => e.type));
for (const t of ['feed', 'sleep', 'diaper', 'pump', 'supplement', 'growth', 'vaccine', 'visit', 'illness', 'milestone', 'care', 'tummy', 'play'])
  check(types.has(t), `Has ${t} records`);
for (const c of ['milk', 'supplements', 'vaccines', 'medicines', 'allergies', 'illnesses', 'contacts', 'supplies', 'awake']) check(out[c].length > 0, `Has ${c}`);
const day0 = new Date(`${birth}T00:00`).getTime();
const day = d => { const from = L.startOfDay(day0 + d * L.DAY + 2 * L.HOUR); return L.dayTotals(out.entries, from, L.nextDay(from), now); };
const avg = (a, b, f) => { let s = 0; for (let d = a; d <= b; d++) s += f(day(d)); return s / (b - a + 1); };
const feeds = avg(56, 62, t => t.feeds), sleepH = avg(56, 62, t => t.sleepMs / 36e5), wet = avg(56, 62, t => t.wet);
check(feeds >= 6 && feeds <= 10 && sleepH >= 13 && sleepH <= 17 && wet >= 4, `Week 9 looks like a 2-month-old: ${feeds.toFixed(1)} feeds, ${sleepH.toFixed(1)} h sleep, ${wet.toFixed(1)} wet a day`);
check(avg(17, 21, t => t.feeds) > avg(28, 32, t => t.feeds) + 1, 'Growth spurt (days 17–21) has more feeds than a normal week');
check(avg(31, 36, t => t.pumpMl) < avg(24, 29, t => t.pumpMl) * 0.75, 'Pumping dip (days 31–36)');
const g = out.entries.filter(e => e.type === 'growth').sort((a, b) => a.start - b.start);
check(g[1].weightG < g[0].weightG && g.at(-1).weightG > g[0].weightG * 1.4, 'Growth: birth weight dip, then gaining');
const stock = out.milk.filter(L.inStock);
check(stock.some(b => L.milkFlag(b, now) === 'expired') && stock.some(b => L.isDefrosting(b, now)), 'Milk stock: one expired bag and one defrosting');
check(out.entries.filter(e => e.askDoc && !e.askDone).length === 3, '3 doctor questions still waiting');
check(out.illnesses.some(i => !i.endDay) && out.allergies.length === 1, 'A blocked nose still going and one allergy');
check(counter.L > 0 && counter.LR > 0 && STORY.length > 10, 'Pump codes counted, story listed');

// ---------- In the app ----------
const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
await A.goto(URL0); await A.fill('#su-name', 'Real name'); await A.fill('#su-birth', '2027-02-01'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

await A.click('[data-tab="more"]'); await sleep(200); await A.click('.topbar .gearbtn[data-nav="settings"]'); await sleep(300);
check(await visible('.li:has-text("Test baby")'), 'Settings has a 🧪 Test baby row');
await A.click('[data-nav="set-test"]'); await sleep(500);
check(await visible('[data-act="testload"]'), 'Test baby page: Load test data');
await A.click('[data-act="testload"]'); await A.click('[data-cf="yes"]');
await A.locator('#toast:has-text("test records loaded")').waitFor({ timeout: 90000 });
check(await visible('[data-act="testremove"]') && await visible('.story .li'), 'After loading: Remove button and the "What happened when" list');
await A.goto(URL0); await A.locator('.now').waitFor(); await sleep(3000);
const today = await A.locator('.screen').innerText();
check(today.includes('Blocked nose'), 'Today shows the Illness card (Blocked nose)');
check(/Last (feed|diaper)/.test(today), 'Today handoff shows the last records');
await A.click('[data-tab="health"]'); await sleep(500);
const health = await A.locator('.screen').innerText();
check(/3 questions/.test(health) && /6 given/.test(health) && /1 expired/.test(health), 'Health: next visit with 3 questions, 6 vaccines given, 1 expired medicine');
await A.click('[data-tab="more"]'); await sleep(200); await A.click('[data-nav="reports"]'); await sleep(800);
const rep = await A.locator('.screen').innerText();
check(/Last 7 days/i.test(rep), 'Reports shows Last 7 days');

// A real record logged while the test baby is loaded
const realId = await A.evaluate(async () => { const db = await import('./js/db.js'); const id = db.newId();
  db.saveEntry(id, { id, type: 'diaper', kind: 'wet', start: Date.now(), end: Date.now(), by: 'Sergio', createdAt: Date.now(), deleted: false, note: 'real one' }); return id; });
await sleep(1000);

await A.goto(URL0); await A.locator('.now').waitFor();
await A.click('[data-tab="more"]'); await sleep(200); await A.click('.topbar .gearbtn[data-nav="settings"]'); await sleep(300);
await A.click('[data-nav="set-test"]'); await sleep(1500);
await A.click('[data-act="testremove"]'); await A.click('[data-cf="yes"]');
await A.locator('#toast:has-text("test records removed")').waitFor({ timeout: 60000 });
await sleep(3000);
const left = await A.evaluate(async rid => {
  const db = await import('./js/db.js');
  const counts = {};
  for (const c of ['entries', 'milk', 'awake', 'contacts', 'illnesses']) counts[c] = (await db.demoIds(c)).length;
  const baby = await db.readMeta('baby'), feats = await db.readMeta('features'), t = await db.readMeta('testdata');
  return { counts, baby, solidOn: feats?.on?.solid ?? null, nightsOn: feats?.on?.nights ?? null, loaded: t?.loaded, rid };
}, realId);
check(Object.values(left.counts).every(n => n === 0), `Remove deletes every test record (${JSON.stringify(left.counts)})`);
check(left.baby?.name === 'Real name' && left.baby?.birth === '2027-02-01', 'Remove puts the baby\'s name and birth date back');
check(left.loaded === false, 'Test baby marked as removed');
const real = await A.evaluate(async rid => { const db = await import('./js/db.js'); return (await db.loadEntries(Date.now() - 3600e3, Date.now() + 60e3)).map(e => e.id); }, realId);
check(real.length === 1 && real[0] === realId, 'Only the real diaper logged in between is left in the last hour');
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL TEST BABY TESTS PASSED'); process.exit(fails ? 1 : 0);
