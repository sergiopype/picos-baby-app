// Doctor visits: each check-up or doctor's visit, what the doctor said, and the next appointment.
//
// Each visit is a record (type 'visit') in "entries": start = the day of the visit (12:00 for another day),
// kind ('checkup' | 'sick' | 'vaccines' | 'other'), title ("1-month check-up"), doctor (a name, picked from
// Contacts or typed), note (what the doctor said), nextDate ("YYYY-MM-DD" or ''), nextTime ("HH:MM" or '').
// Visits are weeks apart, so the feature listens to every one ever (db.watchType).
//
// Health tab: "Doctor visits · Last: 1-month check-up · 3 weeks ago". Its page lists the visits, newest first.
// Coming up (Today and Health): the next appointment from 14 days before until the day itself.

import * as db from '../db.js';
import { S, $, esc, toast, closeSheet, drawSheet, openSheet, render, logEntry } from '../core.js';
import { today, startFor, dayOf, dateText, daysFromNow, relDays, agoText, allOf, chips, healthRow, remindCard, pageTop, delBtn } from './kit.js';

export const KINDS = [['checkup', 'Check-up'], ['sick', 'Sick visit'], ['vaccines', 'Vaccines'], ['other', 'Other']];
const kindName = k => KINDS.find(x => x[0] === k)?.[1] || 'Visit';
export const SOON_DAYS = 14;

export const visits = (list = S.entries) => allOf('visit', list, S.visits || []);
const titleOf = v => v.title || kindName(v.kind);

// The next appointment still to come: the latest visit's nextDate when it's today or later.
export function nextAppointment(list = S.entries, now = Date.now()) {
  const vs = visits(list).filter(v => v.nextDate);
  if (!vs.length) return null;
  const v = vs[0], at = new Date(`${v.nextDate}T${v.nextTime || '12:00'}`).getTime(), days = daysFromNow(at, now);
  // A visit logged on or after that day means it happened.
  if (days < 0 || visits(list).some(x => x.id !== v.id && x.start > v.start && daysFromNow(x.start, at) >= 0)) return null;
  return { at, days, time: v.nextTime || '', doctor: v.doctor || '', from: v };
}

// ---------- Health tab ----------
function card({ list, now }) {
  const last = visits(list)[0];
  const sub = !last ? "Add a visit after a check-up" : `Last: ${titleOf(last)} · ${agoText(last.start, now)}`;
  return { order: 20, html: healthRow('visits', '🩺', 'Doctor visits', sub) };
}

// ---------- Coming up ----------
function soon({ list, now }) {
  const n = next => next && next.days <= SOON_DAYS;
  const next = nextAppointment(list, now);
  if (!n(next)) return '';
  return { order: next.at, html: remindCard('visits', '🩺', `Next appointment${next.doctor ? ` · ${next.doctor}` : ''}`,
    `${relDays(next.days)} · ${dateText(next.at, false)}${next.time ? ` at ${next.time}` : ''}`) };
}

