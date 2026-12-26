// Night shifts: who was up last night, with no extra taps.
//
// While the app is on screen at night (10 PM to 6 AM), each phone saves a short "awake" mark whenever its
// person touches, scrolls or opens it: at most one every 2 minutes, and nothing at all in the background
// (no timers run, so no battery cost). The marks live only in the family's database
// (families/<id>/awake/<night>_<person>, field t = { minute of the night: true }); Notion never copies them.
//
// A "Night shifts" row in the Reports list (like Daily rhythm) with last night in one line; it opens its own page.
//
// How the numbers are worked out (nightSummary, below, kept apart from the HTML so it can be tested):
// - A person's activity = their awake marks + the records they logged that night.
// - Activity less than 15 minutes apart is one "wake-up".
// - A wake-up only counts as "up" when a baby record (feed, diaper, sleep…, by either parent) was logged or
//   finished within 15 minutes of it. A look at the phone in bed at 10:30 PM is not a wake-up.
// - "Together": a wake-up where both parents were up within 15 minutes of each other (the readback's joint task).
// - Longest sleep: the longest stretch between 10 PM and 6 AM with no activity from that person.
// Blind spot: someone who gets up and helps without touching their phone can't be seen.

import * as db from '../db.js';
import * as L from '../logic.js';
import { S, esc, dur, render, PEOPLE, all, navRow, whoTag } from '../core.js';
import { pageTop } from './kit.js';
import { isOn } from '../features.js';
import { defineOptions, opt } from '../opts.js';

// The night hours come from "Night is from … to …" on the Sleep settings page (L.NIGHT, default 8 PM → 7 AM).
export const GAP = 15 * L.MIN; // activity closer than this is one wake-up; a record this close makes it count
const PING_EVERY = 2 * L.MIN;

// The night a moment belongs to: its start on the evening before (after midnight) or the same evening.
export function nightStartOf(t) {
  const d = new Date(t);
  if (d.getHours() < 12) d.setDate(d.getDate() - 1);
  d.setHours(L.NIGHT.from, 0, 0, 0);
  return d.getTime();
}
export const inNight = t => t >= nightStartOf(t) && t < nightStartOf(t) + L.nightHours() * L.HOUR;
export const nightKey = ns => new Date(ns).toLocaleDateString('en-CA'); // "2026-12-04" = the night of the 4th → 5th

// ---------- Recording (this phone, only while it's being used) ----------
let lastPing = 0;
export function ping(now = Date.now()) {
  if (!S.fid || !S.me || !isOn('nights') || opt('nights', 'note') === false || document.visibilityState !== 'visible' || !inNight(now)) return false;
  if (now - lastPing < PING_EVERY) return false;
  lastPing = now;
  const ns = nightStartOf(now), key = nightKey(ns), minute = Math.floor((now - ns) / L.MIN);
  const id = `${key}_${S.me.replace(/\W+/g, '')}`;
  // merge: only this minute is added to the map, so both writes from a phone and offline retries add up.
  db.saveItem('awake', id, { night: key, by: S.me, t: { [minute]: true } });
  return true;
}

function listen() {
  const on = () => ping();
  const vis = () => { if (document.visibilityState === 'visible') ping(); };
  const opts = { passive: true, capture: true };
  for (const ev of ['pointerdown', 'scroll', 'keydown']) window.addEventListener(ev, on, opts);
  document.addEventListener('visibilitychange', vis);
  ping(); // opening the app counts
  return () => {
    for (const ev of ['pointerdown', 'scroll', 'keydown']) window.removeEventListener(ev, on, opts);
    document.removeEventListener('visibilitychange', vis);
  };
}

