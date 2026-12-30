// The app shell: setup, the home dashboard, Activity, the shared edit card, Settings, and routing taps
// to the features. Everything about one feature lives in its own file in features/, registered in
// features.js. Shared helpers are in core.js, data in db.js, calculations in logic.js.

import './tapguard.js'; // drops the second tap of a double tap (before every other click handler)
import * as db from './db.js';
import * as L from './logic.js';
import {
  S, store, pastFab, pastBanner, manualTag, $, esc, hooks, render, drawSheet, openSheet, closeSheet, toast, hideToast, toastAutoHide, stopToastTimer,
  toastActions, toastFresh, all, syncBadge, dur, clockTimer, ago, clock, toInput, fromInput, dayLabel, shortDate, whoTag, returnMilk, retakeMilk,
  readNote, askDocBox, noteFold, readMile, mileState, mileTitle, pickedTime, PEOPLE, WINDOW_DAYS, APP_VERSION, navRow,
  h24, clockPick, hm, confirmBox,
} from './core.js';
import {
  FEATURES, GROUPS, isOn, active, setOn, gotFeatures, ownerOf, shownRecords, sheetDef, viewDef, actionFn, collect, HOUSE_FEATURES,
} from './features.js';
import { readTemp, optLabel, oneSleep } from './features/sleep.js';
import { pooFlag } from './features/diaper.js';
import { isOther, keepFeedInputs } from './features/bottle.js';
import { feedSig } from './features/feeding.js';
import { units, imperial, vol, volNum, volUnit, volIn } from './units.js';
import { installPickers, openPicker } from './picker.js';
import { testPage, testLine, testActions } from './testbaby.js';
import { pageOf, renderPageSettings, pageSettingsTap, infoBtn } from './pagesettings.js';
import { featureSettings, optTap, optChange, opt, optionRows } from './opts.js';
import { running as tummyRunning } from './features/tummy.js';
import { ownListTap } from './ownlist.js';
import { helpForFeaturePage } from './help.js';
import { bigButtons, todayBlocks, healthBlocks, moreBlocks, renderArrange, layoutTap, buttonLeftOut, tabOfPage, careItems, orderIds } from './layout.js';
import { applyTextSize, textSizePanel, textSizeTap, textSizeName } from './textsize.js';
import { downloadEverything, testLeftOut } from './export.js';
import { helpList } from './help.js';
import { reminderLink, remindersLine, dueBlock } from './features/reminders.js';
import { ageAt } from './features/milestones.js';
import { anniversaryBlock, annivActions, annivParty } from './anniversary.js';
import { backLayer, stepBack } from './nav.js';
import { babySwitches, watchBabies, startBaby, forgetBaby, headHtml, otherLines, babyPage, addPage, babyActions, babyTap, dropOpen, closeDrop, pageLeft, multi, nameOf } from './babies.js';
import { decorate } from './corner.js'; // ⋮ in the top right corner of every page, tab and card
import { handoffRows, totalsCtx, totalsShown, totalsLabel, soonHtml, activityOpensOn, summaryLine, whoKey } from './blocks.js'; // ❓ How this page works: entry points add themselves after each draw

// ---------- Day and night look ----------
// 'auto' (default): light by day, the dim warm night look during the night hours (Settings → Baby → Night hours).
// 'phone': follow the phone's own light/dark setting. 'light' / 'night': always that look.
// Stored per phone. The old 'theme' setting only carries over "always dark".
export const LOOKS = [['auto', 'Auto'], ['phone', 'Match phone'], ['light', 'Always light'], ['night', 'Always night']];
export function lookPick() {
  return store.get('look') || (store.get('theme') === 'dark' ? 'night' : 'auto');
}
export function isNightLook(pick = lookPick(), d = new Date(), phoneDark = matchMedia('(prefers-color-scheme: dark)').matches) {
  const h = d.getHours();
  if (pick === 'night') return true;
  if (pick === 'light') return false;
  if (pick === 'phone') return phoneDark;
  return L.isNightHour(h);
}
function applyTheme() {
  const dark = isNightLook();
  if ((document.documentElement.dataset.theme === 'dark') === dark) return;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#120d0a' : '#faf7f2');
}
applyTheme();
applyTextSize();
setInterval(applyTheme, 30000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) applyTheme(); }); // reopened at 3 AM: switch at once
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applyTheme);

function babyAge(birth) {
  if (!birth) return '';
  const b = new Date(birth + 'T00:00').getTime();
  const days = Math.floor((L.startOfDay() - b) / L.DAY);
  if (days < 0) return `due in ${-days} day${days === -1 ? '' : 's'}`;
  if (days < 14) return `${days} day${days === 1 ? '' : 's'} old`;
  if (L.monthsOld(birth) < 3) return `${Math.floor(days / 7)} weeks${days % 7 ? ` ${days % 7} d` : ''} old`;
  return `${ageAt(Date.now(), birth)} old`; // calendar months, so it says 3 months on the 3-month day
}

// How a record shows in Activity: its feature decides.
function describe(e) {
  return ownerOf(e)?.describe?.(e) || { ic: '•', what: e.type };
}

// ---------- Data wiring ----------
let unsub = [];
function start() {
  db.connect(S.fid);
  unsub.forEach(u => u());
  // From the evening before the oldest day (12 h more), so a sleep that started before its midnight is loaded too and
  // Reports' oldest full day isn't short of its night (round 2: "14h 40m sleep a day" vs Daily rhythm's 15h 20m).
  const since = L.startOfDay() - (WINDOW_DAYS - 1) * L.DAY - 12 * L.HOUR;
  S.olderFrom = S.since = since;
  startBaby();
  unsub = [
    db.watchEntries(since, ({ list, pending }) => { S.entries = oneSleep(list); S.pending = pending; if (S.switching) return; render(); if (S.sheet?.kind === 'supgive') drawSheet(); runShortcut(); feedReopen(); if (S.sheet?.kind === 'feed' && ((L.runningBottle(all())?.id ?? null) !== (S.sheet.runningId ?? null) || feedSig(all()) !== S.sheet.sig)) { S.sheet.sig = feedSig(all()); keepFeedInputs(); if (!L.runningBottle(all())) { S.sheet.runningId = null; S.sheet.stopping = false; } drawSheet(); } }),
    db.watchContacts(({ list, pending }) => { S.contacts = list; S.contactsPending = pending; if (S.view === 'contacts') render(); }),
    ...watchBabies(),
    db.watchMilk(({ list, pending }) => { S.milk = list; S.milkPending = pending; if (S.sheet?.kind === 'feed' && (S.sheet.bottleOpen || S.sheet.coloOpen) && !S.sheet.runningId && document.activeElement?.id !== 'note') { keepFeedInputs(); drawSheet(); } render(); }),
    db.watchMilkCounter(),
    db.watchFeatures(f => { gotFeatures(f); if (!S.sheet) render(); }),
    ...FEATURES.filter(f => f.watch).flatMap(f => [f.watch()].flat()), // features that keep their own data (V2 on)
  ];
}

// Long-press shortcuts on the app icon (manifest "shortcuts") open ./?do=feed, diaper or sleep.
// Once the log has loaded (so a running sleep or bottle is known), it taps that quick button,
// so a shortcut always does exactly what the button would. A switched-off feature has no button: nothing happens.
let shortcut = new URLSearchParams(location.search).get('do');
if (shortcut) { const q = new URLSearchParams(location.search); q.delete('do'); history.replaceState(null, '', location.pathname + (q.size ? '?' + q : '') + location.hash); }
// A feed in progress that this phone started: opening the app goes straight back to the Feed card.
let feedCheck = true;
document.addEventListener('visibilitychange', () => { if (!document.hidden) { feedCheck = true; feedReopen(); } });
function feedReopen() {
  if (!feedCheck || !S.me || !S.entries) return;
  feedCheck = false;
  const of = L.openFeed(all());
  if (of && !S.sheet && !parked && of.parts.some(e => e.by === S.me)) actionFn('feed')?.();
}
function runShortcut() {
  if (!shortcut) return;
  const act = shortcut; shortcut = null;
  if (S.view === 'home' && !S.sheet) setTimeout(() => document.querySelector(`.bar [data-act="${CSS.escape(act)}"]`)?.click());
}

// ---------- Rendering ----------
// Four tabs at the bottom: Today, Health, Reports, More. Every other view (Growth, Milk stock, Contacts,
// Settings…) is a page opened from a tab; its ← goes back to that tab. S.tab = the tab underneath.
// Tab bar (Settings → ✨ Personalize → Tab bar, per phone, Sergio Dec 16): the order left to right ('tabOrder')
// and a switch per tab. Today and More always stay (More holds ⚙️ Settings). Milestones off = a row inside Health
// ('mileTab' = 'health', as before). Health or Milk stock off ('tabOff') = a row at the top of More.
// Milestones and Milk stock only exist while their feature is on. Reports is a page inside More.
const readArr = k => { try { const v = JSON.parse(store.get(k) || 'null'); return Array.isArray(v) ? v : null; } catch { return null; } };
export const TAB_DEFS = [['home', '🏠', 'Today'], ['health', '🩺', 'Health'], ['milestones', '⭐', 'Milestones'], ['stock', '🥛', 'Milk stock'], ['more', '☰', 'More']];
const TAB_LOCKED = ['home', 'more'];
const tabAvail = id => (id === 'milestones' ? isOn('milestones') : id === 'stock' ? isOn('milkstock') : true);
const tabOff = id => (id === 'milestones' ? store.get('mileTab') === 'health' : (readArr('tabOff') || []).includes(id));
const tabsAll = () => orderIds(TAB_DEFS.map(t => t[0]), readArr('tabOrder')).map(id => TAB_DEFS.find(t => t[0] === id)).filter(([id]) => tabAvail(id));
const tabsNow = () => tabsAll().filter(([id]) => !tabOff(id));
export const mileTab = () => isOn('milestones') && !tabOff('milestones');
// A feature page shown as a tab: the same page, with the tab bar and no back arrow.
function asTab(app, id) {
  viewDef(id).render(app);
  app.querySelector('.screen')?.classList.add('tab-screen');
  app.querySelector('.topbar [data-nav="home"]')?.remove();
  app.insertAdjacentHTML('beforeend', dock(ctxNow()));
}
const isTab = v => tabsNow().some(t => t[0] === v);
S.tab ||= 'home';
const ctxNow = () => { const list = shownRecords(all()), now = Date.now(); return { list, now, totals: L.todayTotals(list, now) }; };
// A tab only shows when something is in it (Health needs a switched-on health feature).
const tabShown = id => id !== 'health' || !!collect('health', ctxNow());

