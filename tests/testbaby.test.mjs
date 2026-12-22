// 🧪 Test baby (Settings → Test baby): one tap loads 9 weeks of test records, one tap removes them and puts the
// baby's name, birth date and feature switches back. Real records logged in between are kept.
// Also checks the made-up data itself (pure, in Node): realistic numbers and every feature touched.
import { chromium } from 'playwright';
import { makeTestData, STORY, AGES, storyFor, TEST_OPTS } from '../app/js/testdata.js';
import * as L from '../app/js/logic.js';

const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };

// ---------- The data (no browser) ----------
const now = Date.now();
const { out, birth, counter } = makeTestData(now);
const again = makeTestData(now);
check(JSON.stringify(again.out.entries.slice(0, 50)) === JSON.stringify(out.entries.slice(0, 50)), 'Same story every time (fixed seed)');
for (const { age } of AGES) {
  const o = makeTestData(now, age).out, docs = Object.values(o).flat();
  check(docs.every(d => d.demo === true && d.id.startsWith('demo-')), `${age} days: every one of the ${docs.length} documents has demo: true and a demo- id`);
  check(Object.entries(o).every(([c, l]) => new Set(l.map(d => d.id)).size === l.length), `${age} days: no two documents share an id`);
  check(o.entries.filter(e => e.type !== 'visit').every(e => e.start <= now && (e.end == null || e.end <= now)), `${age} days: nothing after now except visits`);
  const vd = o.entries.find(e => e.type === 'visit' && e.start > now - 60e3);
  check(!!vd && o.entries.some(e => e.type === 'visit' && e.start == null && e.aim !== undefined), `${age} days: a next visit and visits to book`);
}
const all = Object.values(out).flat();
const types = new Set(out.entries.map(e => e.type));
for (const t of ['feed', 'sleep', 'diaper', 'pump', 'pumpsession', 'supplement', 'growth', 'vaccine', 'visit', 'illness', 'milestone', 'care', 'tummy', 'play', 'colostrum'])
  check(types.has(t), `Has ${t} records`);
for (const c of ['milk', 'supplements', 'vaccines', 'medicines', 'allergies', 'illnesses', 'contacts', 'supplies', 'awake', 'diapertypes', 'formulatypes']) check(out[c].length > 0, `Has ${c}`);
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
check(stock.some(b => b.place === 'room' && L.milkFlag(b, now) === 'soon'), 'Milk stock: a bag at room temperature with under 1 h left');
check(out.entries.filter(e => e.askDoc && !e.askDone).length >= 3, '3 or more doctor questions still waiting');
check(out.entries.some(e => e.type === 'sleep' && e.end == null) && out.entries.some(e => e.type === 'pumpsession' && e.end != null), 'Right now: a nap running and a pump not saved');
const fev = out.illnesses.find(i => !i.endDay), temps = out.entries.filter(e => e.illnessId === fev?.id && e.kind === 'temp');
check(!!fev && temps.some(e => e.tempC >= 38) && now - Math.max(...temps.map(e => e.start)) > 4 * L.HOUR, 'Fever still going: 38° or more, temperature check due');
const probio = out.supplements.find(s => s.id === 'demo-sup-probio');
check(out.supplements.some(s => s.paused) && out.supplements.some(s => s.until) && probio?.perDay === 2, 'Supplements: twice a day, paused, a course with an end');
check(out.vaccines.some(v => v.date && new Date(`${v.date}T12:00`) < now) && out.vaccines.some(v => v.date && new Date(`${v.date}T12:00`) > now), 'Vaccines: one overdue, one with a date coming up');
check(counter.L > 0 && counter.LR > 0 && STORY.length > 10 && storyFor(63).length > STORY.filter(s => s[0] < 63).length, 'Pump codes counted, story listed with the right-now lines');
const m6 = makeTestData(now, 184).out, m4 = makeTestData(now, 120).out, w2 = makeTestData(now, 14).out;
check(m6.entries.some(e => e.type === 'solid' && e.reactions?.length) && m6.allergies.some(a => a.name === 'Strawberry') && m6.entries.some(e => e.key === 'tooth'), '6 months: solids with a reaction, strawberry allergy, first tooth');
check(m4.entries.some(e => e.type === 'illness' && e.tempC >= 39) && m4.entries.some(e => e.type === 'feed' && e.kind === 'bottle' && e.end == null && e.stoppedAt), '4 months: 39° fever and a formula bottle not finished');
check(w2.entries.some(e => e.type === 'feed' && e.end == null && now - e.start > 45 * 60e3) && w2.entries.some(e => e.color === 'White'), '2 weeks: a feed running over 45 min and a pale poo');
const optKeys = TEST_OPTS.map(([f, k]) => `${f}.${k}`);
check(['breast.again', 'bottle.tin', 'sleep.wake', 'supplement.left', 'care.own'].every(k => optKeys.includes(k)), 'Turns on the Extras that start off');

