// What should ring, and when (Dec 22, Sergio's approved list). Pure rules: plain data in, a list of alerts out, so
// they can be tested without a phone. features/reminders.js collects the data, shows the list and shares it.
//
// One alert: { k, kind, at, qat, title, detail, view, urgent, demo }
//   k       its own key. The same dose or visit always gives the same key, so it can never ring twice.
//   at      when it rings (ms).
//   qat     when it rings on a phone with Quiet hours on: the same time outside the night, the end of the night when
//           waiting still makes sense, or null = it stays silent (a 9 PM vitamin at 7 AM would invite a double dose).
//   title   what a lock screen may show: no names. detail is for inside the app.
//   urgent  rings in quiet hours too (medicine, temperature check, feed).
//   n       how many it stands for (two vitamins at the same minute are one alert).
//
// Everything is recalculated whenever a record changes, so logging a dose on either phone removes its alert.
import * as L from './logic.js';

export const KINDS = [
  ['med', '💊', 'Medicine doses', 'When the next dose of a treatment can be given', true],
  ['temp', '🌡️', 'Temperature checks', 'When the next check of an illness is due', true],
  ['supp', '☀️', 'Supplements', '30 min after a dose\'s time, if it isn\'t logged', true],
  ['vaccine', '💉', 'Vaccines', 'The evening before (7 PM) and the morning of (9 AM), once it has a date', true],
  ['visit', '🩺', 'Doctor visits', 'The evening before (7 PM) and 2 hours before', true],
  ['care', '✨', 'Your own care items', 'At the time you set on the item', true],
  ['feed', '🍼', 'Next feed', 'When the usual gap since the last feed has passed', false],
];
export const EVENING = 19, MORNING = 9; // hours of the day for the evening-before and morning-of alerts
const LATE = 30 * L.MIN, AHEAD = 60 * L.DAY, WEEK = 7;
// How long an alert stays on the list after its time if nothing is logged. A sender must only ring recent ones.
const keep = kind => (kind === 'visit' || kind === 'vaccine' ? L.HOUR : 12 * L.HOUR);

const dayAt = (day0, h, m = 0) => { const d = new Date(day0); d.setHours(h, m, 0, 0); return d.getTime(); };
const addDays = (day0, n) => { const d = new Date(day0); d.setDate(d.getDate() + n); return d.getTime(); };
const ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const hhmm = t => (/^\d{1,2}:\d{2}$/.test(t || '') ? t.split(':').map(Number) : null);

export const inNight = t => L.isNightHour(new Date(t).getHours());
// The end of the night t falls in, and the start of the next night after t.
export function nightEnd(t) { const day0 = L.startOfDay(t), e = dayAt(day0, L.NIGHT.to); return e > t ? e : dayAt(addDays(day0, 1), L.NIGHT.to); }
export function nightStart(t) { const day0 = L.startOfDay(t), s = dayAt(day0, L.NIGHT.from); return s > t ? s : dayAt(addDays(day0, 1), L.NIGHT.from); }
// until: the last moment the alert still makes sense when it has to wait for the morning.
function quiet(at, urgent, until = Infinity) {
  if (urgent || !inNight(at)) return at;
  const e = nightEnd(at);
  return e < until ? e : null;
}

