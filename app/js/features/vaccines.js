// Vaccines: the parents choose which vaccines to give; the app keeps the dates and what's been given.
//
// Two kinds of data, like Supplement:
// - The plan, one per vaccine, in the "vaccines" collection: name, when (ageM = months after birth, or an
//   exact date "YYYY-MM-DD"), note, key (which suggestion it came from, if any), deleted. It starts EMPTY:
//   Sergio and Ana Rita add the ones they decide on (Sergio, 2026-12-04).
// - Each vaccine given is a record (type 'vaccine') with vacId, name and place (clinic | home) copied in,
//   so the history still reads right if the plan is renamed or deleted. Given doses are months apart, so this
//   feature listens to every one ever (db.watchType), not just the live week.
//
// SUGGESTIONS below are only offered to pick from in the Add card. They follow the UAE national schedule as
// published in 2026 guides; sources disagree on a few ages (PCV dose 3: 6 or 18 months; OPV), so the card says
// to check with the pediatrician and every age can be changed after adding.
//
// Health tab: a "Vaccines" row with what's next. Its page lists the plan (to do, then given).
// Today: "Coming up" lines for vaccines due in the next 14 days or overdue (part soon(ctx)).

import * as L from '../logic.js';
import * as db from '../db.js';
import { fab, hrow, inDay } from './kit.js';
import { S, $, esc, toast, logEntry, closeSheet, drawSheet, openSheet, render, toInput, fromInput, askDocBox, noteFold, store } from '../core.js';
import { defineOptions, opt } from '../opts.js';
import { isOn } from '../features.js';

export const SOON_DAYS = 14;
// Vaccines settings → Show "due soon" from (both phones): 2 weeks (default) or 1 month before, on Coming up.
export const soonDays = () => +opt('vaccines', 'soon') || SOON_DAYS;
export const PLACES = [['clinic', 'Clinic'], ['home', 'Home']];
const placeName = p => PLACES.find(x => x[0] === p)?.[1] || '';

// [key, name, months after birth, note]
export const SUGGESTIONS = [
  ['bcg', 'BCG (tuberculosis)', 0, ''],
  ['hepb1', 'Hepatitis B, dose 1', 0, 'Within 24 hours of birth'],
  ['rsv', 'RSV antibody', 0, 'For babies born September to March'],
  ['hexa1', 'Hexavalent, dose 1', 2, 'DTaP, Hib, polio (IPV), Hepatitis B'],
  ['pcv1', 'Pneumococcal (PCV), dose 1', 2, ''],
  ['rota1', 'Rotavirus, dose 1', 2, 'Drops by mouth'],
  ['hexa2', 'Hexavalent, dose 2', 4, 'DTaP, Hib, polio (IPV), Hepatitis B'],
  ['pcv2', 'Pneumococcal (PCV), dose 2', 4, ''],
  ['rota2', 'Rotavirus, dose 2', 4, 'Drops by mouth'],
  ['penta3', 'Pentavalent, dose 3', 6, 'DTaP, Hib, Hepatitis B'],
  ['opv1', 'Polio drops (OPV)', 6, ''],
  ['flu', 'Flu (influenza)', 6, 'Then once a year'],
  ['mmr1', 'MMR, dose 1', 12, 'Measles, mumps, rubella'],
  ['var1', 'Chickenpox (varicella), dose 1', 12, ''],
  ['menacwy', 'Meningococcal ACWY', 12, ''],
  ['hepa', 'Hepatitis A', 12, 'Not in the national schedule; private clinics offer it'],
  ['dtap18', 'DTaP-Hib-IPV booster', 18, ''],
  ['opv2', 'Polio drops (OPV) booster', 18, ''],
  ['pcv3', 'Pneumococcal (PCV), dose 3', 18, 'Some clinics give it at 6 months'],
  ['mmr2', 'MMR, dose 2', 18, ''],
  ['dtap5', 'DTaP-IPV booster', 60, 'School entry'],
  ['opv3', 'Polio drops (OPV) booster 2', 60, ''],
  ['var2', 'Chickenpox (varicella), dose 2', 60, ''],
];
export const AGES = [0, 2, 4, 6, 9, 12, 15, 18, 24, 60];
export const ageLabel = m => (m === 0 ? 'At birth' : m % 12 === 0 && m >= 24 ? `${m / 12} years` : `${m} months`);

