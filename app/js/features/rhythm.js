// Daily rhythm: Reports → 🕒 Daily rhythm. One row per day (newest on top) across the 24 hours, midnight to
// midnight: sleep as purple bars, feeds as orange ticks, diapers as green dots, night hours (19:00–07:00) shaded.
// For the last 7 or 30 days. Under it, per-day averages over the full days, each against the period before:
// longest sleep stretch, night and day sleep, feeds a day and the usual gap between feeds.
// Tapping a day opens Activity detail with only that day.
//
// The app keeps 7 days live. For more (30 days, and the period before for the comparison) it loads the older
// days once into S.older, the same list "Show earlier days" fills, so Activity detail can show them too.

import * as db from '../db.js';
import * as L from '../logic.js';
import { S, esc, render, all, shortDate, navRow, pad, onBaby } from '../core.js';
import { chips, pageTop } from './kit.js';
import { isOn } from '../features.js';
import { defineOptions, opt } from '../opts.js';

// Night hours: "Night is from … to …" on the Sleep settings page (L.NIGHT).

// Rhythm settings → Show on the strip (this phone): Feeds, Sleep on; Diapers, Pumping in Detailed.
const show = k => opt('rhythm', `s_${k}`) !== false;
const isFeed = e => e.type === 'feed' && e.kind !== 'pump';
const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
export const hm = ms => { const m = Math.round(ms / L.MIN); return `${Math.floor(m / 60)}h${pad(m % 60)}`; };
const gapText = ms => { const m = Math.round(ms / L.MIN); return m < 60 ? `${m} min` : hm(ms); };

// Feeding sessions (sides or bottles within 20 min are one), oldest first: [{ start, end }].
export function feedSessions(list) {
  const out = [];
  for (const f of list.filter(isFeed).sort((a, b) => a.start - b.start)) {
    const last = out[out.length - 1];
    if (last && f.start - last.end <= L.FEED.gap) last.end = Math.max(last.end, f.end ?? f.start);
    else out.push({ start: f.start, end: f.end ?? f.start });
  }
  return out;
}

// Night time (ms) inside [a, b): the parts inside the night hours.
export function nightPart(a, b) {
  let ms = 0;
  for (let d = L.startOfDay(a) - L.DAY; d < b; d = L.nextDay(d)) {
    const n0 = new Date(d); n0.setHours(L.NIGHT.from, 0, 0, 0);
    const n1 = new Date(L.nextDay(d)); n1.setHours(L.NIGHT.to, 0, 0, 0);
    ms += overlap(a, b, n0.getTime(), n1.getTime());
  }
  return ms;
}

// One day: what to draw and its numbers. Sleep counts the part inside the day; the longest stretch is the
// longest sleep that ENDS that day (a night's sleep belongs to the morning it ends), counted whole.
export function dayOf(list, from, now = Date.now()) {
  const to = Math.min(L.nextDay(from), now), len = L.nextDay(from) - from;
  const sleeps = list.filter(e => e.type === 'sleep' && e.start < to && (e.end ?? now) > from);
  const bars = sleeps.map(e => ({ a: Math.max(e.start, from), b: Math.min(e.end ?? now, to), running: !e.end }));
  const sleepMs = bars.reduce((s, x) => s + (x.b - x.a), 0);
  const nightMs = bars.reduce((s, x) => s + nightPart(x.a, x.b), 0);
  const ended = list.filter(e => e.type === 'sleep' && e.end && e.end >= from && e.end < L.nextDay(from));
  const longest = ended.reduce((m, e) => Math.max(m, e.end - e.start), 0);
  const feeds = feedSessions(list).filter(f => f.start >= from && f.start < L.nextDay(from));
  const diapers = list.filter(e => e.type === 'diaper' && e.start >= from && e.start < L.nextDay(from));
  const pumps = list.filter(e => e.type === 'pump' && !e.deleted && e.start >= from && e.start < L.nextDay(from));
  return { from, len, bars, feeds, diapers, pumps, sleepMs, nightMs, dayMs: sleepMs - nightMs, longest, today: now < L.nextDay(from) };
}

