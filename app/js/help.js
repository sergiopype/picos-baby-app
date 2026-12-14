// Help: a "How this page works" page for every page, tab and card (Sergio, 2026-12-13).
//
// Where it opens (always the top right corner):
// - A feature's page: ⋮ → the "X settings" page → first row "ⓘ How this page works".
// - A tab (Today, Health, More): 👁 → its Arrange page → the same first row.
// - A card (Feed, Diaper, Sleep, Pump, any edit card): a small ⓘ beside ✕.
// - Activity, Last 24 hours, Reports (no menu there): a small ⓘ in the top bar.
// - Settings → Help & resources lists every help page.
//
// The help opens on top of whatever is open (a running feed card stays as it is); ← or the phone's Back closes it.
// Nothing here touches the feature files: the entry points are added after each draw (a MutationObserver
// watches #app and #sheet), so a feature only needs its text in help/*.js.
//
// The text: help/*.js, one object per page: { title, what, parts: [[element, what it does]], how: [[task, [steps]]],
// know: [lines], checked }. Use the app map Legend names for elements (Card, Chip, Time chips, Fold, Row, Main button…).
// STANDING RULE: every change to a page updates its help in the same PR, and its `checked` line
// (tests/help.test.mjs fails when a section title, field or main button on a page isn't in its help).

import { S, esc } from './core.js';
import { FEATURES, viewDef } from './features.js';
import tabs from './help/tabs.js';
import logging from './help/logging.js';
import health from './help/health.js';
import tools from './help/tools.js';

export const HELP = { ...tabs, ...logging, ...health, ...tools };

// Which help page belongs to which view, card and feature. A view or card that isn't listed falls back to
// the help of the feature it belongs to.
export const VIEW_HELP = { home: 'today', arrange: 'today', 'arrange-health': 'health', 'arrange-more': 'more' };
export const SHEET_HELP = { growthadd: 'growth', visit: 'visits', vacadd: 'vaccines', ill: 'illness', med: 'cabinet', allergy: 'allergies',
  dtypes: 'diaper', dtform: 'supplies', supitem: 'supplies', supsetup: 'supplements', suppick: 'supplements', rxpick: 'visits', mile: 'milestones', milk: 'stock', contact: 'contacts', solid: 'solids' };
export const FEATURE_HELP = { breast: 'feed', bottle: 'feed', pumping: 'pump', milkstock: 'stock', supplement: 'supplements', solid: 'solids',
  bath: 'care', massage: 'care', nails: 'care', face: 'care', earnose: 'care', cord: 'care', stats: 'reports' };
// Pages without a ⋮ or 👁 in their corner get a small ⓘ instead.
const CORNER = ['activity', 'last24', 'reports'];

const has = k => (k && HELP[k] ? k : '');
export const helpForFeature = id => has(FEATURE_HELP[id] || id);
export function helpForView(view) {
  if (has(VIEW_HELP[view] || view)) return VIEW_HELP[view] || view;
  const v = viewDef(view);
  return v ? helpForFeature(v.feature.id) : '';
}
export function helpForSheet(kind) {
  if (has(SHEET_HELP[kind] || kind)) return SHEET_HELP[kind] || kind;
  const f = FEATURES.find(x => x.sheets?.[kind]);
  return f ? helpForFeature(f.id) : '';
}
// The "X settings" page: the help of the page it was opened from (if that page is the feature's), else the feature's.
function helpForFeaturePage() {
  const from = S.featFrom, v = from && viewDef(from);
  return v && v.feature.id === S.featPage ? helpForView(from) : helpForFeature(S.featPage);
}

