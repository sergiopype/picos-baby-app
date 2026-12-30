// One way to close, go back and leave, on every page and card (Sergio, 2026-12-20, thread "Standardize closing,
// back and swipe gestures"). Works the same on Android and iPhone (an iPhone home-screen app has no back button).
//
// Top: one ← in the top left of every page AND card. ✕ is gone; ⋮ sits alone in the top right.
//   The header is frozen: it stays on top while the page or card scrolls, and once you scroll it shrinks to one
//   slim line (smaller name; "X settings" pages show the name with "Settings" even smaller under it).
// Bottom, always in thumb reach (one button = full width, two = 50/50, main button black):
//   - a card you log or edit in:      Cancel | Save    (Cancel = leave, nothing saved)
//   - a step inside a card:           ← Back | Save    (back to the card it came from)
//   - a step with nothing to save:    ← Back to Diaper (full width, names the card)
//   - a card with nothing to save:    ← Back           (full width)
//   - a running timer (Feed, Sleep):  ⏹ Stop …, then "Close · keep timer running" (full width)
//   - a page (settings, Reports, Activity, Last 24h…): ← Back, full width, at the END of the page (not pinned)
//   Every bottom Cancel / ← Back does exactly what the top ← does (it taps it), so there is one behaviour.
// Android back: closes only the top layer: picker → "Are you sure" → step → card → page → tab → Today
//   (backLayer() below, called first by app.js's popstate).
//
// Nothing here touches the feature files: like corner.js (⋮) it decorates each draw, so a new card or page gets
// the same buttons without any work.
import { S, esc } from './core.js';
import { pickerOpen, closePicker } from './picker.js';

const TOPX = /^\s*[✕←]\s*$/; // the close / back button of a card title
const titleOf = new WeakMap(); // each card's title, so a step can say "← Back to Diaper"
// The main button of a card: what it is for (Save, Done, Start…). Running timers are handled apart.
const MAIN = 'button.save, .btn.primary.wide, .btn.wide.primary, .btn.primary.save, button.btn.primary[data-act^="save"]';
const TIMER = '[data-act="stopfeeding"], [data-act="stopsleep"], [data-act="stopbottle"]';

const shown = el => !!el && !!(el.offsetParent || el.getClientRects().length);
const btns = row => [...row.children].filter(el => el.matches('button, a.btn') && !el.hidden);

// ---------- Cards ----------
function decorateCard() {
  const sh = document.querySelector('#sheet:not([hidden])');
  const head = sh?.querySelector('.sheet-title');
  if (!head || !S.sheet) return;
  // Top: ✕ → ← in the top left.
  let back = head.querySelector('.navback');
  if (!back) {
    back = [...head.querySelectorAll(':scope > .iconbtn')].find(b => TOPX.test(b.textContent) && !b.matches('.dotsbtn'));
    if (!back) return;
    back.textContent = '←'; back.classList.add('navback'); back.setAttribute('aria-label', 'Back');
    head.prepend(back);
  }
  // The title without its grey line (<small>): "Back to 4-month check-up", not "…check-upTap the card to change the details".
  const h2 = head.querySelector('h2')?.cloneNode(true);
  h2?.querySelectorAll('small').forEach(x => x.remove());
  titleOf.set(S.sheet, h2?.textContent.trim() || '');
  if (sh.querySelector('.navbottom')) return; // already done for this draw
  const step = !!S.sheet.back;
  const proxy = (label, cls = '') => `<button class="btn navbottom ${cls}" data-navproxy="card">${esc(label)}</button>`;
  // A running timer: Stop stays, "Close · keep timer running" under it.
  const timer = [...sh.querySelectorAll(TIMER)].filter(shown).pop();
  if (timer) { timer.insertAdjacentHTML('afterend', proxy('Close · keep timer running', 'navone')); return; }
  // Buttons that already share a row (Back | Edit, Discard | Save…): nothing to add, the row is made 50/50 in CSS.
  const mains = [...sh.querySelectorAll(MAIN)].filter(b => shown(b) && !b.closest('.sheet-title, .confirm, .pk, .big-choice, .choices'));
  const main = mains.pop();
  if (main) {
    const row = main.parentElement;
    if (row.matches('.btn-row') && btns(row).length > 1) { row.classList.add('navpair'); return; }
    if (main.dataset.navproxy) return;
    const pair = document.createElement('div'); pair.className = 'btn-row navpair';
    main.replaceWith(pair);
    pair.insertAdjacentHTML('beforeend', proxy(step ? '← Back' : 'Cancel'));
    pair.append(main);
    return;
  }
  // A row of buttons at the bottom with no main one (← Back | Edit): made 50/50 in CSS.
  const lastRow = [...sh.querySelectorAll('.btn-row')].filter(r => shown(r) && btns(r).length > 1 && !r.closest('.confirm, .pk')).pop();
  if (lastRow && lastRow.querySelector('[data-act="close"], .btn.primary')) { lastRow.classList.add('navpair'); return; }
  const to = step ? titleOf.get(S.sheet.back) : '';
  // A picking step (questions, vaccines, prescribed medicines for a visit) has its own Done, which already goes back:
  // no second button; on a step Done names where it goes ("Done · back to 4-month check-up", persona round 3).
  const done = [...sh.querySelectorAll('.vx-done')].filter(shown).pop();
  if (done) { if (to && done.textContent !== `Done · back to ${to}`) done.textContent = `Done · back to ${to}`; return; }
  // Nothing to save: one full-width ← Back (a step names the card it goes back to).
  sh.insertAdjacentHTML('beforeend', proxy(to ? `← Back to ${to}` : '← Back', 'navone navend'));
}