hooks.render = function renderApp() { if (S.dragging || S.switching) return; renderView(); stripOffTabs(); decorate(); }; // not while a row is being dragged (Arrange Today)
// Top right corner: ⋮ on every page, tab and card (corner.js, Sergio 2026-12-17). It opens the settings of what you
// are looking at, with the ⓘ help beside the settings title.
function renderView() {
  const app = $('#app');
  document.documentElement.classList.remove('home-fixed');
  if (!S.fid || !S.me) return renderSetup(app);
  if (isTab(S.view) && !tabShown(S.view)) S.view = S.tab = 'home';
  if (S.view === 'reports') return renderReports(app);
  if (S.view === 'health') return renderHealth(app);
  if (S.view === 'more') return renderMore(app);
  if (S.view === 'activity') return renderActivity(app);
  if (S.view === 'last24') return renderLast24(app);
  if (S.view === 'settings') return renderSettings(app);
  if (tabOfPage(S.view)) return renderArrange(app, ctxNow(), tabOfPage(S.view));
  if (S.view.startsWith('set-')) return renderSetPage(app, S.view.slice(4));
  if (S.view === 'feature') return renderFeaturePage(app);
  if (S.view === 'milestones' && mileTab()) return asTab(app, 'milestones');
  if (S.view === 'stock' && isOn('milkstock') && isTab('stock')) return asTab(app, 'stock'); // off the tab bar = its own page (row on More)
  const v = viewDef(S.view);
  if (v && isOn(v.feature.id)) return v.render(app);
  if (S.view !== 'home') S.view = S.tab = 'home'; // its feature was switched off
  renderHome(app);
};

// The bottom of every tab: the big buttons (up to 4, one row, in thumb reach; which ones and their order are
// picked per phone in Arrange Today), then the tab bar.
function dock(ctx, withButtons = false) {
  const buttons = withButtons ? bigButtons(ctx) : '';
  const strip = withButtons ? '' : timerStrip(ctx);
  const tabs = tabsNow().filter(([id]) => tabShown(id)).map(([id, icon, label]) => `<button class="tab ${S.view === id ? 'on' : ''}" data-tab="${id}" aria-label="${label}">
      <span class="tab-ic">${icon}</span>${label}</button>`).join('');
  return `${buttons ? `<div class="bar"><div class="bar-wrap"><div class="bar-inner">${buttons}</div></div></div>` : ''}${strip}
  <nav class="tabbar"><div class="tabbar-inner">${tabs}</div></nav>`;
}

// Pages without the tab bar (Doctor visits, a visit, any feature or settings page) get the strip too, at the very
// bottom (persona round 2: a feed ran unseen for minutes inside Doctor visits).
function stripOffTabs() {
  const app = $('#app');
  if (!S.fid || !S.me || S.view === 'home' || app.querySelector('.tabbar, .run-strip')) return;
  const s = timerStrip(ctxNow()); if (s) app.insertAdjacentHTML('beforeend', s);
}
// Off Today, a running timer can show as one slim strip above the tab bar (persona pilot, Dec 23 2026), so nobody
// loses track of a sleep or feed. Each timer feature has its own tick, "Show the running timer on every page"
// (Show, this phone, off to start: Sergio, Dec 24). Only the newest one, with "+1" when two run. It pulses like the
// big button. Tapping it opens that card (Sleep, Feed) or goes back to Today (a pump or tummy time, whose button
// would stop it on one tap).
const stripOn = fid => isOn(fid) && !!opt(fid, 'strip');
function timerStrip({ list, now }) {
  const runs = [];
  const sl = stripOn('sleep') && L.runningSleep(list); if (sl) runs.push({ at: sl.start, ic: '😴', label: 'Sleeping', stop: 'Woke up', act: 'data-act="sleep"', c: 'sleep' });
  const of = (isOn('feed') || isOn('bottle')) && L.openFeed(list, now);
  const r = !of ? null : of.running && stripOn('breast') ? of.running : of.bottle && stripOn('bottle') ? of.bottle : null;
  if (r) { const br = r === of.running; runs.push({ at: r.start, ic: br ? '🤱' : '🍼', label: br ? `Feeding · ${r.kind === 'left' ? 'Left' : 'Right'}` : 'Bottle', stop: 'Stop', act: 'data-act="feed"', c: 'feed' }); }
  const ps = stripOn('pumping') && L.openPumpSession(list); if (ps && ps.end == null) runs.push({ at: ps.start, ic: '🫙', label: 'Pumping', stop: 'Today', act: 'data-tab="home"', c: 'pump' });
  const tm = stripOn('tummy') && tummyRunning(list); if (tm) runs.push({ at: tm.start, ic: '🧸', label: 'Tummy time', stop: 'Today', act: 'data-tab="home"', c: 'tummy' });
  if (!runs.length) return '';
  runs.sort((a, b) => b.at - a.at); const t = runs[0];
  return `<button class="run-strip ${t.c}" ${t.act} aria-label="${esc(t.label)}, open">
    <span class="rs-ic" aria-hidden="true">${t.ic}</span><span class="rs-m">${esc(t.label)} · <b data-timer="${t.at}" data-tmin="1">${dur(now - t.at)}</b>${runs.length > 1 ? ` <small>+${runs.length - 1}</small>` : ''}</span><span class="rs-go">${esc(t.stop)} ›</span></button>`;
}

// Today = the handoff summary (one compact card: last feed, diaper, sleep, today's totals), Baby care, the
// daily checks (feature cards) and Coming up, in the order this phone picked (Arrange Today, layout.js),
// then the big buttons. Every piece comes from the switched-on features.
function renderHome(app) {
  const ctx = ctxNow();
  // Each feature's total ("<b>7</b><span>feeds</span>") becomes one small chip.
  const totals = totalsShown(totalsCtx(ctx)).replace(/<b>([\s\S]*?)<\/b><span>([\s\S]*?)<\/span>/g, '<div class="chip-t"><b>$1</b>$2</div>');
  const today = `<div class="tile today"><div class="label">${totalsLabel()}</div><div class="today-grid">${totals}</div></div>`;
  const care = careItems(ctx).map(c => c.html).join(''), soon = soonHtml(ctx); // Baby care: only the ticked tiles (Arrange Today ▾)
  app.innerHTML = `<div class="screen tab-screen">
    <div class="topbar">${headHtml(esc(S.baby?.name || 'Baby'), `${syncBadge()}${S.baby?.birth ? `<span>· ${esc(babyAge(S.baby.birth))}</span>` : ''}`)}</div>
    ${todayBlocks(ctx, {
      due: otherLines(ctx.now) + dueBlock(ctx.now),
      anniv: ill => anniversaryBlock({ ill, now: ctx.now }),
      handoff: (rows => `<div class="section-label">Happened today <span class="sl-hint">tap for the last 24 h ›</span></div>
        <div class="now handoff" role="button" tabindex="0" aria-label="Open the last 24 hours">${summaryLine(ctx)}${rows}${today}${whoKey(rows)}</div>`)(handoffRows(ctx)),
      care: care ? `<div class="section-label">Baby care <span class="sl-hint">tap to log</span></div><div class="weekly">${care}</div>` : '',
      soon: soon ? `<div class="section-label">Coming up</div><div class="reminds">${soon}</div>` : '' })}
  </div>
  ${dock(ctx, true)}`;
  annivParty();
}

// Health = records for the doctor: the Health handoff (last 24 h and what's due), Coming up, then each health
// feature's block, in this phone's order and view (Tiles or List; 👁 → Arrange Health, layout.js).
function renderHealth(app) {
  const ctx = ctxNow(), soon = soonHtml(ctx);
  app.innerHTML = `<div class="screen tab-screen">
    <div class="topbar">${isTab('health') ? '' : '<button class="iconbtn" data-nav="home" aria-label="Back">←</button>'}${headHtml('Health', multi() ? esc([nameOf(S.baby), babyAge(S.baby?.birth)].filter(Boolean).join(' · ')) : 'Records for the pediatrician')}</div>
    ${healthBlocks(ctx, { soon: soon ? `<div class="section-label">Coming up</div><div class="reminds">${soon}</div>` : '' })}
  </div>
  ${dock(ctx)}`;
}

// Reports = the "Last 7 days" card (Stats & Trends), then rows to the reports: Activity detail (every record,
// with filters) and each feature's report (Pediatrician report, Milestone report).
function renderReports(app) {
  const ctx = ctxNow();
  app.innerHTML = `<div class="screen reports-screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Reports</h1><div class="sub">Use the data to adjust routines</div></div></div>
    ${collect('report', ctx)}
    <div class="list">${collect('reportrow', ctx)}</div>
  </div>`;
}

// More = the pages that aren't used every day: Activity, Reports, features' own pages (Contacts…), in this
// phone's order and view (⋮ → Arrange More, layout.js); the coming-later rows, then ⚙️ Settings, stay last.
function renderMore(app) {
  const later = (ic, t, d) => `<div class="li later"><span class="ic">${ic}</span><span class="m"><b>${t}</b><small>${d}</small></span><span class="soon-tag">Later</span></div>`;
  app.innerHTML = `<div class="screen tab-screen">
    <div class="topbar"><div class="grow"><h1>More</h1><div class="sub">Extra features, records and reports</div></div></div>
    ${offTabRows()}${moreBlocks(ctxNow(), later('📔', 'Baby journal', 'Notes and photos of the days'))}
    <div class="list more-set">${navRow('settings', '⚙️', 'Settings', 'Features on or off, each feature, look, family')}</div>
  </div>
  ${dock(ctxNow())}`;
}

