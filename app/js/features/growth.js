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
import { S, $, esc, toast, logEntry, closeSheet, drawSheet, openSheet, render, toInput, fromInput } from '../core.js';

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

// ---------- Growth page ----------
function renderPage(app) {
  const ms = measurements(S.entries);
  const line = (m, i, f, label) => {
    if (m[f] == null) return '';
    const c = change(ms, i, f), perDay = f === 'weightG' && c?.days ? ` · ${sign(c.d)}${Math.round(Math.abs(c.d) / c.days)} g a day` : '';
    const val = f === 'weightG' ? kg(m[f]) : cm(m[f]);
    return `<div class="gr-line"><span>${label}</span><b>${val}</b>${c ? `<small>${deltaText(f, c.d)} in ${c.days} d${perDay}</small>` : ''}</div>`;
  };
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Growth</h1></div>
      <button class="btn primary" data-act="addgrowth">+ Add</button></div>
    ${ms.map((m, i) => `<button class="contact gr-row" data-gedit="${m.id}"><div class="head"><span class="name">${esc(dateText(m.start))}</span>
        <span class="role">${esc([placeName(m.place), m.by].filter(Boolean).join(' · '))}</span></div>
        ${line(m, i, 'weightG', 'Weight')}${line(m, i, 'lengthCm', 'Length')}${line(m, i, 'headCm', 'Head')}
        ${m.note ? `<div class="note">${esc(m.note)}</div>` : ''}</button>`).join('')
      || `<div class="empty">No measurements yet. After a check-up, add what the doctor read out.</div>`}
    <p class="fine">Newest first. Each change is since the measurement before it. Tap one to fix or delete it. Charts come later with Reports.</p>
  </div>`;
}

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
  health: ctx => ({ order: 10, html: card(ctx) }), // its line on the Health tab (first, like the mockup)
  watch: () => db.watchGrowth(({ list }) => { S.growth = list; render(); }),
  views: { growth: renderPage },
  sheets: { growthadd: { body: addBody, keep: keepAdd } },
  actions: {
    addgrowth: () => openSheet('growthadd', { draft: newDraft() }),
    savegrowth: () => saveAdd(),
  },
  tap(ds) {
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
