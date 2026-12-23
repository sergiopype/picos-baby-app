// Settings of the always-on blocks (no On switch), on their "X settings" pages (pagesettings.js → optionsHtml):
//   Happened today        which rows (Last feed, diaper, sleep, pump, solids), how times read (2 h ago · Clock · Both),
//                  which of Today's totals, and whether they count since midnight or over the last 24 hours.
//   Coming up      how far ahead visits show, Vaccines / Visits rows, and (Maybe, off) care due and supplies to buy.
//   Health handoff which rows: supplements, temperature, medicines, growth, visits.
//   Activity       which filter it opens on (Maybe: All by default); initials are always on records.
// All of these are "Show" options: this phone only, like the rest of the Arrange pages.
import * as L from './logic.js';
import { S, esc, agoLong, clock } from './core.js';
import { defineOptions, opt } from './opts.js';
import { collectItems, isOn } from './features.js';

const tick = (id, label, def, note) => ({ id, part: 'show', kind: 'tick', label, def, ...(note ? { note } : {}) });

// ---------- Happened today ----------
defineOptions('handoff', [
  tick('r_feed', 'Last feed', true), tick('r_diaper', 'Last diaper', true), tick('r_sleep', 'Sleep', true),
  tick('r_pump', 'Last pump', 'd'), tick('r_solids', 'Solids', 'd'),
  tick('summary', 'Plain summary line', true, '"Fed 3 times today · last 1 h ago · asleep now" above the rows.'),
  tick('key', 'Who is who', true, 'A small line under the card: which initials are which parent.'),
  { id: 'times', part: 'show', kind: 'chips', label: 'Times', def: 'ago', choices: [['ago', '2 h ago'], ['clock', 'Clock'], ['both', 'Both']] },
  { id: 'tnote', part: 'show', kind: 'note', label: "Today's totals:" },
  tick('t_feeds', 'Feeds', true), tick('t_wet', 'Wet', true), tick('t_dirty', 'Dirty', true), tick('t_sleep', 'Sleep', true), tick('t_ml', 'ml (bottle and pumped)', 'd'),
  { id: 'span', part: 'show', kind: 'chips', label: 'Totals count', def: 'midnight', choices: [['midnight', 'Since midnight'], ['24h', 'Last 24 h']] },
]);
const on = (fid, id) => opt(fid, id) !== false;
// How a time reads in a handoff row: "40m ago", "at 14:05", or "14:05 · 40m ago".
export function hoWhen(t) {
  const m = opt('handoff', 'times');
  return m === 'clock' ? `at ${clock(t)}` : m === 'both' ? `${clock(t)} · ${agoLong(t)}` : agoLong(t);
}
const ROW = { feed: 'r_feed', diaper: 'r_diaper', sleep: 'r_sleep', pumping: 'r_pump', solid: 'r_solids' };
// The handoff rows, in order, without the ones unticked here.
export const handoffRows = ctx => collectItems('tile', ctx).filter(x => !ROW[x.id] || on('handoff', ROW[x.id])).map(x => x.html).join('');
// The plain line at the top of Happened today (persona pilot, Dec 23 2026): the day in words, no targets, so it
// reads as information and not as a score. Feeds count like Today's totals (same span).
export function summaryLine(ctx) {
  if (!on('handoff', 'summary')) return '';
  const bits = [];
  if (isOn('feed') || isOn('bottle')) {
    const n = totalsCtx(ctx).totals.feeds, sess = L.lastFeedSession(ctx.list), when = totalsLabel() === 'Today' ? 'today' : 'in 24 h';
    bits.push(n ? `Fed ${n} time${n === 1 ? '' : 's'} ${when}` : `No feeds yet ${when}`);
    if (sess) bits.push(sess.running ? 'feeding now' : `last ${agoLong(sess.start)}`);
  }
  if (isOn('sleep') && L.runningSleep(ctx.list)) bits.push('asleep now');
  return bits.length ? `<div class="ho-sum">${esc(bits.join(' · '))}</div>` : '';
}
// "S = Sergio · AR = Ana Rita": only the initials that appear in the card, so a helper can read the tags.
export function whoKey(html) {
  if (!on('handoff', 'key')) return '';
  const seen = [...new Set([...html.matchAll(/<span class="who [^"]*">([^<]+)<\/span>/g)].map(m => m[1]))];
  const NAMES = { S: 'Sergio', AR: 'Ana Rita' };
  const parts = seen.filter(i => NAMES[i]).map(i => `${i} = ${NAMES[i]}`);
  return parts.length ? `<div class="ho-key">${esc(parts.join(' · '))}</div>` : '';
}
// Totals: the context the "Today" chips are made from (Last 24 h counts the 24 hours up to now).
export function totalsCtx(ctx) {
  if (opt('handoff', 'span') !== '24h') return ctx;
  return { ...ctx, totals: L.dayTotals(ctx.list, ctx.now - L.DAY, ctx.now, ctx.now) };
}
const TOTAL = { feeds: 't_feeds', sleep: 't_sleep', bottle: 't_ml', pumping: 't_ml' };
export const totalsShown = ctx => collectItems('today', ctx).filter(x => !TOTAL[x.id] || on('handoff', TOTAL[x.id])).map(x => x.html).join('');
export const totalsLabel = () => (opt('handoff', 'span') === '24h' ? 'Last 24 h' : 'Today');

// ---------- Coming up ----------
defineOptions('soon', [
  { id: 'ahead', part: 'show', kind: 'chips', label: 'How far ahead', def: '14', choices: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']],
    note: 'For visits. Vaccines use "Due soon from" on Vaccines settings.' },
  tick('vaccines', 'Vaccines', true), tick('visits', 'Visits', true),
  tick('care', 'Care due', false, 'Baby care that is due today'), tick('supplies', 'Supplies low', false, 'How many things are on To buy'),
]);
export const aheadDays = () => +opt('soon', 'ahead') || 14;
// Coming up's rows: the features' own (Vaccines, Visits), then the Maybe rows.
export function soonHtml(ctx) {
  const rows = collectItems('soon', ctx).filter(x => !['vaccines', 'visits'].includes(x.id) || on('soon', x.id)).map(x => x.html);
  if (opt('soon', 'care') === true) {
    const due = collectItems('care', ctx).filter(c => /class="wk [^"]*\bdue\b/.test(c.html)).map(c => c.html.match(/<b>([^<]*)<\/b>/)?.[1]).filter(Boolean);
    if (due.length) rows.push(card('care', '🛁', `${due.length} care due`, due.join(' · ')));
  }
  if (opt('soon', 'supplies') === true && isOn('supplies')) {
    const n = (S.supplies || []).filter(x => !x.deleted && !x.bought).length;
    if (n) rows.push(card('supplies', '🛒', `${n} thing${n === 1 ? '' : 's'} to buy`, 'Supplies list'));
  }
  return rows.join('');
}
const card = (nav, ic, title, sub) => `<button class="remind" data-nav="${nav}"><span class="ic">${ic}</span><span class="m"><b>${esc(title)}</b><small>${esc(sub)}</small></span><span class="chev">›</span></button>`;

// ---------- Health handoff ----------
defineOptions('hhand', [
  tick('supplement', 'Supplements', true), tick('temp', 'Temperature', true), tick('meds', 'Medicines', true),
  tick('growth', 'Growth', 'd'), tick('visits', 'Visits', true),
]);
// Which ticks a Health handoff row follows: an illness's temperature row (order 20) or its medicine rows (21),
// and expired medicines from the cabinet, go with Temperature and Medicines.
export function hhandShown(x) {
  const k = x.id === 'illness' ? (x.order === 20 ? 'temp' : 'meds') : x.id === 'cabinet' ? 'meds' : x.id === 'vaccines' ? 'visits' : x.id;
  return !['supplement', 'temp', 'meds', 'growth', 'visits'].includes(k) || on('hhand', k);
}

// ---------- Activity ----------
defineOptions('activity', [
  { id: 'open', part: 'show', kind: 'chips', label: 'Opens on', def: 'all', choices: [['all', 'All'], ['feed', 'Feed'], ['diaper', 'Diaper'], ['sleep', 'Sleep']] },
  { id: 'who', part: 'show', kind: 'note', label: 'Initials (S, AR) are always on each record, so you know who logged it.' },
]);
export const activityOpensOn = () => { const v = opt('activity', 'open'); return v && v !== 'all' ? [v] : []; };
