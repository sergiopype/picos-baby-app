// Reminders (Dec 22): one page with every alert, a switch for each, Quiet hours, and what rings next.
//
// - alertrules.js decides what is due and when, from the records. This file gives it the data and draws the page.
//   The list is worked out fresh from the records each time, so a dose logged on either phone clears its alert on both.
// - The switches are for this phone only and are kept on the phone (store 'alerts').
// - Nothing rings yet: reaching a closed app needs something outside the phone to send the alerts (parked by Sergio,
//   Dec 22). The page says so. That sender will need the list and each phone's switches in the database.
import * as L from '../logic.js';
import { S, esc, store, render, hm, all, navRow } from '../core.js';
import { isOn } from '../features.js';
import { opt, setOpt, optionsOf } from '../opts.js';
import { infoBtn } from '../pagesettings.js';
import { KINDS, buildAlerts, forPhone } from '../alertrules.js';
import { setups, ended, nameOf } from './supplement.js';
import { active as illNow, planOf, planName, planNext, recordsOf, lastTemp } from './illness.js';
import { plan as vaccinePlan } from './vaccines.js';
import { upcoming } from './visits.js';
import { ownItems, careRecords } from './care.js';

// The feature each alert belongs to: switched off = no alert and no row.
const FEAT = { med: 'illness', temp: 'illness', supp: 'supplement', vaccine: 'vaccines', visit: 'visits', care: 'careown', feed: 'breast' };
const shown = k => (k === 'feed' ? isOn('breast') || isOn('bottle') : isOn(FEAT[k]));

// ---------- This phone's switches ----------
const read = () => { try { return JSON.parse(store.get('alerts') || 'null') || {}; } catch { return {}; } };
export function prefs() {
  const p = read();
  return { kinds: Object.fromEntries(KINDS.map(([k, , , , def]) => [k, p.kinds?.[k] ?? def])), quiet: p.quiet ?? true };
}
function setPrefs(change) {
  const p = prefs();
  store.set('alerts', JSON.stringify({ ...p, ...change, kinds: { ...p.kinds, ...(change.kinds || {}) } }));
}

// ---------- The list ----------
function gather(now) {
  const list = all(), d = {};
  const ill = isOn('illness') ? illNow() : null;
  if (ill) {
    const recs = recordsOf(ill.id, S.entries);
    d.meds = planOf(ill).map(p => ({ p, n: planNext(p, recs) })).filter(({ p, n }) => p.remind !== false && n.at && !n.done)
      .map(({ p, n }) => ({ id: `${ill.id}/${p.medId || planName(p)}`, name: planName(p), dose: p.dose, last: n.last.start, at: n.at, demo: ill.demo }));
    const t = ill.tempEveryH ? lastTemp(recs) : null;
    if (t) d.temp = { id: ill.id, last: t.start, at: t.start + ill.tempEveryH * L.HOUR, demo: ill.demo };
  }
  if (isOn('supplement')) d.sups = setups().filter(s => !s.paused && !ended(s)).map(s => ({ id: s.id, name: nameOf(s), dose: s.dose, until: s.until || '', demo: s.demo,
    times: Array.from({ length: Math.min(3, Math.max(1, +s.perDay || 1)) }, (_, i) => s.times?.[i] || ''), doses: list.filter(e => e.type === 'supplement' && e.supId === s.id) }));
  if (isOn('vaccines')) d.vaccines = vaccinePlan(S.entries, now).filter(v => !v.dose && v.date && v.due != null && !v.visit).map(v => ({ id: v.id, name: v.name, day: v.due, demo: v.demo }));
  if (isOn('visits')) d.visits = upcoming(S.entries, now).map(v => ({ id: v.from.id, title: v.title, at: v.at, hasTime: !!v.time, timeText: v.time ? hm(v.at) : '', place: v.location, demo: v.from.demo }));
  d.care = ownItems().filter(x => x.times?.some(Boolean)).map(x => ({ id: x.id, name: x.n, e: x.e, often: x.often, times: x.times, demo: x.demo, done: careRecords(S.entries, `own:${x.id}`).map(e => e.start) }));
  if ((isOn('breast') || isOn('bottle')) && !L.openFeed(list, now) && !L.runningBottle(list)) {
    const last = L.feedStarts(list).at(-1), at = L.feedAgainAt(list, +opt('breast', 'againGap') || 0, now);
    if (at) d.feed = { last, at, asleep: !!L.runningSleep(list), demo: list.find(L.isBreast)?.demo || list.find(L.isBottle)?.demo };
  }
  return d;
}
export const alertsNow = (now = Date.now()) => buildAlerts(gather(now), now);

// ---------- The page ----------
const dayWord = (t, now) => { const n = Math.round((L.startOfDay(t) - L.startOfDay(now)) / L.DAY);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }); };
const icon = k => KINDS.find(x => x[0] === k)[1];
let more = false;