// Tabs switched off in the tab bar (Health, Milk stock) open from the top of More.
function offTabRows() {
  const rows = [['health', '🩺', 'Health', 'Records for the pediatrician'], ['stock', '🥛', 'Milk stock', 'Milk bags in the fridge and freezer']]
    .filter(([id]) => tabAvail(id) && tabOff(id) && tabShown(id)).map(r => navRow(...r)).join('');
  return rows ? `<div class="list off-tabs">${rows}</div>` : '';
}

// Live clocks without redrawing the whole screen.
setInterval(() => {
  const now = Date.now();
  document.querySelectorAll('[data-timer]').forEach(el => {
    if (el.dataset.tmin) { el.textContent = dur(now - +el.dataset.timer); return; } // the strip counts in minutes
    const txt = el.textContent.replace(/[\d:]+$/, '');
    el.textContent = txt + clockTimer(now - +el.dataset.timer);
  });
}, 1000);
setInterval(() => { if ((S.view === 'home' || S.view === 'health') && !S.sheet && S.fid && S.me) render(); }, 30000);
window.addEventListener('online', render);
window.addEventListener('offline', render);
document.addEventListener('visibilitychange', () => { if (!document.hidden) render(); });

// ---------- Sheets ----------
hooks.drawSheet = function drawSheetNow() {
  const sh = S.sheet, el = $('#sheet');
  el.innerHTML = sh.kind === 'edit' ? editBody() : sheetDef(sh.kind)?.body() ?? '';
  // A feature's own card opened from "Add a past record" (Diaper, Solids, Temperature, Medicine): the ✍️ line under its title.
  if (sh.past && !PAST_OWN.includes(sh.kind)) el.querySelector('.sheet-title')?.insertAdjacentHTML('afterend', pastBanner(' · pick when it happened.'));
};
const PAST_OWN = ['pastfeed', 'pastsleep', 'pastone', 'pastadd', 'pump']; // past cards that draw their own ✍️ line
hooks.onSheetClose = sh => sheetDef(sh.kind)?.close?.(sh);
hooks.mileOn = () => isOn('milestones');
hooks.openEdit = openEdit;

// ---------- Activity ----------
// Every record of the switched-on features, grouped by day, with filters. Tap a record to edit it.
const afDefaults = () => ({ types: [], when: '7d', who: 'any', order: 'new', open: false, day: null }); // day: a bar tapped in Stats & Trends
const AF_WHEN = [['today', 'Today'], ['24h', 'Last 24 h'], ['7d', '7 days'], ['all', 'All']];
const AF_WHO = [['any', 'Anyone'], ...PEOPLE.map(p => [p, p])];
const AF_ORDER = [['new', 'Newest first'], ['old', 'Oldest first']];
const afActive = f => { const d = afDefaults(); return f.types.length > 0 || !!f.day || f.when !== d.when || f.who !== d.who || f.order !== d.order; };
function afFilter(list, f, now = Date.now()) {
  const from = f.day || { today: L.startOfDay(now), '24h': now - L.DAY, '7d': L.startOfDay(now) - 6 * L.DAY, all: -Infinity }[f.when];
  const to = f.day ? L.nextDay(f.day) : Infinity;
  const out = list.filter(e => e.start >= from && e.start < to && (!f.types.length || f.types.includes(ownerOf(e)?.filter?.[0])) && (f.who === 'any' || e.by === f.who));
  return out.sort((a, b) => (f.order === 'old' ? a.start - b.start : b.start - a.start));
}
// A record's note shows as 📝 (tap the row to read it); a red dot when it's on the "Ask the doctor" list.
const noteMark = e => (e.note ? ` <span class="notemark" title="Note" aria-label="Has a note">📝${e.askDoc && !e.askDone ? '<sup class="askdot" aria-label="To ask the doctor">●</sup>' : ''}</span>`
  : e.askDoc && !e.askDone ? ' <span class="notemark" title="To ask the doctor" aria-label="To ask the doctor">🩺</span>' : '');
function recordRows(list) {
  let rows = '', lastDay = null;
  for (const e of list) {
    const d = dayLabel(e.start);
    if (d !== lastDay) { rows += `<div class="day">${d}</div>`; lastDay = d; }
    const { ic, what } = describe(e);
    const picked = S.sel?.has(e.id);
    rows += `<button class="row ${S.sel ? 'selecting' : ''} ${picked ? 'picked' : ''}" data-edit="${e.id}">${S.sel ? `<span class="tick" aria-hidden="true">${picked ? '✓' : ''}</span>` : ''}<span class="ic">${ic}</span><span class="main">
      <div class="what">${esc(what)}${manualTag(e)}${whoTag(e.by)}${noteMark(e)}${S.pending.has(e.id) ? ' <span class="waiting-mark" title="Not synced yet">🔄</span>' : ''}</div>
      </span><span class="time">${clock(e.start)}</span></button>`;
  }
  return rows;
}
// Last 24 hours: opened by tapping the Happened today card on Today (everything) or on Health (health records only).
// On top a slim strip with the 24 h counts, then the records, newest first, in white cards by part of the day
// (L.l24Groups). One slim line per record: icon, what (first part bold, details grey), ✍️ 📝 who, time on the right.
// A thin strip on the left in the record's Today colour. Tapping a record opens it to check or fix.
const HEALTH_TYPES = ['supplement', 'illness', 'growth', 'visit', 'vaccine'];
const healthAf = () => ({ ...afDefaults(), types: HEALTH_TYPES.filter(k => active().some(x => x.filter?.[0] === k)), health: true });
const L24_RUNS = ['feed', 'sleep', 'tummy', 'pump'];
const l24Running = e => e.end == null && L24_RUNS.includes(e.type);
const L24_COLOR = { feed: 'feed', diaper: 'diaper', sleep: 'sleep', pump: 'pump', colostrum: 'colo' };
// The parts of the day follow the night hours from Settings → Baby (L.NIGHT, 8 PM – 7 AM by default), like Daily rhythm
// and Night shifts (persona round 2: this list said 10 PM – 6 AM while they said 8 PM – 7 AM).
const hh24 = h => `${String(h % 24).padStart(2, '0')}:00`;
const l24Span = (a, b) => [`${L.hourText(a)} – ${L.hourText(b)}`, `${hh24(a)} – ${hh24(b)}`];
const L24_PARTS = () => {
  const n = L.NIGHT, m0 = n.to < 12 ? n.to : 6, e1 = n.from > 18 ? n.from : 22;
  return { morning: l24Span(m0, 12), afternoon: l24Span(12, 18), evening: l24Span(18, e1), night: l24Span(n.from, n.to) };
};
const l24Name = k => ({ now: 'Now', today: 'Today', yesterday: 'Yesterday', lastnight: 'Last night', tonight: 'Tonight', nightbefore: 'Night before' }[k]
  || k.replace(/^this /, 'This ').replace(/^yesterday /, 'Yesterday '));