// ---------- Visits page ----------
function renderPage(app) {
  const vs = visits(), next = nextAppointment();
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">${pageTop('Doctor visits', vs.length ? `${vs.length} visit${vs.length === 1 ? '' : 's'}` : '', 'addvisit')}
    ${next ? `<div class="reminds">${remindCard('visits', '🩺', `Next appointment${next.doctor ? ` · ${next.doctor}` : ''}`, `${relDays(next.days)} · ${dateText(next.at)}${next.time ? ` at ${next.time}` : ''}`)}</div>` : ''}
    ${vs.map(v => `<button class="contact rec-row" data-visit="${v.id}"><div class="head"><span class="name">${esc(titleOf(v))}</span>
        <span class="role">${esc(dateText(v.start))}</span></div>
        <div class="when">${esc([kindName(v.kind), v.doctor].filter(Boolean).join(' · '))}</div>
        ${v.note ? `<div class="note">${esc(v.note)}</div>` : ''}
        ${v.nextDate ? `<div class="when small">Next appointment: ${esc(dateText(new Date(`${v.nextDate}T12:00`).getTime()))}${v.nextTime ? ` at ${esc(v.nextTime)}` : ''}</div>` : ''}</button>`).join('')
      || '<div class="empty">No visits yet. After a check-up, add what the doctor said and the next appointment.</div>'}
    <p class="fine">Newest first. Tap one to change or delete it. The next appointment shows under "Coming up" on Today from ${SOON_DAYS} days before.</p>
  </div>`;
}

// ---------- Add / edit card ----------
const doctors = () => [...new Set([...S.contacts.filter(c => !c.deleted && ['Pediatrician', 'Hospital', 'Nurse line'].includes(c.role)).map(c => c.name),
  ...visits().map(v => v.doctor).filter(Boolean)])];

function body() {
  const d = S.sheet.draft;
  return `<div class="sheet-title"><h2>${d.id ? 'Edit visit' : 'Add visit'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <label class="field"><span>Date</span><input type="date" id="vi-date" value="${esc(d.date)}"></label>
    <div class="flabel">Type</div>${chips(KINDS, d.kind, 'vkind')}
    <label class="field"><span>Title</span><input id="vi-title" value="${esc(d.title)}" placeholder="e.g. 1-month check-up" autocomplete="off"></label>
    <label class="field"><span>Doctor</span><input id="vi-doctor" value="${esc(d.doctor)}" list="vi-doctors" placeholder="Name (from Contacts or type one)" autocomplete="off">
      <datalist id="vi-doctors">${doctors().map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
    <label class="field"><span>What the doctor said</span><textarea id="vi-note" placeholder="Advice, questions answered, anything to watch">${esc(d.note)}</textarea></label>
    <div class="flabel">Next appointment (optional)</div>
    <div class="two"><label class="field"><span>Date</span><input type="date" id="vi-next" value="${esc(d.nextDate)}"></label>
      <label class="field"><span>Time</span><input type="time" id="vi-ntime" value="${esc(d.nextTime)}"></label></div>
    <div class="btn-row">${d.id ? delBtn('delvisit', S.sheet.confirmDelete) : ''}<button class="btn primary" data-act="savevisit">Save</button></div>`;
}

function keep() {
  const d = S.sheet?.draft;
  if (!d || !$('#vi-date')) return;
  d.date = $('#vi-date').value; d.title = $('#vi-title').value; d.doctor = $('#vi-doctor').value; d.note = $('#vi-note').value;
  d.nextDate = $('#vi-next').value; d.nextTime = $('#vi-ntime').value;
}

function save() {
  keep();
  const d = S.sheet.draft;
  const fields = { kind: d.kind, title: d.title.trim() || kindName(d.kind), doctor: d.doctor.trim(), note: d.note.trim(), nextDate: d.nextDate || '', nextTime: d.nextDate ? d.nextTime || '' : '' };
  closeSheet();
  if (d.id) {
    const start = d.date === dayOf(d.start) ? d.start : startFor(d.date);
    db.saveEntry(d.id, { ...fields, start, end: start });
    return toast('Saved', []);
  }
  const start = startFor(d.date);
  logEntry({ type: 'visit', start, end: start, note: fields.note, more: fields }, { toastText: `${fields.title} saved`, extra: () => [] });
}

const newDraft = () => ({ date: today(), kind: 'checkup', title: '', doctor: doctors()[0] || '', note: '', nextDate: '', nextTime: '' });
const openVisit = v => openSheet('visit', { draft: { ...v, date: dayOf(v.start), title: v.title || '', doctor: v.doctor || '', note: v.note || '', nextDate: v.nextDate || '', nextTime: v.nextTime || '' }, confirmDelete: false });

export default {
  id: 'visits', name: 'Doctor visits', emoji: '🩺', group: 'Health', defaultOn: true,
  about: 'Each check-up: what the doctor said and the next appointment, which shows under Coming up.',
  owns: e => e.type === 'visit',
  filter: ['visit', '🩺 Doctor visits', 62],
  describe: e => ({ ic: '🩺', what: `${titleOf(e)}${e.doctor ? ` · ${e.doctor}` : ''}` }),
  openRecord: e => (openVisit(e), true),
  health: card,
  soon,
  watch: () => db.watchType('visit', ({ list }) => { S.visits = list; render(); }),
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
  tap(ds) {
    if (ds.vkind) { keep(); S.sheet.draft.kind = ds.vkind; drawSheet(); return true; }
    if (ds.visit) { const v = visits().find(x => x.id === ds.visit); if (v) openVisit(v); return true; }
    return false;
  },
};