// Averages over the full days (not today, not before the first record) of n days ending today.
export function periodStats(list, n, now = Date.now(), endDay = L.startOfDay(now)) {
  const first = list.reduce((m, e) => Math.min(m, e.start), Infinity);
  const days = [];
  for (let d = endDay, i = 0; i < n; i++, d = L.startOfDay(d - 2 * L.HOUR)) days.push(dayOf(list, d, now));
  const full = days.filter(d => !d.today && L.nextDay(d.from) > first && d.from >= L.startOfDay(first));
  const avg = k => (full.length ? full.reduce((s, d) => s + d[k], 0) / full.length : null);
  // Usual gap between feeds: the median gap between feed starts on full days (overnight gaps included).
  const from = full.length ? full[full.length - 1].from : 0, to = full.length ? L.nextDay(full[0].from) : 0;
  const starts = feedSessions(list).map(f => f.start).filter(t => t >= from && t < to);
  const gaps = starts.slice(1).map((t, i) => t - starts[i]).sort((a, b) => a - b);
  return { days, full: full.length, longest: avg('longest'), night: avg('nightMs'), day: avg('dayMs'),
    feeds: full.length ? full.reduce((s, d) => s + d.feeds.length, 0) / full.length : null,
    gap: gaps.length ? gaps[Math.floor(gaps.length / 2)] : null };
}

// ---------- Loading older days ----------
let loading = false, failed = false;
onBaby.push(() => { failed = false; });
async function ensureLoaded(from) {
  if (loading || (failed && db.loadPaused()) || S.olderFrom == null || from >= S.olderFrom) return;
  loading = true; failed = false;
  try {
    const more = await db.loadEntries(from, S.olderFrom);
    S.older.push(...more.filter(e => !S.older.some(o => o.id === e.id))); S.olderFrom = from;
  } catch { failed = true; }
  loading = false;
  render();
}

