// Stats & Trends: a "Last 7 days" card at the top of the Reports tab.
//
// A bar per day (today last, drawn lighter because it isn't over), for one of: Feeds (sessions),
// Sleep (hours) or Wet diapers. Buttons above the bars switch between them (only the ones whose feature
// is on). Under the bars: the average per day for each, from finished days only (today is left out, and
// so are days before the first record, so a new app doesn't show low averages), with yesterday's number
// and an arrow against the day before.
//
// Tapping a bar opens Activity detail with only that day ("Show all days" or Clear to undo).
// It only reads the 7 days the app already keeps live, so it needs nothing new in the database.

import * as L from '../logic.js';
import { S, esc, pad, shortDate, render } from '../core.js';
import { isOn } from '../features.js';
import { defineOptions, opt } from '../opts.js';
import { vol, volNum, volUnit } from '../units.js';

// [id, button, unit under the title, colour, value of a day, how to show it]
const hm = ms => { const m = Math.round(ms / L.MIN); return `${Math.floor(m / 60)}h ${pad(m % 60)}m`; };
const hmShort = ms => { const m = Math.round(ms / L.MIN); return m ? `${Math.floor(m / 60)}h${pad(m % 60)}` : '0'; };
const one = x => (Math.round(x * 10) / 10).toString();
export const METRICS = [
  { id: 'feeds', label: 'Feeds', unit: 'feeds per day', color: 'var(--feed)', on: () => isOn('breast') || isOn('bottle'),
    val: t => t.feeds, bar: v => String(v), avg: v => one(v), word: 'feeds' },
  { id: 'sleep', label: 'Sleep', unit: 'sleep per day', color: 'var(--sleep)', on: () => isOn('sleep'),
    val: t => t.sleepMs, bar: hmShort, avg: hm, word: 'sleep' },
  { id: 'wet', label: 'Wet diapers', unit: 'wet diapers per day', color: 'var(--diaper)', on: () => isOn('diaper'),
    val: t => t.wet, bar: v => String(v), avg: v => one(v), word: 'wet diapers' },
  { id: 'dirty', label: 'Dirty', unit: 'dirty diapers per day', color: 'var(--diaper)', on: () => isOn('diaper'),
    val: t => t.dirty, bar: v => String(v), avg: v => one(v), word: 'dirty diapers' },
  { id: 'pump', label: 'Pumped', unit: 'pumped per day', color: 'var(--pump)', on: () => isOn('pumping'),
    val: t => t.pumpMl, bar: v => String(Math.round(volNum(v))), avg: v => vol(v), word: 'pumped', money: true },
  { id: 'drunk', label: 'Bottles', unit: 'drunk from bottles per day', color: 'var(--feed)', on: () => isOn('bottle'),
    val: t => t.bottleMl, bar: v => String(Math.round(volNum(v))), avg: v => vol(v), word: 'from bottles', money: true },
  { id: 'tummy', label: 'Tummy', unit: 'tummy minutes per day', color: 'var(--ok)', on: () => isOn('tummy'),
    val: t => t.tummyMin || 0, bar: v => String(v), avg: v => one(v), word: 'tummy min' },
];
// Stats settings: which rows show (this phone; Feeds, Sleep and Wet on, the rest in Detailed) and Days (this phone):
// Rolling 7 (the last 7 days with today) or This week (Monday to today).
const shownMetric = m => m.on() && opt('stats', `m_${m.id}`) !== false;
// Tummy minutes a day: added to each day's totals here (Stats only).
const tummyMin = (list, from, to, now) => Math.round(list.filter(e => e.type === 'tummy' && !e.deleted).reduce((a, e) => a + Math.max(0, Math.min(e.end ?? now, to, now) - Math.max(e.start, from)), 0) / L.MIN);

// The numbers behind the card (kept apart from the HTML so they can be tested).
// days: the last 7 (oldest first). full: finished days since the first record. avg / yesterday / before per metric.
export function weekStats(list, now = Date.now(), week = opt('stats', 'days') === 'week', birth = S.baby?.birth) {
  const n = week ? ((new Date(now).getDay() + 6) % 7) + 1 : 7; // This week: Monday = 1 day
  // No bars for the days before the baby was born (persona round 3: "0 feeds" on them).
  const b0 = birth ? new Date(`${birth}T00:00`).getTime() : NaN, born = b0 <= now ? L.startOfDay(b0) : -Infinity; // a due date ahead: all 7
  const days = L.lastDays(list, n, now).filter(d => d.start >= born);
  for (const d of days) d.totals.tummyMin = tummyMin(list, d.start, L.nextDay(d.start), now);
  const first = list.reduce((m, e) => Math.min(m, e.start), Infinity);
  const firstDay = first === Infinity ? Infinity : L.startOfDay(first);
  const full = days.filter(d => !d.today && d.start >= firstDay);
  const out = { days, full: full.length, m: {} };
  for (const m of METRICS) {
    const vals = full.map(d => m.val(d.totals));
    const y = days.at(-2), b = days.at(-3);
    out.m[m.id] = {
      avg: vals.length ? vals.reduce((a, x) => a + x, 0) / vals.length : null,
      yesterday: y && y.start >= firstDay ? m.val(y.totals) : null,
      before: b && b.start >= firstDay ? m.val(b.totals) : null,
    };
  }
  return out;
}