// ---------- The help page ----------
export function helpHtml(k) {
  const h = HELP[k];
  if (!h) return '';
  return `<div class="screen help-page" data-helppage="${k}">
    <div class="topbar"><button class="iconbtn" data-helpclose aria-label="Back">←</button><div class="grow"><h1>${esc(h.title)}</h1><div class="sub">ⓘ Help</div></div></div>
    <div class="h-what"><b>What it's for</b><p>${esc(h.what)}</p></div>
    <div class="section-label">On this page</div>
    <div class="h-list">${h.parts.map(([t, d], i) => `<div class="h-part"><span class="h-n">${i + 1}</span><div><b>${esc(t)}</b><p>${esc(d)}</p></div></div>`).join('')}</div>
    ${h.how?.length ? `<div class="section-label">How to…</div>
    <div class="h-list">${h.how.map(([t, steps]) => `<div class="h-fold"><button class="h-fh" data-hfold aria-expanded="false"><b>${esc(t)}</b><span class="chev">›</span></button>
      <ol hidden>${steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></div>`).join('')}</div>` : ''}
    ${h.know?.length ? `<div class="section-label">Good to know</div><div class="h-list"><ul class="h-know">${h.know.map(s => `<li>${esc(s)}</li>`).join('')}</ul></div>` : ''}
    <p class="fine center">Checked against the app: ${esc(h.checked || '')}</p>
  </div>`;
}

let layer = null;
export function openHelp(k) {
  if (!HELP[k]) return;
  if (!layer) history.pushState({ help: true }, '');
  layer ||= document.body.appendChild(Object.assign(document.createElement('div'), { id: 'help' }));
  layer.innerHTML = helpHtml(k);
  layer.scrollTop = 0;
  document.documentElement.classList.add('help-open');
}
function dropHelp() { layer?.remove(); layer = null; document.documentElement.classList.remove('help-open'); }
// Phone Back (or ←) closes the help first, before anything underneath. This module loads before app.js
// runs, so this listener comes first and can stop the app's own one.
window.addEventListener('popstate', ev => { if (layer) { dropHelp(); ev.stopImmediatePropagation(); } });

document.addEventListener('click', ev => {
  const t = ev.target.closest('[data-help],[data-helpclose],[data-hfold]');
  if (!t) return;
  ev.stopPropagation(); ev.preventDefault();
  if (t.dataset.help) return openHelp(t.dataset.help);
  if (t.hasAttribute('data-helpclose')) return history.back();
  const ol = t.nextElementSibling, open = ol.hidden;
  ol.hidden = !open; t.setAttribute('aria-expanded', open); t.querySelector('.chev').textContent = open ? '⌃' : '›';
}, true);

// ---------- Entry points, added after each draw ----------
const row = k => `<div class="list help-row"><button class="li" data-help="${k}"><span class="ic">${INFO_SVG}</span>
  <span class="m"><b>How this page works</b><small>What each part means and how to use it</small></span><span class="chev">›</span></button></div>`;
// ⓘ (Dec 14): an "i" in a circle, drawn so it looks the same on every phone.
export const INFO_SVG = '<svg class="info-ic" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2"/><line x1="12" y1="11" x2="12" y2="16.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><circle cx="12" cy="7.6" r="1.35" fill="currentColor"/></svg>';
const qBtn = (k, cls) => `<button class="${cls} help-q" data-help="${k}" aria-label="How this page works">${INFO_SVG}</button>`;

export function decorate() {
  const app = document.querySelector('#app'), top = app?.querySelector('.topbar');
  if (top && !app.querySelector('[data-help]')) {
    const k = S.view === 'feature' ? helpForFeaturePage() : ['arrange', 'arrange-health', 'arrange-more'].includes(S.view) ? helpForView(S.view) : '';
    if (k) top.insertAdjacentHTML('afterend', row(k));
    else if (CORNER.includes(S.view) && has(S.view)) {
      const filter = top.querySelector('.filterbtn');
      if (filter) filter.insertAdjacentHTML('beforebegin', qBtn(S.view, 'gearbtn'));
      else top.insertAdjacentHTML('beforeend', qBtn(S.view, 'gearbtn'));
    }
  }
  const head = document.querySelector('#sheet:not([hidden]) .sheet-title'), close = head?.querySelector('[data-act="close"]');
  if (close && S.sheet && !head.querySelector('[data-help]')) { const k = helpForSheet(S.sheet.kind); if (k) close.insertAdjacentHTML('beforebegin', qBtn(k, 'iconbtn')); }
}
let queued = false;
const later = () => { if (!queued) { queued = true; queueMicrotask(() => { queued = false; decorate(); }); } };
const watch = () => { for (const id of ['app', 'sheet']) { const el = document.getElementById(id); if (el) new MutationObserver(later).observe(el, { childList: true, subtree: true }); } };
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch); else watch();