// ---------- In the app ----------
const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
await A.goto(URL0); await A.fill('#su-name', 'Real name'); await A.fill('#su-birth', '2027-02-01'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

await A.click('[data-tab="more"]'); await sleep(200); await A.click('.more-set [data-nav="settings"]'); await sleep(300);
check(await visible('.li:has-text("Test baby")'), 'Settings has a 🧪 Test baby row');
await A.click('[data-nav="set-test"]'); await sleep(500);
const nAges = await A.locator('.screen [data-act="testage"]').count();
check(await visible('[data-act="testload"]') && nAges === 4, `Test baby page: 4 ages to pick and Load test data (${nAges})`);
await A.click('[data-act="testage"][data-age="14"]'); await sleep(200);
check(/2 weeks/.test(await A.locator('[data-act="testload"]').innerText()), 'Picking an age changes the Load button');
await A.click('[data-act="testage"][data-age="63"]'); await sleep(200);
await A.click('[data-act="testload"]'); await A.click('[data-cf="yes"]');
await A.locator('#toast:has-text("test records loaded")').waitFor({ timeout: 90000 });
check(await visible('[data-act="testremove"]') && await visible('.story .li'), 'After loading: Remove button and the "What happened when" list');
await A.goto(URL0); await A.locator('.now').waitFor(); await sleep(3000);
const today = await A.locator('.screen').innerText();
check(/Fever after the vaccines/.test(today), 'Today shows the Illness card (fever after the vaccines)');
check(/Watch for fever/i.test(today), 'Today: Watch for fever after yesterday\'s vaccines');
check(/Last (feed|diaper)/.test(today), 'Today handoff shows the last records');
await A.click('[data-tab="health"]'); await sleep(500);
const health = await A.locator('.screen').innerText();
check(/questions/.test(health) && /6 given/.test(health) && /overdue/.test(health) && /1 expired/.test(health), 'Health: next visit with questions, 6 vaccines given, one overdue, 1 expired medicine');
await A.click('[data-tab="more"]'); await sleep(200); await A.click('[data-nav="reports"]'); await sleep(800);
const rep = await A.locator('.screen').innerText();
check(/Last 7 days/i.test(rep), 'Reports shows Last 7 days');

// A real record logged while the test baby is loaded
const realId = await A.evaluate(async () => { const db = await import('./js/db.js'); const id = db.newId();
  db.saveEntry(id, { id, type: 'diaper', kind: 'wet', start: Date.now(), end: Date.now(), by: 'Sergio', createdAt: Date.now(), deleted: false, note: 'real one' }); return id; });
await sleep(1000);

await A.goto(URL0); await A.locator('.now').waitFor();
await A.click('[data-tab="more"]'); await sleep(200); await A.click('.more-set [data-nav="settings"]'); await sleep(300);
await A.click('[data-nav="set-test"]'); await sleep(1500);
await A.click('[data-act="testremove"]'); await A.click('[data-cf="yes"]');
await A.locator('#toast:has-text("test records removed")').waitFor({ timeout: 60000 });
await sleep(3000);
const left = await A.evaluate(async rid => {
  const db = await import('./js/db.js');
  const counts = {};
  for (const c of ['entries', 'milk', 'awake', 'contacts', 'illnesses']) counts[c] = (await db.demoIds(c)).length;
  for (const c of ['supplies']) counts[c] = (await db.demoIds(c)).length;
  counts.lowMed = await new Promise(res => { const stop = db.watchCol('supplies', ({ list }) => { res(list.filter(x => /^low_.*demo/.test(x.id) && !x.deleted).length); setTimeout(() => stop?.(), 0); }); });
  const baby = await db.readMeta('baby'), feats = await db.readMeta('features'), t = await db.readMeta('testdata');
  return { counts, baby, solidOn: feats?.on?.solid ?? null, nightsOn: feats?.on?.nights ?? null, again: feats?.opt?.breast?.again ?? null,
    own: feats?.opt?.care?.own ?? null, places: (feats?.opt?.sleep?.list_location || []).some(x => x.v === 'Car seat'), loaded: t?.loaded, rid };
}, realId);
check(Object.values(left.counts).every(n => n === 0), `Remove deletes every test record (${JSON.stringify(left.counts)})`);
check(left.baby?.name === 'Real name' && left.baby?.birth === '2027-02-01', 'Remove puts the baby\'s name and birth date back');
check(left.loaded === false, 'Test baby marked as removed');
check(!left.again && !left.own && !left.places, `Remove turns the Extras off again and takes the own list items away (${JSON.stringify([left.again, left.own, left.places])})`);
const real = await A.evaluate(async rid => { const db = await import('./js/db.js'); return (await db.loadEntries(Date.now() - 3600e3, Date.now() + 60e3)).map(e => e.id); }, realId);
check(real.length === 1 && real[0] === realId, 'Only the real diaper logged in between is left in the last hour');
await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL TEST BABY TESTS PASSED'); process.exit(fails ? 1 : 0);
