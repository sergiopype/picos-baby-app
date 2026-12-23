// ❓ How this page works (help.js + help/*.js): every feature, page and card has a help page, the entry points
// show where Sergio agreed (⋮ on every page, tab and card → its settings → ⓘ beside the title),
// Back closes the help first, and the help still matches the screens.
//
// The "still matches" check is what keeps the help up to date: it opens every page and card with the 🧪 Test baby
// loaded and fails when a section title, a field name or a main button on it is not mentioned in its help.
// So when a change adds or renames one of those, update the help text (and its `checked` line) in the same PR.
import { chromium } from 'playwright';

const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };

const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
await A.goto(URL0); await A.fill('#su-name', 'Real name'); await A.fill('#su-birth', '2027-02-01'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// ---------- Every feature, page and card has help ----------
const cover = await A.evaluate(async () => {
  const H = await import('./js/help.js'), { FEATURES } = await import('./js/features.js');
  const bad = [], keys = Object.keys(H.HELP);
  for (const f of FEATURES) {
    if (!H.helpForFeature(f.id)) bad.push(`feature ${f.id}`);
    for (const v of Object.keys(f.views || {})) if (!H.helpForView(v)) bad.push(`page ${v}`);
    for (const k of Object.keys(f.sheets || {})) if (!H.helpForSheet(k)) bad.push(`card ${k}`);
  }
  for (const v of ['home', 'health', 'more', 'activity', 'last24', 'reports', 'arrange', 'arrange-health', 'arrange-more']) if (!H.helpForView(v)) bad.push(`page ${v}`);
  for (const k of ['feed', 'diaper', 'sleep', 'pump', 'edit']) if (!H.helpForSheet(k)) bad.push(`card ${k}`);
  for (const [k, h] of Object.entries(H.HELP)) if (!h.title || !h.what || !h.parts?.length || !h.checked) bad.push(`help ${k} is missing its title, what, parts or checked line`);
  const listed = H.HELP_GROUPS.flatMap(g => g[1]);
  for (const k of keys) if (!listed.includes(k)) bad.push(`help ${k} isn't listed in Settings → Help & resources`);
  return { bad, n: keys.length };
});
check(!cover.bad.length, `Every feature, page and card has a help page (${cover.n} help pages)${cover.bad.length ? ': missing ' + cover.bad.join(', ') : ''}`);

// ---------- Test baby, every feature on ----------
await A.click('[data-tab="more"]'); await sleep(200); await A.click('.more-set [data-nav="settings"]'); await sleep(300);
await A.click('[data-nav="set-test"]'); await sleep(500);
await A.click('[data-act="testload"]'); await A.click('[data-cf="yes"]');
await A.locator('#toast:has-text("test records loaded")').waitFor({ timeout: 90000 });
await A.evaluate(async () => { const F = await import('./js/features.js'); F.setOn('solid', true); });
await A.goto(URL0); await A.locator('.now').waitFor(); await sleep(2500);
await A.evaluate(async () => { const F = await import('./js/features.js'); for (const f of F.FEATURES) if (!F.isOn(f.id)) F.setOn(f.id, true); }); await sleep(800); // every page shows

const go = async view => { await A.evaluate(async v => { const { S, hooks, closeSheet } = await import('./js/core.js'); if (S.sheet) closeSheet(true); S.view = v; if (['home', 'health', 'more'].includes(v)) S.tab = v; hooks.render(); window.scrollTo(0, 0); }, view); await sleep(400); };
const helpOf = k => A.evaluate(async k => { const H = await import('./js/help.js'), h = H.HELP[k]; return [h.title, h.what, ...h.parts.flat(), ...(h.how || []).flat(2), ...(h.know || [])].join(' '); }, k);
// What a page shows that its help must mention: section titles, field names and main buttons.
const labels = () => A.evaluate(() => {
  const root = document.querySelector('#sheet:not([hidden])') || document.querySelector('#app');
  const own = el => [...el.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join(' ').trim() || el.innerText;
  return [...root.querySelectorAll('.section-label, .vx-sec, .field > span, button.save, .btn.wide, .btn.primary')]
    .filter(el => el.offsetParent && !el.closest('.help-row, #help, .ar-row, .story'))
    .map(el => own(el).split('\n')[0].trim()).filter(Boolean);
});
// Words that change with the data (ages, numbers, names) aren't checked.
const DYNAMIC = /\d|^(today|yesterday|next up|coming later)$|save ·|^l-|^r-|pumped (in|at)|use first|^question|^vaccines?\b/i;
const norm = s => s.toLowerCase().normalize('NFKD').replace(/\(optional[^)]*\)|\(optional\)/g, ' ').replace(/[^a-z ]+/g, ' ').replace(/\s+/g, ' ').trim();
async function matches(k, where) {
  const text = norm(await helpOf(k));
  const miss = [...new Set(await labels())].filter(l => !DYNAMIC.test(l) && norm(l) && !text.includes(norm(l)));
  check(!miss.length, `${where}: its help "${k}" mentions every section, field and main button${miss.length ? ` (not in the help: ${miss.join(' · ')})` : ''}`);
}

const PAGES = { home: 'today', health: 'health', more: 'more', activity: 'activity', last24: 'last24', reports: 'reports',
  supplements: 'supplements', growth: 'growth', growthcharts: 'growthcharts', visits: 'visits', vaccines: 'vaccines', illness: 'illness', cabinet: 'cabinet',
  allergies: 'allergies', milestones: 'milestones', mileguide: 'mileguide', milereport: 'milereport', stock: 'stock', contacts: 'contacts',
  supplies: 'supplies', solids: 'solids', play: 'play', rhythm: 'rhythm', nights: 'nights', pedreport: 'pedreport' };
for (const [view, k] of Object.entries(PAGES)) {
  await go(view);
  check(await A.evaluate(async () => (await import('./js/core.js')).S.view) === view, `Page ${view} opens`);
  await matches(k, `Page ${view}`);
  if (await visible('#app .fab')) { await A.click('#app .fab'); await sleep(400); if (await visible('#sheet:not([hidden])')) await matches(k, `Page ${view} → its ＋ card`); }
}
// The big buttons' cards.
for (const [act, k] of [['feed', 'feed'], ['diaper', 'diaper'], ['sleep', 'sleep']]) {
  await go('home'); await A.click(`.bar [data-act="${act}"]`); await sleep(500);
  // First tap starts the timer, the second opens the card (unless the test records already have a sleep running).
  if (act === 'sleep' && !(await visible('#sheet:not([hidden])'))) { await A.click('.bar [data-act="sleep"]'); await sleep(500); }
  await matches(k, `${act} card`);
}
await go('home'); await A.click('.bar [data-act="feed"]'); await sleep(300); await A.click('[data-act="bottle"]'); await sleep(300); await matches('feed', 'Feed card, bottle panel');
// Add a past record: the link on the Feed and Sleep cards, the round + on Last 24 hours (batch 1).
for (const act of ['feed', 'sleep']) { await go('home'); await A.click(`.bar [data-act="${act}"]`); await sleep(400);
  if (!(await visible('#sheet:not([hidden])'))) { await A.click(`.bar [data-act="${act}"]`); await sleep(400); } // Sleep: the first tap only starts the timer
  await A.click('#sheet .pastlink'); await sleep(400); await matches('past', `${act} card → + Add a past …`); }
await go('last24'); await A.click('#app .pastfab'); await sleep(400); await matches('past', 'Last 24 hours → Add a past record');
check(await A.evaluate(async () => (await import('./js/help.js')).helpForSheet((await import('./js/core.js')).S.sheet?.kind) === 'past'), 'Past record cards open the Past record help');
await go('activity'); await A.locator('#app [data-edit]').first().click(); await sleep(400); await matches('edit', 'Edit card');

// ---------- Entry points ----------
await go('illness'); await A.click('.topbar .dotsbtn'); await sleep(300);
check(await visible('#app .topbar .ar-info[data-help="illness"]') && !(await visible('#app .help-row')), 'Illness ⋮ → Illness settings: ⓘ in the title opens the Illness help (no help row)');
await A.click('#app .topbar .ar-info'); await sleep(300);
check(await visible('#help [data-helppage="illness"]') && (await A.locator('#help .h-part').count()) >= 5, 'The help page opens with its numbered parts');
await A.click('#help [data-hfold]'); await sleep(100);
check(await visible('#help .h-fold ol:not([hidden])'), 'A "How to…" Fold opens');
await A.goBack(); await sleep(300);
check(!(await visible('#help')) && await A.evaluate(async () => (await import('./js/core.js')).S.view === 'feature'), 'Phone Back closes the help and stays on Illness settings');
await go('growthcharts'); await A.click('.topbar .dotsbtn'); await sleep(300);
check(await visible('#app .topbar .ar-info[data-help="growthcharts"]'), 'Growth graphs ⋮ → its own help (not the Growth page\'s)');
await go('home'); await A.click('.topbar .dotsbtn'); await sleep(300);
check(await visible('#app .topbar .ar-info[data-help="today"]'), 'Today 👁 → Arrange Today: ⓘ beside the title opens the Today help');
for (const [v, k] of [['activity', 'activity'], ['last24', 'today'], ['reports', 'reports']]) { await go(v); await A.click('#app .topbar .dotsbtn'); await sleep(300);
  check(await visible(`#app .topbar .ar-info[data-help="${k}"]`), `${v}: ⋮ → its settings → ⓘ opens the "${k}" help`); }
await go('home'); await A.click('.bar [data-act="feed"]'); await sleep(400);
check(!(await visible('#sheet [data-help]')) && await visible('#sheet .sheet-title .navback[data-act="close"] ~ .dotsbtn'), 'Feed card: ← top left, ⋮ top right, no loose ⓘ');
await A.click('#sheet .dotsbtn'); await sleep(300);
check(await visible('#app .topbar .ar-info[data-help="feed"]'), 'Feed card ⋮ → Feed settings → ⓘ (the Feed help)');
await A.click('#app .topbar .ar-info'); await sleep(300);
check(await visible('#help [data-helppage="feed"]'), 'The ⓘ opens the Feed help');
await A.click('#help [data-helpclose]'); await sleep(300);
check(!(await visible('#help')) && await visible('#app .topbar .ar-info'), '← closes the help; Feed settings are still there');
await A.goBack(); await sleep(400);
check(await visible('#sheet:not([hidden]) .sheet-title h2:has-text("Feed")'), '← again: the Feed card is back');
await go('set-help');
check((await A.locator('#app [data-help]').count()) === cover.n, `Settings → Help & resources lists all ${cover.n} help pages`);

await browser.close();
console.log(fails ? `\n${fails} check(s) failed` : '\nAll help checks passed');
process.exit(fails ? 1 : 0);