function l24Rows(list, now) {
  return L.l24Groups(list, now, l24Running).map(g => {
    const rows = g.items.map(e => {
      const { ic, what } = describe(e), [a, ...b] = String(what).split(' · ');
      return `<button class="l24-r ${g.key === 'now' ? 'run' : ''}" data-edit="${e.id}" style="--c:var(--${L24_COLOR[e.type] || 'accent'})"><span class="i">${ic}</span>
        <span class="x"><b>${esc(a)}</b>${b.length ? `<span class="d"> · ${esc(b.join(' · '))}</span>` : ''}</span>
        <span class="k">${e.manual ? '<span class="l24-mi" title="Manual input" aria-label="Manual input">✍️</span>' : ''}${noteMark(e)}${S.pending.has(e.id) ? '<span class="waiting-mark" title="Not synced yet">🔄</span>' : ''}${whoTag(e.by)}</span>
        <span class="t">${hm(e.start)}</span></button>`;
    }).join('');
    const span = g.part ? `${L24_PARTS()[g.part][h24() ? 1 : 0]} · ` : '';
    return `<div class="l24-h">${l24Name(g.key)}<small>${span}${g.items.length}</small></div><div class="l24-g">${rows}</div>`;
  }).join('');
}
function renderLast24(app) {
  const now = Date.now(), from = now - L.DAY, everything = shownRecords(all());
  const f = S.af ||= afDefaults(), on = (f.types.length > 0 && !f.health) || f.who !== 'any';
  const all24 = everything.filter(e => (e.start >= from && e.start <= now) || (e.start <= now && l24Running(e))) // plus anything still running
    .sort((a, b) => b.start - a.start);
  // Same Type and Logged by filters as Activity; the counts on top stay for the whole 24 h.
  const list = all24.filter(e => (!f.types.length || f.types.includes(ownerOf(e)?.filter?.[0]) || (f.health && pooFlag(e))) && (f.who === 'any' || e.by === f.who)); // 🩺 Health only keeps a pale, red or black poo
  const types = [...new Map(active().filter(x => x.filter).sort((a, b) => (a.filter[2] ?? 99) - (b.filter[2] ?? 99)).map(x => [x.filter[0], x.filter[1]]))];
  const panel = f.open ? `<div class="filters">
      <div class="flabel">Type <small>· pick one or more</small></div>
      <div class="timeline-chips"><button class="chip ${f.types.length ? '' : 'on'}" data-fall="">All</button>${types.map(([k, l]) => `<button class="chip ${f.types.includes(k) ? 'on' : ''}" data-ftype="${k}">${l}</button>`).join('')}</div>
      <div class="flabel">Logged by</div><div class="timeline-chips">${AF_WHO.map(([v, l]) => `<button class="chip ${f.who === v ? 'on' : ''}" data-fwho="${v}">${l}</button>`).join('')}</div>
    </div>` : '';
  const t = L.dayTotals(everything, from, now + 1, now);
  const num = (n, label, sub = '') => `<div><b>${n}</b><span>${label}${sub ? `<br>${sub}` : ''}</span></div>`;
  const nums = [num(t.feeds, `feed${t.feeds === 1 ? '' : 's'}`, t.breastMin ? `${t.breastMin} min breast` : ''), num(volNum(t.bottleMl), `${volUnit()} bottle`),
    ...(t.pumpMl ? [num(volNum(t.pumpMl), `${volUnit()} pumped`)] : []), num(`${t.wet}/${t.dirty}`, 'wet / dirty'), num(dur(t.sleepMs), 'sleep')];
  const sleeps = everything.filter(e => e.type === 'sleep' && (e.end ?? now) > from);
  const longest = Math.max(0, ...sleeps.map(e => Math.min(e.end ?? now, now) - Math.max(e.start, from)));
  const lastFeed = L.lastFeedSession(everything);
  const extras = [longest && `Longest sleep <b>${dur(longest)}</b>`, lastFeed && `Last feed <b>${ago(lastFeed.end ?? lastFeed.start)}</b>`].filter(Boolean);
  const what = f.health ? 'health record' : 'record';
  app.innerHTML = `<div class="screen last24-screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Last 24h</h1>
      <div class="sub">${on ? `${list.length} of ${all24.length}` : list.length} ${what}${list.length === 1 ? '' : 's'} · since ${clock(from)} yesterday ${syncBadge()}</div></div>
      ${on ? '<button class="fclear" data-act="fclear">Clear</button>' : ''}
      <button class="filterbtn ${f.open ? 'open' : ''}" data-act="filters" aria-expanded="${f.open}">Filter${on ? '<span class="fdot"></span>' : ''}</button></div>
    ${panel}
    ${f.health ? '<div class="l24-only"><button class="chip on" data-act="l24all" aria-label="Health only. Tap to see everything">🩺 Health only ✕</button></div>'
    : `<div class="l24-tot" style="--n:${nums.length}">${nums.join('')}</div>${extras.length ? `<p class="l24-extra">${extras.join(' · ')}</p>` : ''}`}
    <div class="last24-list">${list.length ? l24Rows(list, now) : `<div class="empty">${f.health ? 'Nothing in health in the last 24 hours.' : all24.length ? 'Nothing matches these filters.' : 'Nothing logged in the last 24 hours.'}</div>`}</div>
  </div>${pastFab('pastadd')}`;
}
// On the Reports tab (tab = true) it has no ← and the tab bar underneath.
function renderActivity(app, tab = false) {
  const f = S.af ||= afDefaults();
  const everything = shownRecords(all()), list = afFilter(everything, f), on = afActive(f);
  const chips = (opts, attr, isOnChip) => `<div class="timeline-chips">${opts.map(([v, l]) => `<button class="chip ${isOnChip(v) ? 'on' : ''}" data-${attr}="${v}">${l}</button>`).join('')}</div>`;
  const types = [...new Map(active().filter(x => x.filter).sort((a, b) => (a.filter[2] ?? 99) - (b.filter[2] ?? 99)).map(x => [x.filter[0], x.filter[1]]))];
  const panel = f.open ? `<div class="filters">
      <div class="flabel">Type <small>· pick one or more</small></div>
      <div class="timeline-chips"><button class="chip ${f.types.length ? '' : 'on'}" data-fall="">All</button>${types.map(([k, l]) => `<button class="chip ${f.types.includes(k) ? 'on' : ''}" data-ftype="${k}">${l}</button>`).join('')}</div>
      <div class="flabel">When</div>${chips(AF_WHEN, 'fwhen', v => f.when === v)}
      <div class="flabel">Logged by</div>${chips(AF_WHO, 'fwho', v => f.who === v)}
      <div class="flabel">Order</div>${chips(AF_ORDER, 'forder', v => f.order === v)}
    </div>` : '';
  let body = recordRows(list);
  if (!list.length) body = `<div class="empty">${everything.length ? 'Nothing matches these filters.' : 'Nothing logged yet.'}</div>`;
  app.innerHTML = `<div class="screen activity-screen ${tab ? 'tab-screen' : ''}" ${tab ? '' : 'style="padding-bottom:40px"'}>
    ${S.sel ? `<div class="topbar selbar"><button class="iconbtn" data-act="selcancel" aria-label="Cancel selection">✕</button><div class="grow"><h1>${S.sel.size} selected</h1><div class="sub">Tap records to add or remove</div></div>
      <button class="dellink ${S.sel.confirm ? 'sure' : ''}" data-act="seldel" ${S.sel.size ? '' : 'disabled'}>${S.sel.confirm ? `Tap again to delete ${S.sel.size}` : 'Delete'}</button></div>` : `
    <div class="topbar">${tab ? '' : '<button class="iconbtn" data-nav="home" aria-label="Back">←</button>'}<div class="grow"><h1>${tab ? 'Reports' : 'Activity'}</h1>
      <div class="sub">${list.length} record${list.length === 1 ? '' : 's'} ${syncBadge()}</div></div>
      ${on ? '<button class="fclear" data-act="fclear">Clear</button>' : ''}
      <button class="filterbtn ${f.open ? 'open' : ''}" data-act="filters" aria-expanded="${f.open}">Filter${on ? '<span class="fdot"></span>' : ''}</button></div>`}
    ${S.sel ? '' : panel}
    ${f.day ? `<div class="dayfilter"><span>Only <b>${esc(shortDate(f.day))}</b></span><button class="chip" data-sday-clear="">Show all days ✕</button></div>` : ''}
    ${body}
    ${f.when === 'all' ? '<button class="more" data-act="older">Show earlier days</button>' : ''}
  </div>${tab ? dock(ctxNow()) : ''}`;
}

// ---------- Edit card ----------
// One edit card for every record. The record's feature says what it adds (see "edit" in features.js);
// a feature that says nothing gets start, end (if the record has one), note and delete.
function openEdit(id, focusNote = false) {
  const e = all().find(x => x.id === id);
  if (!e) return;
  openSheet('edit', { id, draft: { ...e }, focusNote, confirmDelete: false, ...mileState(e) });
  if (focusNote) setTimeout(() => $('#note')?.focus(), 50);
}
const editConfig = d => {
  const f = ownerOf(d);
  return { title: `Edit ${f ? f.name.toLowerCase() : 'record'}`, kinds: [], hasEnd: d.end != null && d.end !== d.start, ...(f?.edit?.(d) || {}) };
};

// Edit card → "How long?" (design batch 2, Dec 23): round lengths for a feed, pump or tummy time, so fixing one is
// not a sum. Ended moves with the pick; "Other…" opens a 1 minute stepper. A length that would end later than now is off.
const LENS = [5, 10, 15, 20, 30];
const lenOn = d => d.end != null && d.end > d.start && ['feed', 'pump', 'pumpsession', 'tummy'].includes(d.type) && !(L.isBottle(d) && d.preparedMl == null);
function lenChips(d) {
  if (!lenOn(d)) return '';
  const m = Math.round((d.end - d.start) / L.MIN), other = S.sheet.lenOther || !LENS.includes(m), late = n => d.start + n * L.MIN > Date.now() + L.MIN;
  return `<div class="len-pick"><div class="section-label">How long?</div><div class="timeline-chips wrap">${LENS.map(n => `<button class="chip ${!S.sheet.lenOther && m === n ? 'on' : ''}" data-len="${n}" ${late(n) ? 'disabled' : ''}>${n} min</button>`).join('')}
    <button class="chip ${other ? 'on' : ''}" data-len="other">Other…</button></div>
    ${other ? `<div class="len-step"><button class="btn" data-lenstep="-1" aria-label="1 minute less">−</button><b>${m} min</b><button class="btn" data-lenstep="1" aria-label="1 minute more" ${late(m + 1) ? 'disabled' : ''}>+</button><small>1 min steps</small></div>` : ''}
    <p class="fine">Ended moves with it.</p></div>`;
}
// "Edited by S · 7:42 PM (was 8 min)": set when the other parent changes a record. Information, not blame.
function editedLine(e) {
  if (!e.editedBy) return '';
  return `<small class="edited-by">Edited by ${whoTag(e.editedBy)} · ${esc(dayLabel(e.editedAt) === 'Today' ? clock(e.editedAt) : `${dayLabel(e.editedAt)}, ${clock(e.editedAt)}`)}${e.editedWas ? ` (was ${dur(e.editedWas)})` : ''}</small>`;
}