// ---------- Dates ----------
const dateText = (t, year = true) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });
const today = () => toInput(Date.now()).slice(0, 10);

// When a vaccine is due (start of that day), or null (age-based and no birth date yet).
export function dueAt(v, birth = S.baby?.birth) {
  if (v.date) return L.startOfDay(fromInput(`${v.date}T12:00`));
  if (v.ageM == null || !birth) return null;
  const d = new Date(`${birth}T00:00`);
  d.setMonth(d.getMonth() + v.ageM);
  return L.startOfDay(d.getTime());
}
const daysUntil = (t, now) => Math.round((t - L.startOfDay(now)) / L.DAY);
// "today", "tomorrow", "in 12 days", "yesterday", "5 days ago"
export function relDays(n) {
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}

// ---------- The plan ----------
// Given doses: the all-time list plus any just logged here that it hasn't seen yet. Newest first.
export function doses(list = [], all = S.vacDoses || []) {
  const byId = new Map(all.map(e => [e.id, e]));
  for (const e of list) if (e.type === 'vaccine' && !byId.has(e.id)) byId.set(e.id, e);
  return L.visible([...byId.values()].filter(e => e.type === 'vaccine')).sort((a, b) => b.start - a.start);
}

// Every planned vaccine with its due date, status and the dose that was given (if any).
// status: 'given' | 'overdue' | 'soon' (within 14 days) | 'later' | 'nodate'. To do first (by date), then given.
export function plan(list = [], now = Date.now(), { vaccines = S.vaccines, birth = S.baby?.birth, given = doses(list) } = {}) {
  const rows = vaccines.filter(v => !v.deleted).map(v => {
    const dose = given.find(e => e.vacId === v.id) || null, due = dueAt(v, birth);
    const n = due == null ? null : daysUntil(due, now);
    const status = dose ? 'given' : n == null ? 'nodate' : n < 0 ? 'overdue' : n <= soonDays() ? 'soon' : 'later';
    // An upcoming Vaccines visit that has this vaccine ticked (Doctor visits → Type Vaccines).
    const visit = dose ? null : (S.visits || []).filter(e => !e.deleted && e.start > now && (e.vacIds || []).includes(v.id)).sort((a, b) => a.start - b.start)[0] || null;
    return { ...v, due, days: n, dose, status, visit };
  });
  series(rows, now);
  const todo = rows.filter(r => !r.dose).sort((a, b) => (a.due ?? Infinity) - (b.due ?? Infinity) || (a.createdAt || 0) - (b.createdAt || 0));
  const done = rows.filter(r => r.dose).sort((a, b) => b.dose.start - a.dose.start);
  return [...todo, ...done];
}

// Doses of one vaccine ("MenB, dose 1", "MenB, dose 2"): a later dose keeps its distance from the one before
// (persona round 3: dose 1 overdue while dose 2 still said "in 5 days"). The distance is the gap between their planned
// dates. Dose 1 not given yet: dose 2 waits ('after', not on Coming up). Dose 1 given late: dose 2 moves by as much.
export const doseOf = name => { const m = /^(.*?)[,\s]*dose\s*(\d+)\s*$/i.exec(name || ''); return m ? { base: m[1].trim().toLowerCase(), n: +m[2] } : null; };
function series(rows, now) {
  const key = r => doseOf(r.name);
  for (const r of rows.filter(x => !x.dose && key(x)).sort((a, b) => key(a).n - key(b).n)) {
    const k = key(r); if (k.n < 2) continue;
    const prev = rows.find(x => key(x)?.base === k.base && key(x).n === k.n - 1); if (!prev) continue;
    const gap = r.due != null && prev.due != null ? Math.max(0, r.due - prev.due) : null; if (gap == null) continue;
    if (!prev.dose) { // still to give: dose 2 waits for it
      const from = prev.status === 'after' ? prev.due : Math.max(prev.due, L.startOfDay(now));
      Object.assign(r, { due: from + gap, days: daysUntil(from + gap, now), status: r.visit ? r.status : 'after', after: prev.name, gapDays: Math.round(gap / L.DAY) });
      continue;
    }
    const due = Math.max(r.due, L.startOfDay(prev.dose.start) + gap);
    if (due !== r.due) { const n = daysUntil(due, now); Object.assign(r, { due, days: n, status: r.visit ? r.status : n < 0 ? 'overdue' : n <= soonDays() ? 'soon' : 'later', moved: true }); }
  }
}
const gapText = d => (d >= 56 && d % 7 ? `${Math.round(d / 30.4)} months` : d >= 14 && d % 7 === 0 ? `${d / 7} weeks` : `${d} day${d === 1 ? '' : 's'}`);

