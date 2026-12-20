// ⋮ in the top right corner of every page, tab and card (corner.js, Sergio 2026-12-17).
// - Every page and tab: one ⋮, the last button of the top bar, and no ⚙️ / 👁 / loose ⓘ beside it.
// - Every card: ← top left (nav.js), ⋮ top right, opening that card's feature settings on top of the card; ← brings the card back
//   with what was typed still in it.
// - The settings pages themselves have no ⋮ (they are what it opens) and keep ⓘ beside the title.
import { chromium } from 'playwright';

const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };

const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', '2027-02-01'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.evaluate(async () => { const F = await import('./js/features.js'); for (const f of F.FEATURES) if (!F.isOn(f.id)) F.setOn(f.id, true); }); await sleep(800);

// Every card a feature declares has a settings page for its ⋮.
const missing = await A.evaluate(async () => {
  const { FEATURES } = await import('./js/features.js'), C = await import('./js/corner.js');
  const out = [];
  for (const f of FEATURES) for (const k of Object.keys(f.sheets || {})) if (!C.cardTarget({ kind: k, what: 'tummy' })) out.push(k);
  for (const k of ['feed', 'diaper', 'sleep', 'pump', 'pastfeed', 'pastsleep', 'pastadd']) if (!C.cardTarget({ kind: k })) out.push(k);
  if (C.cardTarget({ kind: 'edit', draft: { type: 'diaper' } }) !== 'diaper') out.push('edit (diaper record)');
  if (C.cardTarget({ kind: 'edit', draft: { type: 'feed', kind: 'left' } }) !== 'p:feed') out.push('edit (breast feed)');
  return out;
});
check(!missing.length, `Every card has a settings page behind its ⋮${missing.length ? ': missing ' + missing.join(', ') : ''}`);

const go = async view => { await A.evaluate(async v => { const { S, hooks, closeSheet } = await import('./js/core.js'); if (S.sheet) closeSheet(true); S.view = v; if (['home', 'health', 'more'].includes(v)) S.tab = v; hooks.render(); window.scrollTo(0, 0); }, view); await sleep(350); };
// The corner of the page now showing: the buttons after the title.
const corner = () => A.evaluate(() => { const top = document.querySelector('#app .topbar'); const g = top?.querySelector('.grow');
  return top ? [...top.querySelectorAll(':scope > button')].filter(b => !g || (g.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING)).map(b => b.className + '|' + (b.textContent.trim() || 'svg')) : []; });

const PAGES = ['home', 'health', 'more', 'activity', 'last24', 'reports', 'supplements', 'growth', 'growthcharts', 'visits', 'vaccines', 'illness', 'cabinet',
  'allergies', 'milestones', 'mileguide', 'milereport', 'stock', 'contacts', 'supplies', 'solids', 'play', 'rhythm', 'nights', 'pedreport', 'pumptrend'];
for (const v of PAGES) {
  await go(v);
  const c = await corner(), last = c[c.length - 1] || '';
  check(last.includes('dotsbtn') && !c.some(x => /⚙️|👁|help-q|gearbtn|eyebtn/.test(x)) && c.filter(x => x.includes('dotsbtn')).length === 1, `${v}: one ⋮ in the corner, last (${c.join(', ')})`);
  await A.click('#app .topbar .dotsbtn'); await sleep(300);
  const view = await A.evaluate(async () => (await import('./js/core.js')).S.view);
  check((view === 'feature' || view.startsWith('arrange')) && await visible('#app .topbar .ar-info[data-help]') && !(await visible('#app .topbar .dotsbtn')), `${v}: ⋮ opens its settings, ⓘ beside the title, no ⋮ there`);
}
for (const v of ['settings', 'set-help', 'set-personalize']) { await go(v); check(!(await visible('#app .dotsbtn')), `${v}: no ⋮ (it's a settings page)`); }

// Cards.
const cardCorner = () => A.evaluate(() => { const h = document.querySelector('#sheet:not([hidden]) .sheet-title'); return h ? [...h.children].filter(e => e.tagName === 'BUTTON').map(b => b.className + (b.dataset.act ? '#' + b.dataset.act : '') + (b.dataset.cardset ? '>' + b.dataset.cardset : '')) : null; });
async function cardOk(name, want) {
  const c = await cardCorner();
  check(!!c && c.length === 2 && c[1].includes('dotsbtn') && c[1].endsWith('>' + want) && c[0].includes('navback') && /#(close|medback|supsetupback|suppickback|vclose|vcancel)/.test(c[0]) && !(await visible('#sheet [data-help]')),
    `${name} card: ← top left, ⋮ (→ ${want}) top right (${c?.join(', ')})`);
}
for (const [act, want] of [['feed', 'p:feed'], ['diaper', 'diaper'], ['pump', 'pumping']]) {
  await go('home'); const b = A.locator(`.bar [data-act="${act}"]`);
  if (!(await b.count())) { console.log(`(no ${act} big button)`); continue; }
  await b.click(); await sleep(400); await cardOk(act, want);
}
for (const [view, want] of [['visits', 'visits'], ['growth', 'growth'], ['contacts', 'contacts'], ['cabinet', 'cabinet'], ['illness', 'illness'], ['vaccines', 'vaccines'], ['supplements', 'supplement'], ['milestones', 'milestones'], ['allergies', 'allergies'], ['solids', 'solid']]) {
  await go(view); if (!(await visible('#app .fab'))) continue;
  await A.click('#app .fab'); await sleep(400); await cardOk(`${view} ＋`, want);
}

// ⋮ on a card: settings on top, ← brings the card back as it was (a typed note stays).
await go('home'); await A.click('.bar [data-act="diaper"]'); await sleep(400);
await A.click('#sheet [data-act="shownote"]'); await sleep(200); await A.fill('#sheet #note', 'typed before ⋮'); await sleep(100);
await A.click('#sheet .dotsbtn'); await sleep(400);
check(await visible('#sheet[hidden]') && await visible('#app h1:has-text("Diaper settings")') && await visible('#app .topbar .ar-info[data-help="diaper"]'), 'Diaper card ⋮ → Diaper settings on top (ⓘ beside the title)');
await A.goBack(); await sleep(400);
check(await visible('#sheet:not([hidden]) .sheet-title h2:has-text("Diaper")') && (await A.inputValue('#sheet #note')) === 'typed before ⋮', '← brings the Diaper card back with the note still typed');
await A.goBack(); await sleep(300);
check(!(await visible('#sheet:not([hidden])')) && await A.evaluate(async () => (await import('./js/core.js')).S.view === 'home'), '← again closes the card, back on Today');

// Turned off from its settings: the card doesn't come back.
await go('home'); await A.click('.bar [data-act="diaper"]'); await sleep(400); await A.click('#sheet .dotsbtn'); await sleep(300);
await A.click('#app [data-feat="diaper"]'); await sleep(300); await A.goBack(); await sleep(400);
check(!(await visible('#sheet:not([hidden])')), 'Diaper switched off in its settings: the card closes');
await A.evaluate(async () => (await import('./js/features.js')).setOn('diaper', true)); await sleep(300);

// Supplements: no separate ⚙️ card any more (its setting is on the ⋮ page).
await go('supplements'); check(!(await visible('[data-act="supgear"]')), 'Supplements: no ⚙️ beside ⋮');

await browser.close();
console.log(fails ? `\n${fails} check(s) failed` : '\nAll corner checks passed');
process.exit(fails ? 1 : 0);