function editBody() {
  const d = S.sheet.draft, c = editConfig(d);
  const orig = all().find(x => x.id === d.id) || d, { ic, what } = describe(orig);
  const long = orig.end != null && orig.end !== orig.start ? ` · ${clock(orig.start)}–${clock(orig.end)} (${dur(orig.end - orig.start)})` : ` · ${clock(orig.start)}`;
  return `<div class="sheet-title"><h2>${c.title}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <div class="rec-sum"><span class="ic">${ic}</span><div><b>${esc(what)}</b><small>${esc(dayLabel(orig.start))}${long}</small>
      <small>Logged by ${d.by ? whoTag(d.by) : 'unknown'} · ${S.pending.has(d.id) ? '🔄 not synced yet' : '✓ synced'}</small>${editedLine(orig)}</div></div>
    ${c.kinds.length ? `<div class="seg" style="margin-bottom:12px">${c.kinds.map(([k, l]) => `<button class="chip ${d.kind === k ? 'on' : ''}" data-kind="${k}">${l}</button>`).join('')}</div>` : ''}
    <label class="field"><span>${c.hasEnd ? 'Started' : 'Time'}</span><input type="datetime-local" id="ed-start" value="${toInput(d.start)}"></label>
    ${c.hasEnd ? lenChips(d) : ''}
    ${c.hasEnd ? (d.end == null && Date.now() - d.start >= L.FORGOT && L.isBreast(d)
      // Left running for hours: ask when it really ended (never guessed), or delete it.
      ? `<label class="field"><span>Ended · when did it stop?</span><input type="datetime-local" id="ed-end" value=""></label>
        <p class="fine forgot-note">This timer was left running since ${esc(dayLabel(d.start))}, ${clock(d.start)}. Pick when the feed really ended and tap Save, or Delete it if it didn't happen.</p>`
      : d.end == null
      ? `<div class="field"><span>Ended</span><button class="btn wide" data-act="endnow">Still going · tap to stop now</button></div>`
      : `<label class="field"><span>Ended</span><input type="datetime-local" id="ed-end" value="${toInput(d.end)}"></label>`) : ''}
    ${c.extra || ''}
    ${c.hasMl ? `<label class="field"><span>Amount (${volUnit()})</span><input type="number" inputmode="decimal" step="any" id="ed-ml" value="${d.ml != null ? volNum(d.ml) : ''}"></label>` : ''}
    ${c.after || ''}
    ${noteFold(`<label class="field"><span>Note</span><textarea id="note">${esc(d.note)}</textarea></label>
    ${askDocBox(d.askDoc, { mile: !['pump', 'pumpsession'].includes(d.type) })}`, !!(d.note || d.askDoc || S.sheet.mile))}
    <div class="btn-row"><button class="dellink ${S.sheet.confirmDelete ? 'sure' : ''}" data-act="delete">${S.sheet.confirmDelete ? 'Tap again to delete' : 'Delete'}</button>
      <button class="btn primary" data-act="saveedit">Save</button></div>`;
}

function readEditInputs() {
  const d = S.sheet.draft;
  const s = fromInput($('#ed-start')?.value); if (s) d.start = s;
  if ($('#ed-end')) d.end = fromInput($('#ed-end').value);
  // Typed in this phone's units; an untouched box keeps the stored ml exactly.
  if ($('#ed-ml') && $('#ed-ml').value !== String(d.ml != null ? volNum(d.ml) : '')) d.ml = volIn($('#ed-ml').value) || 0;
  if ($('#ed-leftover') && $('#ed-leftover').value !== String(volNum(d.leftoverMl ?? 0))) Object.assign(d, L.bottleResult(d.preparedMl, volIn($('#ed-leftover').value) || 0));
  if (d.type === 'sleep') {
    if ($('#sl-temp')) d.tempC = readTemp();
    if ($('#sl-light') && $('#sl-light').checked !== !!d.nightLight) d.nightLight = $('#sl-light').checked;
  }
  d.note = ($('#note')?.value ?? d.note).trim();
  if ($('#askdoc')) d.askDoc = $('#askdoc').checked;
}

// What the edit card would change on the record (after the feature's beforeSave).
function editChanges(d, orig) {
  const c = editConfig(d), x = { ...d };
  c.beforeSave?.(x);
  const changed = {};
  if (!!x.askDoc !== !!orig.askDoc) changed.askDoc = !!x.askDoc;
  for (const k of ['kind', 'start', 'end', 'ml', 'color', 'note', 'leftoverMl', 'window', ...(c.keys || [])]) if ((x[k] ?? null) !== (orig[k] ?? null)) changed[k] = x[k] ?? null;
  return { x, c, changed };
}
// Leaving an edit card (the top left arrow or the phone's back) with changes not saved asks first, instead of dropping them quietly.
function editDirty() {
  if (S.sheet?.kind !== 'edit') return false;
  readEditInputs();
  const d = S.sheet.draft;
  // Compare with the record as the card opened (older records, like a vaccine dose from months ago, aren't in all()).
  const orig = S.sheet.orig || all().find(x => x.id === d.id) || {}, min = t => (t == null ? t : Math.floor(t / L.MIN));
  // The time boxes only hold minutes: a time in the same minute is not a change.
  return Object.keys(editChanges(d, orig).changed).some(k => !(['start', 'end'].includes(k) && min(d[k]) === min(orig[k])));
}
const askLeave = () => confirmBox('Leave without saving your changes?', 'Leave', () => closeSheet(), { no: 'Keep editing', sub: 'Tap Save to keep them.' });

function saveEdit() {
  readEditInputs();
  const d0 = S.sheet.draft;
  const orig = all().find(x => x.id === d0.id) || {};
  if (d0.end != null && d0.end < d0.start) return toast('End is before start', []);
  // A record can't end (or start) later than now. Planned things (a visit) keep their own cards.
  const soon = Date.now() + L.MIN;
  if ((d0.start > soon && d0.start !== orig.start) || (d0.end != null && d0.end > soon && d0.end !== orig.end)) return toast('That time is later than now', []);
  if (orig.end == null && d0.end == null && $('#ed-end')) return toast('Pick when it ended, or delete it', []);
  const { x: d, c, changed } = editChanges(d0, orig);
  if (orig.end == null && d.end != null && L.isBreast(d)) changed.open = false; // a forgotten timer, now ended
  Object.assign(d0, d);
  // The other parent changed it: say so on the record, with the old length when the length changed.
  if (Object.keys(changed).length && orig.by && orig.by !== S.me) {
    Object.assign(changed, { editedBy: S.me, editedAt: Date.now() });
    const was = orig.end != null && orig.end > orig.start ? orig.end - orig.start : 0, now = d.end != null ? d.end - d.start : 0;
    changed.editedWas = was && Math.round(was / L.MIN) !== Math.round(now / L.MIN) ? was : (orig.editedWas ?? null);
  }
  if (Object.keys(changed).length) db.saveEntry(d.id, changed);
  const mile = readMile(); // ⭐ Milestone tick: add, rename or remove the linked milestone
  if (mile.on || orig.mileId) hooks.linkMile({ ...orig, ...d, mileId: orig.mileId }, mile, d.note);
  c.afterSave?.(d, changed);
  closeSheet();
  if (Object.keys(changed).length) toast('Saved', []);
}

// ---------- Settings ----------
function inviteLink() { return `${location.origin}${location.pathname}#join=${S.fid}`; }

// Personalize → Tab bar: a preview of the bar, then one row per tab (drag ≡ for the order, layout.js saves it;
// a switch each, Today and More locked on).
function tabBarPanel() {
  const all = tabsAll(), on = tabsNow().filter(([id]) => tabShown(id));
  const note = id => (TAB_LOCKED.includes(id) ? 'Always on' : tabOff(id) ? (id === 'milestones' ? 'Inside Health' : 'A row on More') : 'In the tab bar');
  const row = ([id, ic, n]) => { const locked = TAB_LOCKED.includes(id), shown = !tabOff(id);
    return `<div class="ar-row ${shown ? '' : 'off'}" data-drag="tab" data-id="${id}"><span class="drag-h" aria-label="Drag to move">≡</span><span class="ar-e">${ic}</span>
      <span class="ar-m"><b>${esc(n)}</b><small>${note(id)}</small></span>
      <button class="switch ${shown ? 'on' : ''} ${locked ? 'lock' : ''}" role="switch" aria-checked="${shown}" aria-label="${esc(n)} in the tab bar" ${locked ? 'disabled' : `data-tabon="${id}"`}><span></span></button></div>`; };
  return `<p class="fine ar-note">Drag ≡ to change the order, left to right. The other phone keeps its own.</p>
    <div class="section-label">Tab bar</div>
    <div class="tb-prev">${on.map(([, ic, n]) => `<span><i>${ic}</i>${esc(n)}</span>`).join('')}</div>
    <div class="ar-list" data-list="tabs">${all.map(row).join('')}</div>
    <p class="fine ar-note">Today and More always stay (More holds ⚙️ Settings). A tab switched off keeps everything: Milestones sits inside Health, Health and Milk stock become a row on More.</p>`;
}

// Settings → Features: one switch per feature, grouped. Shared by both phones.

// Settings = an overview list; each row opens its own page (view "set-<id>"). Opens from the ⚙️ gear
// at the top right of every tab and page.
const SET_PAGES = [
  ['baby', '👶', 'Baby', () => `${esc(S.baby?.name || 'Name')} · birth or due date · night hours`],
  ['family', '👨‍👩‍👧', 'Family & sharing', () => `This phone: ${S.me} · add the other phone`],
  ['features', '🧩', 'Features', () => `${FEATURES.filter(f => f.toggle !== false && isOn(f.id)).length} of ${FEATURES.filter(f => f.toggle !== false).length} on · what shows in the app`],
  // ✨ Personalize (Dec 16) = the old Layout, Appearance and General on one page, all just for this phone.
  ['personalize', '✨', 'Personalize', () => 'Tabs, look, units and clock · this phone'],
  ['reminders', '🔔', 'Reminders', () => remindersLine()],
  ['account', '💳', 'Account & Subscription', () => `${S.me} · Free plan`],
  ['data', '🔒', 'Data & privacy', () => 'Backup, Notion copy, sync'],
  ['help', 'ⓘ', 'Help & resources', () => 'How each page works, sources, feedback'],
  ['test', '🧪', 'Test baby', () => testLine()],
];
const NEW_GROUPS = [['Essentials', ['breast', 'bottle', 'pumping', 'colostrum', 'sleep', 'diaper']], ['Activities', ['tummy', 'play', 'solid']],
  ['Baby care', ['bath', 'massage', 'nails', 'face', 'earnose', 'cord']],
  ['Health', ['contacts', 'supplement', 'growth', 'visits', 'vaccines', 'illness', 'cabinet', 'allergies']],
  ['Logs', ['milestones']], ['Tools', ['milkstock', 'supplies']], ['Reports', ['stats', 'rhythm', 'nights', 'pedreport']]];
const later = (t, d) => `<div class="li later"><span class="m"><b>${esc(t)}</b><small>${esc(d)}</small></span><span class="soon-tag">Later</span></div>`;
const setTop = (title, sub = '') => `<div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div></div>`;

function renderSettings(app) {
  app.innerHTML = `<div class="screen settings-screen" style="padding-bottom:40px">${setTop('Settings')}
    <div class="list">${SET_PAGES.map(([id, ic, t, d]) => navRow(id === 'reminders' ? id : 'set-' + id, ic, t, d())).join('')}</div>
    <p class="fine center version">Picos Baby App ${APP_VERSION}</p>
  </div>`;
}

function featuresPanel() {
  const row = f => `<div class="feat-row"><button class="feat-name" data-featpage="${f.id}">
      <span class="feat-emoji">${f.emoji}</span><span class="feat-text"><b>${esc(f.name)} <span class="chev">›</span></b><small>${esc(f.about || '')}</small></span></button>
      <button class="switch ${isOn(f.id) ? 'on' : ''}" role="switch" aria-checked="${isOn(f.id)}" aria-label="${esc(f.name)} on or off" data-feat="${f.id}"><span></span></button></div>`;
  const byId = id => FEATURES.find(f => f.id === id && f.toggle !== false);
  return `<div class="panel features">${babySwitches()}<p style="margin-top:0">Switch features on or off for both phones. Tap a name for that feature's settings. Switching one off only hides it: its records are kept and come back when you switch it on again.</p>
      ${NEW_GROUPS.map(([g, ids]) => `<div class="section-label">${g}</div>${ids.map(byId).filter(Boolean).map(row).join('')}${g === 'Logs' ? later('📔 Baby journal', 'Coming later') : ''}`).join('')}</div>`;
}