function nextUp(now) {
  // Repeating ones (daily vitamins) show once here: their next time.
  // Already due and not logged yet comes first, in amber.
  const mine = forPhone(alertsNow(now), prefs()), due = mine.filter(a => a.at <= now && a.kind !== 'visit' && a.kind !== 'vaccine');
  const seen = new Set(), list = mine.filter(a => a.at > now).filter(a => {
    if (a.kind !== 'supp' && a.kind !== 'care') return true;
    const id = a.k.replace(/\d{4}-\d{2}-\d{2}/g, ''); if (seen.has(id)) return false; seen.add(id); return true; });
  if (!list.length && !due.length) return '<div class="panel"><p class="fine" style="margin:0">Nothing coming up. Alerts appear here by themselves from supplements with a time, treatments, vaccines and visits with a date.</p></div>';
  const rows = (more ? list : list.slice(0, 5)).map(a => `<button class="li rm-next ${a.ring == null ? 'silent' : ''}" data-nav="${a.view}"><span class="ic">${icon(a.kind)}</span>
      <span class="m"><b>${a.demo ? 'Test · ' : ''}${esc(a.title)}</b><small>${a.detail ? `${esc(a.detail)}<br>` : ''}${a.ring == null ? `${dayWord(a.at, now)}, ${hm(a.at)} · 🔕 silent, in quiet hours`
        : `${dayWord(a.ring, now)}, ${hm(a.ring)}${a.ring !== a.at ? ' · waits for the morning' : ''}`}</small></span><span class="chev">›</span></button>`).join('');
  const dueRows = due.map(a => `<button class="li rm-next rm-due" data-nav="${a.view}"><span class="ic">${icon(a.kind)}</span>
      <span class="m"><b>${a.demo ? 'Test · ' : ''}${esc(a.title)}</b><small>${a.detail ? `${esc(a.detail)}<br>` : ''}Due since ${hm(a.at)}${dayWord(a.at, now) === 'Today' ? '' : ' yesterday'}</small></span><span class="chev">›</span></button>`).join('');
  return `<div class="list">${dueRows}${rows}</div>${list.length > 5 ? `<button class="notebtn" data-act="rmmore">${more ? 'Show less' : `Show all ${list.length}`}</button>` : ''}`;
}
const sw = (on, label, attr) => `<button class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" ${attr}><span></span></button>`;

function page(app) {
  const now = Date.now(), p = prefs(), gaps = optionsOf('breast').find(o => o.id === 'againGap')?.choices || [], gap = opt('breast', 'againGap');
  const row = ([k, ic, name, when]) => `<div class="opt-row"><span class="ic">${ic}</span><span class="opt-l"><b>${name}</b><small>${esc(when)}</small></span>${sw(p.kinds[k], name, `data-rmkind="${k}"`)}</div>
    ${k === 'feed' && p.kinds.feed ? `<div class="opt-row opt-ch opt-sub"><span class="opt-l"><b>Gap between feeds</b> <span class="opt-sc">Both phones</span><small>From the start of the last feed, breast or bottle. Same gap as the hint on the Feed button.</small></span>
      <div class="gap-opts">${(typeof gaps === 'function' ? gaps() : gaps).map(([v, l]) => `<button class="chip ${String(v) === String(gap) ? 'on' : ''}" data-rmgap="${v}">${esc(l)}</button>`).join('')}</div></div>` : ''}`;
  app.innerHTML = `<div class="screen reminders-screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Reminders</h1><div class="sub">Switches are just for this phone</div></div>${infoBtn('reminders')}</div>
    <div class="panel rm-status"><b>🔕 Phones don't ring yet</b><p>This page already works out what will ring and when. Making a phone ring while the app is closed needs one more piece, which is parked for now.</p></div>
    <div class="section-label">Next up</div>${nextUp(now)}
    <div class="section-label">Tell me about</div><div class="panel">${KINDS.filter(([k]) => shown(k)).map(row).join('')}</div>
    <div class="section-label">Quiet hours</div><div class="panel"><div class="opt-row"><span class="ic">🌙</span><span class="opt-l"><b>${L.nightText()}</b><small>Only medicine doses, temperature checks and the next feed can ring. The rest waits until ${L.hourText(L.NIGHT.to)}; a night supplement stays silent.</small></span>${sw(p.quiet, 'Quiet hours', 'data-rmquiet="1"')}</div>
      <p class="fine" style="margin:8px 0 0">The hours are the app's night: change them in Sleep settings.</p></div>
    <p class="fine center">For a medicine where the exact time matters, set a phone alarm too.</p>
  </div>`;
}

// The 🔔 row on a feature's settings page that opens Reminders.
const LINKED = { supplement: 1, vaccines: 1, visits: 1, illness: 1, 'p:feed': 1, 'p:care': 1 };
export const reminderLink = id => (LINKED[id] ? `<div class="list">${navRow('reminders', '🔔', 'Reminders', 'What will ring on this phone, and when')}</div>` : '');
export const remindersLine = () => { const p = prefs(), n = KINDS.filter(([k]) => shown(k) && p.kinds[k]).length; return `${n} alert${n === 1 ? '' : 's'} on · this phone`; };

export default {
  id: 'reminders', name: 'Reminders', emoji: '🔔', group: 'Tools', toggle: false, about: 'What will ring on this phone, and when.',
  nav: { view: 'reminders', icon: '🔔', label: 'Reminders' },
  views: { reminders: page },
  actions: { rmmore: () => { more = !more; render(); } },
  tap(ds) {
    if (ds.rmkind) { setPrefs({ kinds: { [ds.rmkind]: !prefs().kinds[ds.rmkind] } }); render(); return true; }
    if (ds.rmquiet) { setPrefs({ quiet: !prefs().quiet }); render(); return true; }
    if (ds.rmgap != null) { setOpt('breast', 'againGap', +ds.rmgap); render(); return true; }
    return false;
  },
};
