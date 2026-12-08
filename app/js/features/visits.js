// Doctor visits: past check-ups (what the doctor said) and upcoming appointments, in one list of records.
//
// Each visit is a record (type 'visit') in "entries": start = its date and time (12:00 when no time),
// time ("HH:MM" or ''), kind ('checkup' | 'sick' | 'vaccines' | 'other'), title ("1-month check-up"),
// doctor (from Contacts or typed), location, confirmed (future visits: Planned until ticked), note.
// A visit dated in the future is an upcoming appointment. Older records may still carry nextDate/nextTime
// (the earlier "next appointment" field); those still show as upcoming.
// Visits are weeks apart, so the feature listens to every one ever (db.watchType).
//
// Health tab: "Doctor visits · Last: 1-month check-up · 3 weeks ago". Its page has two folds: Past
// appointments (cards) and Upcoming appointments (rows with a Planned / Confirmed pill).
// Coming up (Today and Health): the next appointment, by its title, from 14 days before until the day itself.

import * as db from '../db.js';
import { plan as vacPlan, doses as vacDoses } from './vaccines.js';
import { S, $, esc, toast, closeSheet, drawSheet, openSheet, render, logEntry } from '../core.js';
import { today, startFor, dayOf, dateText, daysFromNow, relDays, agoText, allOf, chips, healthRow, remindCard, pageTop, delBtn } from './kit.js';

export const KINDS = [['checkup', 'Check-up'], ['sick', 'Sick visit'], ['vaccines', 'Vaccines'], ['other', 'Other']];
const kindName = k => KINDS.find(x => x[0] === k)?.[1] || 'Visit';
export const SOON_DAYS = 14;

export const visits = (list = S.entries) => allOf('visit', list, S.visits || []);
const titleOf = v => v.title || kindName(v.kind);

// Upcoming = visits dated in the future (new style), plus a legacy "next appointment" typed on an old visit.
const atOf = v => v.start;
export function upcoming(list = S.entries, now = Date.now()) {
  const vs = visits(list), out = vs.filter(v => atOf(v) > now).map(v => ({ at: atOf(v), from: v, title: titleOf(v), location: v.location || '', confirmed: !!v.confirmed, time: v.time || '' }));
  for (const v of vs.filter(v => v.nextDate)) {
    const at = new Date(`${v.nextDate}T${v.nextTime || '12:00'}`).getTime();
    if (at > now - L_DAY && !vs.some(x => x.start > v.start && daysFromNow(x.start, at) >= 0)) out.push({ at, from: v, title: 'Next appointment', location: '', confirmed: false, time: v.nextTime || '', legacy: true });
  }
  return out.sort((a, b) => a.at - b.at);
}
export function nextAppointment(list = S.entries, now = Date.now()) {
  const n = upcoming(list, now)[0];
  return n ? { ...n, days: daysFromNow(n.at, now), doctor: n.from.doctor || '' } : null;
}
const L_DAY = 864e5;
const past = (list = S.entries, now = Date.now()) => visits(list).filter(v => atOf(v) <= now);
const whenText = (at, time, year = true) => `${dateText(at, year)}${time ? ` at ${time}` : ''}`;
const pill = c => `<span class="vpill ${c ? 'ok' : ''}">${c ? 'Confirmed' : 'Planned'}</span>`;

// ---------- Health tab ----------
function card({ list, now }) {
  const last = past(list, now)[0];
  const sub = !last ? "Add a visit after a check-up" : `Last: ${titleOf(last)} · ${agoText(last.start, now)}`;
  return { order: 20, html: healthRow('visits', '🩺', 'Doctor visits', sub) };
}

// ---------- Coming up ----------
function soon({ list, now }) {
  const n = next => next && next.days <= SOON_DAYS;
  const next = nextAppointment(list, now);
  if (!n(next)) return '';
  return { order: next.at, html: remindCard('visits', '🩺', next.title,
    `${relDays(next.days)} · ${whenText(next.at, next.time, false)}${next.location ? ` · ${next.location}` : ''}`) };
}