// ---------- The numbers ----------
// docs: awake records ({ night, by, t }); list: records (any type). Returns null when the night shows nothing.
export function nightSummary(docs, list, ns, people = PEOPLE, now = Date.now()) {
  const key = nightKey(ns), end = Math.min(ns + L.nightHours() * L.HOUR, now);
  const inside = t => t != null && t >= ns && t < end;
  const recs = list.filter(e => !e.deleted && e.type !== 'pumpsession');
  // When baby things happened: each record's logging time, and its finish for timed ones (Woke up, Stop feed).
  const tasks = recs.flatMap(e => [e.createdAt ?? e.start, e.end && e.end !== e.start ? e.end : null]).filter(inside);
  const out = { people: {}, together: 0, any: false };
  const ups = {};
  for (const p of people) {
    const marks = docs.filter(d => d.night === key && d.by === p).flatMap(d => Object.keys(d.t || {}).map(m => ns + +m * L.MIN));
    const own = recs.filter(e => e.by === p).map(e => e.createdAt ?? e.start);
    const pts = [...new Set([...marks, ...own].filter(inside))].sort((a, b) => a - b);
    // Wake-ups: runs of activity with gaps under 15 min.
    const runs = [];
    for (const t of pts) { const r = runs[runs.length - 1]; if (r && t - r.to <= GAP) r.to = t; else runs.push({ from: t, to: t }); }
    ups[p] = runs.filter(r => tasks.some(t => t >= r.from - GAP && t <= r.to + GAP));
    // Longest stretch with no activity, between 10 PM and 6 AM (or now, if the night isn't over).
    let longest = 0, prev = ns;
    for (const t of pts) { longest = Math.max(longest, t - prev); prev = t; }
    longest = Math.max(longest, end - prev);
    out.people[p] = { up: ups[p].length, used: pts.length > 0, longest };
    if (pts.length) out.any = true;
  }
  // Team wake-ups: everyone's wake-ups, with ones within 15 min of each other counted once. A team wake-up is
  // "together" when both of you were up in it, so Together can never be more than Up (persona round 2: "Up 8, Together 10").
  const all = people.flatMap(p => (ups[p] || []).map(r => ({ ...r, who: p }))).sort((x, y) => x.from - y.from), merged = [];
  for (const r of all) { const m = merged[merged.length - 1]; if (m && r.from - GAP <= m.to) { m.to = Math.max(m.to, r.to); m.who.add(r.who); } else merged.push({ from: r.from, to: r.to, who: new Set([r.who]) }); }
  out.up = merged.length;
  out.together = people.length > 1 ? merged.filter(m => m.who.size > 1).length : 0;
  // "Woke briefly, back asleep" taps on the sleeps of this night (Sleep settings → Woke briefly button).
  out.brief = recs.filter(e => e.type === 'sleep').flatMap(e => (Array.isArray(e.wakes) ? e.wakes : [])).filter(inside).length;
  if (tasks.length || out.brief) out.any = true;
  return out.any ? out : null;
}