// ---------- Pages ----------
function decoratePage() {
  const scr = document.querySelector('#app > .screen');
  const top = scr?.querySelector(':scope > .topbar');
  if (!top || top.classList.contains('selbar') || scr.classList.contains('tab-screen')) return; // tabs have no ←
  const back = [...top.querySelectorAll(':scope > .iconbtn')].find(b => b.textContent.trim() === '←');
  if (!back) return;
  back.classList.add('navback');
  top.classList.add('navtop');
  // "Breast feeding settings": the name and the word settings apart, so the slim header can stack them.
  const h = top.querySelector('h1');
  if (h && !h.querySelector('.t-kind')) {
    const m = h.innerHTML.match(/^([\s\S]*\S)\s+settings\s*$/);
    if (m) h.innerHTML = `<span class="t-main">${m[1]}</span> <span class="t-kind">settings</span>`;
  }
  const last = [...scr.querySelectorAll('button')].filter(x => shown(x) && !x.closest('.topbar, .fab, .pastfab, .navend')).pop();
  if (last?.matches('.btn.primary')) return; // the page already ends with its own main button (Arrange: Done)
  if (!scr.querySelector(':scope > .navend')) scr.insertAdjacentHTML('beforeend', '<button class="btn navbottom navone navend" data-navproxy="page">← Back</button>');
}

export function decorateNav() {
  if (!S.fid || !S.me) return;
  decoratePage();
  decorateCard();
}

// The bottom Cancel / ← Back taps the top ← (same behaviour, one place).
document.addEventListener('click', ev => {
  const b = ev.target.closest('[data-navproxy]');
  if (!b) return;
  ev.stopPropagation(); ev.preventDefault();
  const where = b.dataset.navproxy === 'page' ? '#app .topbar .navback' : '#sheet .sheet-title .navback';
  document.querySelector(where)?.click();
}, true);

// ---------- Android back: only the top layer ----------
// Called first by app.js's popstate. Returns true when it closed something that sits on top of the card or page
// (the picker, an "Are you sure" box, a step inside a card); app.js then puts the history step back.
export function backLayer() {
  if (pickerOpen()) { closePicker(); return 'picker'; }
  const box = [...document.querySelectorAll('body > .confirm')].pop();
  if (box) { (box.querySelector('[data-cf="no"]') || box.querySelector('[data-cf="ok"]'))?.click() ?? box.remove(); if (box.isConnected) box.remove(); return 'box'; }
  if (S.sheet?.back && document.querySelector('#sheet:not([hidden]) .sheet-title .navback')) return 'step';
  return '';
}
// The step's own ← (its feature decides where it goes back to).
export const stepBack = () => document.querySelector('#sheet:not([hidden]) .sheet-title .navback')?.click();