// What a vaccine's line says: "Overdue · was due 3 Feb (5 days ago)", "Due 12 Feb · in 8 days", "✓ Given 4 Feb · Clinic".
export function dueText(r) {
  if (r.dose) return `✓ Given ${dateText(r.dose.start)}${r.dose.place ? ` · ${placeName(r.dose.place)}` : ''}`;
  if (r.visit) return `Planned at the visit on ${dateText(r.visit.start, false)}${r.visit.location ? ` · ${r.visit.location}` : ''}`;
  if (r.status === 'nodate') return 'Add the birth date in Settings to see the date';
  if (r.status === 'after') return `${r.gapDays ? `${gapText(r.gapDays)} after` : 'After'} ${r.after} · about ${dateText(r.due, false)}`;
  if (r.status === 'overdue') return `Overdue · was due ${dateText(r.due)} (${relDays(r.days)})`;
  if (r.status === 'soon') return `Due ${dateText(r.due, false)} · ${relDays(r.days)}`;
  return `Due ${dateText(r.due)}`;
}

// ---------- Health tab ----------
function card({ list, now }) {
  const rows = plan(list, now), todo = rows.filter(r => !r.dose), given = rows.length - todo.length;
  const late = todo.filter(r => r.status === 'overdue').length, next = todo.find(r => r.status !== 'overdue' && r.status !== 'after' && r.due != null);
  let sub = 'Add the vaccines you choose';
  if (rows.length && !todo.length) sub = `All ${rows.length} given`;
  else if (late) sub = `${given} given · ${late} overdue`;
  else if (next) sub = `${given} given · next ${relDays(next.days)}`;
  else if (todo.length) sub = `${given} given · ${todo.length} to give`;
  const badge = late ? '<span class="badge late">overdue</span>' : next?.status === 'soon' ? '<span class="badge soon">soon</span>' : '';
  return { order: 30, html: `<button class="li vacline ${late ? 'late' : ''}" data-nav="vaccines"><span class="ic">💉</span><span class="m"><b>Vaccines</b>
    <small>${esc(sub)}</small></span>${badge}<span class="chev">›</span></button>` };
}

// ---------- Today: Coming up ----------
// One line per due day: overdue ones, then the next 14 days.
// After-vaccine watch (Extras, on): for 48 h after a vaccine, a Coming up line "Watch for fever" with 🌡️ Temp
// (Illness's temperature card). Medicine after vaccine (Extras, off): the medicines prescribed on that visit, only
// when the doctor wrote them there.
const WATCH_H = 48;
function watchItem(list, now) {
  if (!opt('vaccines', 'watch')) return null;
  const d = doses(list).find(e => e.start <= now && now - e.start < WATCH_H * 36e5); if (!d) return null;
  const left = Math.ceil((d.start + WATCH_H * 36e5 - now) / 36e5);
  const v = opt('vaccines', 'med') && d.visitId ? (S.visits || []).find(x => x.id === d.visitId && !x.deleted) : null;
  const rx = v ? (v.rx || []).filter(r => r && r.name).map(r => r.name) : [];
  return { order: -1, html: `<div class="remind watch"><span class="ic">💉</span><span class="m"><b>Watch for fever</b>
    <small>${esc(d.name || 'Vaccine')} given · ${left} h more${rx.length ? ` · 💊 ${esc(rx.join(', '))} as the doctor said` : ''}</small></span>
    ${isOn('illness') ? '<button class="chip vx-temp" data-act="addtemp">🌡️ Temp</button>' : ''}</div>` };
}
function soon({ list, now }) {
  const w = watchItem(list, now);
  return [...(w ? [w] : []), ...soonDue({ list, now })];
}
function soonDue({ list, now }) {
  const rows = plan(list, now).filter(r => r.status === 'overdue' || r.status === 'soon');
  const byDay = new Map();
  for (const r of rows) byDay.set(r.due, [...(byDay.get(r.due) || []), r]);
  return [...byDay.values()].map((rs, i) => {
    const r = rs[0], late = r.status === 'overdue';
    const ages = new Set(rs.map(x => x.date ? null : x.ageM));
    const title = rs.length > 1 && ages.size === 1 && !ages.has(null) ? `${ageLabel(r.ageM).replace(' months', '-month').replace('At birth', 'Birth')} vaccines` : rs.map(x => x.name).join(', ');
    const when = late ? `overdue · was due ${dateText(r.due, false)}` : `${relDays(r.days)} · ${dateText(r.due, false)}`;
    return { order: r.due, html: `<button class="remind ${late ? 'late' : ''}" data-nav="vaccines"><span class="ic">💉</span><span class="m"><b>${esc(title)}</b>
      <small>${esc(when)}${rs.length > 1 ? ` · ${rs.length} vaccines` : ''}</small></span><span class="chev">›</span></button>` };
  });
}

