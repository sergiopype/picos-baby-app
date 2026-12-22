// Settings behind every row (Sergio, Dec 16): every row on the Arrange pages opens a settings page.
// Features open their own "X settings" page (app.js renderFeaturePage). The rows that aren't one feature open
// one of these pages instead; their id is 'p:<key>' in S.featPage:
//   Feed       Breast feeding + Bottle feeding (the Feed button covers both) + Solid food (its 🥣 Solids button sits inside the Feed card), one fold each, and 🍯 Colostrum feeding
//              while there's colostrum to give (no switch: Colostrum goes on and off in its own settings).
//   Baby care  Bath, Massage, Nails, Face, Ear & nose, Cord: one fold each (switch + "Daily / Every 3 days";
//              ▾ opens its settings, e.g. How often). Cord only until the cord has fallen off.
//   Happened today, Coming up, Health handoff, Activity, Reports: always part of the app (no On switch); what the
//              block is, then its settings once there are some.
// Every settings page has ⓘ in the title for its help (no "How this page works" row).
import { S, esc, render } from './core.js';
import { FEATURES, isOn } from './features.js';
import { INFO_SVG } from './help.js';
import { featureSettings, optionsHtml } from './opts.js';
import { reminderLink } from './features/reminders.js';
import { coloFeedShown } from './features/colostrum.js';

const fold = new Set(); // open folds on this page (forgotten when the app reloads)
const PAGES = {
  feed: { emoji: '🍼', name: 'Feed', group: 'Activities', help: 'feed', folds: () => ['breast', 'bottle', 'solid'] },
  care: { emoji: '🛁', name: 'Baby care', group: 'Baby care', help: 'care',
    folds: ctx => FEATURES.filter(f => f.care && f.toggle !== false && (!isOn(f.id) || f.care(ctx))).map(f => f.id) }, // a cell that is gone for good (Cord) isn't listed
  handoff: { emoji: '🔁', name: 'Happened today', group: 'Today', help: 'today', what: "Last feed, diaper and sleep, and Today's totals.", hide: 'Arrange Today' },
  soon: { emoji: '⏰', name: 'Coming up', group: 'Today and Health', help: 'today', what: 'Vaccines due and the next doctor visit, with its questions.', hide: 'Arrange Today or Arrange Health' },
  hhand: { emoji: '🔁', name: 'Health handoff', group: 'Health', help: 'health', what: "The last 24 hours in health and what's due.", hide: 'Arrange Health' },
  activity: { emoji: '📋', name: 'Activity', group: 'More', help: 'activity', what: 'Every record from both phones, with a filter.', hide: 'Arrange More' },
  reports: { emoji: '📊', name: 'Reports', group: 'More', help: 'reports', what: 'Stats, daily rhythm, night shifts, growth graphs and the reports for the doctor.', hide: 'Arrange More' },
};
export const pageOf = id => (id?.startsWith('p:') ? PAGES[id.slice(2)] : null);
// The settings page a row on an Arrange page opens ('' = none).
export function rowSettings(id, coloActive = false) {
  if (PAGES[id]) return 'p:' + id;
  if (id === 'pumping' && coloActive) return 'colostrum';
  return FEATURES.some(f => f.id === id && f.toggle !== false) ? id : '';
}

export const infoBtn = k => (k ? `<button class="ar-info" data-help="${esc(k)}" aria-label="How this page works">${INFO_SVG}</button>` : '');
const top = (p, k) => `<div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>${p.emoji} ${esc(p.name)} settings</h1>
  <div class="sub">${esc(p.group)}</div></div>${infoBtn(k)}</div>`;
const sw = f => `<button class="switch ${isOn(f.id) ? 'on' : ''}" role="switch" aria-checked="${isOn(f.id)}" aria-label="${esc(f.name)} on or off" data-feat="${f.id}"><span></span></button>`;

// One fold per feature: emoji, name, a short line, ▾ (only while on) and its switch.
function foldRow(f, key) {
  const on = isOn(f.id), open = on && fold.has(f.id), set = featureSettings(f);
  let line = on ? 'On · both phones' : 'Off';
  if (on && key === 'care') { const g = set.match(/class="chip on"[^>]*>([^<]+)</)?.[1]; if (g) line = g === 'Daily' ? 'Daily' : `Every ${g}`; }
  return `<div class="panel pfold" data-fold="${f.id}"><div class="pf-row"><span class="pf-e">${f.emoji}</span><span class="pf-m"><b>${esc(f.name)}</b><small>${esc(line)}</small></span>
    ${on ? `<button class="ar-exp ${open ? 'open' : ''}" data-pgfold="${f.id}" aria-expanded="${open}" aria-label="${esc(f.name)} settings">▾</button>` : ''}${sw(f)}</div>
    ${open ? `<div class="pf-body">${set.replace(/<div class="panel( [^"]*)?">/g, '<div class="pf-part$1">') || ''}${set ? '' : '<p class="fine" style="margin:0">Nothing else to set here yet.</p>'}</div>` : ''}</div>`;
}

// 🍯 Colostrum feeding on Feed settings: a fold like Breast and Bottle, without a switch.
function coloFoldRow() {
  const open = fold.has('colofeed'), set = optionsHtml('colofeed');
  return `<div class="panel pfold" data-fold="colofeed"><div class="pf-row"><span class="pf-e">🍯</span><span class="pf-m"><b>Colostrum feeding</b><small>Until colostrum is gone</small></span>
    <button class="ar-exp ${open ? 'open' : ''}" data-pgfold="colofeed" aria-expanded="${open}" aria-label="Colostrum feeding settings">▾</button></div>
    ${open ? `<div class="pf-body">${set.replace(/<div class="panel( [^"]*)?">/g, '<div class="pf-part$1">')}</div>` : ''}</div>`;
}

export function renderPageSettings(app, id, ctx) {
  const key = id.slice(2), p = PAGES[key];
  const body = p.folds
    ? p.folds(ctx).map(fid => FEATURES.find(f => f.id === fid)).filter(Boolean).map(f => foldRow(f, key)).join('')
      + (key === 'feed' && coloFeedShown() ? coloFoldRow() : '')
      + (key === 'feed' ? '<p class="fine ar-note">The Feed button covers breast and bottle. With Solid food on, a 🥣 Solids button shows inside the Feed card. Switching one off changes both phones; its records are kept.</p>' : '')
      + (key === 'care' ? optionsHtml('care') : '')
    : `<div class="panel"><p style="margin:0 0 6px"><b>${esc(p.what)}</b></p><p class="fine" style="margin:0">Always part of the app (no On switch). Hide it on this phone in ${esc(p.hide)}.</p></div>
       ${optionsHtml(key) || '<div class="panel"><p class="fine" style="margin:0">Nothing else to set here yet.</p></div>'}`;
  app.innerHTML = `<div class="screen page-set" style="padding-bottom:40px">${top(p, p.help)}${body}${reminderLink(id)}<button class="btn wide allset" data-nav="settings">⚙️ Settings</button></div>`;
}

// ▾ on a fold. Returns true when handled.
export function pageSettingsTap(ds) {
  if (!ds.pgfold) return false;
  fold.has(ds.pgfold) ? fold.delete(ds.pgfold) : fold.add(ds.pgfold);
  render(); return true;
}