// ---------- The page ----------
const pct = (ms, len) => `${(ms / len * 100).toFixed(2)}%`;
function row(d) {
  const at = t => pct(t - d.from, d.len);
  const nightA = new Date(d.from); nightA.setHours(L.NIGHT.to, 0, 0, 0);
  const nightB = new Date(d.from); nightB.setHours(L.NIGHT.from, 0, 0, 0);
  return `<button class="rh-row ${d.today ? 'today' : ''}" data-rhday="${d.from}" aria-label="${esc(shortDate(d.from))}: ${esc(hm(d.sleepMs))} sleep, ${d.feeds.length} feeds">
    <span class="rh-d">${d.today ? 'Today' : esc(new Date(d.from).toLocaleDateString([], { weekday: 'short', day: 'numeric' }))}</span>
    <span class="rh-track"><i class="rh-night" style="left:0;width:${at(nightA.getTime())}"></i><i class="rh-night" style="left:${at(nightB.getTime())};right:0"></i>
      ${show('sleep') ? d.bars.map(x => `<i class="rh-sleep ${x.running ? 'running' : ''}" style="left:${at(x.a)};width:${pct(Math.max(x.b - x.a, 4 * L.MIN), d.len)}"></i>`).join('') : ''}
      ${show('feeds') ? d.feeds.map(f => `<i class="rh-feed" style="left:${at(f.start)}"></i>`).join('') : ''}
      ${show('diapers') ? d.diapers.map(e => `<i class="rh-dia" style="left:${at(e.start)}"></i>`).join('') : ''}
      ${show('pumps') ? d.pumps.map(e => `<i class="rh-pump" style="left:${at(e.start)}"></i>`).join('') : ''}</span></button>`;
}
function stat(label, now, before, fmt, better) {
  let cmp = '';
  if (now != null && before != null) {
    const diff = now - before, small = Math.abs(diff) < (fmt === hm || fmt === gapText ? 5 * L.MIN : 0.25);
    cmp = small ? '<em>same as before</em>' : `<em class="${better == null ? '' : (diff > 0) === better ? 'up' : 'down'}">${diff > 0 ? '↑' : '↓'} ${fmt === hm || fmt === gapText ? gapText(Math.abs(diff)) : (Math.round(Math.abs(diff) * 10) / 10)}</em>`;
  }
  return `<div class="rh-stat"><b>${now == null ? '–' : esc(fmt(now))}</b><small>${esc(label)}</small>${cmp}</div>`;
}
function renderPage(app) {
  const n = S.rhythmDays === 30 ? 30 : 7, now = Date.now(), today = L.startOfDay(now);
  let back = today; for (let i = 0; i < 2 * n; i++) back = L.startOfDay(back - 2 * L.HOUR);
  ensureLoaded(back);
  const list = L.visible(all()), cur = periodStats(list, n, now);
  let prevEnd = today; for (let i = 0; i < n; i++) prevEnd = L.startOfDay(prevEnd - 2 * L.HOUR);
  // The days before are compared only once they are all on the phone (persona round 3: "↑ 5h33 night sleep" while
  // they were still loading, then "↓ 42 min").
  const prevReady = !loading && (S.olderFrom == null || S.olderFrom <= back);
  const prev = prevReady ? periodStats(list, n, now, prevEnd) : {};
  const one = x => String(Math.round(x * 10) / 10);
  const sleepOn = isOn('sleep'), feedOn = isOn('breast') || isOn('bottle');
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">${pageTop('Daily rhythm', `Last ${n} days`)}
    ${chips([['7', 'Last 7 days'], ['30', 'Last 30 days']], String(n), 'rhn')}
    ${loading ? '<p class="fine">Loading the older days…</p>' : failed ? '<p class="fine">Offline: only the days already on this phone.</p>' : ''}
    <div class="panel rh-chart">
      <div class="rh-axis"><span></span><span class="rh-hours"><i>0</i><i>6</i><i>12</i><i>18</i><i>24</i></span></div>
      ${cur.days.map(row).join('')}
      <div class="rh-key">${sleepOn && show('sleep') ? '<span><i class="k-sleep"></i>Sleep</span>' : ''}${feedOn && show('feeds') ? '<span><i class="k-feed"></i>Feed</span>' : ''}${isOn('diaper') && show('diapers') ? '<span><i class="k-dia"></i>Diaper</span>' : ''}${isOn('pumping') && show('pumps') ? '<span><i class="k-pump"></i>Pump</span>' : ''}<span><i class="k-night"></i>Night ${L.nightText()}</span></div>
    </div>
    <div class="section-label">Per day${cur.full ? `, over ${cur.full} full day${cur.full === 1 ? '' : 's'}` : ''}</div>
    <div class="panel rh-stats">
      ${sleepOn ? stat('longest sleep', cur.longest, prev.longest, hm, true) + stat('night sleep', cur.night, prev.night, hm, true) + stat('day sleep', cur.day, prev.day, hm, null) : ''}
      ${feedOn ? stat('feeds', cur.feeds, prev.feeds, one, null) + stat('usual gap between feeds', cur.gap, prev.gap, gapText, true) : ''}
    </div>
    <p class="fine">${cur.full ? `Arrows compare with the ${n} days before.` : 'The numbers start after the first full day.'} Today is left out of the numbers. The longest sleep counts on the day it ends, so a night counts for the morning after. Tap a day to see its records.</p>
  </div>`;
}

export default {
  id: 'rhythm', name: 'Daily rhythm', emoji: '🕒', group: 'Reports', defaultOn: true,
  about: 'When the baby sleeps and feeds across the day, for 7 or 30 days, with the trends.',
  options: defineOptions('rhythm', [
    ...[['feeds', 'Feeds', true], ['sleep', 'Sleep', true], ['diapers', 'Diapers', 'd'], ['pumps', 'Pumping', 'd']].map(([id, label, def]) => ({ id: `s_${id}`, part: 'show', kind: 'tick', label, def })),
    { id: 'night', part: 'rule', kind: 'note', label: () => `Night is ${L.nightText()}: it comes from Settings → Baby, so every page agrees.` },
  ]),
  reportrow: () => ({ order: 5, html: navRow('rhythm', '🕒', 'Daily rhythm', 'When the baby sleeps and feeds, 7 or 30 days') }),
  views: { rhythm: renderPage },
  tap(ds) {
    if (ds.rhn) { S.rhythmDays = +ds.rhn; render(); return true; }
    if (ds.rhday) {
      S.af = { types: [], when: 'all', who: 'any', order: 'new', open: false, day: +ds.rhday };
      (S.stack ||= []).push('rhythm'); // ← goes back here, then to Reports
      history.pushState({ view: 'activity' }, ''); S.view = 'activity'; window.scrollTo(0, 0); render(); return true;
    }
    return false;
  },
};