// ---------- Vaccines page ----------
// To give: 💉 tile, age tag, due date + how far off, small Edit + green ✓ Mark given on the right.
// Given: a green ✓ tile and line, folded under "Given N ›" (open or shut remembered on this phone).
const givenOpen = () => store.get('vacGiven') === '1';
const farOff = n => n == null ? '' : n < 0 ? '' : n < 14 ? relDays(n) : n < 60 ? `in ${Math.round(n / 7)} weeks` : `in ${Math.round(n / 30.44)} months`;
function vacRow(r) {
  const age = `<span class="tg pc role">${r.date ? 'Set date' : esc(ageLabel(r.ageM))}</span>`, note = r.note ? `<div class="nt">${esc(r.note)}</div>` : '';
  if (r.dose) return `<div class="vr vac-row given" data-vac-row="${r.id}"><span class="ictile">✓</span><div class="m"><div class="h"><b>${esc(r.name)}</b>${age}</div>
      <div class="due when">${esc(dueText(r).replace(/^✓ /, ''))}</div>${note}
      <div class="acts"><button class="act-r sm" data-vdose="${r.dose.id}">Edit given</button><button class="act-r sm" data-vac="${r.id}">Edit</button></div></div></div>`;
  const off = r.status === 'later' ? farOff(r.days) : '';
  return `<div class="vr vac-row ${r.status}" data-vac-row="${r.id}"><span class="ictile">💉</span><div class="m"><div class="h"><b>${esc(r.name)}</b>${age}</div>
      <div class="due when">${esc(dueText(r))}${off ? ` <span>· ${esc(off)}</span>` : ''}</div>${note}
      <div class="acts"><button class="act-r sm" data-vac="${r.id}">Edit</button><button class="act-r go" data-vgive="${r.id}">✓ Mark given</button></div></div></div>`;
}
function renderPage(app) {
  const rows = plan(S.entries), todo = rows.filter(r => !r.dose), done = rows.filter(r => r.dose), open = givenOpen();
  app.innerHTML = `<div class="screen rp-vaccines" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Vaccines</h1>
      <div class="sub">The ones you choose</div></div></div>${fab('addvac')}
    ${!rows.length ? `<div class="empty">No vaccines yet. Tap <b>+</b> to pick from the recommended ones or type your own.</div>`
      : `<div class="vx-prog"><div class="t"><b>${done.length} of ${rows.length}</b><span>given</span></div><div class="vac-bar"><span class="vx-fill" style="width:${Math.round(done.length / rows.length * 100)}%"></span></div>
      <small>${todo.length ? `Next: ${esc(todo[0].name)}` : 'All given 🎉'}</small></div>`}
    ${todo.length ? `<div class="section-label"><span class="sl-ic">💉</span>To give<span class="sl-n">${todo.length}</span></div>${todo.map(vacRow).join('')}` : ''}
    ${done.length ? `<button class="section-label fold-h" data-vacgiven aria-expanded="${open}"><span class="sl-ic">✅</span>Given<span class="sl-n">${done.length}</span><span class="chev">${open ? '⌄' : '›'}</span></button>${open ? done.map(vacRow).join('') : ''}` : ''}
    <p class="fine">Dates come from the birth date (Settings) or the exact date you set. Vaccines due in the next ${soonDays()} days or overdue show under "Coming up" on Today. Tap Given to open or fold the list.</p>
  </div>`;
}

