// More than one baby (Dec 26 2026): with one baby nothing shows; "+ Add a baby" adds one; the name on Today switches;
// each baby keeps its own records, the household keeps one milk stock and one supplies list; a card says whose it is,
// saves for both, and moves a record made on the wrong baby. Two phones, local emulator, made-up names.
import { chromium } from 'playwright';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };
const browser = await chromium.launch(), URL0 = 'http://localhost:5173/?emu=1';
const phone = async () => { const p = await (await browser.newContext({ viewport: { width: 360, height: 780 }, colorScheme: 'light' })).newPage(); p.on('pageerror', e => { console.log('pageerror', e.message); fails++; }); return p; };
const A = await phone();
const shown = (sel, p = A) => p.locator(sel).first().isVisible();
const text = async (sel, p = A) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const S = (fn, arg, p = A) => p.evaluate(`(async () => { const { S } = await import('./js/core.js'); return (${fn})(S, ${JSON.stringify(arg ?? null)}); })()`);
const raw = (name, p = A) => p.evaluate(async n => (await (await import('./js/db.js')).readAll(n)).filter(d => !d.deleted), name);
const view = async (v, p = A) => { await S('(S, v) => { S.view = v; }', v, p); await p.evaluate(async () => (await import('./js/core.js')).render()); await sleep(200); };
const toBaby = async (name, p = A) => { await p.click('[data-act="babies"]'); await p.click(`.bb-drop .bb-tile:has-text("${name}")`); await sleep(350); };
const day = n => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

await A.goto(URL0); await A.fill('#su-name', 'Mia'); await A.fill('#su-birth', day(50)); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
// ── One baby: nothing new ──
check(!(await A.locator('.bb-head, .bb-av, .forb').count()) && await until(async () => (await text('.topbar h1')) === 'Mia'), 'One baby: no arrow, no character');
await A.click('.bar [data-act="diaper"]'); await sleep(200);
check(!(await A.locator('.forb').count()), 'One baby: no chip on a card');
await A.click('[data-diaper="wet"]'); await sleep(300);
check(/^Wet diaper saved/.test(await text('#toast .msg')) && (await A.locator('#toast button').count()) === 2, 'One baby: the pop-up is as before');
const mine = (await raw('entries'))[0];
check(mine && !('baby' in mine), 'One baby: the record has no new field');

// ── Add a baby ──
await A.click('[data-tab="more"]'); await A.click('.more-set [data-nav="settings"]'); await A.click('[data-nav="set-baby"]'); await sleep(200);
await A.click('[data-nav="set-addbaby"]'); await sleep(200);
await A.fill('#s-name', 'mia'); await A.click('[data-act="babyadd"]'); check(/another name/.test(await text('#toast .msg')), 'Same name twice is refused');
await A.fill('#s-name', 'Leo'); await A.fill('#s-birth', day(50)); await A.click('[data-babychar="🐰"]');
check((await A.inputValue('#s-name')) === 'Leo', 'Picking a character keeps what was typed');
await A.click('[data-act="babyadd"]'); await sleep(500);
check((await text('.topbar h1')) === 'Leo' && /🐰/.test(await text('.bb-head')), 'Leo is added and on screen, with his character');
check(!(await S('S => S.entries.filter(e => !e.deleted).length')), 'Leo starts with no records');

// ── Switch and separate records ──
await A.click('.bar [data-act="diaper"]'); await sleep(200);
check(/Leo/.test(await text('.sheet-title .forb')), 'The card says whose it is');
await A.click('[data-diaper="dirty"]'); await sleep(300);
check(/^Leo · /.test(await text('#toast .msg')), 'The pop-up says whose it is');
await A.click('[data-act="babies"]'); await sleep(200);
check((await A.locator('.bb-tile').count()) === 2 && /Leo/.test(await text('.bb-tile.on')), 'Two big buttons, Leo ticked');
await A.goBack(); await sleep(300);
check(!(await shown('.bb-drop')) && (await text('.topbar h1')) === 'Leo', "The phone's Back closes the list and nothing else");
await toBaby('Mia');
check((await S('S => S.entries.filter(e => !e.deleted).map(e => e.kind).join()')) === 'wet', 'Mia only has her own diaper');
await A.reload(); await A.locator('.now').waitFor(); await sleep(800);
check((await text('.topbar h1')) === 'Mia', 'The phone opens on the last baby');