function renderSetPage(app, id) {
  if (['layout', 'appearance', 'general'].includes(id)) id = 'personalize'; // the three old pages live on Personalize now
  const [, ic, title] = id === 'addbaby' ? [, '👶', 'Add a baby'] : SET_PAGES.find(x => x[0] === id) || [];
  const seg = (attr, opts, cur) => `<div class="seg">${opts.map(([v, l]) => `<button class="chip ${cur === v ? 'on' : ''}" data-${attr}="${v}">${l}</button>`).join('')}</div>`;
  const body = {
    baby: () => `${babyPage()}<div class="panel opt-sec baby-sex"><div class="opt-h"><h3>📈 Growth percentiles</h3><span class="opt-sc">Both phones</span></div>${optionRows('growth', ['sex'])}</div><div class="panel opt-sec night-hours"><div class="opt-h"><h3>🌙 Night hours</h3><span class="opt-sc">Both phones</span></div>${optionRows('sleep', ['nightFrom', 'nightTo'])}</div><div class="list">${later('📷 Photo', 'Coming later')}</div>`,
    addbaby: () => addPage(),
    family: () => `<div class="panel"><h3>This phone belongs to</h3>${seg('me', PEOPLE.map(p => [p, p]), S.me)}</div>
      <div class="panel"><h3>Add the other phone</h3>
      <p>Send this link to the other phone and open it in Chrome. Anyone with the link can see and add entries, so only share it between the two of you.</p>
      <div class="mono" id="invite">${esc(inviteLink())}</div>
      <div class="btn-row"><button class="btn" data-act="share">Share link</button><button class="btn" data-act="copy">Copy</button></div></div>
      <div class="list">${later('🧑‍🍼 Caregivers · read-only helper link', 'For grandparents or a nanny · coming later')}</div>`,
    features: () => featuresPanel(),
    personalize: () => `${tabBarPanel()}
      <div class="section-label">Arrange each tab</div><div class="list">${navRow('arrange', '✏️', 'Arrange Today', 'Big buttons, and the order of Happened today, Baby care, Daily checks and Coming up')}${navRow('arrange-health', '🩺', 'Arrange Health', 'Health handoff, Coming up and the health records · Tiles or List')}${navRow('arrange-more', '☰', 'Arrange More', 'Activity, Reports and the feature pages · Tiles or List')}</div>
      <div class="section-label">Appearance</div><div class="panel"><h3>Theme</h3>${seg('look', LOOKS, lookPick()).replace('class="seg"', 'class="seg look-seg"')}
      <p style="margin:8px 0 0">${{ auto: `Light by day. At night (${L.nightText()}, set in Settings → Baby) the screen turns dim and warm by itself.`, phone: 'Follows the phone\'s own light or dark setting.', light: 'Always light, day and night.', night: 'Always the dim, warm night look.' }[lookPick()]}</p>
</div>${textSizePanel()}
      <div class="section-label">General</div><div class="panel"><h3>Units</h3>${seg('units', [['metric', 'Metric'], ['imperial', 'Imperial']], units())}
      <p style="margin:8px 0 0">${imperial() ? 'oz for milk, lb and oz for weight, inches for length, °F for temperature.' : 'ml for milk, kg for weight, cm for length, °C for temperature.'}</p></div>
      <div class="panel"><h3>Clock</h3>${seg('clock', [['12', '12 hour'], ['24', '24 hour']], clockPick())}
      <p style="margin:8px 0 0">${h24() ? '14:30. The time picker has no AM/PM wheel.' : '2:30 PM. The time picker has an AM/PM wheel.'}</p>
</div>
      <div class="list">${later('Language', 'Coming later')}</div>`,
    account: () => `<div class="panel acct"><div class="acct-top"><span class="acct-av">${S.me === 'Sergio' ? 'S' : 'AR'}</span><span><b>${esc(S.me)}</b><small>Family of 2 phones</small></span></div>
      <div class="plan"><span>Plan</span><b>Free</b></div></div>
      <div class="list">${later('✨ Picos Plus', 'Extra caregivers, reminders, export · coming later')}${later('Restore purchase', 'Coming later')}</div>`,
    data: () => `<div class="panel dl-all"><h3>⬇️ Download everything</h3><p>Every record since birth, one spreadsheet (CSV) per kind, in a zip. Opens in Excel or Google Sheets. Needs signal. Deleted and 🧪 Test baby records are left out.</p>
      <button class="btn primary wide" data-act="dlall" ${S.dlBusy ? 'disabled' : ''}>${S.dlBusy ? 'Preparing…' : 'Download everything'}</button></div>
      <div class="panel"><h3>Last week</h3><p>Download what was logged in the last ${WINDOW_DAYS} days plus anything you loaded, as one spreadsheet file.</p>
      <button class="btn wide" data-act="csv">Download CSV</button></div>
      <div class="panel"><h3>Notion copy</h3><p>Every hour, records are copied to your Notion page.</p>
        <p>Family ID (for the Notion copy): <span class="mono" style="display:block;margin-top:6px">${esc(S.fid)}</span></p></div>
      <div class="panel"><h3>Sync</h3><p>${syncBadge()}</p><p>Entries are saved on this phone first and sent as soon as there's signal.</p></div>
      <div class="list">${later('Delete my data', 'Coming later')}</div>`,
    help: () => `${helpList()}<div class="section-label">Coming later</div><div class="list">${later('Sources', 'AAP, WHO, CDC behind the app\'s advice')}${later('Send feedback', 'Tell us what to improve')}</div>
      <p class="fine center version">Picos Baby App ${APP_VERSION}</p>`,
    test: () => testPage(),
  }[id];
  app.innerHTML = `<div class="screen set-screen ${id === 'personalize' ? 'pz-screen' : ''}" style="padding-bottom:40px">${setTop(`${ic} ${esc(title)}`, id === 'personalize' ? 'Just for this phone' : '')}${body ? body() : ''}</div>`;
}

// A feature's own page (Settings → tap its name): its switch, what it does, and its settings.
function renderFeaturePage(app) {
  if (pageOf(S.featPage)) return renderPageSettings(app, S.featPage, ctxNow()); // Feed, Baby care, Happened today… (pagesettings.js)
  const f = FEATURES.find(x => x.id === S.featPage);
  if (!f) { S.view = 'settings'; return renderSettings(app); }
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>${f.emoji} ${esc(f.name)} settings</h1>
      <div class="sub">${esc(f.group)}</div></div>${infoBtn(helpForFeaturePage())}</div>
    <div class="panel"><div class="feat-row solo"><span class="feat-text"><b>${isOn(f.id) ? 'On' : 'Off'}</b><small>${esc(f.about || '')}</small></span>
      <button class="switch ${isOn(f.id) ? 'on' : ''}" role="switch" aria-checked="${isOn(f.id)}" aria-label="${esc(f.name)} on or off" data-feat="${f.id}"><span></span></button></div></div>
    ${featureSettings(f) || '<div class="panel"><p class="fine" style="margin:0">Nothing else to set here yet.</p></div>'}
    ${reminderLink(f.id)}
    <button class="btn wide allset" data-nav="settings">⚙️ Settings</button>
  </div>`;
}

// The backup has every record, whichever features are switched on.
function exportCsv() {
  const rows = [[...(multi() ? ['baby'] : []), 'type', 'kind', 'start', 'end', 'minutes', 'ml', 'color', 'note', 'logged_by',
    'day_night', 'cover', 'location', 'sound', 'night_light', 'room_temp_c', 'pump_code', 'bottle_source', 'milk_used',
    'bottle_target_ml', 'bottle_prepared_ml', 'bottle_leftover_ml', 'time_of_day', 'weight_g', 'length_cm', 'head_cm', 'measured_at', 'diaper_used', 'diaper_extras', 'formula_used']];
  for (const e of all()) {
    rows.push([...(multi() ? [db.HOUSE_TYPES.includes(e.type) ? '' : nameOf(S.baby)] : []), e.type, e.kind || '', new Date(e.start).toISOString(), e.end ? new Date(e.end).toISOString() : '',
      e.end ? Math.round((e.end - e.start) / L.MIN) : '', e.ml ?? '', e.color || '', e.note || '', e.by || '',
      e.period || '', optLabel('cover', e.cover), optLabel('location', e.location), optLabel('sound', e.sound),
      e.type === 'sleep' && e.nightLight != null ? (e.nightLight ? 'yes' : 'no') : '', e.tempC ?? '',
      e.code || '', isOther(e) ? 'formula' : e.source || '', (e.uses || []).map(u => `${u.code} ${u.ml} ml`).join('; '),
      e.targetMl ?? '', e.preparedMl ?? '', e.leftoverMl ?? '', e.window || '', e.weightG ?? '', e.lengthCm ?? '', e.headCm ?? '', e.place && e.type === 'growth' ? e.place : '',
      e.dbrand ? `${e.dbrand}${e.dline ? ` ${e.dline}` : ''} · Size ${e.dsize}` : '', e.type === 'diaper' ? (e.flags || []).join(' ') : '', e.fname || '']);
  }
  const csv = rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  a.download = `picos-baby-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}

// ---------- Setup ----------
function renderSetup(app) {
  const joining = S.joinFid;
  app.innerHTML = `<div class="setup">
    <h1>${joining ? 'Join the baby log' : 'Welcome 👶'}</h1>
    <p>${joining ? 'This phone will share the same log as the other one.' : 'Two quick things and you\'re ready. The other phone joins with a link from Settings.'}</p>
    ${joining ? '' : `<label class="field"><span>Baby's name</span><input id="su-name" autocomplete="off"></label>
    <label class="field"><span>Birth date (or due date)</span><input id="su-birth" type="date"></label>`}
    <div class="section-label">Who uses this phone?</div>
    <div class="choices">${PEOPLE.map(p => `<button class="big-choice" data-setup="${p}">${p}</button>`).join('')}</div>
  </div>`;
}