// ---------- Add card: suggested ones to tick, or your own ----------
const planKeys = () => new Set(S.vaccines.filter(v => !v.deleted && v.key).map(v => v.key));

function whenChips(d, attr) {
  return `<div class="timeline-chips wrap">${AGES.map(m => `<button class="chip ${d.when === m ? 'on' : ''}" data-${attr}="${m}">${ageLabel(m)}</button>`).join('')}
    <button class="chip ${d.when === 'date' ? 'on' : ''}" data-${attr}="date">Exact date</button></div>
    ${d.when === 'date' ? `<label class="field"><span>Date</span><input type="date" id="vc-date" value="${esc(d.date || '')}"></label>` : ''}`;
}

function addBody() {
  const d = S.sheet.draft, have = planKeys();
  const groups = [...new Set(SUGGESTIONS.map(s => s[2]))].map(age => `<div class="vs-age">${ageLabel(age)}</div>
    <div class="vs-list">${SUGGESTIONS.filter(s => s[2] === age).map(([k, name, , note]) => have.has(k)
      ? `<div class="vs added"><span class="vs-box">✓</span><span class="vs-t"><b>${esc(name)}</b><small>Already added</small></span></div>`
      : `<button class="vs ${d.picked.includes(k) ? 'on' : ''}" data-vsug="${k}" aria-pressed="${d.picked.includes(k)}"><span class="vs-box">${d.picked.includes(k) ? '✓' : ''}</span>
          <span class="vs-t"><b>${esc(name)}</b>${note ? `<small>${esc(note)}</small>` : ''}</span></button>`).join('')}</div>`).join('');
  const n = d.picked.length + (d.name.trim() ? 1 : 0);
  return `<div class="sheet-title"><h2>Add vaccines</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <div class="section-label">Your own</div>
    <label class="field"><span>Name</span><input id="vc-name" value="${esc(d.name)}" placeholder="e.g. Hepatitis A, dose 2" autocomplete="off"></label>
    <div class="flabel">When</div>${whenChips(d, 'vwhen')}
    ${opt('vaccines', 'from') === 'none' ? '' : `<div class="section-label">Or pick from the recommended</div>
    <p class="fine">UAE national schedule, with the usual age. Clinics can differ: check the ages with your pediatrician. You can change any age after adding.</p>
    ${groups}`}
    <div class="btn-row sticky-save"><button class="btn primary" data-act="savevac">${n ? `Add ${n}` : 'Add'}</button></div>`;
}

function keepAdd() {
  const d = S.sheet?.draft;
  if (!d) return;
  if ($('#vc-name')) d.name = $('#vc-name').value;
  if ($('#vc-date')) d.date = $('#vc-date').value;
  if ($('#vc-note')) d.note = $('#vc-note').value;
  if ($('#askdoc')) d.askDoc = $('#askdoc').checked;
}

const whenFields = d => (d.when === 'date' ? { ageM: null, date: d.date } : { ageM: d.when, date: '' });

function saveAdd() {
  keepAdd();
  const d = S.sheet.draft, now = Date.now(), add = [];
  for (const k of d.picked) {
    const s = SUGGESTIONS.find(x => x[0] === k);
    if (s) add.push({ name: s[1], ageM: s[2], date: '', note: s[3], key: k });
  }
  if (d.name.trim()) {
    if (d.when === 'date' && !d.date) return toast('Pick the date first', []);
    add.push({ name: d.name.trim(), ...whenFields(d), note: '', key: null });
  }
  if (!add.length) return toast('Tick a vaccine or type a name', []);
  add.forEach((v, i) => db.saveVaccine(db.newVaccineId(), { ...v, deleted: false, createdAt: now + i, by: S.me }));
  closeSheet();
  toast(add.length === 1 ? `${add[0].name} added` : `${add.length} vaccines added`, []);
}