const dayName = t => new Date(t).toLocaleDateString([], { weekday: 'short' });

function card({ list, now }) {
  const shown = METRICS.filter(shownMetric);
  if (!shown.length) return '';
  const m = shown.find(x => x.id === S.statsMetric) || shown[0];
  const st = weekStats(list, now), max = Math.max(1, ...st.days.map(d => m.val(d.totals)));
  const sel = S.af?.day;
  const bars = st.days.map(d => {
    const v = m.val(d.totals), h = v ? Math.max(4, Math.round((v / max) * 100)) : 0;
    return `<button class="st-bar ${d.today ? 'today' : ''} ${sel === d.start ? 'sel' : ''} ${sel && sel !== d.start ? 'dim' : ''}" data-sday="${d.start}"
      aria-label="${esc(shortDate(d.start))}: ${esc(m.bar(v))} ${esc(m.word)}${d.today ? ' so far' : ''}">
      <span class="st-v">${esc(m.bar(v))}</span><span class="st-col"><i style="height:${h}%"></i></span><span class="st-d">${d.today ? 'Today' : esc(dayName(d.start))}</span></button>`;
  }).join('');
  const avgs = shown.map(x => {
    const a = st.m[x.id], arrow = a.yesterday == null || a.before == null || a.yesterday === a.before ? '' : a.yesterday > a.before ? ' ↑' : ' ↓';
    return `<div class="st-avg ${x.id === m.id ? 'on' : ''}"><b>${a.avg == null ? '–' : esc(x.avg(a.avg))}</b><small>${esc(x.word)} a day</small>
      ${a.yesterday == null ? '' : `<em>yesterday ${esc(x.id === 'sleep' ? hmShort(a.yesterday) : x.money ? vol(a.yesterday) : String(a.yesterday))}${arrow}</em>`}</div>`;
  }).join('');
  return `<div class="panel stats" style="--c:${m.color}">
    <div class="st-head"><span class="st-title">${opt('stats', 'days') === 'week' ? 'This week' : 'Last 7 days'}</span><span class="st-unit">${esc(m.unit)}</span></div>
    ${shown.length > 1 ? `<div class="seg st-pick">${shown.map(x => `<button class="chip ${x.id === m.id ? 'on' : ''}" data-smetric="${x.id}">${esc(x.label)}</button>`).join('')}</div>` : ''}
    <div class="st-bars">${bars}</div>
    <div class="st-avgs">${avgs}</div>
    <p class="fine st-note">${st.full ? `A day = midnight to midnight. Averages: the last ${st.full === 1 ? 'full day' : `${st.full} full days`}, today not counted yet.` : 'Averages start after the first full day.'}</p>
  </div>`;
}

export default {
  id: 'stats', name: 'Stats & Trends', emoji: '📈', group: 'Reports', defaultOn: true,
  about: 'Last 7 days at the top of Reports: feeds, sleep and wet diapers per day.',
  report: card,
  options: defineOptions('stats', [
    ...METRICS.map(m => ({ id: `m_${m.id}`, part: 'show', kind: 'tick', label: m.unit.replace(' per day', '').replace(/^./, c => c.toUpperCase()), def: ['feeds', 'sleep', 'wet'].includes(m.id) ? true : 'd', when: m.on })),
    { id: 'days', part: 'show', kind: 'chips', label: 'Days', def: 'rolling', choices: [['rolling', 'Rolling 7'], ['week', 'This week']],
      note: 'Rolling 7: the last 7 days with today. This week: Monday to today.' },
  ]),
  tap(ds) {
    if (ds.smetric) { S.statsMetric = ds.smetric; render(); return true; }
    if (ds.sday) {
      // Opens Activity detail with only that day.
      S.af = { types: [], when: '7d', who: 'any', order: 'new', open: false, day: +ds.sday };
      (S.stack ||= []).push(S.view); // back returns to Reports
      history.pushState({ view: 'activity' }, ''); S.view = 'activity'; window.scrollTo(0, 0); render(); return true;
    }
    if (ds.sdayClear != null) { S.af.day = null; render(); return true; }
    return false;
  },
};