// data: { meds, temp, sups, vaccines, visits, care, feed }, all optional. See each block for its fields.
// split: one alert per supplement, for the rows on Today (each has its own Give and Skip).
export function buildAlerts(data, now = Date.now(), { split = false } = {}) {
  const out = [], day0 = L.startOfDay(now);
  const add = (kind, k, at, title, detail, view, { until, demo, group, needed } = {}) => {
    const urgent = kind === 'med' || kind === 'temp' || kind === 'feed';
    out.push({ k: `${kind}:${k}`, kind, at, qat: quiet(at, urgent, until), title, detail, view, urgent, demo: !!demo, group, ...(needed ? { needed: true } : {}) });
  };

  // Medicines of the active treatment: { id, name, dose, last, at }. Nothing until the first dose is logged.
  for (const m of data.meds || []) add('med', `${m.id}:${m.last}`, m.at, m.needed ? 'Medicine, if needed' : 'Medicine due', [m.name, m.dose].filter(Boolean).join(' · '), 'illness', { demo: m.demo, group: true, needed: m.needed });
  // The next temperature check: { id, last, at }
  if (data.temp) add('temp', `${data.temp.id}:${data.temp.last}`, data.temp.at, 'Temperature check due', '', 'illness', { demo: data.temp.demo });

  // Supplements: { id, name, dose, times: ['09:00', ''], until: 'YYYY-MM-DD' | '', doses }. The next 7 days, so it keeps
  // working when nobody opens the app. Doses with no time never ring.
  for (const s of data.sups || []) {
    const times = s.times.map(t => (hhmm(t) ? t : ''));
    const today = L.supSlots(times, s.doses || [], now, s.skips).slots.filter(x => x.at != null);
    for (let n = 0; n < WEEK; n++) for (const slot of today) {
      if (n === 0 && L.supClosed(slot)) continue;
      const due = dayAt(addDays(L.startOfDay(slot.at), n), ...hhmm(slot.t)), day = ymd(due);
      if (s.until && day > s.until) continue;
      // The same supplement day ends when the night ends: after that, waiting makes no sense.
      const from = L.supDayStart(due, times), next = L.supDayStart(from + 26 * L.HOUR, times);
      // Due just before the quiet hours: rings a little earlier instead of waiting for the morning.
      const late = due + LATE, at = !inNight(due) && inNight(late) ? Math.max(due, nightStart(due) - 5 * L.MIN) : late;
      add('supp', `${s.id}:${day}:${slot.t}`, at, 'Supplement not logged yet', [s.name, s.dose].filter(Boolean).join(' · '), 'supplements', { until: next, demo: s.demo, group: !split });
    }
  }

  // Vaccines with a real date and not planned at a visit (the visit's own alert covers those): { id, name, day }
  for (const v of data.vaccines || []) {
    const d0 = L.startOfDay(v.day), end = addDays(d0, 1);
    add('vaccine', `${v.id}:${ymd(d0)}:before`, dayAt(addDays(d0, -1), EVENING), 'Vaccine tomorrow', v.name, 'vaccines', { until: end, demo: v.demo, group: true });
    add('vaccine', `${v.id}:${ymd(d0)}:day`, dayAt(d0, MORNING), 'Vaccine today', v.name, 'vaccines', { until: end, demo: v.demo, group: true });
  }

  // Doctor visits with a date: { id, title, at, hasTime, timeText, place }. No time = only the evening before.
  for (const v of data.visits || []) {
    const d0 = L.startOfDay(v.at), info = [v.title, v.timeText, v.place].filter(Boolean).join(' · '), end = v.hasTime ? v.at : addDays(d0, 1);
    add('visit', `${v.id}:${v.at}:before`, dayAt(addDays(d0, -1), EVENING), 'Doctor visit tomorrow', info, 'visits', { until: end, demo: v.demo });
    if (v.hasTime) add('visit', `${v.id}:${v.at}:2h`, v.at - 2 * L.HOUR, 'Doctor visit in 2 hours', info, 'visits', { until: end, demo: v.demo });
  }

  // Your own care items with a time: { id, name, e, often: 'twice' | days, times: ['18:00', ''], done: [{ start, slot }], skips }
  for (const c of data.care || []) {
    if (c.often === 'need') continue;
    const twice = c.often === 'twice', gap = twice ? 1 : +c.often || 1, done = c.done || [];
    // A skipped day counts like a done one here: "every 3 days" asks again 3 days later.
    const last = Math.max(-Infinity, ...done.map(x => x.start ?? x), ...(c.skips || []).map(x => new Date(`${x.d}T12:00`).getTime()));
    const today = twice ? L.careSlots(c.times, done, now, c.skips) : [];
    for (let n = 0; n < WEEK; n++) {
      const d = addDays(day0, n), since = last === -Infinity ? Infinity : Math.round((d - L.startOfDay(last)) / L.DAY);
      if (!twice && since < gap) continue;
      (twice ? c.times.slice(0, 2) : c.times.slice(0, 1)).forEach((t, i) => {
        if (!hhmm(t) || (twice && n === 0 && L.supClosed(today[i]))) return;
        add('care', `${c.id}:${ymd(d)}:${t}`, dayAt(d, ...hhmm(t)), 'Baby care reminder', `${c.e ? `${c.e} ` : ''}${c.name}`, 'home', { until: addDays(d, 1), demo: c.demo });
      });
    }
  }

  // The next feed: { last, at, asleep }
  if (data.feed) add('feed', `${data.feed.last}`, data.feed.at, data.feed.asleep ? 'Time for a feed · still asleep' : 'Time for a feed', '', 'home', { demo: data.feed.demo });

  const live = out.filter(a => a.at > now - keep(a.kind) && a.at < now + AHEAD).sort((a, b) => a.at - b.at || (a.k < b.k ? -1 : 1));
  // Several medicines (or supplements, or vaccines) at the same minute ring once.
  const byMin = new Map();
  for (const a of live) {
    const g = a.group ? `${a.kind}|${a.title}|${Math.floor(a.at / L.MIN)}|${a.demo}` : a.k, had = byMin.get(g);
    delete a.group;
    if (!had) { byMin.set(g, { ...a, n: 1 }); continue; }
    had.n++; had.k += `+${a.k}`; had.detail = [had.detail, a.detail].filter(Boolean).join(', ');
    had.qat = had.qat == null ? a.qat : a.qat == null ? had.qat : Math.min(had.qat, a.qat);
  }
  return [...byMin.values()].map(({ n, ...a }) => ({ ...a, n, title: n > 1 ? many(a.kind, a.title, n) : a.title }));
}
const many = (kind, title, n) => (kind === 'med' ? `${n} medicines due` : kind === 'supp' ? `${n} supplements not logged yet` : title.replace('Vaccine', `${n} vaccines`));

// What one phone will ring, soonest first: prefs = { kinds: { med: true… }, quiet: true }.
// Returns the alerts with `ring` = the time it rings there (null = silent because of quiet hours).
export const forPhone = (list, prefs) => list.filter(a => prefs.kinds[a.kind])
  .map(a => ({ ...a, ring: prefs.quiet ? a.qat : a.at })).sort((a, b) => (a.ring ?? a.at) - (b.ring ?? b.at));