// ---------- To ask the doctor ----------
// Notes ticked "🩺 Ask the doctor" (any record, any day) gather here until ticked as discussed (askDone).
const SRC = { feed: 'Feed', diaper: 'Diaper', sleep: 'Sleep', pump: 'Pumping', illness: 'Illness', allergy: 'Allergy' };
const srcOf = e => (e.type === 'feed' ? (e.kind === 'bottle' ? 'Bottle' : 'Breast feed') : SRC[e.type] || 'Note');
// Allergies and illnesses are kept apart from records (their own lists), so their ticked notes join here too.
const itemAsks = () => [
  ...(S.allergies || []).map(a => ({ ...a, type: 'allergy', coll: 'allergies', start: a.createdAt || 0 })),
  ...(S.illnesses || []).map(i => ({ ...i, type: 'illness', coll: 'illnesses', start: i.createdAt || startFor(i.startDay) })),
];
export const asks = () => [...(S.asks || []), ...itemAsks()].filter(e => !e.deleted && e.askDoc && !e.askDone && e.note).sort((a, b) => a.start - b.start);
export const askLine = e => `${srcOf(e)} · ${dateText(e.start, false)} · ${e.by || ''}`.replace(/ · $/, '');
function askBox(forWhat) {
  const qs = asks();
  if (!qs.length) return '';
  return `<div class="askbox"><b>🩺 To ask the doctor · ${qs.length}</b>${forWhat ? `<small class="muted">${esc(forWhat)}</small>` : ''}
    ${qs.map(e => `<label class="check askq"><input type="checkbox" data-askdone="${e.id}" ${e.coll ? `data-askcoll="${e.coll}"` : ''}><span>${esc(e.note)}<small>${esc(askLine(e))}</small></span></label>`).join('')}
    <small class="muted">Tick when discussed. Also in the Pediatrician report.</small></div>`;
}