// Settings → Help & resources: every help page, in groups.
export const HELP_GROUPS = [['Tabs and lists', ['today', 'health', 'more', 'activity', 'last24', 'reports']],
  ['Logging', ['feed', 'diaper', 'sleep', 'pump', 'colostrum', 'past', 'edit', 'tummy', 'care', 'play', 'solids']],
  ['Health', ['supplements', 'growth', 'growthcharts', 'visits', 'vaccines', 'illness', 'cabinet', 'allergies', 'milestones', 'mileguide', 'milereport']],
  ['Tools and reports', ['stock', 'contacts', 'supplies', 'rhythm', 'nights', 'pedreport']]];
export const helpList = () => HELP_GROUPS.map(([g, ks]) => `<div class="section-label">${g}</div><div class="list">${ks.filter(has).map(k =>
  `<button class="li" data-help="${k}"><span class="m"><b>${esc(HELP[k].title)}</b><small>${esc(HELP[k].what.split(/(?<=\.)\s/)[0])}</small></span><span class="chev">›</span></button>`).join('')}</div>`).join('');

// Its look lives here with it (one place to change).
document.head.insertAdjacentHTML('beforeend', `<style id="help-css">
#help { position: fixed; inset: 0; z-index: 60; overflow-y: auto; background: var(--bg); overscroll-behavior: contain; }
html.help-open, html.help-open body { overflow: hidden; }
.help-page { padding-bottom: 40px; }
.help-row { margin-bottom: 12px; }
.help-q { font-weight: 800; font-family: var(--font-body); display: inline-grid; place-items: center; }
.info-ic { width: 22px; height: 22px; display: block; }
.help-row .ic .info-ic { width: 24px; height: 24px; margin: auto; color: var(--sleep); }
.sheet-title .help-q { margin-left: auto; font-size: var(--fs-lead); }
.topbar .help-q { margin-left: auto; } .topbar .help-q + .filterbtn { margin-left: 8px; }
.h-what { background: color-mix(in srgb, var(--sleep) 10%, var(--card)); border-radius: var(--r-2xl); padding: 12px 14px; margin-bottom: 6px; }
.h-what b { font-size: var(--fs-small); } .h-what p { margin: 4px 0 0; font-size: var(--fs-text); line-height: 1.4; }
.h-list { background: var(--card); border-radius: var(--r-2xl); overflow: hidden; margin-bottom: 6px; }
.h-part { display: flex; gap: 10px; padding: 11px 14px; border-top: 1px solid var(--line); } .h-part:first-child { border-top: 0; }
.h-part b { font-size: var(--fs-text); } .h-part p { margin: 2px 0 0; font-size: var(--fs-small); color: var(--muted); line-height: 1.38; }
.h-n { flex: none; width: 22px; height: 22px; border-radius: 50%; background: var(--sleep); color: var(--on-accent); font: 800 12px/22px var(--font-body); text-align: center; margin-top: 1px; }
.h-fold { border-top: 1px solid var(--line); } .h-fold:first-child { border-top: 0; }
.h-fh { display: flex; width: 100%; justify-content: space-between; align-items: center; padding: 12px 14px; background: none; border: 0; box-shadow: none; border-radius: 0; text-align: left; font-size: var(--fs-text); color: var(--text); }
.h-fh .chev { color: var(--muted); font-weight: 800; }
.h-fold ol { margin: 0 0 12px; padding: 0 14px 0 34px; font-size: var(--fs-small); line-height: 1.45; }
.h-know { margin: 0; padding: 10px 14px 10px 32px; font-size: var(--fs-small); line-height: 1.45; } .h-know li { margin: 3px 0; }
</style>`);