function finishSetup(person) {
  if (S.joinFid) {
    S.fid = S.joinFid;
  } else {
    const name = $('#su-name').value.trim(), birth = $('#su-birth').value;
    if (!name) { $('#su-name').focus(); return toast('Add the baby\'s name first', []); }
    S.fid = db.newFamilyId();
    db.connect(S.fid);
    db.saveBaby({ name, birth });
  }
  if (S.fid !== store.get('family')) forgetBaby();
  S.me = person;
  store.set('family', S.fid); store.set('me', person);
  history.replaceState(null, '', location.pathname + location.search);
  start();
  render();
}

// ---------- Swipe gestures ----------
// Swipe the toast left or right to dismiss it. A short movement still counts as a normal tap.
function swipe(el, { start, axis, done, threshold, move }) {
  let s = null;
  const src = el; el = move || el; // touches are read on src, the movement is shown on el
  src.addEventListener('touchstart', ev => {
    if (ev.touches.length !== 1 || !start(ev)) return;
    s = { x: ev.touches[0].clientX, y: ev.touches[0].clientY, t: Date.now(), d: 0, on: false };
  }, { passive: true });
  src.addEventListener('touchmove', ev => {
    if (!s) return;
    const dx = ev.touches[0].clientX - s.x, dy = ev.touches[0].clientY - s.y;
    if (!s.on) {
      if (Math.hypot(dx, dy) < 10) return;
      // Only take over when the finger moves mostly along our direction.
      if (axis === 'x' ? Math.abs(dx) < Math.abs(dy) : dy < 0 || Math.abs(dy) < Math.abs(dx)) { s = null; return; }
      s.on = true; el.style.transition = 'none';
    }
    ev.preventDefault(); // stops the page scrolling, and the drag never counts as a tap
    s.d = axis === 'x' ? dx : Math.max(0, dy);
    el.style.transform = axis === 'x' ? `translateX(${s.d}px)` : `translateY(${s.d}px)`;
    if (axis === 'x') el.style.opacity = String(Math.max(0.2, 1 - Math.abs(s.d) / 250));
  }, { passive: false });
  const end = () => {
    if (!s) return;
    const g = s; s = null;
    if (!g.on) return;
    el.style.transition = '';
    const fast = Math.abs(g.d) / Math.max(1, Date.now() - g.t) > 0.6; // a quick flick counts too
    if (Math.abs(g.d) > threshold || (fast && Math.abs(g.d) > 30)) {
      el.style.transform = axis === 'x' ? `translateX(${Math.sign(g.d) * 120}%)` : 'translateY(100%)';
      if (axis === 'x') el.style.opacity = '0';
      setTimeout(() => { done(); el.style.transform = ''; el.style.opacity = ''; }, 180);
    } else { el.style.transform = ''; el.style.opacity = ''; }
  };
  src.addEventListener('touchend', end);
  src.addEventListener('touchcancel', () => { if (s) { s = null; el.style.transition = ''; el.style.transform = ''; el.style.opacity = ''; } });
}
swipe($('#toast'), {
  axis: 'x', threshold: 80, done: hideToast,
  start: () => { stopToastTimer(); return true; },
});
// If a swipe on the toast is let go without dismissing it, give it a few more seconds.
$('#toast').addEventListener('touchend', () => { if (!$('#toast').hidden) toastAutoHide(toastActions.length ? 5000 : 2500); });
swipe($('#app'), {
  axis: 'y', threshold: 90, done: () => { if (S.view === 'activity') history.back(); },
  start: ev => S.view === 'activity' && !S.sheet && window.scrollY <= 0 && !!ev.target.closest('.activity-screen .topbar'),
});
// ---------- Long press on a record: pick several, delete them together ----------
let pressTimer = null, pressFired = false;
document.addEventListener('pointerdown', ev => {
  const r = ev.target.closest('.activity-screen .row[data-edit]');
  if (!r || S.sel) return;
  pressFired = false;
  pressTimer = setTimeout(() => { pressFired = true; S.sel = new Set([r.dataset.edit]); navigator.vibrate?.(20); render(); }, 500);
});
for (const t of ['pointerup', 'pointercancel', 'pointermove']) document.addEventListener(t, ev => {
  if (t === 'pointermove' && Math.abs(ev.movementY) + Math.abs(ev.movementX) < 4) return;
  clearTimeout(pressTimer);
  if (t !== 'pointermove' && pressFired) setTimeout(() => { pressFired = false; }, 60); // swallow only the click that ends the press
});
document.addEventListener('contextmenu', ev => { if (ev.target.closest('.activity-screen .row')) ev.preventDefault(); });

// ---------- Taps ----------
// Shell taps first (navigation, toast, records, settings), then the features' own buttons:
// data-act="name" goes to the feature with that action, other data-* go to each feature's tap().
document.addEventListener('click', ev => {
  const ho = ev.target.closest('.now.handoff');
  if (ho && !ev.target.closest('[data-edit], [data-act], [data-nav]')) { S.sel = null; S.stack = []; history.pushState({ view: 'last24' }, ''); S.view = 'last24'; S.af = ho.dataset.l24 === 'health' ? healthAf() : afDefaults(); window.scrollTo(0, 0); return render(); }
  const t = ev.target.closest('button, [data-edit], [data-sup], [data-gdot], .lrow[data-nav], .lrow[data-act], .htile[data-nav], .htile[data-act]'); // rows and tiles of the Arrange views (layout.js)
  if (!t) return;
  const ds = t.dataset;
  const list = all();

  if (ds.toast != null) { if (toastFresh()) return; hideToast(); return toastActions[+ds.toast]?.fn(); }
  if (ds.opennote != null) { if (S.sheet) S.sheet.noteOpen = true; const f = t.nextElementSibling; t.remove(); if (f) { f.hidden = false; f.querySelector('textarea, input')?.focus(); } return; }
  if (ds.setup) return finishSetup(ds.setup);
  if (ds.nav === 'activity' || (ds.tab === 'reports' && S.view !== 'reports')) S.af = { ...afDefaults(), types: ds.nav === 'activity' ? activityOpensOn() : [] }; // filters start fresh every time (Activity settings → Opens on)
  if (babyTap(ds)) return;
  if (ds.tab || ds.nav) { S.sel = null; pageLeft(); }
  if (ds.nav && dropOpen()) { closeDrop(true); history.replaceState({ view: ds.nav }, ''); S.stack = isTab(S.view) ? [] : [...(S.stack || []), S.view]; S.view = ds.nav; window.scrollTo(0, 0); return render(); }
  if (ds.tab) return goTab(ds.tab);
  if (ds.ftype) { S.af.health = false; const ty = S.af.types; S.af.types = ty.includes(ds.ftype) ? ty.filter(x => x !== ds.ftype) : [...ty, ds.ftype]; return render(); }
  if (ds.fall != null) { S.af.health = false; S.af.types = []; return render(); }
  if (ds.fwhen) { S.af.when = ds.fwhen; return render(); }
  if (ds.fwho) { S.af.who = ds.fwho; return render(); }
  if (ds.forder) { S.af.order = ds.forder; return render(); }
  if (ds.nav) { if (ds.nav !== 'home') S.stack = isTab(S.view) ? [] : [...(S.stack || []), S.view]; if (ds.nav !== 'home') history.pushState({ view: ds.nav }, ''); else if (S.view !== 'home') return history.back(); S.view = ds.nav; window.scrollTo(0, 0); return render(); }
  if (ds.edit && S.sel) {
    if (pressFired) { pressFired = false; return; }
    S.sel.has(ds.edit) ? S.sel.delete(ds.edit) : S.sel.add(ds.edit); S.sel.confirm = false; return render();
  }
  if (ds.act === 'selcancel') { S.sel = null; return render(); }
  if (ds.act === 'seldel') {
    if (!S.sel.confirm) { S.sel.confirm = true; return render(); }
    const gone = list.filter(e => S.sel.has(e.id));
    for (const e of gone) { db.saveEntry(e.id, { deleted: true }); returnMilk(e); }
    S.sel = null; render();
    return toast(`${gone.length} deleted`, [{ label: 'Undo', fn: () => { for (const e of gone) { db.saveEntry(e.id, { deleted: false }); retakeMilk(e); } } }]);
  }
  if (ds.edit) {
    if (pressFired) { pressFired = false; return; }
    const e = list.find(x => x.id === ds.edit);
    if (e && ownerOf(e)?.openRecord?.(e)) return;
    return openEdit(ds.edit);
  }
  if (ds.tabon) { // Personalize → Tab bar switch
    if (ds.tabon === 'milestones') store.set('mileTab', tabOff('milestones') ? 'tab' : 'health');
    else { const off = readArr('tabOff') || []; store.set('tabOff', JSON.stringify(off.includes(ds.tabon) ? off.filter(x => x !== ds.tabon) : [...off, ds.tabon])); }
    return render();
  }
  if (ds.units) { store.set('units', ds.units); return render(); }
  if (ds.clock) { store.set('clock', ds.clock); return render(); }
  if (textSizeTap(ds)) return render();
  if (ds.look) { store.set('look', ds.look); applyTheme(); return render(); }
  if (ds.me) { S.me = ds.me; store.set('me', ds.me); return render(); }
  if (pageSettingsTap(ds)) return;
  if (optTap(ds)) return;
  if (ownListTap(ds)) return;
  if (ds.cardset) { parkCard(); S.featPage = ds.cardset; S.featFrom = S.view; history.pushState({ view: 'feature' }, ''); S.view = 'feature'; window.scrollTo(0, 0); return render(); }
  if (ds.featset) { S.featPage = ds.featset; S.featFrom = S.view; history.pushState({ view: 'feature' }, ''); S.view = 'feature'; window.scrollTo(0, 0); return render(); }
  if (ds.featpage) { S.featFrom = null; S.featPage = ds.featpage; history.pushState({ view: 'feature' }, ''); S.view = 'feature'; window.scrollTo(0, 0); return render(); }
  if (ds.feat) {
    const on = !isOn(ds.feat), name = FEATURES.find(f => f.id === ds.feat).name; setOn(ds.feat, on);
    // All 4 big-button places taken: say so, and offer Arrange Today to swap one.
    if (on && buttonLeftOut(ds.feat, ctxNow())) toast(`${name} on · its button isn't on Today yet`, [{ label: 'Arrange', fn: () => { S.stack = [...(S.stack || []), S.view]; history.pushState({ view: 'arrange' }, ''); S.view = 'arrange'; window.scrollTo(0, 0); render(); } }]);
    else toast(`${S.babies.length > 1 && !HOUSE_FEATURES.includes(ds.feat) ? `${S.baby?.name || 'Baby'} · ` : ''}${name} ${on ? 'on' : 'off'}`, []);
    return render();
  }
  if (layoutTap(ds, ctxNow())) return;

  // Inside cards
  if (ds.offset === 'pick') { const i = $('#tc-pick'); if (i) openPicker(i); return; }
  if (ds.offset != null) {
    if (S.sheet.showNote) S.sheet.note = readNote();
    sheetDef(S.sheet.kind)?.keep?.();
    const v = ds.offset === 'unpick' ? null : +ds.offset;
    S.sheet.startOffset = v === S.sheet.startOffset ? null : v; // tap a picked chip again = back to now
    return drawSheet();
  }
  if (ds.len && S.sheet?.kind === 'edit') { readEditInputs(); const d = S.sheet.draft;
    if (ds.len === 'other') { S.sheet.lenOther = true; return drawSheet(); }
    S.sheet.lenOther = false; d.end = d.start + +ds.len * L.MIN; return drawSheet(); }
  if (ds.lenstep && S.sheet?.kind === 'edit') { readEditInputs(); const d = S.sheet.draft, m = Math.round((d.end - d.start) / L.MIN);
    d.end = d.start + Math.max(1, m + +ds.lenstep) * L.MIN; return drawSheet(); }
  if (ds.kind) { readEditInputs(); S.sheet.draft.kind = ds.kind; if (S.sheet.draft.type === 'diaper' && ds.kind === 'wet') S.sheet.draft.color = null; // a wet diaper has no poo colour
    if (L.isBreast(S.sheet.draft) && S.sheet.draft.end === S.sheet.draft.start) S.sheet.draft.end = S.sheet.draft.start + 10 * L.MIN; return drawSheet(); }
  for (const f of FEATURES) if (f.tap?.(ds, list, { readEditInputs })) return;

  if (annivActions[ds.act]) return annivActions[ds.act]();
  if (babyActions[ds.act]) return babyActions[ds.act]();
  switch (ds.act) {
    case 'close': return editDirty() ? askLeave() : closeSheet();
    case 'shownote': S.sheet.showNote = true; drawSheet(); return $('#note')?.focus();
    case 'endnow': readEditInputs(); S.sheet.draft.end = Date.now(); return drawSheet();
    case 'saveedit': return saveEdit();
    case 'delete':
      if (!S.sheet.confirmDelete) { readEditInputs(); S.sheet.confirmDelete = Date.now(); return drawSheet(); }
      if (Date.now() - S.sheet.confirmDelete < 400) return; // a double tap is not the second yes
      { const e = S.sheet.draft, id = e.id, mid = mileState(e).mile ? e.mileId : null; // its ⭐ milestone goes too
        db.saveEntry(id, { deleted: true }); if (mid) db.saveEntry(mid, { deleted: true }); returnMilk(e); closeSheet();
        return toast('Deleted', [{ label: 'Undo', fn: () => { db.saveEntry(id, { deleted: false }); if (mid) db.saveEntry(mid, { deleted: false }); retakeMilk(e); } }]); }
    case 'share': return navigator.share ? navigator.share({ title: 'Baby log', url: inviteLink() }).catch(() => {}) : navigator.clipboard?.writeText(inviteLink()).then(() => toast('Link copied', []));
    case 'copy': return navigator.clipboard?.writeText(inviteLink()).then(() => toast('Link copied', []));
    case 'csv': return exportCsv();
    case 'dlall': if (S.dlBusy) return; S.dlBusy = true; render();
      return downloadEverything().then(n => toast(`Downloaded ${n.toLocaleString()} records${testLeftOut() ? ' · Test baby records left out' : ''}`, []), () => toast('Needs signal: try again when you are online', []))
        .finally(() => { S.dlBusy = false; render(); });
    case 'testload': case 'testremove': case 'testage': case 'testsecond': return testActions[ds.act](ds);
    case 'older': return loadOlder();
    case 'filters': S.af.open = !S.af.open; return render();
    case 'fclear': S.af = { ...afDefaults(), open: S.af.open }; return render();
    case 'l24all': S.af = { ...afDefaults(), open: S.af.open }; return render(); // 🩺 Health only ✕: show everything
  }
  if (ds.act) actionFn(ds.act)?.(list, ds);
});

