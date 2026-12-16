// Growth: weight, length and head size, typed in after a check-up (or weighed at home).
//
// Each measurement is an ordinary record (type 'growth') in "entries", like a diaper:
//   weightG (grams), lengthCm, headCm (cm, one decimal), place ('clinic' | 'home'). Any of the three numbers can be empty.
// start = when it was measured (a past day is stored at 12:00 that day), end = start.
//
// Check-ups are weeks apart, but the app only keeps the last 7 days of records live. So this feature also
// listens to every growth record ever (one small query, see db.watchGrowth); the home card and the
// Growth page read from that, so the latest measurement shows even when it's a month old.
//
// Health tab: one card with the latest measurement, how long ago, and the change since the one before.
// Its page (opens from the card) lists every measurement, newest first, each with its change.

import { weight, length, imperial } from '../units.js';
import * as L from '../logic.js';
import * as db from '../db.js';
import { fab, hrow, qbtn, inDay } from './kit.js';
import { S, $, esc, toast, logEntry, closeSheet, drawSheet, openSheet, render, toInput, fromInput, navRow, store, whoTag } from '../core.js';
import { setGoal } from '../features.js';

export const PLACES = [['clinic', 'Clinic'], ['home', 'Home']];
const placeName = p => PLACES.find(x => x[0] === p)?.[1] || '';

// ---------- Reading what's typed ----------
// Weight in kg ("4.12" or "4,12"). A number of 100 or more is read as grams ("4120").
// Returns grams, null when empty, or NaN when it can't be a baby's weight.
// In imperial, pounds ("9.5") or pounds and ounces ("9 lb 4 oz", "9 4").
export function parseWeight(v, imp = imperial()) {
  const s = String(v ?? '').trim().replace(/,/g, '.');
  if (!s) return null;
  let g;
  if (imp) {
    const nums = (s.match(/\d+(?:\.\d+)?/g) || []).map(Number);
    if (!nums.length || nums.length > 2 || /[^\d.\slbsoz]/i.test(s)) return NaN;
    g = Math.round((nums[0] * 16 + (nums[1] || 0)) * 28.3495);
  } else {
    const n = Number(s);
    if (!(n > 0)) return NaN;
    g = Math.round(n >= 100 ? n : n * 1000);
  }
  return g >= 300 && g <= 40000 ? g : NaN;
}
// Length or head size in cm, kept to one decimal. null when empty, NaN when it can't be right.
// In imperial it's typed in inches and kept in cm.
export function parseCm(v, imp = imperial()) {
  const s = String(v ?? '').trim().replace(',', '.');
  if (!s) return null;
  const n = Number(s) * (imp ? 2.54 : 1);
  return n >= 10 && n <= 150 ? Math.round(n * 10) / 10 : NaN;
}

// ---------- Showing numbers ----------
export const kg = g => weight(g);
export const cm = n => length(n);
const sign = n => (n > 0 ? '+' : n < 0 ? '−' : '±');
// "+120 g", "−40 g", "+1.5 cm", "no change"
export function deltaText(field, d) {
  if (!d) return 'no change';
  if (imperial()) return field === 'weightG' ? `${sign(d)}${Number((Math.abs(d) / 28.3495).toFixed(1))} oz` : `${sign(d)}${Number((Math.abs(d) / 2.54).toFixed(1))} in`;
  return field === 'weightG' ? `${sign(d)}${Math.abs(d)} g` : `${sign(d)}${Number(Math.abs(d).toFixed(1))} cm`;
}
// "4.12 kg · 55 cm · head 37.5 cm"
export function summary(m) {
  return [m.weightG != null && kg(m.weightG), m.lengthCm != null && cm(m.lengthCm), m.headCm != null && `head ${cm(m.headCm)}`]
    .filter(Boolean).join(' · ') || 'No numbers';
}

// ---------- The measurements ----------
// Every measurement, newest first: the all-time list, plus any just logged on this phone that the
// all-time list hasn't seen yet. Deleted ones are left out.
export function measurements(list = [], growth = S.growth || []) {
  const byId = new Map(growth.map(m => [m.id, m]));
  for (const e of list) if (e.type === 'growth' && !byId.has(e.id)) byId.set(e.id, e);
  return L.visible([...byId.values()].filter(m => m.type === 'growth'));
}

