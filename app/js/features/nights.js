// Night shifts: who was up last night, with no extra taps.
//
// While the app is on screen at night (10 PM to 6 AM), each phone saves a short "awake" mark whenever its
// person touches, scrolls or opens it: at most one every 2 minutes, and nothing at all in the background
// (no timers run, so no battery cost). The marks live only in the family's database
// (families/<id>/awake/<night>_<person>, field t = { minute of the night: true }); Notion never copies them.
//
// Each morning (6 AM to 2 PM) one row on Today, under the handoff lines:
//   🌙 Last night · 2 together
//      Sergio up 3× · longest sleep 4 h 10    Ana Rita up 3× · longest sleep 2 h 30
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
import { S, esc, dur, render, PEOPLE } from '../core.js';
import { isOn } from '../features.js';

export const NIGHT_START = 22, NIGHT_HOURS = 8; // 10 PM → 6 AM
export const GAP = 15 * L.MIN; // activity closer than this is one wake-up; a record this close makes it count
const PING_EVERY = 2 * L.MIN;
const SHOW_FROM = 6, SHOW_UNTIL = 14; // the morning row shows from 6 AM to 2 PM

// The night a moment belongs to: 10 PM on the evening before (after midnight) or the same evening.
export function nightStartOf(t) {
  const d = new Date(t);
  if (d.getHours() < 12) d.setDate(d.getDate() - 1);
  d.setHours(NIGHT_START, 0, 0, 0);
  return d.getTime();
}
export const inNight = t => t >= nightStartOf(t) && t < nightStartOf(t) + NIGHT_HOURS * L.HOUR;
export const nightKey = ns => new Date(ns).toLocaleDateString('en-CA'); // "2026-12-04" = the night of the 4th → 5th

// ---------- Recording (this phone, only while it's being used) ----------
let lastPing = 0;
export function ping(now = Date.now()) {
  if (!S.fid || !S.me || !isOn('nights') || document.visibilityState !== 'visible' || !inNight(now)) return false;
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
  const key = nightKey(ns), end = Math.min(ns + NIGHT_HOURS * L.HOUR, now);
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
  const [a, b] = people;
  out.together = (ups[a] || []).filter(x => (ups[b] || []).some(y => x.from - GAP <= y.to && y.from - GAP <= x.to)).length;
  if (tasks.length) out.any = true;
  return out.any ? out : null;
}

// ---------- On Today ----------
function tile({ list, now }) {
  const h = new Date(now).getHours();
  if (h < SHOW_FROM || h >= SHOW_UNTIL) return '';
  const ns = nightStartOf(now - 12 * L.HOUR); // the night that just ended
  const s = nightSummary(S.awake, list, ns, PEOPLE, now);
  if (!s) return '';
  const person = p => {
    const x = s.people[p];
    const what = !x.used ? '<span class="m">no app use</span>'
      : `up <b>${x.up}×</b> <span class="m">· longest sleep <b>${esc(dur(x.longest))}</b></span>`;
    return `<div class="nt-p"><b class="nt-n">${esc(p)}</b> ${what}</div>`;
  };
  const tog = s.together ? `<span class="m">· <b>${s.together}</b> together</span>` : '';
  return { order: 35, html: `<div class="tile night hrow"><span class="hic">🌙</span>
    <span class="htext">Last night ${tog}${PEOPLE.map(person).join('')}</span></div>` };
}

export default {
  id: 'nights', name: 'Night shifts', emoji: '🌙', group: 'Reports', defaultOn: true,
  about: 'Each morning on Today: how often each of you was up last night, how often together, and each one\'s longest sleep. No taps: it notices when the app is used at night.',
  tile,
  settings: () => `<p class="fine">Between 10 PM and 6 AM, each phone notes the minutes its app is open and being touched. Nothing runs in the background.
    A wake-up counts when a feed, diaper, sleep or other record was logged within 15 minutes. If you get up without touching your phone, it can't know.
    These notes stay in your private database and are not copied to Notion.</p>`,
  watch: () => [db.watchAwake(nightKey(nightStartOf(Date.now() - 36 * L.HOUR)), ({ list }) => { S.awake = list; if (S.view === 'home') render(); }), listen()],
};