// ---------- On Reports ----------
// The Night shifts page, team first (Sergio: no pressure or comparison between the parents): last night's wake-ups
// and how many were together, then the 6 nights before. Who was up, and each one's longest sleep, only behind
// "Each of you" (closed by default), in plain neutral wording.
const dayName = ns => new Date(ns).toLocaleDateString([], { weekday: 'short', day: 'numeric' });
// A night up is a night up, whichever baby it was for.
const everyone = list => (S.babies.length > 1 ? db.everyBaby() : list);
export function lastNights(docs, list, now = Date.now(), n = 7) {
  let last = nightStartOf(now - 12 * L.HOUR);
  if (now < last + L.nightHours() * L.HOUR) last -= L.DAY; // tonight isn't over yet
  return Array.from({ length: n }, (_, i) => { const ns = last - i * L.DAY; return { ns, s: nightSummary(docs, list, ns, PEOPLE, now) }; });
}
const times = n => `${n} time${n === 1 ? '' : 's'}`;
function body(list, now) {
  const nights = lastNights(S.awake, everyone(list), now);
  const [top] = nights; // last night is the top line and the table's first row, so the week's total adds up
  if (!nights.some(n => n.s)) return `<div class="panel nights"><p class="fine">Nothing yet. The morning after your first night feed, diaper or sleep, your nights show here.</p></div>`;
  const t = top.s;
  const head = !t ? 'Last night <span class="m">· nothing logged</span>'
    : !t.up ? 'Last night was calm: nobody had to get up 🌙'
    : `Last night ${S.babies.length > 1 ? 'the babies' : 'the baby'} needed you <b>${times(t.up)}</b>${t.together ? ` <span class="m">· <b>${t.together}</b> together 💛</span>` : ''}`;
  const briefTop = t?.brief ? ` <span class="m">· woke briefly ${times(t.brief)}, back asleep</span>` : '';
  const each = p => { const x = t?.people[p];
    return `<div class="nt-p"><span class="nt-n">${whoTag(p)}</span> ${!x?.used ? '<span class="m">no app use</span>' : `up ${times(x.up)} <span class="m">· longest sleep ${esc(dur(x.longest))}</span>`}</div>`; };
  const up = nights.reduce((a, n) => a + (n.s?.up || 0), 0), together = nights.reduce((a, n) => a + (n.s?.together || 0), 0);
  const brief = opt('sleep', 'woke') || nights.some(n => n.s?.brief); // the column only for those who note brief wakes
  return `<div class="panel nights">
    <div class="nt-last"><div class="nt-h">${head}${briefTop}</div>
      ${t && opt('nights', 'show') === 'who' ? `<details class="nt-each"><summary>Each of you</summary>${PEOPLE.map(each).join('')}</details>` : ''}</div>
    <table class="nt-tab"><thead><tr><th>Night of</th><th>Up</th><th>Together</th>${brief ? '<th>Woke briefly</th>' : ''}</tr></thead><tbody>
      ${nights.map(n => `<tr><td class="m">${esc(dayName(n.ns))}</td>${n.s ? `<td>${n.s.up}</td><td>${n.s.together}</td>${brief ? `<td>${n.s.brief || 0}</td>` : ''}` : `<td class="m">–</td><td class="m">–</td>${brief ? '<td class="m">–</td>' : ''}`}</tr>`).join('')}
    </tbody></table>
    <p class="fine nt-sum">This week, as a team: up ${times(up)}${together ? `, ${together} of them together` : ''}.</p>
  </div>
  <p class="fine">Counted from when the app is used between ${esc(L.nightText())}, around a feed, diaper or sleep. Getting up without touching the phone can't be seen.</p>`;
}
function renderPage(app) {
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">${pageTop('Night shifts', `${L.nightText()}, last 7 nights`)}${body(L.visible(all()), Date.now())}</div>`;
}
// The row's note: last night in a few words.
function row({ list, now }) {
  const t = lastNights(S.awake, everyone(list), now, 1)[0].s;
  const note = !t ? 'Your nights, as a team' : !t.up ? 'Last night was calm' : `Last night: up ${times(t.up)}${t.together ? ` · ${t.together} together` : ''}`;
  return { order: 30, html: navRow('nights', '🌙', 'Night shifts', note) };
}

// Settings (feature settings pattern): Show = "Note night use on this phone" (per phone, on; off = this phone
// never saves awake marks). How it works = Show "Together only" (default) or "Who was up" (adds "Each of you"),
// shared, so both parents choose it together.
const options = defineOptions('nights', [
  { id: 'note', part: 'show', kind: 'tick', label: 'Note night use on this phone', def: true, note: 'Off = this phone never notes it' },
  { id: 'show', part: 'rule', kind: 'chips', label: 'Show', def: 'together', note: 'Both of you choose this together',
    choices: [['together', 'Together only'], ['who', 'Who was up']] },
]);

export default {
  id: 'nights', options, name: 'Night shifts', emoji: '🌙', group: 'Reports', defaultOn: true,
  about: 'A page under Reports: how often the baby got you up, and how often together, last 7 nights. No taps: it notices when the app is used at night.',
  reportrow: row,
  views: { nights: renderPage },
  settings: () => `<p class="fine">Between ${L.nightText().replace(' – ', ' and ')} (Night is from … to … on the Sleep settings), each phone notes the minutes its app is open and being touched. Nothing runs in the background.
    A wake-up counts when a feed, diaper, sleep or other record was logged within 15 minutes. If you get up without touching your phone, it can't know.
    These notes stay in your private database and are not copied to Notion.</p>`,
  watch: () => [db.watchAwake(nightKey(nightStartOf(Date.now() - 8 * L.DAY)), ({ list }) => { S.awake = list; if (S.view === 'reports' || S.view === 'nights') render(); }), listen()],
};