// ---------- Visits page ----------
function renderPage(app) {
  const now = Date.now(), up = upcoming(S.entries, now), ps = past(S.entries, now), open = S.visitFold ||= { past: true, up: true };
  const upRow = u => `<button class="vrow" data-visit="${u.from.id}"><span class="m"><b>${esc(u.title)}</b>
      <small>${esc(relDays(daysFromNow(u.at, now)))} · ${esc(whenText(u.at, u.time))}${u.location ? ` · ${esc(u.location)}` : ''}</small></span>${u.legacy ? '' : pill(u.confirmed)}</button>`;
  const pastCard = v => `<button class="contact rec-row" data-visit="${v.id}"><div class="head"><span class="name">${esc(titleOf(v))}</span>
        <span class="role">${esc(whenText(v.start, v.time))}</span></div>
        <div class="when">${esc([kindName(v.kind), v.doctor, v.location].filter(Boolean).join(' · '))}</div>
        ${v.note ? `<div class="note">${esc(v.note)}</div>` : ''}</button>`;
  const fold = (k, title, n, inner) => `<button class="vfold" data-vfold="${k}" aria-expanded="${open[k]}"><b>${title}</b><span>${n}</span><span class="chev">${open[k] ? '▴' : '▾'}</span></button>
    ${open[k] ? inner : ''}`;
  const inUp = up.length && open.up, ups = up.map(upRow);
  if (inUp) ups[0] += askBox('');
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">${pageTop('Doctor visits', `${ps.length} past · ${up.length} upcoming`, 'addvisit')}
    ${inUp ? '' : askBox(up.length ? `For ${up[0].title}, ${whenText(up[0].at, up[0].time, false)}` : 'For your next visit')}
    ${fold('past', 'Past appointments', ps.length, ps.map(pastCard).join('') || '<div class="empty">No visits yet.</div>')}
    ${fold('up', 'Upcoming appointments', up.length, `<div class="list">${ups.join('')}</div>` + (up.length ? '' : '<div class="empty">Nothing booked.</div>'))}
    <p class="fine">Add any visit with its date and time: a past date files it under Past, a future one under Upcoming. Upcoming visits start as Planned; tick Confirmed once the clinic confirms. The next one shows under "Coming up" on Today from ${SOON_DAYS} days before.</p>
  </div>`;
}

// ---------- Add / edit card ----------
const doctors = () => [...new Set([...S.contacts.filter(c => !c.deleted && ['Pediatrician', 'Hospital', 'Nurse line'].includes(c.role)).map(c => c.name),
  ...visits().map(v => v.doctor).filter(Boolean)])];

function body() {
  const d = S.sheet.draft, future = d.date && new Date(`${d.date}T${d.time || '12:00'}`).getTime() > Date.now();
  return `<div class="sheet-title"><h2>${d.id ? 'Edit visit' : 'Add visit'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <div class="two"><label class="field"><span>Date</span><input type="date" id="vi-date" value="${esc(d.date)}"></label>
      <label class="field"><span>Time</span><input type="time" id="vi-time" value="${esc(d.time)}"></label></div>
    ${future ? `<label class="check"><input type="checkbox" id="vi-conf" ${d.confirmed ? 'checked' : ''}><span>Confirmed <small class="muted">(otherwise Planned)</small></span></label>` : ''}
    <div class="flabel">Type</div>${chips(KINDS, d.kind, 'vkind')}
    ${d.kind === 'vaccines' ? vacBlock(d, future) : ''}
    <label class="field"><span>Title</span><input id="vi-title" value="${esc(d.title)}" placeholder="e.g. 1-month check-up" autocomplete="off"></label>
    <label class="field"><span>Doctor</span><input id="vi-doctor" value="${esc(d.doctor)}" list="vi-doctors" placeholder="Name (from Contacts or type one)" autocomplete="off">
      <datalist id="vi-doctors">${doctors().map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
    <label class="field"><span>Location</span><input id="vi-loc" value="${esc(d.location)}" list="vi-locs" placeholder="Clinic or hospital" autocomplete="off">
      <datalist id="vi-locs">${[...new Set(visits().map(v => v.location).filter(Boolean))].map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
    <label class="field"><span>${future ? 'Notes' : 'What the doctor said'}</span><textarea id="vi-note" placeholder="${future ? 'Questions to ask, things to bring' : 'Advice, questions answered, anything to watch'}">${esc(d.note)}</textarea></label>
    <div class="btn-row">${d.id ? delBtn('delvisit', S.sheet.confirmDelete) : ''}<button class="btn primary" data-act="savevisit">Save</button></div>`;
}

// Vaccines at this visit (Type = Vaccines): the plan's vaccines still to give, plus any already given at this visit.
// Past visit: saving marks the ticked ones as given (date and place of the visit). Upcoming: they show as planned.
function vacBlock(d, future) {
  const rows = vacPlan(S.entries).filter(r => !r.dose || r.dose.visitId === d.id && d.id);
  if (!rows.length) return `<div class="vacpick"><div class="flabel">Vaccines at this visit</div><p class="fine">Add the vaccines you choose on the Vaccines page, then tick them here.</p></div>`;
  const on = new Set(d.vacIds || []);
  return `<div class="vacpick"><div class="flabel">Vaccines at this visit <small>· from your list</small></div>
    ${rows.map(r => `<label class="check"><input type="checkbox" data-vacpick="${r.id}" ${on.has(r.id) || r.dose ? 'checked' : ''} ${r.dose ? 'disabled' : ''}><span>${esc(r.name)}<small class="muted" style="display:block">${r.dose ? 'Given at this visit' : r.status === 'overdue' ? 'Overdue' : r.status === 'soon' ? 'Due now' : r.due ? `Due ${dateText(r.due)}` : ''}</small></span></label>`).join('')}
    <p class="fine">${future ? 'They show as planned for this visit. Open the visit after it and Save to mark them given.' : 'Saving marks the ticked ones as given, with this visit\'s date and place.'}</p></div>`;
}

function keep() {
  const d = S.sheet?.draft;
  if (!d || !$('#vi-date')) return;
  d.date = $('#vi-date').value; d.time = $('#vi-time').value; d.title = $('#vi-title').value; d.doctor = $('#vi-doctor').value;
  d.location = $('#vi-loc').value; d.note = $('#vi-note').value; d.confirmed = !!$('#vi-conf')?.checked;
}

function save() {
  keep();
  const d = S.sheet.draft;
  const start = d.time ? new Date(`${d.date}T${d.time}`).getTime() : (d.id && d.date === dayOf(d.start) ? d.start : startFor(d.date));
  const fields = { kind: d.kind, title: d.title.trim() || kindName(d.kind), doctor: d.doctor.trim(), location: d.location.trim(), time: d.time || '',
    confirmed: start > Date.now() ? !!d.confirmed : true, note: d.note.trim(), vacIds: d.kind === 'vaccines' ? [...(d.vacIds || [])] : [] };
  closeSheet();
  // A past (or today's) vaccines visit: each ticked vaccine not given yet becomes a given dose.
  const visitId = d.id || db.newId();
  if (fields.vacIds.length && start <= Date.now()) {
    const given = new Set(vacDoses(S.entries).map(e => e.vacId));
    for (const v of S.vaccines.filter(x => fields.vacIds.includes(x.id) && !given.has(x.id))) {
      db.saveEntry(db.newId(), { type: 'vaccine', vacId: v.id, name: v.name, place: 'clinic', start, end: start, visitId, note: fields.location, by: S.me, deleted: false });
    }
  }
  if (d.id) { db.saveEntry(d.id, { ...fields, start, end: start }); return toast('Saved', []); }
  logEntry({ id: visitId, type: 'visit', start, end: start, note: fields.note, more: fields }, { toastText: `${fields.title} saved`, extra: () => [] });
}

const newDraft = () => ({ date: today(), time: '', kind: 'checkup', title: '', doctor: doctors()[0] || '', location: '', note: '', confirmed: false });
const openVisit = v => openSheet('visit', { draft: { ...v, date: dayOf(v.start), time: v.time || '', title: v.title || '', doctor: v.doctor || '', location: v.location || '', note: v.note || '', confirmed: !!v.confirmed, vacIds: [...(v.vacIds || [])] }, confirmDelete: false });

export default {
  id: 'visits', name: 'Doctor visits', emoji: '🩺', group: 'Health', defaultOn: true,
  about: 'Each check-up: what the doctor said and the next appointment, which shows under Coming up.',
  owns: e => e.type === 'visit',
  filter: ['visit', '🩺 Doctor visits', 62],
  describe: e => ({ ic: '🩺', what: `${titleOf(e)}${e.doctor ? ` · ${e.doctor}` : ''}` }),
  openRecord: e => (openVisit(e), true),
  health: card,
  soon,
  watch: () => [db.watchType('visit', ({ list }) => { S.visits = list; render(); }), db.watchAsk(({ list }) => { S.asks = list; render(); })],
  views: { visits: renderPage },
  sheets: { visit: { body, keep } },
  actions: {
    addvisit: () => openSheet('visit', { draft: newDraft(), confirmDelete: false }),
    savevisit: () => save(),
    delvisit: () => {
      if (!S.sheet.confirmDelete) { keep(); S.sheet.confirmDelete = true; return drawSheet(); }
      const { id } = S.sheet.draft;
      db.saveEntry(id, { deleted: true }); closeSheet();
      toast('Visit deleted', [{ label: 'Undo', fn: () => db.saveEntry(id, { deleted: false }) }]);
    },
  },
  change(ev) {
    if (ev.target.dataset?.askdone) {
      const id = ev.target.dataset.askdone, coll = ev.target.dataset.askcoll;
      const put = f => (coll ? db.saveItem(coll, id, f) : db.saveEntry(id, f));
      put({ askDone: true });
      toast('Marked as discussed', [{ label: 'Undo', fn: () => put({ askDone: false }) }]);
      return true;
    }
    if (S.sheet?.kind !== 'visit') return false;
    if (ev.target.dataset?.vacpick) { const d = S.sheet.draft, id = ev.target.dataset.vacpick, set = new Set(d.vacIds || []); ev.target.checked ? set.add(id) : set.delete(id); d.vacIds = [...set]; return true; }
    if (['vi-date', 'vi-time'].includes(ev.target.id)) { keep(); drawSheet(); return true; }
    return false;
  },
  tap(ds) {
    if (ds.vkind) { keep(); S.sheet.draft.kind = ds.vkind; drawSheet(); return true; }
    if (ds.vfold) { S.visitFold[ds.vfold] = !S.visitFold[ds.vfold]; render(); return true; }
    if (ds.visit) { const v = visits().find(x => x.id === ds.visit); if (v) openVisit(v); return true; }
    return false;
  },
};