// Typing and changed fields inside feature cards.
document.addEventListener('input', ev => {
  if (ev.target.id === 'mile-name' && S.sheet) { S.sheet.mileName = ev.target.value; return; }
  for (const f of FEATURES) if (f.input?.(ev)) return;
});
document.addEventListener('change', ev => {
  if (optChange(ev)) return;
  if (ev.target.id === 'tc-pick' && S.sheet && ev.target.value) {
    if (S.sheet.showNote) S.sheet.note = readNote();
    sheetDef(S.sheet.kind)?.keep?.();
    S.sheet.startOffset = 'custom'; S.sheet.customTime = pickedTime(ev.target.value);
    return drawSheet();
  }
  if (ev.target.id === 'mile' && S.sheet) { // ⭐ Milestone: the name starts from the note
    S.sheet.mile = ev.target.checked;
    const name = $('#mile-name');
    if (name && ev.target.checked && !name.value.trim()) { name.value = mileTitle($(`#${ev.target.dataset.note}`)?.value || ''); S.sheet.mileName = name.value; }
    return;
  }
  if (ev.target.id === 'askdoc' && S.sheet) { if (S.sheet.kind === 'edit') S.sheet.draft.askDoc = ev.target.checked; else S.sheet.askDoc = ev.target.checked; return; }
  for (const f of FEATURES) f.change?.(ev);
});

async function loadOlder() {
  const to = S.olderFrom, from = to - 7 * L.DAY;
  try {
    const more = await db.loadEntries(from, to);
    S.older.push(...more); S.olderFrom = from;
    toast(more.length ? `Loaded ${more.length} older entries` : 'Nothing earlier than this', []);
    render();
  } catch { toast('Can\'t load older days while offline', []); }
}

// Tabs: Today is the bottom of the back stack. Going from Today to another tab adds one step (so
// Android back returns to Today); moving between the other tabs replaces it.
// A card's ⋮ (corner.js): its settings open on top of the card. The card is only hidden (what's typed stays in
// it, a running timer keeps running), and ← brings it back as it was. A card whose feature was just switched off
// closes instead.
let parked = null;
function parkCard() {
  if (!S.sheet) return;
  parked = S.sheet; S.sheet = null;
  $('#sheet').hidden = true; document.documentElement.classList.remove('sheet-open');
}
function unparkCard() {
  if (!parked) return;
  const sh = parked, f = sh.kind === 'edit' ? ownerOf(sh.draft || {}) : FEATURES.find(x => x.sheets?.[sh.kind]);
  parked = null;
  if (f && f.toggle !== false && !isOn(f.id) && !(f.id === 'breast' && isOn('bottle')) && !(f.id === 'bottle' && isOn('breast'))) { hooks.onSheetClose(sh); S.ignorePop = true; return history.back(); }
  S.sheet = sh;
  if (sheetDef(sh.kind)?.keep) { sheetDef(sh.kind).keep(); drawSheet(); } // settings just changed may change the card
  $('#sheet').hidden = false; document.documentElement.classList.add('sheet-open');
}
function dropParked() { if (parked) { hooks.onSheetClose(parked); parked = null; } }

function goTab(id) {
  S.stack = []; dropParked();
  if (id === S.view) { window.scrollTo(0, 0); return; }
  if (id === 'home') return history.back();
  if (S.view === 'home') history.pushState({ view: id }, ''); else history.replaceState({ view: id }, '');
  S.view = S.tab = id; window.scrollTo(0, 0); render();
}

// Android back button closes the top layer (picker, box, step), then sheets, then pages (back to their tab), then tabs (back to Today).
window.addEventListener('popstate', () => {
  if (S.ignorePop) { S.ignorePop = false; return; }
  if (dropOpen()) return closeDrop(true); // the list of babies
  // Only the top layer closes (nav.js): the picker, an "Are you sure" box or a step inside a card. The card or page
  // under it stays, so its history step is put back.
  const layer = backLayer();
  if (layer) { history.pushState(S.sheet ? { sheet: true } : { view: S.view }, ''); if (layer === 'step') stepBack(); return; }
  if (S.sheet) { if (editDirty()) { history.pushState({ sheet: true }, ''); return askLeave(); } return closeSheet(true); }
  if (S.view === 'feature') { // a feature's settings go back to where they were opened from: its page, a card, or Settings → Features
    const from = S.featFrom; S.featFrom = null;
    S.view = from && !(viewDef(from) && !isOn(viewDef(from).feature.id)) ? from : from ? S.tab : 'set-features';
    window.scrollTo(0, 0); render(); return unparkCard();
  }
  if (!isTab(S.view)) { S.view = S.stack?.pop() || S.tab; window.scrollTo(0, 0); return render(); } // S.stack: the pages this one was opened from (Reports → Daily rhythm → Activity)
  if (S.view !== 'home') { S.view = S.tab = 'home'; render(); }
});

// ---------- Boot ----------
const join = new URLSearchParams(location.hash.slice(1)).get('join');
if (join && join !== S.fid) {
  S.joinFid = join;
  if (S.fid) { S.fid = null; } // switching family on purpose via a new link
}
if (S.fid && S.me) start();
installPickers();
render();

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js');
  // When a new version has just been installed, reload once so it shows straight away
  // (not only on the next open). Skipped while a card is open, so nothing typed is lost.
  const hadOld = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadOld && !S.sheet) location.reload(); });
}