// ── Both babies ──
await A.click('.bar [data-act="diaper"]'); await sleep(200); await A.click('.forb'); await sleep(200);
await A.click('[data-babyfor="*"]'); await sleep(200); await A.click('[data-diaper="wet"]'); await sleep(400);
check(/^Both babies/.test(await text('#toast .msg')), 'Both babies: one tap saves two');
let es = (await raw('entries')).filter(e => e.type === 'diaper');
check(es.filter(e => !e.baby).length === 2 && es.filter(e => e.baby).length === 2, 'Both babies: one record each');
await A.click('#toast button:has-text("Undo")'); await sleep(400);
es = (await raw('entries')).filter(e => e.type === 'diaper');
check(es.length === 2, 'Undo takes both away');
// ── A sleep for both ──
await A.click('.bar [data-act="sleep"]'); await sleep(500);
await A.click('#toast button:has-text("Leo")'); await sleep(400);
check((await raw('entries')).filter(e => e.type === 'sleep' && e.end == null).length === 2, 'A sleep: "Leo too" on the pop-up starts his too');
await A.click('[data-act="babies"]'); await sleep(200);
check((await A.locator('.bb-tile:has-text("Asleep")').count()) === 2, 'The big buttons show both asleep');
await A.click('.bb-tile:has-text("Leo")'); await sleep(400);
await A.click('.bar [data-act="sleep"]'); await sleep(300); await A.click('[data-act="stopsleep"]'); await sleep(400);
es = (await raw('entries')).filter(e => e.type === 'sleep');
check(es.find(e => e.baby).end && !es.find(e => !e.baby).end, 'Waking Leo leaves Mia asleep');

// ── A feed on the wrong baby, moved while it runs ──
await A.click('.bar [data-act="feed"]'); await sleep(300); await A.click('[data-feed="left"]'); await sleep(400);
await A.click('.sheet-title .forb'); await sleep(200); await A.click('[data-babymove=""]'); await sleep(600);
check((await text('.topbar h1')) === 'Mia' && /Moved to Mia/.test(await text('#toast .msg')), 'A feed started for the wrong baby moves over');
let f = (await raw('entries')).find(e => e.type === 'feed');
check(f.baby === '' && f.end == null, 'It is still running, now for Mia');
// two feeds at once
await toBaby('Leo'); await sleep(200);
check(await shown('.bb-line:has-text("Feeding")'), "Leo's Today says Mia is feeding");
await A.click('.bar [data-act="feed"]'); await sleep(300); await A.click('[data-feed="right"]'); await sleep(300);
await A.click('.sheet-title .forb'); await sleep(200); await A.click('[data-babyfor=""]'); await sleep(600);
check(/Mia/.test(await text('.sheet-title .forb')) && await shown('[data-feed="left"].side-run'), "The chip goes to Mia's running feed");
await A.click('[data-act="stopfeeding"]'); await sleep(500);
const feeds = (await raw('entries')).filter(e => e.type === 'feed');
check(feeds.length === 2 && feeds.find(e => !e.baby).end && !feeds.find(e => e.baby).end, "Stopping Mia's feed leaves Leo's running");

// ── Fix a saved record ──
await A.evaluate(async () => { const c = await import('./js/core.js'); c.openEdit(c.all().find(e => e.type === 'diaper').id); }); await sleep(300);
await A.click('.sheet-title .forb'); await sleep(200); await A.click('.bb-pick button:has-text("Leo")'); await sleep(500);
check((await raw('entries')).filter(e => e.type === 'diaper' && e.baby).length === 2 && /Leo/.test(await text('.sheet-title .forb')), 'Edit card: the chip moves the record');
await A.click('#toast button:has-text("Undo")'); await sleep(600);
check((await raw('entries')).filter(e => e.type === 'diaper' && e.baby).length === 1 && (await S('S => S.baby.name')) === 'Mia', 'Undo brings it back');