// ---------- Edit card (name, when, note, delete) ----------
function editBody() {
  const d = S.sheet.draft;
  return `<div class="sheet-title"><h2>Edit vaccine</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <label class="field"><span>Name</span><input id="vc-name" value="${esc(d.name)}" autocomplete="off"></label>
    <div class="flabel">When</div>${whenChips(d, 'vewhen')}
    <label class="field"><span>Note</span><textarea id="vc-note" placeholder="e.g. which clinic, brand">${esc(d.note || '')}</textarea></label>${askDocBox(d.askDoc, { noteId: 'vc-note', mile: false })}
    <div class="btn-row"><button class="dellink ${S.sheet.confirmDelete ? 'sure' : ''}" data-act="delvac">${S.sheet.confirmDelete ? 'Tap again to remove' : 'Remove'}</button>
      <button class="btn primary" data-act="saveeditvac">Save</button></div>`;
}

function saveEdit() {
  keepAdd();
  const d = S.sheet.draft;
  if (!d.name.trim()) return toast('Add a name first', []);
  if (d.when === 'date' && !d.date) return toast('Pick the date first', []);
  db.saveVaccine(d.id, { name: d.name.trim(), ...whenFields(d), note: (d.note || '').trim(), askDoc: !!d.askDoc });
  closeSheet();
  toast('Saved', []);
}

// ---------- Mark given ----------
function giveBody() {
  const d = S.sheet.draft;
  return `<div class="sheet-title"><h2>${esc(d.name)}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <label class="field"><span>Given on</span><input type="date" id="vg-date" value="${esc(d.date)}" max="${today()}"></label>
    <div class="flabel">Where</div>
    <div class="timeline-chips">${PLACES.map(([k, l]) => `<button class="chip ${d.place === k ? 'on' : ''}" data-vplace="${k}">${l}</button>`).join('')}</div>
    ${noteFold(`<label class="field"><span>Note (optional)</span><textarea id="vg-note" placeholder="e.g. batch number, any reaction">${esc(d.note)}</textarea></label>${askDocBox(d.askDoc, { noteId: 'vg-note', mile: false })}`, !!(d.note || d.askDoc))}
    <div class="btn-row"><button class="btn primary give" data-act="savegive">✓ Mark given</button></div>`;
}

function keepGive() {
  const d = S.sheet?.draft;
  if (!d || !$('#vg-date')) return;
  d.date = $('#vg-date').value; d.note = $('#vg-note').value; d.askDoc = !!$('#askdoc')?.checked;
}

// Given today: the time now. An earlier day: 12:00 that day.
export function startFor(date, now = Date.now()) {
  if (!date || date >= toInput(now).slice(0, 10)) return now;
  return fromInput(`${date}T12:00`);
}

function saveGive() {
  keepGive();
  const d = S.sheet.draft;
  closeSheet();
  logEntry({ type: 'vaccine', vacId: d.vacId, name: d.name, place: d.place, start: startFor(d.date), note: d.note.trim(), askDoc: !!d.askDoc },
    { toastText: `${d.name} given`, extra: () => [] });
}