// ---------- Frozen header: slim once you scroll ----------
let pageSlim = false, cardSlim = false;
const ON = 40, OFF = 8; // a gap between on and off, so it doesn't flicker at the edge
window.addEventListener('scroll', () => {
  const y = window.scrollY, slim = pageSlim ? y > OFF : y > ON;
  if (slim !== pageSlim) { pageSlim = slim; document.documentElement.classList.toggle('page-slim', slim); }
}, { passive: true });
const watchSheet = () => {
  const sh = document.getElementById('sheet'); if (!sh) return;
  sh.addEventListener('scroll', () => {
    const y = sh.scrollTop, slim = cardSlim ? y > OFF : y > ON;
    if (slim !== cardSlim) { cardSlim = slim; sh.classList.toggle('card-slim', slim); }
  }, { passive: true });
};
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watchSheet); else watchSheet();

// Its look lives here with it (one place to change).
document.head.insertAdjacentHTML('beforeend', `<style id="nav-css">
/* Top: ← first, title, ⋮ last */
.sheet-title .navback { order: -1; flex: none; }
.sheet-title .navback + h2 { flex: 1; min-width: 0; margin-left: 4px; }
/* Frozen header on pages and cards */
.topbar.navtop { position: sticky; top: 0; z-index: 7; background: var(--bg); margin-left: -16px; margin-right: -16px; padding-left: 16px; padding-right: 16px; }
#sheet .sheet-title { position: sticky; z-index: 7; background: var(--bg);
  top: calc(-12px - env(safe-area-inset-top)); margin-top: calc(-12px - env(safe-area-inset-top)); padding-top: calc(20px + env(safe-area-inset-top));
  margin-left: calc(-1 * max(16px, calc((100% - 528px) / 2))); margin-right: calc(-1 * max(16px, calc((100% - 528px) / 2)));
  padding-left: max(16px, calc((100% - 528px) / 2)); padding-right: max(16px, calc((100% - 528px) / 2)); }
.topbar .t-main, .topbar .t-kind { display: inline; }
html.page-slim .topbar.navtop, #sheet.card-slim .sheet-title { padding-top: 6px; padding-bottom: 6px; border-bottom: 1px solid var(--line); box-shadow: 0 4px 10px rgb(0 0 0 / .06); }
#sheet.card-slim .sheet-title { padding-top: calc(14px + env(safe-area-inset-top)); }
html.page-slim .topbar.navtop .iconbtn, html.page-slim .topbar.navtop .btn, #sheet.card-slim .sheet-title .iconbtn { height: 40px; min-height: 40px; min-width: 40px; }
html.page-slim .topbar.navtop h1, #sheet.card-slim .sheet-title h2 { font-size: calc(16px * var(--text-scale)); line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
html.page-slim .topbar.navtop .sub { display: none; }
html.page-slim .topbar.navtop .t-main { display: block; overflow: hidden; text-overflow: ellipsis; }
html.page-slim .topbar.navtop .t-kind { display: block; font: 600 calc(12px * var(--text-scale))/1.2 var(--font-body); color: var(--muted); text-transform: capitalize; }
/* Bottom: one button = full width, two = 50/50, the main one black */
.navone { display: block; width: 100%; height: 56px; margin-top: 10px; }
.screen > .navend { margin: 20px 0 8px; }
#sheet > .navend { margin-top: 18px; }
#sheet .navpair { display: flex; gap: 10px; width: 100%; margin-top: 16px; justify-content: stretch; }
#sheet .navpair.sheet-foot { margin-top: auto; } /* the Pump saved page keeps its foot at the bottom */
#sheet .navpair > .btn, #sheet .navpair > button.save { flex: 1 1 0; min-width: 0; max-width: none; width: auto; margin: 0; }
#sheet .navpair > .navbottom { height: auto; min-height: 52px; }
#sheet .navpair .btn.primary, #sheet .navpair button.save, #sheet .save.dt-save, #sheet .save.pastsave, #sheet .save.colofeedsave { background: var(--text); color: var(--bg); }
</style>`);
