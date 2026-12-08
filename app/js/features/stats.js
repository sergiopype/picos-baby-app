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
];

// The numbers behind the card (kept apart from the HTML so they can be tested).
// days: the last 7 (oldest first). full: finished days since the first record. avg / yesterday / before per metric.
export function weekStats(list, now = Date.now()) {
  const days = L.lastDays(list, 7, now);
  const first = list.reduce((m, e) => Math.min(m, e.start), Infinity);
  const firstDay = first === Infinity ? Infinity : L.startOfDay(first);
  const full = days.filter(d => !d.today && d.start >= firstDay);
  const out = { days, full: full.length, m: {} };
  for (const m of METRICS) {
    const vals = full.map(d => m.val(d.totals));
    const y = days[5], b = days[4];
    out.m[m.id] = {
      avg: vals.length ? vals.reduce((a, x) => a + x, 0) / vals.length : null,
      yesterday: y.start >= firstDay ? m.val(y.totals) : null,
      before: b.start >= firstDay ? m.val(b.totals) : null,
    };
  }
  return out;
}

const dayName = t => new Date(t).toLocaleDateString([], { weekday: 'short' });

function card({ list, now }) {
  const shown = METRICS.filter(m => m.on());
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
      ${a.yesterday == null ? '' : `<em>yesterday ${esc(x.id === 'sleep' ? hmShort(a.yesterday) : String(a.yesterday))}${arrow}</em>`}</div>`;
  }).join('');
  return `<div class="panel stats" style="--c:${m.color}">
    <div class="st-head"><span class="st-title">Last 7 days</span><span class="st-unit">${esc(m.unit)}</span></div>
    ${shown.length > 1 ? `<div class="seg st-pick">${shown.map(x => `<button class="chip ${x.id === m.id ? 'on' : ''}" data-smetric="${x.id}">${esc(x.label)}</button>`).join('')}</div>` : ''}
    <div class="st-bars">${bars}</div>
    <div class="st-avgs">${avgs}</div>
    ${st.full ? '' : '<p class="fine st-note">Averages start after the first full day.</p>'}
  </div>`;
}

export default {
  id: 'stats', name: 'Stats & Trends', emoji: '📈', group: 'Reports', defaultOn: true,
  about: 'Last 7 days at the top of Reports: feeds, sleep and wet diapers per day.',
  report: card,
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