// ── Household things are shared ──
await A.evaluate(async () => { const db = await import('./js/db.js'); db.saveMilk('m1', { code: 'L-1', side: 'left', place: 'fridge', container: 'bag', ml: 90, left: 90, pumpedAt: Date.now(), deleted: false, discarded: false });
  db.saveItem('supplies', 's1', { name: 'Wipes', cat: 'Diapers', bought: false, deleted: false, addedAt: Date.now() });
  db.saveEntry('p1', { type: 'pump', kind: 'left', ml: 90, start: Date.now(), end: Date.now(), portions: [], by: 'Sergio', deleted: false }); }); await sleep(400);
const house = () => S('S => [S.milk.length, S.supplies.length, S.entries.filter(e => e.type === "pump").length].join()');
const h1 = await house(); await S('S => 0'); await A.evaluate(async () => (await import('./js/babies.js')).switchBaby((await import('./js/core.js')).S.babies[1].id)); await sleep(300);
check(h1 === '1,1,1' && (await house()) === h1, 'Milk, supplies and pumping are the same for both');
check(!('baby' in (await raw('entries')).find(e => e.id === 'p1')), 'A pump belongs to no baby');
await view('supplies'); check(!(await A.locator('.topbar .forb').count()), 'Household pages have no baby chip');
for (const v of ['growth', 'vaccines', 'visits', 'activity', 'reports', 'rhythm', 'pedreport', 'milestones', 'supplements', 'illness', 'allergies']) {
  await S('(S) => { S.features.on = { ...S.features.on, ...Object.fromEntries(["growth","vaccines","visits","rhythm","pedreport","milestones","supplement","illness","allergies","stats"].map(k => [k, true])) }; }');
  await view(v); if ((await A.locator('.topbar .forb').count()) !== 1) check(false, `${v} says whose it is`);
}
check(true, 'Pages about one baby say whose they are');
// Settings that are each baby's own
await A.evaluate(async () => { const o = await import('./js/opts.js'); o.setOpt('bottle', 'usual', 120); });
const usual = () => A.evaluate(async () => (await import('./js/opts.js')).opt('bottle', 'usual'));
const leoU = await usual(); await A.evaluate(async () => (await import('./js/babies.js')).switchBaby('')); await sleep(200);
check(leoU === 120 && (await usual()) === 0, 'Usual bottle: each baby its own');

