// ⋮ in the top right corner of every page, tab and card (Sergio, 2026-12-17): one button, everywhere.
//
// ⋮ always opens the settings of what you are looking at, and the ⓘ help is inside, beside the settings title.
// - A feature's page (Doctor visits, Growth…) → its "X settings" page.
// - Today, Health, More → their Arrange page (Settings is also a row at the bottom of More).
// - Activity → Activity settings, Last 24 hours → Happened today settings, Reports → Reports settings.
// - A card (Feed, Diaper, an Add or Edit card…) → ⋮ sits in the top right (← is top left) and opens the settings of the card's
//   feature ON TOP of the card: ← brings the card back exactly as it was (app.js parkCard / unparkCard).
// The settings pages themselves (Settings, "X settings", Arrange, Personalize) have no ⋮: they are what it opens.
//
// Nothing here touches the feature files: the ⋮ is added after each draw (a MutationObserver watches #app and
// #sheet, like help.js), so a new page or card gets its ⋮ without any work.
import { S, esc } from './core.js';
import { FEATURES, viewDef, ownerOf } from './features.js';
import { rowSettings, pageOf } from './pagesettings.js';
import { decorateNav } from './nav.js';
import { decorateBaby } from './babies.js';

// Three dots, drawn so they look the same on every phone.
export const DOTS_SVG = '<svg class="dots-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="2.3" fill="currentColor"/><circle cx="12" cy="12" r="2.3" fill="currentColor"/><circle cx="12" cy="19" r="2.3" fill="currentColor"/></svg>';

// Pages that aren't one feature's page: what their ⋮ opens.
const PAGES = { home: { nav: 'arrange', name: 'Arrange Today' }, health: { nav: 'arrange-health', name: 'Arrange Health' },
  more: { nav: 'arrange-more', name: 'Arrange More' }, activity: { set: 'p:activity' }, last24: { set: 'p:handoff' }, reports: { set: 'p:reports' } };

// The settings page of a feature: Breast and Bottle share Feed settings, every Baby care item shares Baby care.
function featTarget(f) {
  if (!f) return '';
  if (f.id === 'breast' || f.id === 'bottle') return 'p:feed';
  if (f.care || f.id === 'careown') return 'p:care';
  return f.toggle === false ? '' : rowSettings(f.id);
}
const nameOf = id => (pageOf(id)?.name || FEATURES.find(f => f.id === id)?.name || '');

// What a page's ⋮ opens: { nav } (a page) or { set } (a settings page). null = no ⋮ (the settings pages).
export function pageTarget(view) {
  if (PAGES[view]) return PAGES[view];
  if (view === 'reminders') return null; // a settings page itself, with its own ⓘ
  const v = viewDef(view);
  return v ? { set: v.feature.id } : null;
}

// Which settings page a card's ⋮ opens ('' = none).
export function cardTarget(sh) {
  if (!sh) return '';
  const k = sh.kind;
  if (k === 'feed' || k === 'pastfeed') return 'p:feed';
  if (k === 'pastsleep') return 'sleep';
  if (k === 'pastadd') return 'p:handoff'; // "Add a past record" belongs to Last 24 hours
  if (k === 'pastone') return sh.what === 'care' ? 'p:care' : featTarget(FEATURES.find(f => f.id === sh.what));
  if (k === 'edit') return featTarget(ownerOf(sh.draft || {}));
  return featTarget(FEATURES.find(f => f.sheets?.[k]));
}

const btn = (attr, name) => `<button class="iconbtn dotsbtn" ${attr} aria-label="${esc(name ? `${name} settings` : 'Settings')}">${DOTS_SVG}</button>`;

export function decorate() {
  if (!S.fid || !S.me) return;
  decorateNav(); // ← top left, frozen header, bottom buttons (nav.js) first, so ⋮ goes last
  decorateBaby(); // whose page or card it is, with more than one baby (babies.js)
  const top = document.querySelector('#app .topbar');
  if (top && !top.classList.contains('selbar') && !top.querySelector('.dotsbtn')) {
    const t = pageTarget(S.view);
    if (t?.nav) top.insertAdjacentHTML('beforeend', btn(`data-nav="${t.nav}"`, t.name.replace('Arrange ', '')));
    else if (t?.set) top.insertAdjacentHTML('beforeend', btn(`data-featset="${esc(t.set)}"`, nameOf(t.set)));
  }
  const head = document.querySelector('#sheet:not([hidden]) .sheet-title');
  if (head && S.sheet && !head.querySelector('.dotsbtn')) {
    const t = cardTarget(S.sheet); // ← is first (nav.js), ⋮ is last in the top right
    if (t) head.insertAdjacentHTML('beforeend', btn(`data-cardset="${esc(t)}"`, nameOf(t)));
  }
}
let queued = false;
const later = () => { if (!queued) { queued = true; queueMicrotask(() => { queued = false; decorate(); }); } };
const watch = () => { for (const id of ['app', 'sheet']) { const el = document.getElementById(id); if (el) new MutationObserver(later).observe(el, { childList: true, subtree: true }); } };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();

// Its look lives here with it (one place to change): the same rounded square as ← and ✕.
document.head.insertAdjacentHTML('beforeend', `<style id="corner-css">
.dotsbtn { flex: none; color: var(--text); padding: 0; }
.dotsbtn .dots-ic { width: 24px; height: 24px; display: block; }
.topbar .dotsbtn { margin-left: auto; }
.topbar .filterbtn + .dotsbtn { margin-left: 8px; }
.sheet-title .dotsbtn { margin-left: auto; }
</style>`);