// Change of one field since the previous measurement that has it.
// { d: +120, days: 4 } or null when this one or every earlier one has no value.
export function change(ms, i, field) {
  const m = ms[i];
  if (m?.[field] == null) return null;
  const prev = ms.slice(i + 1).find(x => x[field] != null);
  if (!prev) return null;
  const d = field === 'weightG' ? m[field] - prev[field] : Math.round((m[field] - prev[field]) * 10) / 10;
  return { d, days: Math.max(0, Math.round((L.startOfDay(m.start) - L.startOfDay(prev.start)) / L.DAY)) };
}

// The line under the latest measurement on home: "+120 g since last time".
// Uses weight when there is a weight change; otherwise length, then head.
export function changeLine(ms) {
  for (const f of ['weightG', 'lengthCm', 'headCm']) {
    const c = change(ms, 0, f);
    if (c) return `${deltaText(f, c.d)}${f === 'headCm' ? ' head' : ''} since last time`;
  }
  return ms.length ? 'First measurement' : '';
}

// "today", "yesterday", "3 days ago"
export function daysAgo(t, now = Date.now()) {
  const n = Math.round((L.startOfDay(now) - L.startOfDay(t)) / L.DAY);
  return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`;
}
const dateText = t => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

// ---------- Home ----------
function card({ list, now }) {
  const ms = measurements(list);
  if (!ms.length) {
    return `<button class="li growline" data-act="addgrowth"><span class="ic">📏</span><span class="m"><b>Growth</b>
      <small>Add a measurement after a check-up</small></span><span class="chev">›</span></button>`;
  }
  const m = ms[0];
  return `<button class="li growline" data-nav="growth"><span class="ic">📏</span><span class="m"><b>Growth</b>
      <small class="gr-main">${esc(summary(m))} · ${esc(daysAgo(m.start, now))}</small><small class="gr-change">${esc(changeLine(ms))}</small></span><span class="chev">›</span></button>`;
}

// ---------- The gentle nudge to measure (Health tab only) ----------
// Growth settings → "Remind me to measure" (shared by both phones, S.features.goal.growNudge):
//   0 = by age (default: every 2 weeks under 6 months, then monthly), 14, 30 = every 2 weeks / monthly,
//   -1 = only after check-ups (no scale at home), -2 = off. "Not now" hides it on this phone until the next interval.
export const NUDGE = [[0, 'By age'], [14, 'Every 2 weeks'], [30, 'Monthly'], [-1, 'Only after check-ups'], [-2, 'Off']];
const nudgeMode = () => S.features?.goal?.growNudge ?? 0;
const everyDays = (mode, now) => (mode > 0 ? mode : S.baby?.birth && now - new Date(`${S.baby.birth}T00:00`).getTime() > 182 * L.DAY ? 30 : 14);
export function nudge(list, now = Date.now(), mode = nudgeMode()) {
  if (mode === -2 || +(store.get('growHide') || 0) > now) return '';
  const last = measurements(list)[0];
  if (mode === -1) {
    const v = (S.visits || []).filter(x => !x.deleted && x.start <= now && x.start > now - 30 * L.DAY && (!last || x.start > last.start + L.DAY)).sort((a, b) => b.start - a.start)[0];
    return v ? `Add the numbers from the ${v.title || 'check-up'}?` : '';
  }
  if (!last || now - last.start < everyDays(mode, now) * L.DAY) return '';
  return `Last measured ${daysAgo(last.start, now)} · measure at home?`;
}
const nudgeHtml = ({ list, now }) => { const t = nudge(list, now); return t ? `<div class="grow-nudge"><span>${esc(t)}</span>
  <button class="chip" data-act="addgrowth">Add</button><button class="chip ghost" data-gnot="1">Not now</button></div>` : ''; };

// ---------- Growth page ----------
// Each card: the date and the baby's age then, Clinic/Home + who (initials) as tags; the weight as the big number
// with its change as a coloured chip (green ▲ gain, amber ▼ loss) and the grams a day under it; length and head
// in two small boxes with their own chips. The newest card is outlined in the Growth blue.
const chip = (f, c) => c ? `<span class="dl ${c.d < 0 ? 'down' : 'up'}">${c.d < 0 ? '▼' : c.d > 0 ? '▲' : '='} ${esc(deltaText(f, c.d).replace(/^[+−±]/, ''))}${f === 'weightG' ? ` in ${c.days} d` : ''}</span>` : '';
function ageThen(t) {
  if (!S.baby?.birth) return '';
  const d = Math.round((L.startOfDay(t) - new Date(`${S.baby.birth}T00:00`).getTime()) / L.DAY);
  return d < 0 ? '' : d === 1 ? '1 day old' : d < 14 ? `${d} days old` : d < 91 ? `${Math.floor(d / 7)} weeks old` : `${Math.floor(d / 30.44)} months old`;
}
function grCard(ms, i) {
  const m = ms[i], cw = change(ms, i, 'weightG'), age = ageThen(m.start);
  const big = (txt) => { const [n, ...u] = txt.split(' '); return `<span class="gx-w">${esc(n)}<small>${esc(u.join(' '))}</small></span>`; };
  const hero = m.weightG != null ? `<div class="gx-hero">${imperial() ? `<span class="gx-w">${esc(kg(m.weightG))}</span>` : big(kg(m.weightG))}${cw ? chip('weightG', cw) : i === ms.length - 1 ? '<span class="tg">First one</span>' : ''}</div>
      ${cw?.days ? `<div class="gx-rate">${sign(cw.d)}${Math.round(Math.abs(cw.d) / cw.days)} g a day</div>` : ''}` : '';
  const mini = [['lengthCm', 'Length'], ['headCm', 'Head']].filter(([f]) => m[f] != null)
    .map(([f, l]) => `<div><small>${l}</small><b>${esc(cm(m[f]))}</b>${chip(f, change(ms, i, f))}</div>`).join('');
  const place = m.place ? `<span class="tg">${m.place === 'home' ? '🏠' : '🏥'} ${esc(placeName(m.place))}</span>` : '';
  return `<button class="gx gr-row ${i === 0 ? 'latest' : ''}" data-gedit="${m.id}">${i === 0 && ms.length > 1 ? '<div class="gx-latest">Latest</div>' : ''}
    <div class="gx-top"><span class="gx-date">${esc(new Date(m.start).toLocaleDateString([], { day: 'numeric', month: 'short', ...(new Date(m.start).getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }))}${age ? ` <small>· ${age}</small>` : ''}</span>${place}${whoTag(m.by)}</div>
    ${hero}${mini ? `<div class="gx-mini">${mini}</div>` : ''}${m.note ? `<div class="note">${esc(m.note)}</div>` : ''}</button>`;
}
function renderPage(app) {
  const ms = measurements(S.entries);
  app.innerHTML = `<div class="screen rp-growth" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Growth</h1></div></div>${fab('addgrowth')}
    ${ms.map((m, i) => grCard(ms, i)).join('')
      || `<div class="empty">No measurements yet. After a check-up, add what the doctor read out.</div>`}
    <p class="fine">Newest first. Each change is since the measurement before it: green ▲ up, amber ▼ down. Tap one to fix or delete it. Graphs are on Reports → Growth graphs.</p>
  </div>`;
}


// ---------- Growth graphs (Reports) ----------
// Three small line graphs (weight, length, head), one dot per measurement, by the baby's age (by date when no
// birth date is saved). Plain lines only: no percentile bands, so nothing to compare against (Sergio, 2026-12-10).
const FIELDS = [['weightG', 'Weight', g => (imperial() ? g / 453.592 : g / 1000), () => (imperial() ? 'lb' : 'kg'), kg],
  ['lengthCm', 'Length', c => (imperial() ? c / 2.54 : c), () => (imperial() ? 'in' : 'cm'), cm],
  ['headCm', 'Head', c => (imperial() ? c / 2.54 : c), () => (imperial() ? 'in' : 'cm'), cm]];
const birthT = () => (S.baby?.birth ? new Date(`${S.baby.birth}T00:00`).getTime() : null);
const axisAge = t => { const b = birthT(); if (b == null) return new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
  const d = Math.round((t - b) / L.DAY); return d < 0 ? 'before birth' : d < 14 ? `${d} d` : d < 91 ? `${Math.floor(d / 7)} wk` : `${Math.floor(d / 30.44)} mo`; };
const nice = v => Number(v.toFixed(v < 10 ? 1 : 0));
function graph(pts, conv, unit) {
  const W = 320, H = 150, P = { l: 34, r: 12, t: 12, b: 24 };
  const xs = pts.map(p => p.t), ys = pts.map(p => conv(p.v));
  let y0 = Math.min(...ys), y1 = Math.max(...ys); const pad = Math.max((y1 - y0) * 0.15, y1 * 0.02); y0 -= pad; y1 += pad;
  const x0 = Math.min(...xs), x1 = Math.max(...xs), X = t => P.l + (x1 === x0 ? 0.5 : (t - x0) / (x1 - x0)) * (W - P.l - P.r);
  const Y = v => P.t + (1 - (v - y0) / (y1 - y0)) * (H - P.t - P.b);
  const grid = [0, 0.5, 1].map(f => { const v = y0 + f * (y1 - y0); return `<line x1="${P.l}" x2="${W - P.r}" y1="${Y(v)}" y2="${Y(v)}" class="gg-grid"/><text x="${P.l - 6}" y="${Y(v) + 4}" class="gg-y">${nice(v)}</text>`; }).join('');
  const path = pts.map((p, i) => `${i ? 'L' : 'M'}${X(p.t).toFixed(1)},${Y(conv(p.v)).toFixed(1)}`).join('');
  const dots = pts.map(p => `<circle cx="${X(p.t).toFixed(1)}" cy="${Y(conv(p.v)).toFixed(1)}" r="4" class="gg-dot"/>`).join('');
  const xl = `<text x="${P.l}" y="${H - 6}" class="gg-x">${esc(axisAge(x0))}</text>${x1 > x0 ? `<text x="${W - P.r}" y="${H - 6}" class="gg-x" text-anchor="end">${esc(axisAge(x1))}</text>` : ''}`;
  return `<svg viewBox="0 0 ${W} ${H}" class="gg-svg" role="img" aria-label="${esc(unit)} over time">${grid}<path d="${path}" class="gg-line"/>${dots}${xl}</svg>`;
}
function renderCharts(app) {
  const ms = measurements(S.entries).slice().reverse(); // oldest first
  const block = ([f, label, conv, unit, fmt]) => {
    const pts = ms.filter(m => m[f] != null).map(m => ({ t: m.start, v: m[f] }));
    const last = pts[pts.length - 1];
    return `<div class="panel gg"><div class="gg-head"><b>${label}</b>${last ? `<span>${esc(fmt(last.v))} · ${esc(axisAge(last.t))}</span>` : ''}</div>
      ${pts.length >= 2 ? graph(pts, conv, unit()) : `<p class="fine" style="margin:6px 0 0">${pts.length ? 'One measurement so far: the graph starts with the second.' : 'No measurements yet.'}</p>`}</div>`;
  };
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">${pageTopG('Growth graphs', `${ms.length} measurement${ms.length === 1 ? '' : 's'}${birthT() ? ' · by age' : ''}`)}
    ${FIELDS.map(block).join('')}
    <p class="fine">Each dot is one measurement from the Growth page. ${birthT() ? 'Along the bottom: the baby\'s age.' : 'Add the birth date in Settings to see the baby\'s age along the bottom.'}</p>
  </div>`;
}
const pageTopG = (t, sub) => `<div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>${esc(t)}</h1><div class="sub">${esc(sub)}</div></div></div>`;

// ---------- Add a measurement ----------
// Labels and examples for the boxes, in this phone's units.
const U = () => imperial()
  ? { w: 'lb', wMode: 'text', wEg: '9 lb 1 oz', l: 'in', lEg: '21.9', hEg: '14.8' }
  : { w: 'kg', wMode: 'decimal', wEg: '4.12', l: 'cm', lEg: '55.5', hEg: '37.5' };
// A stored number shown back in a box, in this phone's units.
const wBox = g => g == null ? '' : imperial() ? `${Math.floor(g / 28.3495 / 16)} lb ${Math.round(g / 28.3495 % 16)} oz` : (g / 1000).toFixed(2);
const lBox = c => c == null ? '' : imperial() ? Number((c / 2.54).toFixed(1)) : c;
const today = () => toInput(Date.now()).slice(0, 10);

function addBody() {
  const d = S.sheet.draft;
  return `<div class="sheet-title"><h2>Add measurement</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <label class="field"><span>Date</span><input type="date" id="gr-date" value="${esc(d.date)}" max="${today()}"></label>
    <label class="field"><span>Weight (${U().w})</span><input id="gr-weight" inputmode="${U().wMode}" value="${esc(d.weight)}" placeholder="e.g. ${U().wEg}" autocomplete="off"></label>
    <label class="field"><span>Length (${U().l})</span><input id="gr-length" inputmode="decimal" value="${esc(d.length)}" placeholder="e.g. ${U().lEg}" autocomplete="off"></label>
    <label class="field"><span>Head size (${U().l})</span><input id="gr-head" inputmode="decimal" value="${esc(d.head)}" placeholder="e.g. ${U().hEg}" autocomplete="off"></label>
    <div class="section-label">Measured at</div>
    <div class="timeline-chips">${PLACES.map(([k, l]) => `<button class="chip ${d.place === k ? 'on' : ''}" data-gplace="${k}">${l}</button>`).join('')}</div>
    <p class="fine" style="margin:4px 0 12px">Fill in only what was measured. You can add a note afterwards.</p>
    <div class="btn-row"><button class="btn primary" data-act="savegrowth">Save</button></div>`;
}

// Keeps what's typed when the card redraws (e.g. after picking Home).
function keepAdd() {
  const d = S.sheet?.draft;
  if (!d || !$('#gr-weight')) return;
  d.date = $('#gr-date').value; d.weight = $('#gr-weight').value; d.length = $('#gr-length').value; d.head = $('#gr-head').value;
}

// A measurement from today gets the time now; one from an earlier day gets 12:00 that day.
export function startFor(date, now = Date.now()) {
  if (!date || date >= toInput(now).slice(0, 10)) return now;
  return fromInput(`${date}T12:00`);
}

function saveAdd() {
  keepAdd();
  const d = S.sheet.draft;
  const weightG = parseWeight(d.weight), lengthCm = parseCm(d.length), headCm = parseCm(d.head);
  if (Number.isNaN(weightG)) return toast(`Weight looks wrong. Type it in ${U().w}, e.g. ${U().wEg}`, []);
  if (Number.isNaN(lengthCm)) return toast(`Length looks wrong. Type it in ${U().l}, e.g. ${U().lEg}`, []);
  if (Number.isNaN(headCm)) return toast(`Head size looks wrong. Type it in ${U().l}, e.g. ${U().hEg}`, []);
  if (weightG == null && lengthCm == null && headCm == null) return toast('Type at least one number', []);
  closeSheet();
  const m = { weightG, lengthCm, headCm };
  logEntry({ type: 'growth', start: startFor(d.date), ...m, place: d.place }, { toastText: `Saved · ${summary(m)}`, extra: () => [] });
}

const newDraft = () => {
  const last = measurements(S.entries)[0];
  return { date: today(), weight: '', length: '', head: '', place: last?.place || 'clinic' };
};

// ---------- The module ----------
export default {
  id: 'growth', name: 'Growth', emoji: '📏', group: 'Health', defaultOn: true,
  about: 'Weight, length and head size after each check-up, with the change since last time.',
  owns: e => e.type === 'growth',
  filter: ['growth', '📏 Growth', 60],
  describe: e => ({ ic: '📏', what: `Growth · ${summary(e)}` }),
  edit: d => ({
    title: 'Edit growth',
    hasEnd: false,
    extra: `<label class="field"><span>Weight (${U().w})</span><input id="ed-weight" inputmode="${U().wMode}" value="${wBox(d.weightG)}" autocomplete="off"></label>
      <label class="field"><span>Length (${U().l})</span><input id="ed-length" inputmode="decimal" value="${lBox(d.lengthCm)}" autocomplete="off"></label>
      <label class="field"><span>Head size (${U().l})</span><input id="ed-head" inputmode="decimal" value="${lBox(d.headCm)}" autocomplete="off"></label>
      <label class="field"><span>Measured at</span><select id="ed-place">${PLACES.map(([k, l]) => `<option value="${k}" ${d.place === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`,
    keys: ['weightG', 'lengthCm', 'headCm', 'place'],
    beforeSave(x) {
      x.end = x.start;
      // A number that can't be right keeps the old value; an emptied box clears it.
      // An untouched box keeps the stored number exactly (no rounding drift through lb/in).
      const read = (id, parse, k, box) => { if (!$(id) || String($(id).value) === String(box(x[k]))) return; const v = parse($(id).value); if (!Number.isNaN(v)) x[k] = v; };
      read('#ed-weight', parseWeight, 'weightG', wBox); read('#ed-length', parseCm, 'lengthCm', lBox); read('#ed-head', parseCm, 'headCm', lBox);
      if ($('#ed-place')) x.place = $('#ed-place').value;
    },
  }),
  health: ctx => ({ order: 10, html: card(ctx) + nudgeHtml(ctx) }),
  // Arrange views: a handoff row when measured in the last 24 h, and the quick ＋ Measure button.
  hand: ({ list, now }) => { const m = measurements(list)[0]; return m && inDay(m.start, now) ? { order: 30, html: hrow('var(--sleep)', `📏 <b>${esc(summary(m))}</b> <span class="m">· measured today</span>`, m.by) } : ''; },
  quick: () => qbtn('＋ Measure', 'data-act="addgrowth"'),
  settings: () => `<div class="panel"><h3>Remind me to measure</h3>
    <p>A soft line under Growth on the Health tab when it's been a while. No pop-ups, nothing on Today.</p>
    <div class="timeline-chips wrap">${NUDGE.map(([v, l]) => `<button class="chip ${nudgeMode() === v ? 'on' : ''}" data-gnudge="${v}">${l}</button>`).join('')}</div>
    <p class="fine">By age: every 2 weeks under 6 months, then monthly. No scale at home? Pick "Only after check-ups": it asks for the numbers after a doctor visit. Shared by both phones.</p></div>`, // its line on the Health tab (first, like the mockup)
  watch: () => db.watchGrowth(({ list }) => { S.growth = list; render(); }),
  views: { growth: renderPage, growthcharts: renderCharts },
  reportrow: ({ list }) => { const n = measurements(list).length; return { order: 15, html: navRow('growthcharts', '📈', 'Growth graphs', n ? 'Weight, length and head, by age' : 'Add measurements on the Growth page') }; },
  sheets: { growthadd: { body: addBody, keep: keepAdd } },
  actions: {
    addgrowth: () => openSheet('growthadd', { draft: newDraft() }),
    savegrowth: () => saveAdd(),
  },
  tap(ds) {
    if (ds.gnudge != null) { setGoal('growNudge', +ds.gnudge); render(); return true; }
    if (ds.gnot) { const mode = nudgeMode(); store.set('growHide', String(Date.now() + (mode === -1 ? 30 : everyDays(mode, Date.now())) * L.DAY)); render(); return true; }
    if (ds.gplace) { keepAdd(); S.sheet.draft.place = ds.gplace; drawSheet(); return true; }
    if (ds.gedit) {
      // Older measurements aren't in the live week, so open the edit card from the all-time list.
      const m = measurements(S.entries).find(x => x.id === ds.gedit);
      if (m) openSheet('edit', { id: m.id, draft: { ...m }, focusNote: false, confirmDelete: false });
      return true;
    }
    return false;
  },
};