// ── The other phone ──
await S('S => { S.view = S.tab = "home"; }');
const fid = await S('S => S.fid'), B = await phone();
await B.goto(`${URL0}#join=${fid}`); await B.click('[data-setup="Ana Rita"]'); await B.locator('.now').waitFor(); await until(() => shown('.bb-head', B));
check((await text('.topbar h1', B)) === 'Mia' && await shown('.bb-head', B), 'The other phone sees both babies');
await toBaby('Leo', B); await B.click('.bar [data-act="diaper"]'); await sleep(200); await B.click('[data-diaper="both"]'); await sleep(900);
check((await S('S => S.baby.name')) === 'Mia' && !(await S('S => S.entries.some(e => e.by === "Ana Rita")')), "Each phone keeps its own baby: B's record for Leo doesn't show on Mia");
// Both start Leo's sleep at the same moment
await toBaby('Leo'); await S("S => { S.view = S.tab = 'home'; }"); await toBaby('Leo', B);
await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'); for (const e of c.S.entries) if (e.type === 'sleep' && e.end == null) db.saveEntry(e.id, { end: Date.now() }); });
await sleep(700);
await Promise.all([A.click('.bar [data-act="sleep"]'), B.click('.bar [data-act="sleep"]')]); await sleep(1000);
const running = async () => (await raw('entries')).filter(e => e.type === 'sleep' && e.end == null && e.baby).length;
console.log(`INFO  both phones start a sleep for Leo at once: ${await running()} running`);
for (const p of [A, B]) await p.evaluate(async () => (await import('./js/core.js')).closeSheet());
await sleep(400);
// Dad's diaper on the wrong baby, fixed on mum's phone; dad's phone stays where it was
await toBaby('Mia'); await A.click('.bar [data-act="diaper"]'); await sleep(200); await A.click('[data-diaper="dirty"]'); await sleep(700);
// Mia is still asleep from above, so the diaper asks "Is the baby awake?" (Dec 30: any length of sleep).
check(/Is the baby awake\?/.test(await text('body > .confirm').catch(() => '')), "Mia's diaper while Mia sleeps asks if she is awake");
await A.click('.confirm button:has-text("Still asleep")').catch(() => {}); await sleep(300);
const wrong = await S("S => S.entries.filter(e => e.type === 'diaper' && e.kind === 'dirty' && !e.deleted).sort((a, b) => b.start - a.start)[0].id");
await toBaby('Mia', B); await until(() => S('(S, id) => S.entries.some(e => e.id === id)', wrong, B)); await B.evaluate(async id => (await import('./js/core.js')).openEdit(id), wrong); await sleep(300);
await B.click('.sheet-title .forb'); await sleep(200); await B.click('.bb-pick button:has-text("Leo")'); await sleep(900);
check(await until(async () => !(await S('(S, id) => S.entries.some(e => e.id === id)', wrong))) && (await S('S => S.baby.name')) === 'Mia', "Mum moves dad's diaper to Leo: dad's phone stays on Mia, without it");
check((await S('S => S.milk.map(m => m.left).join()', null, B)) === (await S('S => S.milk.map(m => m.left).join()')), 'Both phones agree on the milk stock');
// A weight that is the other baby's
await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'), leo = c.S.babies[1].id, w = (id, g, b) => db.saveEntry(id, { type: 'growth', weightG: g, start: Date.now() - 9 * 864e5, end: Date.now(), baby: b, by: 'Sergio', deleted: false }); w('w1', 6300, ''); w('w2', 3200, leo); });
await toBaby('Leo'); await A.evaluate(async () => { const f = await import('./js/features.js'); f.actionFn('addgrowth')(); }); await sleep(300);
await A.fill('#sheet input[inputmode="decimal"] >> nth=0', '6.35'); await A.click('[data-act="savegrowth"]'); await sleep(300);
check(/Is this Leo's weight/.test(await text('body > .confirm').catch(() => '')), "Mia's weight typed for Leo: it asks first");
await A.click('[data-cf="no"]'); await A.click('#sheet .navback'); await sleep(400);
// Medicine and one-tap pop-ups always say whose
await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'), e = c.all().find(x => x.type === 'diaper'); db.saveEntry(e.id, { note: 'x' }); c.toast('Something saved', []); });
check(/^Leo · Something saved/.test(await text('#toast .msg')), 'Every pop-up about a record says whose it is');
await sleep(50); await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'); db.saveItem('supplies', 's1', { bought: true }); c.toast('Wipes got it', []); });
check(/^Wipes/.test(await text('#toast .msg')), 'A household pop-up names no baby');
await toBaby('Mia'); await view('home');
// ── Each baby's own switches ──
await toBaby('Mia'); await view('set-features');
const on = id => A.evaluate(async i => (await import('./js/features.js')).isOn(i), id), flip = async id => { await A.click(`[data-feat="${id}"]`); await sleep(300); };
await A.evaluate(async () => { const f = await import('./js/features.js'); if (f.isOn('solid')) f.setOn('solid', false); }); await sleep(200);
await flip('solid'); check(await on('solid'), 'Solids on for Mia');
await A.click('.features .bb-pick [data-babygo]:has-text("Leo")'); await sleep(400);
check(!(await on('solid')) && await shown('.features'), 'Leo keeps Solids off, and the page stays open');
await flip('tummy'); const leoTummy = await on('tummy'); await flip('supplies'); const sup = await on('supplies');
await A.click('.features .bb-pick [data-babygo]:has-text("Mia")'); await sleep(400);
check((await on('tummy')) !== leoTummy, 'A switch flipped for Leo leaves Mia alone'); check((await on('supplies')) === sup, 'Supplies is one switch for the household');
if (!sup) await flip('supplies');
check(await until(() => B.evaluate(async () => (await import('./js/features.js')).isOn('solid') !== undefined && !!(await import('./js/core.js')).S.features.onB && Object.keys((await import('./js/core.js')).S.features.onB).length > 0)), 'The other phone gets both sets');
// ── One vitamin bottle for both ──
const low = await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'), o = await import('./js/opts.js'), sp = await import('./js/features/supplement.js'), su = await import('./js/features/supplies.js');
  const w = ms => new Promise(r => setTimeout(r, ms)), leo = c.S.babies[1].id, D = 864e5, t = Date.now(); o.setOpt('supplement', 'left', true);
  db.saveItem('medicines', 'mvd', { name: 'Vitamin D', deleted: false });
  const s = { name: 'Vitamin D', medId: 'mvd', perDay: 1, times: [''], paused: false, deleted: false, createdAt: t - 20 * D };
  db.saveSupplement('sa', { ...s, baby: '', bottleDoses: 60, bottleFrom: t - 20 * D }); db.saveSupplement('sb', { ...s, baby: leo }); await w(700);
  const get = () => c.S.supplements.find(x => x.medId === 'mvd'), full = sp.daysLeft(get());
  const other = c.hooks.withBaby(leo, () => sp.daysLeft(get()));
  db.saveSupplement('sa', { bottleDoses: 32 }); await w(400); const few = sp.daysLeft(get());
  su.autoLow(t + 9e6); await w(500); su.autoLow(t + 18e6); await w(400);
  return { full, other, few, list: (c.S.supplies || []).filter(x => !x.deleted && /^sup:/.test(x.link || '')).map(x => x.link) }; });