// ---------- The module ----------
export default {
  id: 'vaccines', name: 'Vaccines', emoji: '💉', group: 'Health', defaultOn: true,
  about: 'The vaccines you choose, with due dates from the birth date and what has been given.',
  owns: e => e.type === 'vaccine',
  filter: ['vaccine', '💉 Vaccines', 65],
  describe: e => ({ ic: '💉', what: `${e.name || 'Vaccine'} given${e.place ? ` · ${placeName(e.place)}` : ''}` }),
  edit: d => ({
    title: 'Edit vaccine given',
    hasEnd: false,
    extra: `<label class="field"><span>Where</span><select id="ed-vplace">${PLACES.map(([k, l]) => `<option value="${k}" ${d.place === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`,
    keys: ['place'],
    beforeSave(x) { x.end = x.start; if ($('#ed-vplace')) x.place = $('#ed-vplace').value; },
  }),
  health: card,
  options: defineOptions('vaccines', [
    { id: 'from', part: 'rule', kind: 'chips', label: 'Suggestions from', def: 'uae', choices: [['uae', 'UAE schedule'], ['none', 'None']],
      note: 'What the Add card offers to tick. Your own list is never changed.' },
    { id: 'soon', part: 'rule', kind: 'chips', label: 'Show "due soon" from', def: 14, choices: [[14, '2 weeks'], [30, '1 month']], note: 'Before the due date, on Coming up (Today and Health).' },
    { id: 'watch', part: 'extra', kind: 'switch', label: 'After-vaccine watch', def: true,
      note: 'For 48 h after a vaccine: "Watch for fever" on Coming up, with 🌡️ Temp to log a temperature.' },
    { id: 'med', part: 'extra', kind: 'switch', label: 'Medicine after vaccine', def: false,
      note: 'Shows the medicines prescribed on that visit on the watch line. Only what the doctor wrote: the app never suggests a medicine.' },
  ]),
  // Arrange views: Health handoff rows for vaccines overdue now, and any given in the last 24 h.
  hand: ({ list, now }) => {
    const rows = plan(list, now), late = rows.filter(r => !r.dose && r.status === 'overdue'), given = rows.filter(r => r.dose && inDay(r.dose.start, now));
    const out = given.map(r => ({ order: 50, html: hrow('var(--ok)', `💉 ${esc(r.name)} <b>given</b>`, r.dose.by) }));
    if (late.length) out.push({ order: 51, html: hrow('var(--warn)', `💉 ${esc(late[0].name)} <b>overdue</b>${late.length > 1 ? ` <span class="m">· +${late.length - 1} more</span>` : ''}`) });
    return { items: out };
  },
  soon,
  watch: () => {
    const a = db.watchVaccines(({ list }) => { S.vaccines = list; render(); });
    const b = db.watchType('vaccine', ({ list }) => { S.vacDoses = list; render(); });
    return () => { a?.(); b?.(); };
  },
  views: { vaccines: renderPage },
  sheets: { vacadd: { body: addBody, keep: keepAdd }, vacedit: { body: editBody, keep: keepAdd }, vacgive: { body: giveBody, keep: keepGive } },
  actions: {
    addvac: () => openSheet('vacadd', { draft: { picked: [], name: '', when: 2, date: '' } }),
    savevac: () => saveAdd(),
    saveeditvac: () => saveEdit(),
    savegive: () => saveGive(),
    delvac: () => {
      if (!S.sheet.confirmDelete) { keepAdd(); S.sheet.confirmDelete = true; return drawSheet(); }
      const { id, name } = S.sheet.draft;
      db.saveVaccine(id, { deleted: true }); closeSheet();
      toast(`${name} removed`, [{ label: 'Undo', fn: () => db.saveVaccine(id, { deleted: false }) }]);
    },
  },
  tap(ds) {
    if (ds.vacgiven != null) { store.set('vacGiven', givenOpen() ? '0' : '1'); render(); return true; }
    if (ds.vsug) { keepAdd(); const p = S.sheet.draft.picked; S.sheet.draft.picked = p.includes(ds.vsug) ? p.filter(x => x !== ds.vsug) : [...p, ds.vsug]; drawSheet(); return true; }
    if (ds.vwhen || ds.vewhen) { keepAdd(); const w = ds.vwhen || ds.vewhen; S.sheet.draft.when = w === 'date' ? 'date' : +w; drawSheet(); return true; }
    if (ds.vplace) { keepGive(); S.sheet.draft.place = ds.vplace; drawSheet(); return true; }
    if (ds.vac) {
      const v = S.vaccines.find(x => x.id === ds.vac);
      if (v) openSheet('vacedit', { draft: { ...v, when: v.date ? 'date' : v.ageM ?? 2, date: v.date || '', note: v.note || '' }, confirmDelete: false });
      return true;
    }
    if (ds.vdose) {
      // Older doses aren't in the live week, so open the edit card from the all-time list.
      const e = doses(S.entries).find(x => x.id === ds.vdose);
      if (e) openSheet('edit', { id: e.id, draft: { ...e }, focusNote: false, confirmDelete: false });
      return true;
    }
    if (ds.vgive) {
      const v = S.vaccines.find(x => x.id === ds.vgive);
      if (v) openSheet('vacgive', { draft: { vacId: v.id, name: v.name, date: today(), place: 'clinic', note: '' } });
      return true;
    }
    return false;
  },
};