check(low.full === low.other && low.full >= 14 && low.full <= 18, `A shared bottle of 60, 20 days open: both babies' doses count (${low.full} days left, the same for both)`);
check(low.few <= 3 && low.list.length === 1, `Running low goes on To buy once, not once per baby (${low.few} days, ${low.list})`);
const leoOnly = await A.evaluate(async () => { const db = await import('./js/db.js'), c = await import('./js/core.js'), su = await import('./js/features/supplies.js'), t = Date.now();
  db.saveSupplement('sc', { name: 'Iron', medId: '', perDay: 1, times: [''], paused: false, deleted: false, createdAt: t - 864e5, bottleFrom: t - 864e5, bottleDoses: 2, baby: c.S.babies[1].id }); await new Promise(r => setTimeout(r, 600));
  su.autoLow(t + 27e6); await new Promise(r => setTimeout(r, 500)); return [c.S.baby?.name, c.S.supplies.some(x => x.link === 'sup:sc')]; });
check(leoOnly[0] === 'Mia' && leoOnly[1], "Leo's own supplement running low is listed while Mia is on screen");
await view('home');
// ── Remove ──
await B.evaluate(async () => (await import('./js/core.js')).closeSheet()); await sleep(400); await view('set-baby', B); await B.click('[data-act="babydel"]'); await B.click('[data-cf="yes"]'); await sleep(900);
check(!(await A.locator('.bb-head').count()) && (await text('.topbar h1', B).catch(() => '')) !== '', 'Removed on one phone: the switch goes on both');
check((await raw('entries')).some(e => e.baby), 'His records are kept');
await browser.close(); console.log(fails ? `${fails} FAILED` : 'ALL PASS'); process.exit(fails ? 1 : 0);
