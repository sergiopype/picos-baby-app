// Doctor visits: past check-ups (what the doctor said) and upcoming appointments, in one list of records.
//
// Each visit is a record (type 'visit') in "entries": start = its date and time (12:00 when no time),
// time ("HH:MM" or ''), kind ('checkup' | 'sick' | 'vaccines' | 'other'), title ("1-month check-up"),
// doctor (from Contacts or typed), location, confirmed (future visits: Planned until ticked), note.
// A visit dated in the future is an upcoming appointment. Older records may still carry nextDate/nextTime
// (the earlier "next appointment" field); those still show as upcoming.
// Visits are weeks apart, so the feature listens to every one ever (db.watchType).
//
// Health tab: "Doctor visits · Last: 1-month check-up · 3 weeks ago".
// Its page (Dec 13 redesign): the questions bar ("🩺 4 questions waiting"), the Next visit as a big Card with a day
// countdown, Later visits, then Past visits by month. One Card per visit, with its parts inside: 🩺 Questions,
// 💉 Vaccines, 📝 Notes. Each kind has its own colour and icon.
// 💊 Prescribed (Dec 14, with the Medicine cabinet on): a visit's rx = [{ name, medId, buyId }]. Picked from the cabinet
// = ✓ At home (and "💊 Give it" makes it a supplement); typed = not at home, so it goes on the Supplies list (buyId) by
// itself; bought + "Add to cabinet" there links it back here (medId). It's listed under the visit in the report and Notion.
// Past visits open LOCKED (Dec 16, Sergio): read only, with "✏️ Edit visit" at the bottom. That unlocks everything
// (details, vaccines, questions and answers, notes, prescribed medicines and the doctor's instructions for each); Save
// at the bottom locks it again, Cancel puts back everything changed since Edit visit. Changes are written as they're
// made (both phones, offline) and every write in the session keeps the old values (ED.undo), so Cancel can undo them.
// Closing with changes asks "Save your changes?"; the phone's Back keeps them. Upcoming and today's visits stay
// editable as you go (questions and Asked are ticked live, in the room).
// Coming up (Today and Health): the next appointment, by its title, from 14 days before until the day itself;
// on the visit day it lists the questions picked for it.

import * as db from '../db.js';
import { plan as vacPlan, doses as vacDoses } from './vaccines.js';
import { S, $, esc, buzz, toast, closeSheet, drawSheet, openSheet, render, logEntry, hooks, store, initials, hm } from '../core.js';
import { ownerOf, isOn } from '../features.js';
import { items as cabItems, medById, status as medStatus, stockLine, supFor, addMedicine, howText, TIMES, everyOf } from './cabinet.js';
import { newSupplement } from './supplement.js';
import { symName, illnesses, planOf, linkOf, illsNear } from './illness.js';
import { reactionText, reactionAsk } from './solids.js';
import { defineOptions, opt } from '../opts.js';
import { listOption, shownItems, itemsOf } from '../ownlist.js';
import { aheadDays } from '../blocks.js';
import { today, startFor, dayOf, dateText, daysFromNow, relDays, agoText, allOf, chips, healthRow, remindCard, pageTop, delBtn, hrow, qbtn, inDay } from './kit.js';

export const KINDS = [['checkup', 'Check-up'], ['sick', 'Sick visit'], ['vaccines', 'Vaccines'], ['other', 'Other']];
const kindName = k => typeChoices(true).find(x => x[0] === k)?.[1] || KINDS.find(x => x[0] === k)?.[1] || (k && !KIND_IDS.has(k) ? k : 'Visit');
const KIND_IDS = new Set(KINDS.map(x => x[0]));
// Visit types (Doctor visits settings → Extras, off): your own types (e.g. Specialist, Dentist) beside the built-in ones,
// renamed, hidden or reordered on the settings page; the Doctor visits page gets a filter row.
const typeChoices = (all = false) => (opt('visits', 'types') ? (all ? itemsOf : shownItems)('visits', 'kinds').map(x => [x.v, x.l]) : KINDS);
export const SOON_DAYS = 14;

export const visits = (list = S.entries) => allOf('visit', list, S.visits || []);
const titleOf = v => v.title || kindName(v.kind);

// ---------- To book (Dec 17, Sergio) ----------
// A visit can be planned before it has a date: Add visit opens with no date. It's "To book" until a date is set, then
// Planned, then Confirmed. Stored with start = null, so it stays out of Activity, Last 24 hours, Reports and Notion
// (they all read records by date) until it gets one. aim = when to book it for: the baby's age ('w6' = 6 weeks,
// 'm2' = 2 months) or a month ('2027-01'); '' = not sure. An exact day is not an aim: that's a date (Planned).
export const isUndated = v => v.start == null;
const L_DAY0 = 864e5;
export function aimAt(aim, birth = S.baby?.birth) {
  if (!aim) return null;
  if (/^\d{4}-\d{2}$/.test(aim)) return new Date(`${aim}-01T12:00`).getTime();
  const n = +aim.slice(1); if (!birth || !n) return null;
  const d = new Date(`${birth}T12:00`);
  if (aim[0] === 'w') d.setDate(d.getDate() + 7 * n); else d.setMonth(d.getMonth() + n);
  return d.getTime();
}
// "Jan" for the To book fold: the month the aim falls in ("2 months" when there's no birth date to work from).
const aimShort = a => { const at = aimAt(a); return at ? new Date(at).toLocaleDateString([], { month: 'short' }) : ageWord(a); };
const isMonthAim = a => /^\d{4}-\d{2}$/.test(a || '');
const ageWord = a => { const n = +a.slice(1); return `${n} ${a[0] === 'w' ? 'week' : 'month'}${n === 1 ? '' : 's'}`; };
const monthWord = (a, long = true) => { const d = new Date(`${a}-01T12:00`);
  return d.toLocaleDateString([], { month: long ? 'long' : 'short', ...(d.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) }); };
export function aimText(aim, birth = S.baby?.birth) {
  if (!aim) return '';
  if (isMonthAim(aim)) return `In ${monthWord(aim)}`;
  const at = aimAt(aim, birth);
  return `At ${ageWord(aim)}${at ? ` · around ${new Date(at).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' })}` : ''}`;
}
// Amber "book soon": the aim is less than 3 weeks away (or already passed).
export const bookSoon = (v, now = Date.now()) => { const at = aimAt(v.aim); return at != null && at - now < 21 * L_DAY0; };
// To book, soonest aim first; no aim at the bottom, in the order they were added.
export const toBook = (list = S.entries) => visits(list).filter(isUndated)
  .sort((a, b) => (aimAt(a.aim) ?? Infinity) - (aimAt(b.aim) ?? Infinity) || (a.createdAt || 0) - (b.createdAt || 0));

// Upcoming = visits dated in the future (new style), plus a legacy "next appointment" typed on an old visit.
const atOf = v => v.start;
export function upcoming(list = S.entries, now = Date.now()) {
  const vs = visits(list).filter(v => !isUndated(v)), out = vs.filter(v => atOf(v) > now && !v.done).map(v => ({ at: atOf(v), from: v, title: titleOf(v), location: v.location || '', confirmed: !!v.confirmed, time: v.time || '' }));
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
const L_startOfDay = t => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
// Past = marked done (✓ Visit done, or "Already happened" when it was added), or dated before today. A visit dated today
// and not done is today's visit (Next visit, Coming up) until midnight, whatever its time.
export const past = (list = S.entries, now = Date.now()) => visits(list).filter(v => !isUndated(v) && (v.done || atOf(v) < L_startOfDay(now)));
// The time follows Settings → Clock like the rest of the app ("9:30 AM", not "09:30": persona round 3).
const timeText = t => { const [h, m] = String(t).split(':').map(Number); return Number.isFinite(h) ? hm(new Date(2000, 0, 1, h, m || 0)) : t; };
const whenText = (at, time, year = true) => `${dateText(at, year)}${time ? ` at ${timeText(time)}` : ''}`;
const pill = c => `<span class="vpill ${c ? 'ok' : ''}">${c ? 'Confirmed' : 'Planned'}</span>`;
const tbPill = v => `<span class="vpill ${bookSoon(v) ? 'soon' : 'tb'}">To book</span>`;

const KIND_IC = { checkup: '🩺', sick: '🤒', vaccines: '💉', other: '📋' };
const kindIc = k => KIND_IC[k] || '🩺';
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

// ---------- Health tab ----------
function card({ list, now }) {
  const last = past(list, now)[0];
  const sub = !last ? "Add a visit after a check-up" : `Last: ${titleOf(last)} · ${agoText(last.start, now)}`;
  return { order: 20, html: healthRow('visits', '🩺', 'Doctor visits', sub) };
}

// ---------- Coming up ----------
// Before the day: "in 5 days · Dec 30 at 10:00 · City Clinic · 2 questions · 💉 2 vaccines due" (a check-up with none picked
// yet, 3 days or less before: "· pick questions"). On the day itself: the questions picked for it, one per line.
function soon({ list, now }) {
  // Today's visit stays here all day, until it's marked done (✓ Visit done) or midnight comes.
  const u = upcoming(list, L_startOfDay(now)).find(x => x.at > now || !x.legacy);
  const next = u && { ...u, days: daysFromNow(u.at, now), doctor: u.from.doctor || '' };
  if (!next || next.days > aheadDays()) return ''; // Coming up settings → How far ahead
  const qs = next.legacy ? [] : asksFor(next.from.id), vac = vacsDue(next.from, list).length, w = waiting().length;
  const nudge = !qs.length && w && next.days <= 3 && next.days >= 0 && (next.from.kind || 'checkup') === 'checkup';
  const sub = `${relDays(next.days)} · ${whenText(next.at, next.time, false)}${next.location ? ` · ${next.location}` : ''}${qs.length ? ` · ${plural(qs.length, 'question')}` : nudge ? ' · pick questions' : ''}${vac ? ` · 💉 ${plural(vac, 'vaccine')} due` : ''}${next.at <= now ? ' · tap to mark done' : ''}`;
  if (next.days !== 0 || !qs.length) return { order: next.at, html: remindCard('visits', kindIc(next.from.kind), next.title, sub) };
  return { order: next.at, html: `<button class="remind vx-today" data-nav="visits"><span class="ic">${kindIc(next.from.kind)}</span><span class="m"><b>${esc(next.title)}</b>
    <small>${esc(sub)}</small><span class="vx-toask"><em>To ask</em>${qs.map((e, i) => `<span>${i + 1}. ${esc(askText(e))}</span>`).join('')}</span></span><span class="chev">›</span></button>` };
}

// ---------- Questions for the doctor ----------
// Anything ticked "🩺 Ask the doctor" (any record or item, any day, a note or not, ended or still going), or written
// straight into the question list (a record of type 'question'), is a question until it's marked as asked (askDone).
//   askVisit = the id of an upcoming (or today's) visit it was picked for; anything else ('' or 'none' or a visit that is
//   over) = waiting on the question list. Never picked (no askVisit at all) and a dated visit within AUTO_DAYS: it
//   goes on that visit by itself (persona pilot, Dec 23 2026). '' = the parents chose "Not on a visit yet": it waits.
//   Asked: askDone + askVisit = the visit it was asked at, and askAnswer = what the doctor said (optional).
// A picked question not asked by the end of the visit day goes back to waiting ("Keep for next time" does it at once).
// A question that came from a record carries that record's emoji ("😴 Sleep"); one written straight in has none ("Written").
const SRC = { diaper: '🧷 Diaper', sleep: '😴 Sleep', pump: '🫙 Pumping', illness: '🤒 Illness', allergy: '⚠️ Allergy', solid: '🥣 Solids',
  vaccine: '💉 Vaccines', vaccineplan: '💉 Vaccines', growth: '📏 Growth', tummy: '🧸 Tummy time', care: '🛁 Baby care', question: 'Written' };
const srcOf = e => (e.type === 'feed' ? (e.kind === 'bottle' ? '🍼 Bottle' : '🤱 Breast feed') : SRC[e.type] || `${ownerOf(e)?.emoji || '📝'} ${ownerOf(e)?.name || 'Note'}`);
// Allergies, illnesses and the vaccine list are kept apart from records (their own lists), so their ticks join here too.
const itemAsks = () => [
  ...(S.allergies || []).map(a => ({ ...a, type: 'allergy', coll: 'allergies', start: a.createdAt || 0 })),
  ...(S.illnesses || []).map(i => ({ ...i, type: 'illness', coll: 'illnesses', start: i.createdAt || startFor(i.startDay) })),
  ...(S.vaccines || []).map(v => ({ ...v, type: 'vaccineplan', coll: 'vaccines', start: v.createdAt || 0 })),
];
const allAsks = () => [...(S.asks || []), ...itemAsks()].filter(e => !e.deleted && e.askDoc);
export const asks = () => allAsks().filter(e => !e.askDone).sort((a, b) => a.start - b.start);
const span = i => { const a = new Date(`${i.startDay}T12:00`), b = i.endDay ? new Date(`${i.endDay}T12:00`) : null;
  return b ? `${a.toLocaleDateString([], { month: 'short', day: 'numeric' })}–${a.getMonth() === b.getMonth() ? b.getDate() : b.toLocaleDateString([], { month: 'short', day: 'numeric' })}` : `since ${a.toLocaleDateString([], { month: 'short', day: 'numeric' })}`; };
// The question's words: the note, or the record itself ("Temperature 38.2 °C"); an illness by its title, days and symptoms.
export function askText(e) {
  if (e.coll === 'illnesses') return [e.name || 'Illness', span(e), (e.symptoms || []).map(symName).join(', ')].filter(Boolean).join(' · ');
  if (e.type === 'solid' && reactionText(e)) return reactionAsk(e);
  if (e.note) return e.note;
  if (e.coll === 'allergies') return `Allergy: ${e.name}${e.reaction ? ` (${e.reaction})` : ''}`;
  if (e.coll === 'vaccines') return `${e.name} vaccine`;
  const what = ownerOf(e)?.describe?.(e)?.what;
  return what || srcOf(e);
}
export const askLine = e => `${srcOf(e)} · ${dateText(e.start, false)}${e.by ? ` · ${initials(e.by)}` : ''}${e.coll === 'illnesses' && e.note ? ` · ${e.note.split('\n').join(' ')}` : ''}`;
// The appointments a question can be picked for: upcoming ones plus today's (until the day is over), and the ones to book.
const slots = (now = Date.now()) => [...upcoming(S.entries, L_startOfDay(now)).filter(u => !u.legacy),
  ...toBook().map(v => ({ at: Infinity, from: v, title: titleOf(v), location: v.location || '', confirmed: false, time: '', undated: true }))];
export const AUTO_DAYS = 7, DAY_MS = 864e5;
// The visit a new question goes on by itself: the first dated one from today up to AUTO_DAYS ahead.
export const autoSlot = (ss = slots(), now = Date.now()) => ss.find(u => !u.undated && u.at - now <= AUTO_DAYS * DAY_MS) || null;
export function visitOf(e, ss = slots()) {
  if (e.askDone) return null;
  if (e.askVisit == null) return autoSlot(ss);
  return ss.find(u => u.from.id === e.askVisit) || null;
}
// Under 🩺 Ask the doctor on every card: where a question would go, while the tick is on.
hooks.askHint = () => { if (!isOn('visits')) return ''; const u = autoSlot();
  return u ? `Goes on the <b>${esc(u.title)}</b> · ${esc(whenText(u.at, u.time, false))}` : ''; };
export const asksFor = (id, ss = slots()) => asks().filter(e => visitOf(e, ss)?.from.id === id);
export const waiting = (ss = slots()) => asks().filter(e => !visitOf(e, ss));
const askedAt = id => allAsks().filter(e => e.askDone && e.askVisit === id).sort((a, b) => a.start - b.start);
const allAsked = () => allAsks().filter(e => e.askDone).sort((a, b) => b.start - a.start);
// ---------- Edit session (a past visit unlocked) ----------
let ED = null; // { id, undo: [[coll, id, oldFields]], dirty }
const before = (doc, f) => (doc ? Object.fromEntries(Object.keys(f).map(k => [k, doc[k] === undefined ? null : doc[k]])) : { deleted: true });
// Every write a visit card makes goes through put(): during an edit session it remembers what was there before.
function put(coll, id, f, doc) {
  if (ED) { ED.undo.push([coll, id, before(doc, f)]); ED.dirty = true; }
  return coll === 'entries' ? db.saveEntry(id, f) : db.saveItem(coll, id, f);
}
const putV = (v, f) => put('entries', v.id, f, v);
const putAsk = (e, f) => put(e.coll || 'entries', e.id, f, e);
export const isLocked = v => !!v && pastIds().has(v.id) && ED?.id !== v.id;
const pastIds = () => new Set(past().map(v => v.id));
function startEdit(v) { ED = { id: v.id, undo: [], dirty: false }; S.sheet = { kind: 'visit', id: v.id, edit: false }; drawSheet(); }
function endEdit(keepIt) {
  const e = ED; ED = null; if (!e) return;
  if (!keepIt) for (const [coll, id, f] of e.undo.reverse()) coll === 'entries' ? db.saveEntry(id, f) : db.saveItem(coll, id, f);
  if (e.dirty) toast(keepIt ? 'Visit saved' : 'Changes thrown away', []);
}
function saveBar(v) {
  const el = $('#vi-note'); if (el && el.value.trim() !== (v.note || '')) putV(v, { note: el.value.trim() });
}
// ✕ while unlocked with changes: Save or Discard first (tapping outside keeps editing).
function askSave() {
  const el = document.createElement('div');
  el.className = 'confirm';
  el.innerHTML = `<div class="confirm-box" role="dialog"><p>Save your changes to this visit?</p>
    <div class="btn-row"><button class="btn" data-vcf="no">Discard</button><button class="btn primary" data-vcf="yes">Save</button></div></div>`;
  el.addEventListener('click', ev => {
    const b = ev.target.closest('[data-vcf]'); ev.stopPropagation();
    if (ev.target === el) return el.remove();
    if (!b) return;
    el.remove(); endEdit(b.dataset.vcf === 'yes'); if (S.sheet) closeSheet(); redraw();
  });
  document.body.appendChild(el);
}
const redraw = () => setTimeout(() => { if (S.sheet) drawSheet(); else render(); }, 60);
const findAsk = id => allAsks().find(e => e.id === id);
const isDay = (u, now = Date.now()) => u && L_startOfDay(u.at) <= L_startOfDay(now); // the visit day (or later)
const qLine = e => `<span class="t">${esc(askText(e))}<small>${esc(askLine(e))}</small></span>`;

// Vaccines for a visit: the ones picked for it, or (a check-up or vaccines visit nobody picked for yet) the ones due now.
// Once the parents pick or ✕ one, vacSet = true and only the picked list counts (even if it ends up empty).
function vacsDue(v, list = S.entries) {
  const rows = vacPlan(list).filter(r => !r.dose);
  if (v.vacSet || (v.vacIds || []).length) return rows.filter(r => (v.vacIds || []).includes(r.id));
  return ['checkup', 'vaccines'].includes(v.kind || 'checkup') ? rows.filter(r => ['overdue', 'soon'].includes(r.status)) : [];
}
const vacsGiven = id => vacDoses(S.entries).filter(e => e.visitId === id);

// ---------- Visits page ----------
function countdown(u, now) {
  const d = daysFromNow(u.at, now);
  return d <= 0 ? '<span class="vx-cnt">Today</span>' : `<span class="vx-big"><b>${d}</b><small>${d === 1 ? 'day' : 'days'}</small></span>`;
}
const head = (v, { sub, right = '', tap = `data-visit="${v.id}"` }) => `<button class="vx-h" ${tap}><span class="vx-ic">${kindIc(v.kind)}</span>
  <span class="m"><b>${esc(titleOf(v))}</b>${sub}</span>${right}</button>`;
const part = (icon, title, right, inner, cls = '') => `<div class="vx-part ${cls}"><div class="vx-ph">${icon} ${title}${right ? `<span class="r">${right}</span>` : ''}</div>${inner}</div>`;
const mini = items => items.filter(Boolean).length ? `<span class="vx-mini">${items.filter(Boolean).map(t => `<span>${t}</span>`).join('')}</span>` : '';

// The Next visit card is a read-only summary (Dec 14): no ＋ links on it. Adding questions or vaccines, ticking Asked
// and Given all happen inside the visit (Open, or tap the card's top). Empty parts just say "none yet".
function qPart(u, now) {
  const v = u.from, qs = asksFor(v.id), asked = askedAt(v.id).length, w = waiting().length;
  const list = qs.map((e, i) => `<div class="vx-q">${i + 1}. ${qLine(e)}</div>`).join('');
  if (isDay(u, now) && (qs.length || asked)) return part('🩺', 'Questions', `${asked} of ${qs.length + asked} asked`, list);
  if (qs.length) return part('🩺', 'Questions to ask', String(qs.length), list);
  return part('🩺', 'Questions', `none yet${w ? ` · ${w} waiting` : ''}`, '', 'slim');
}
// The bottom of the Next visit card: Open (add questions and vaccines; on the day, tick Asked and Given), and on the
// visit day ✓ Visit done beside it (moves the visit to Past now; otherwise it goes at midnight).
function bottomBtns(u, now) {
  const v = u.from;
  return `<div class="vx-part vx-btns vx-daybtns"><button class="btn vx-open" data-visit="${v.id}">Open</button>${isDay(u, now) ? `<button class="btn vx-done-btn" data-vdone="${v.id}">✓ Visit done</button>` : ''}</div>`;
}
function vacPart(v, day = false) {
  const due = vacsDue(v), given = day ? vacsGiven(v.id) : [];
  if (given.length) return part('💉', 'Vaccines', `${given.length} of ${given.length + due.length} given`, mini([...given.map(e => `✓ ${esc(e.name)}`), ...due.map(r => esc(r.name))]));
  if (due.length) return part('💉', 'Vaccines', day ? `0 of ${due.length} given` : String(due.length), mini(due.map(r => esc(r.name))));
  return ['checkup', 'vaccines'].includes(v.kind || 'checkup') ? part('💉', 'Vaccines', 'none yet', '', 'slim') : '';
}

function nextCard(u, now) {
  const v = u.from, where = [u.location, v.doctor].filter(Boolean).join(' · ');
  return `<div class="vx k-${u.legacy ? 'other' : v.kind || 'checkup'} hero">
    ${head(u.legacy ? { ...v, title: u.title, kind: 'other' } : v, { sub: `<small>${esc(whenText(u.at, u.time))}</small>${where ? `<small>${esc(where)}</small>` : ''}<span class="vx-pill">${pill(u.confirmed)}</span>`, right: countdown(u, now) })}
    ${u.legacy ? part('🩺', 'Questions', '', '<small class="muted">Booked on an older visit. Add it with + as its own visit to pick questions.</small>', 'slim')
      : `${vacPart(v, isDay(u, now))}${qPart(u, now)}${rxPart(v)}${v.note ? part('📝', 'Notes', '', `<div class="vx-note">${esc(v.note)}</div>`) : ''}${bottomBtns(u, now)}`}</div>`;
}
function laterCard(u, now) {
  const v = u.from, q = u.legacy ? 0 : asksFor(v.id).length, vac = u.legacy ? 0 : vacsDue(v).length;
  return `<div class="vx k-${u.legacy ? 'other' : v.kind || 'checkup'}">${head(u.legacy ? { ...v, title: u.title } : v, {
    sub: `<small>${esc(relDays(daysFromNow(u.at, now)))} · ${esc(whenText(u.at, u.time))}${u.location ? ` · ${esc(u.location)}` : ''}</small>${mini([q && `🩺 ${plural(q, 'question')}`, vac && `💉 ${vac} due`])}`,
    right: u.legacy ? '' : pill(u.confirmed) })}</div>`;
}
// A visit to book: its aim (amber "book soon" when it's under 3 weeks away), place and doctor, what's planned on it.
function tbCard(v) {
  const q = asksFor(v.id).length, vac = vacsDue(v).length, where = [v.location, v.doctor].filter(Boolean).join(' · ');
  return `<div class="vx k-${v.kind || 'checkup'} vx-tb">${head(v, {
    sub: `<small class="vx-aim ${bookSoon(v) ? 'soon' : ''}">${v.aim ? `🎯 ${esc(aimText(v.aim))}${bookSoon(v) ? ' · book soon' : ''}` : 'No aim yet'}</small>${where ? `<small>${esc(where)}</small>` : ''}${mini([vac && `💉 ${vac} due`, q && `🩺 ${plural(q, 'question')}`])}`,
    right: tbPill(v) })}</div>`;
}
function pastCard(v) {
  const open = !!(S.visitOpen ||= {})[v.id], asked = askedAt(v.id), given = vacsGiven(v.id);
  const sub = `<small>${esc([whenText(v.start, v.time), v.doctor, v.location].filter(Boolean).join(' · '))}</small>`
    + (open ? '' : mini([asked.length && `✓ ${asked.length} asked`, given.length && `💉 ${given.length} given`, rxOf(v).length && `💊 ${rxOf(v).length} prescribed`, v.note && '📝 note']));
  return `<div class="vx k-${v.kind || 'checkup'} ${open ? 'open' : ''}">${head(v, { sub, right: `<span class="chev">${open ? '▴' : '▾'}</span>`, tap: `data-vopen="${v.id}" aria-expanded="${open}"` })}
    ${open ? `${asked.length ? part('🩺', 'Asked', asked.length, asked.map(e => `<div class="vx-q">✓ ${qLine(e)}</div>${e.askAnswer ? `<div class="vx-ans">${esc(e.askAnswer)}</div>` : ''}`).join('')) : ''}
      ${given.length ? part('💉', 'Vaccines', `${given.length} given`, mini(given.map(e => `✓ ${esc(e.name)}`))) : ''}
      ${rxPart(v)}
      ${v.note ? part('📝', 'Notes', '', `<div class="vx-note">${esc(v.note)}</div>`) : ''}
      <div class="vx-part vx-btns"><button class="btn" data-visit="${v.id}">Open</button><button class="btn" data-booknext="${v.id}">📅 Book next</button></div>` : ''}</div>`;
}
function qBar() {
  const n = asks().length, w = waiting().length;
  return `<button class="vx-bar" data-asklist="1"><span class="ic">🩺</span><span class="m"><b>${n ? `${plural(n, 'question')} to ask` : 'Questions for the doctor'}</b>
    <small>${n ? (w ? `${w} not on a visit yet` : 'All on a visit') : 'Tick 🩺 Ask the doctor on any record, or write one here'}</small></span><span class="go">Open ›</span></button>`;
}

// To book, Later and Past fold to one row each; each phone remembers what was left open.
// To book starts open (it's the planning list); Later and Past start closed.
const FOLD = { tobook: 'visitsToBook', later: 'visitsLater', past: 'visitsPast' };
const isOpen = k => (k === 'tobook' ? store.get(FOLD[k]) !== '0' : store.get(FOLD[k]) === '1');
const shortDay = t => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
const secFold = (k, label, bits) => `<button class="vfold vx-sec vx-fold" data-vxfold="${k}" aria-expanded="${isOpen(k)}"><b>${label}</b>
  <span class="vx-fsum">${bits.map(esc).join(' · ')}</span><span class="chev">${isOpen(k) ? '▴' : '▾'}</span></button>`;

function renderPage(app) {
  const now = Date.now(), ss = upcoming(S.entries, L_startOfDay(now)), ids = new Set(ss.filter(u => !u.legacy).map(u => u.from.id)); // a past visit that holds an older-style next appointment stays under Past
  const fk = opt('visits', 'types') ? S.visitKind || '' : '', ofKind = k => !fk || (k || 'checkup') === fk;
  const ps = past(S.entries, now).filter(v => !ids.has(v.id) && ofKind(v.kind));
  const [next, ...later] = ss.filter(u => u.legacy || ofKind(u.from.kind));
  const tb = toBook().filter(v => ofKind(v.kind)), tbAim = tb.find(v => v.aim);
  const months = []; for (const v of ps) { const m = new Date(v.start).toLocaleDateString([], { month: 'long', ...(new Date(v.start).getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) });
    (months.at(-1)?.[0] === m ? months.at(-1)[1] : (months.push([m, []]), months.at(-1)[1])).push(v); }
  app.innerHTML = `<div class="screen vx-page" style="padding-bottom:40px">${pageTop('Doctor visits', `${ss.length} upcoming${tb.length ? ` · ${tb.length} to book` : ''} · ${ps.length} past`, 'addvisit')}
    ${qBar()}
    ${opt('visits', 'types') ? `<div class="timeline-chips wrap vx-filter">${[['', 'All'], ...typeChoices()].map(([k, l]) => `<button class="chip ${fk === k ? 'on' : ''}" data-vfilter="${esc(k)}">${esc(l)}</button>`).join('')}</div>` : ''}
    <div class="vx-sec">Next visit</div>${next ? nextCard(next, now) : '<div class="empty">Nothing booked. Tap + to add a visit.</div>'}
    ${tb.length ? `${secFold('tobook', 'To book', [plural(tb.length, 'visit'), tbAim ? `next aim ${aimShort(tbAim.aim)}` : 'no aim yet'])}
      ${isOpen('tobook') ? tb.map(tbCard).join('') : ''}` : ''}
    ${later.length ? `${secFold('later', 'Later', [plural(later.length, 'visit'), `next on ${shortDay(later[0].at)}`])}
      ${isOpen('later') ? later.map(u => laterCard(u, now)).join('') : ''}` : ''}
    ${ps.length ? `${secFold('past', 'Past visits', [plural(ps.length, 'visit'), `last on ${shortDay(ps[0].start)}`])}
      ${isOpen('past') ? months.map(([m, vs]) => `<div class="vx-month">${esc(m)}</div>${vs.map(pastCard).join('')}`).join('') : ''}`
      : '<div class="vx-sec">Past visits</div><div class="empty">No visits yet.</div>'}
    <p class="fine">Add any visit, with or without a date. No date yet = To book, soonest aim first. With a date, a future one is upcoming (Planned until you tick Confirmed), a past one is filed by month. The next one shows under "Coming up" on Today from ${aheadDays()} days before (Coming up settings).</p>
  </div>`;
}

// ---------- Pick questions (for one visit) ----------
const newQBox = () => `<div class="vx-new"><textarea id="vq-new" placeholder="Write a new question"></textarea><button class="btn" data-newq="1">＋ Add</button></div>`;
function pickBody() {
  const v = visits().find(x => x.id === S.sheet.visitId), u = slots().find(x => x.from.id === S.sheet.visitId), open = !!u;
  if (!v) return '';
  const mine = open ? asksFor(v.id) : askedAt(v.id), w = waiting();
  const row = (e, on) => `<div class="vx-q">${qLine(e)}<button class="chip ${on ? 'vx-added' : 'vx-add'}" data-pickq="${e.id}">${on ? '✓ Added' : '＋ Add'}</button></div>`;
  return `<div class="sheet-title"><h2>Questions for<small>${esc(titleOf(v))} · ${esc(isUndated(v) ? 'To book' : dateText(v.start, false))}</small></h2><button class="iconbtn" data-act="pickdone" aria-label="Close">✕</button></div>
    <div class="vx-ph">${open ? 'Waiting · tap ＋ to bring to this visit' : 'Waiting · tap ＋ for one that was asked here'}</div>
    <div class="vx-box">${[...mine.map(e => row(e, true)), ...w.map(e => row(e, false))].join('') || '<div class="empty">No questions yet. Tick 🩺 Ask the doctor on any record, or write one below.</div>'}</div>
    ${newQBox()}
    <p class="fine">${open ? 'Questions you don\'t add stay waiting for another visit. Nothing here means "asked" yet.' : 'This visit is over: adding one marks it as asked here.'}</p>
    <button class="btn primary vx-done" data-act="pickdone">Done${mine.length ? ` · ${mine.length} ${open ? 'picked' : 'asked'}` : ''}</button>`;
}

// ---------- Question list ----------
// Every open question, each with a small box saying where it goes (Sergio, Dec 26, mockup v2): "🩺 On the 2-month
// check · Dec 28" or "⏸ Waiting", and Change › / Pick a visit › under it. Delete (red, small) only on a question
// typed here; one that comes from a record goes when 🩺 is unticked on that record.
function qWhere(e, ss) {
  const u = visitOf(e, ss);
  return u ? `<button class="qw on" data-askfor="${e.id}"><span>🩺 On the <b>${esc(u.title)}</b> · ${esc(u.undated ? 'To book' : whenText(u.at, u.time, false))}</span><span class="ch">Change ›</span></button>`
    : `<button class="qw" data-askfor="${e.id}"><span>⏸ Waiting · no visit in the next ${AUTO_DAYS} days</span><span class="ch">Pick a visit ›</span></button>`;
}
function listBody() {
  const ss = slots(), open = asks(), done = allAsked(), more = !!(S.doneOpen ||= {}).all, vs = visits();
  const vt = id => vs.find(v => v.id === id);
  return `<div class="sheet-title"><h2>Questions for the doctor<small>${open.length} to ask · ${done.length} asked</small></h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <div class="vx-sec">To ask <span>${open.length}</span></div>
    <div class="vx-box">${open.map(e => `<div class="vx-qq"><div class="qt">${esc(askText(e))}</div>
      <div class="qm"><span>${esc(askLine(e))}</span>${e.type === 'question' ? `<button class="qdel" data-qdel="${e.id}">Delete</button>` : ''}</div>${qWhere(e, ss)}</div>`).join('') || '<div class="empty">Nothing to ask yet.</div>'}</div>
    ${newQBox()}
    ${done.length ? `<button class="vfold dfold vx-sec" data-donefold="all" aria-expanded="${more}"><b>Asked</b><span>${done.length}</span><span class="chev">${more ? '▴' : '▾'}</span></button>
      ${more ? `<div class="vx-box">${done.map(e => `<div class="vx-q">✓ <span class="t">${esc(askText(e))}<small>${esc(vt(e.askVisit) ? `${titleOf(vt(e.askVisit))}${isUndated(vt(e.askVisit)) ? '' : ` · ${dateText(vt(e.askVisit).start, false)}`}` : askLine(e))}</small></span><button class="vx-x" data-askundo="${e.id}" aria-label="Not asked">↩</button></div>${e.askAnswer ? `<div class="vx-ans">${esc(e.askAnswer)}</div>` : ''}`).join('')}</div>` : ''}` : ''}
    <p class="fine">A question goes on the next visit within ${AUTO_DAYS} days by itself. Tap Change to move it to another visit or keep it waiting. Delete removes a question you wrote; one from a record goes when you untick 🩺 there.</p>`;
}

// The small card behind the "For…" chip (and Change ›): pick the appointment, or none yet.
function forBody() {
  const e = findAsk(S.sheet.askId), cur = e && visitOf(e)?.from.id, ss = slots();
  return `<div class="sheet-title"><h2>Which appointment?</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    ${e ? `<p class="fine" style="margin-top:0">${esc(askText(e))}</p>` : ''}
    <div class="list">${ss.map(u => `<button class="li ${cur === u.from.id ? 'on' : ''}" data-askto="${u.from.id}"><span class="ic">${kindIc(u.from.kind)}</span><span class="m"><b>${esc(u.title)}</b>
      <small>${esc(u.undated ? `To book${u.from.aim ? ` · ${aimText(u.from.aim)}` : ''}` : whenText(u.at, u.time, false))}</small></span><span class="chev">${cur === u.from.id ? '✓' : ''}</span></button>`).join('')}
      <button class="li ${e && !cur ? 'on' : ''}" data-askto="none"><span class="ic">⏸</span><span class="m"><b>Not on a visit yet</b><small>Keep it waiting</small></span><span class="chev">${e && !cur ? '✓' : ''}</span></button></div>`;
}

// ---------- Add / edit card ----------
// 🩺 Questions inside the visit. Before the day: the picked ones (✕ puts one back) and "＋ Pick questions".
// On the day and after: each one with "✓ Asked" and a box for the doctor's answer; one not asked → "Keep for next time".
function visitQs(d, lk = false) {
  if (!d.id) return '';
  if (lk) { const asked = askedAt(d.id); // read only: what was asked, and the doctor's answers
    return `<div class="vx-box vx-in">${part('🩺', 'Questions', `${asked.length} asked`, asked.map(e => `<div class="vx-q">✓ ${qLine(e)}</div>${e.askAnswer ? `<div class="vx-ans">${esc(e.askAnswer)}</div>` : ''}`).join('') || '<small class="muted">No questions on this visit.</small>')}</div>`; }
  const u = slots().find(x => x.from.id === d.id), picked = u ? asksFor(d.id) : [], asked = askedAt(d.id), w = waiting().length;
  const pick = `<button class="vx-link" data-askpick="${d.id}">＋ Add${w ? ` (${w} waiting)` : ''}</button>`;
  if (u && !isDay(u)) return `<div class="vx-box vx-in">${part('🩺', `Questions to ask · ${picked.length}`, pick,
    picked.map((e, i) => `<div class="vx-q">${i + 1}. ${qLine(e)}<button class="vx-x" data-askoff="${e.id}" aria-label="Back to the waiting list">✕</button></div>`).join('') || '<small class="muted">None added yet.</small>')}</div>`;
  const all = [...asked, ...picked];
  const qa = e => `<div class="vx-qa"><div class="vx-q">${qLine(e)}<button class="chip ${e.askDone ? 'vx-asked' : ''}" data-asked="${e.id}">${e.askDone ? '✓ Asked' : 'Asked?'}</button></div>
    ${e.askDone ? `<textarea class="vx-answer" data-answer="${e.id}" placeholder="Doctor's answer (optional)">${esc(e.askAnswer || '')}</textarea>`
      : `<button class="vx-link" data-askkeep="${e.id}">↩ Keep for next time</button>`}</div>`; // the answer box only once it was asked
  return `<div class="vx-box vx-in">${part('🩺', 'Questions', `${asked.length} of ${all.length} asked · ${pick}`, all.map(qa).join('') || '<small class="muted">No questions on this visit.</small>')}</div>`;
}
// ---------- Locked visit card ----------
// Tapping a visit opens it locked: a summary of the details (tap it to change them), then what can change any time:
// vaccines, questions and notes, each saved as you go. On the visit day: ✓ Visit done at the bottom.
// "Due soon" (within the Vaccines settings' days) shows its date, like Coming up and the Vaccines page (persona round 2:
// "Due now" here, "in 5 days · Dec 28" there). Due today or overdue says so.
const vacSoon = r => (r.days != null && r.days <= 0 ? 'Due today' : `Due ${dateText(r.due, false)}`);
const vacTag = r => (r.status === 'overdue' ? '<span class="vx-st od">Overdue</span>' : r.status === 'soon' ? `<span class="vx-st du">${esc(vacSoon(r))}</span>`
  : r.due ? `<span class="vx-st lt">Due ${esc(dateText(r.due, false))}</span>` : '');
const liveVisit = () => visits().find(x => x.id === S.sheet?.id);
function visitVacs(v, lk = false) {
  const u = slots().find(x => x.from.id === v.id), before = u && !isDay(u), given = vacsGiven(v.id), picked = vacsDue(v);
  if (lk) return given.length || ['checkup', 'vaccines'].includes(v.kind || 'checkup') ? `<div class="vx-box vx-in">${part('💉', 'Vaccines', `${given.length} given`,
    given.map(e => `<div class="vx-q"><span class="t">${esc(e.name)}<small>Given ${esc(dateText(e.start, false))}${v.location ? ` · ${esc(v.location)}` : ''}</small></span><span class="vx-gv">✓ Given</span></div>`).join('') || '<small class="muted">No vaccines at this visit.</small>')}</div>` : '';
  const pk = `<button class="vx-link" data-vacpk="${v.id}">＋ ${before ? 'Pick' : 'Add'}</button>`;
  if (before) return `<div class="vx-box vx-in">${part('💉', `Vaccines at this visit · ${picked.length}`, pk,
    picked.map(r => `<div class="vx-q"><span class="t">${esc(r.name)}<small>${vacTag(r)}</small></span><button class="vx-x" data-vacoff="${r.id}" aria-label="Not at this visit">✕</button></div>`).join('')
    || '<small class="muted">None picked.</small>')}</div>`;
  const rows = [...given.map(e => `<div class="vx-q"><span class="t">${esc(e.name)}<small>Given ${esc(dateText(e.start, false))}${v.location ? ` · ${esc(v.location)}` : ''}</small></span><button class="chip vx-asked" data-vacgiven="${e.vacId}">✓ Given</button></div>`),
    ...picked.map(r => `<div class="vx-q"><span class="t">${esc(r.name)}<small>Not given yet</small></span><button class="chip" data-vacgiven="${r.id}">Given?</button></div>`)];
  if (!rows.length && !['checkup', 'vaccines'].includes(v.kind || 'checkup')) return '';
  return `<div class="vx-box vx-in">${part('💉', 'Vaccines', `${given.length} of ${given.length + picked.length} given · ${pk}`, rows.join('') || '<small class="muted">No vaccines at this visit.</small>')}</div>`;
}
function viewBody() {
  const v = liveVisit();
  if (!v) return `<div class="sheet-title"><h2>Visit</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div><div class="empty">This visit was deleted.</div>`;
  const now = Date.now(), u = upcoming(S.entries, L_startOfDay(now)).find(x => !x.legacy && x.from.id === v.id), tb = isUndated(v), fut = tb || v.start > now;
  const right = u ? countdown(u, now) : '', lk = isLocked(v), editing = ED?.id === v.id;
  if (ED && ED.id !== v.id) endEdit(true); // another visit was left unlocked: keep its changes
  const line = (ic, t) => (t ? `<small>${ic} ${esc(t)}</small>` : '');
  const nb = $('#vi-note'), typed = nb?.dataset.vnote === v.id ? nb.value : null; // a redraw (the other phone, a save) keeps what's being typed
  const inner = `<div class="vx-h"><span class="vx-ic">${kindIc(v.kind)}</span>
      <span class="m"><b>${esc(titleOf(v))}</b>${line('📅', tb ? 'No date yet' : whenText(v.start, v.time))}${tb && v.aim ? `<small class="vx-aim">🎯 ${esc(aimText(v.aim))}</small>` : ''}${line('📍', v.location)}${line('👩‍⚕️', v.doctor)}
      <span class="vx-pill">${tb ? tbPill(v) : fut ? pill(v.confirmed) : ''}<span class="vx-kind">${esc(kindName(v.kind))}</span></span></span>${right}</div>`;
  const sub = lk ? `Past visit · ${dateText(v.start, false)}` : editing ? 'Editing · tap the card for date, doctor, place' : 'Tap the card to change the details';
  return `<div class="sheet-title"><h2>${esc(titleOf(v))}<small>${esc(sub)}</small></h2>
      <button class="iconbtn" data-act="${editing ? 'vclose' : 'close'}" aria-label="Close">✕</button></div>
    ${editing ? '<div class="vx-editing">✏️ Editing. Save keeps your changes, Cancel throws them away.</div>' : ''}
    ${lk ? `<div class="vx k-${v.kind || 'checkup'} vx-sum">${inner}</div>` : `<button class="vx k-${v.kind || 'checkup'} vx-sum" data-vedit="${v.id}" aria-label="Change the details">${inner}</button>`}
    ${isOn('illness') && (illOf(v) || (!tb && illsNear(v.start).length)) ? forRow(v, lk) : ''}
    ${visitVacs(v, lk)}
    ${visitQs({ id: v.id }, lk)}
    ${tb ? '' : visitRx(v, lk)}
    <div class="vx-box vx-in">${part('📝', fut ? 'Notes' : 'Visit notes', '', lk ? (v.note ? `<div class="vx-note">${esc(v.note)}</div>` : '<small class="muted">No notes.</small>')
      : `<textarea id="vi-note" class="vx-notebox" data-vnote="${v.id}" placeholder="${fut ? 'Things to bring, anything else to discuss' : 'Weight, length, advice, anything to watch'}">${esc(typed ?? v.note ?? '')}</textarea>`)}</div>
    ${!tb && (fut || (u && isDay(u, now))) && opt('visits', 'report') && isOn('pedreport') ? `<button class="vx-bar vx-report" data-act="vreport"><span class="ic">📄</span><span class="m"><b>Pediatrician report</b><small>Since the last visit, to show the doctor</small></span><span class="go">Open ›</span></button>` : ''}
    ${!tb && fut && opt('visits', 'cal') ? `<button class="btn wide vx-cal" data-vcal="${v.id}">📅 Add to phone calendar</button>` : ''}
    ${u && isDay(u, now) ? `<button class="btn wide vx-done-btn" data-vdone="${v.id}">✓ Visit done</button>` : ''}
    ${tb ? `<button class="btn primary wide vx-setdate" data-vsetdate="${v.id}">📅 Set date</button>
      <p class="fine">Plan it now: pick the vaccines and questions, add notes. Once the clinic gives you a day, tap 📅 Set date. Asked? and Given? appear on the visit day.</p>`
      : lk ? `<button class="btn wide vx-unlock" data-vunlock="${v.id}">✏️ Edit visit</button>
      <p class="fine">Past visits are locked so nothing changes by accident. 💊 Give it and ＋ To buy still work.</p>`
      : editing ? `<button class="btn primary wide vx-save" data-vsave="${v.id}">Save</button><button class="vx-cancel" data-vrevert="${v.id}">Cancel (throw away changes)</button>`
      : '<p class="fine">Everything here saves as you go. ✕ sends a question back to the waiting list, or takes a vaccine off this visit (it stays on your Vaccines list). Tap a prescribed medicine to add what the doctor said.</p>'}`;
}
// ---------- 💊 Prescribed ----------
export const rxOf = v => (v.rx || []).filter(r => r && r.name);
const rxOn = () => isOn('cabinet');
// Where a prescribed medicine stands: at home (from the cabinet, not expired), on the To buy list, bought but not
// in the cabinet yet, or not at home.
export function rxState(r) {
  const m = medById(r.medId);
  if (m && medStatus(m) !== 'expired') return { home: true, m, text: `✓ At home${stockLine(m) ? ` · ${stockLine(m)}` : ''}` };
  const x = r.buyId && (S.supplies || []).find(y => y.id === r.buyId && !y.deleted);
  if (x && !x.bought) return { text: '🛒 On the To buy list' };
  if (x) return { add: true, text: 'Bought · not in the cabinet yet' };
  return { buy: true, text: m ? `Expired at home · ${stockLine(m)}` : 'Not at home' };
}
export const rxText = v => rxOf(v).map(r => `${r.name}${howText(r.how) ? ` (${howText(r.how)})` : ''}${rxState(r).home ? ' (at home)' : ''}`).join(', ');
// The read-only line on the Next visit and Past visit cards.
function rxPart(v) {
  const rx = rxOf(v);
  return rx.length && rxOn() ? part('💊', 'Prescribed', String(rx.length), mini(rx.map(r => `${rxState(r).home ? '✓ ' : ''}${esc(r.name)}`))) : '';
}
// Inside the visit: each one with where it stands and one button (💊 Give it · ＋ To buy · Add to cabinet), ✕ removes it.
// Each row: the doctor's instructions (or "＋ Add the doctor's instructions"), where it stands, one button. Tap the row for
// the instructions card (Remove is in there). Locked: the same rows, read only, but Give it / To buy still work.
function visitRx(v, lk = false) {
  if (!rxOn()) return '';
  const rows = rxOf(v).map((r, i) => {
    const st = rxState(r), sp = st.m && supFor(st.m.id), k = `${v.id}:${i}`, how = howText(r.how);
    const btn = inTreatment(v, r) ? '<span class="vx-st ok">🤒 In treatment</span>' : st.home ? (sp ? `<span class="vx-st ok">💊 ${sp.paused ? 'Paused' : 'Giving'}</span>` : `<button class="chip" data-rxgive="${k}">💊 Give it</button>`)
      : st.buy && isOn('supplies') ? `<button class="chip" data-rxbuy="${k}">＋ To buy</button>` : st.add ? `<button class="chip" data-rxcab="${k}">Add to cabinet</button>` : '';
    const t = `${esc(r.name)}${how ? `<small class="rx-how">🩺 ${esc(how)}</small>` : lk ? '' : '<small class="rx-addhow">＋ Add the doctor\'s instructions</small>'}<small>${esc(st.text)}</small>`;
    return lk ? `<div class="vx-q vx-rx"><span class="t">${t}</span>${btn}</div>`
      : `<div class="vx-q vx-rx"><button class="t rx-open" data-rxhow="${k}">${t}</button>${btn}<button class="rx-chev" data-rxhow="${k}" aria-label="Open">›</button></div>`;
  });
  return `<div class="vx-box vx-in">${part('💊', 'Prescribed', lk ? (rows.length ? String(rows.length) : '') : `<button class="vx-link" data-rxadd="${v.id}">＋ Add</button>`, rows.join('') || '<small class="muted">Nothing prescribed.</small>')}</div>`;
}

// ---------- The doctor's instructions for one prescribed medicine ----------
// Opened from its row on the visit. Every part is optional. How often: Every [n] hours (typed) or Times of day
// (a drop-down with ticks), and under it "Other" for their own words ("before going to bed"), shown exactly as written.
// Done writes it onto the visit's rx item (r.how); Change swaps the medicine; Remove takes it off this visit.
const DUR = [['3', '3 days'], ['5', '5 days'], ['7', '7 days'], ['10', '10 days'], ['u', 'Until better'], ['n', 'Only when needed']];
const FOOD = [['with', 'With food'], ['before', 'Before food'], ['any', 'Doesn\'t matter']];
const howDraft = r => { const h = r.how || {};
  return { name: r.name, medId: r.medId || '', buyId: r.buyId || '', dose: h.dose || '', mode: (h.times || []).length ? 'times' : 'every', everyH: h.everyH || '', times: [...(h.times || [])],
    other: h.other || '', otherOpen: !!h.other, maxDay: h.maxDay || '', dur: h.whenNeeded ? 'n' : h.untilBetter ? 'u' : h.days ? String(h.days) : '', food: h.food || '', note: h.note || '', ddOpen: false }; };
function howKeep() {
  const d = S.sheet?.draft; if (!d || !$('#rh-dose')) return;
  d.dose = $('#rh-dose').value; d.note = $('#rh-note').value; d.maxDay = $('#rh-max').value;
  if ($('#rh-every')) d.everyH = $('#rh-every').value; if ($('#rh-other')) d.other = $('#rh-other').value;
}
function howBody() {
  const sh = S.sheet, d = sh.draft, v = visits().find(x => x.id === sh.visitId); if (!v) return '';
  const st = rxState(d), m = medById(d.medId), times = d.times.map(t => TIMES.find(x => x[0] === t)?.[1]).filter(Boolean);
  return `<div class="sheet-title"><h2>💊 ${esc(d.name)}<small>Prescribed at ${esc(titleOf(v))} · ${esc(dateText(v.start, false))}</small></h2><button class="iconbtn" data-act="rxhowback" aria-label="Close">✕</button></div>
    <div class="sup-medbox"><span class="ic">🧴</span><span class="m"><b>${esc(m?.name || d.name)}</b><small>${esc(st.text)}</small></span><button class="sup-change" data-act="rxswap">Change</button></div>
    <div class="flabel">🩺 What the doctor said</div>
    <label class="field"><span>Dose</span><input id="rh-dose" value="${esc(d.dose)}" placeholder="e.g. 2.5 ml, 2 drops each ear" autocomplete="off"></label>
    <div class="flabel">How often</div>
    <div class="seg2"><button class="${d.mode === 'every' ? 'on' : ''}" data-rhmode="every">Every … hours</button><button class="${d.mode === 'times' ? 'on' : ''}" data-rhmode="times">Times of day</button></div>
    ${d.mode === 'every' ? `<label class="rh-hrs">Every <input id="rh-every" type="number" inputmode="numeric" min="1" max="72" value="${esc(d.everyH)}" placeholder="–"> hours</label>`
      : `<button class="rh-dd ${d.ddOpen ? 'open' : ''}" data-rhdd="1"><span>${esc(times.join(', ') || 'Pick times of day')}</span><span class="ar">${d.ddOpen ? '▴' : '▾'}</span></button>
        ${d.ddOpen ? `<div class="rh-ddlist">${TIMES.map(([k, l]) => `<label><input type="checkbox" data-rhtime="${k}" ${d.times.includes(k) ? 'checked' : ''}>${l}</label>`).join('')}</div>` : ''}`}
    ${d.otherOpen ? `<label class="field rh-oth"><span>Other</span><input id="rh-other" value="${esc(d.other)}" placeholder="e.g. after feeding, before bath, before bed" autocomplete="off"></label>`
      : '<button class="rh-othlink" data-rhother="1">Other</button>'}
    <label class="field rh-max"><span>At most, in 24 h (optional)</span><input id="rh-max" type="number" inputmode="numeric" min="1" max="24" value="${esc(d.maxDay)}" placeholder="e.g. 4"></label>
    <div class="flabel">For how long</div>${chips(DUR, d.dur, 'rhdur')}
    <div class="flabel">Food</div>${chips(FOOD, d.food, 'rhfood')}
    <label class="field"><span>Anything else the doctor said</span><textarea id="rh-note" placeholder="e.g. warm the bottle in your hand first">${esc(d.note)}</textarea></label>
    <button class="btn primary wide" data-act="rxhowdone">Done</button>
    <button class="dellink" data-act="rxhowdel">Remove from this visit</button>`;
}
function howOf(d) {
  const n = x => { const k = parseInt(x, 10); return k > 0 ? k : null; };
  const how = { dose: d.dose.trim(), everyH: d.mode === 'every' ? n(d.everyH) : null, times: d.mode === 'times' ? TIMES.map(t => t[0]).filter(t => d.times.includes(t)) : [],
    other: d.other.trim(), maxDay: n(d.maxDay), days: /^\d+$/.test(d.dur) ? +d.dur : null, untilBetter: d.dur === 'u', whenNeeded: d.dur === 'n', food: d.food || '', note: d.note.trim() };
  return howText(how) || how.note ? how : null;
}
// The card behind Change: the cabinet, or type one that isn't at home.
function swapBody() {
  const sh = S.sheet, cur = sh.back.draft.medId;
  return `<div class="sheet-title"><h2>Which medicine?</h2><button class="iconbtn" data-act="rxswapback" aria-label="Close">✕</button></div>
    <div class="vx-ph">At home · in your Medicine cabinet</div>
    <div class="list">${cabItems().map(m => `<button class="li ${m.id === cur ? 'on' : ''}" data-rxswapto="${m.id}"><span class="m"><b>${esc(m.name)}</b><small>${esc(stockLine(m) || 'In the cabinet')}</small></span><span class="chev">${m.id === cur ? '✓' : '›'}</span></button>`).join('') || '<div class="empty">The cabinet is empty.</div>'}</div>
    <div class="vx-ph">Not at home</div>
    <div class="vx-new"><input id="rx-swapnew" placeholder="Type its name" autocomplete="off"><button class="btn" data-act="rxswaptyped">Use it</button></div>`;
}
// The card behind "＋ Add": what's in the cabinet (＋ Add / ✓ Added), or type one that isn't at home.
function rxPickBody() {
  const v = visits().find(x => x.id === S.sheet.visitId); if (!v) return '';
  const on = new Set(rxOf(v).map(r => r.medId).filter(Boolean));
  return `<div class="sheet-title"><h2>Prescribed at<small>${esc(titleOf(v))} · ${esc(dateText(v.start, false))}</small></h2><button class="iconbtn" data-act="pickdone" aria-label="Close">✕</button></div>
    <div class="vx-ph">At home · in your Medicine cabinet</div>
    <div class="vx-box">${cabItems().map(m => `<div class="vx-q"><span class="t">${esc(m.name)}<small class="${medStatus(m) === 'expired' ? 'sup-warn' : ''}">${esc(stockLine(m) || 'In the cabinet')}</small></span>
      <button class="chip ${on.has(m.id) ? 'vx-added' : 'vx-add'}" data-rxpick="${m.id}">${on.has(m.id) ? '✓ Added' : '＋ Add'}</button></div>`).join('') || '<div class="empty">The cabinet is empty.</div>'}</div>
    <div class="vx-ph">Not at home</div>
    <div class="vx-new"><input id="rx-new" placeholder="Type its name, e.g. Amoxicillin" autocomplete="off"><button class="btn" data-act="rxnew">＋ Add</button></div>
    <p class="fine">${isOn('supplies') ? 'One you type goes on the Supplies list to buy. Once bought, "Add to cabinet" there puts it at home.' : 'Check the cabinet above before you type one.'}</p>
    <button class="btn primary vx-done" data-act="pickdone">Done${rxOf(v).length ? ` · ${rxOf(v).length} prescribed` : ''}</button>`;
}
const rxAt = k => { const [id, i] = k.split(':'), v = visits().find(x => x.id === id); return v ? { v, i: +i, r: rxOf(v)[+i] } : {}; };
const setRx = (v, rx) => { putV(v, { rx }); v.rx = rx; syncRx(v); redraw(); };
// ---------- 🤒 For illness (Dec 16) ----------
// A visit can be for an illness (illnessId; '' = none; not set = the illness going on that day, see linkOf). What it
// prescribes joins that illness's Treatment by itself (dose and Give every from the doctor's instructions, rxFrom =
// this visit), with Undo; changing the instructions here updates those Treatment rows. Removing a medicine from the
// visit leaves the Treatment alone (remove it in Edit plan). Only while the illness is still going.
const illOf = v => { const id = linkOf(v); return id ? illnesses().find(i => i.id === id) || null : null; };
const inTreatment = (v, r) => { const ill = illOf(v); return !!ill && !ill.endDay && planOf(ill).some(p => (r.medId && p.medId === r.medId) || p.name === r.name); };
function syncRx(v) {
  const ill = illOf(v); if (!ill || ill.endDay) return;
  const before = (ill.plan || []).map(p => ({ ...p })), plan = before.map(p => ({ ...p })), added = [];
  for (const r of rxOf(v)) {
    const how = r.how || {}, i = plan.findIndex(p => (r.medId && p.medId === r.medId) || p.name === r.name);
    const item = { medId: r.medId || '', name: r.name, dose: how.dose || '', everyH: everyOf(how), days: how.days || 0, remind: !how.whenNeeded, needed: !!how.whenNeeded, rxFrom: v.id };
    if (i < 0) { plan.push(item); added.push(r.name); }
    else if (plan[i].rxFrom === v.id) plan[i] = { ...plan[i], medId: item.medId || plan[i].medId, dose: item.dose || plan[i].dose, everyH: item.everyH || plan[i].everyH, days: item.days || plan[i].days || 0, remind: item.remind && plan[i].remind !== false };
  }
  if (JSON.stringify(plan) === JSON.stringify(before)) return;
  put('illnesses', ill.id, { plan }, ill); ill.plan = plan;
  if (added.length) toast(`${added.join(', ')} added to the ${ill.name} treatment`, [{ label: 'Undo', fn: () => { db.saveItem('illnesses', ill.id, { plan: before }); ill.plan = before; redraw(); } }]);
}
const forRow = (v, lk) => { const ill = illOf(v); if (!ill && lk) return '';
  return `<div class="vx-for">🤒 <b>${ill ? `For illness: ${esc(ill.name)}` : 'Not for an illness'}</b>${lk ? '' : `<button class="vx-link" data-vedit="${v.id}">Change</button>`}</div>`; };
// A typed prescription: onto the Supplies list (Medicine cabinet), remembered as buyId.
function buyRx(v, name) {
  if (!isOn('supplies')) return '';
  const id = db.newItemId('supplies');
  put('supplies', id, { name, cat: 'Medicine cabinet', rxVisit: v.id, bought: false, boughtAt: null, addedAt: Date.now(), deleted: false });
  return id;
}

// The card behind the vaccines "＋ Pick": the parents' own list, still to give.
function vacPickBody() {
  const v = visits().find(x => x.id === S.sheet.visitId); if (!v) return '';
  const on = new Set(vacsDue(v).map(r => r.id)), rows = vacPlan(S.entries).filter(r => !r.dose);
  return `<div class="sheet-title"><h2>Vaccines for<small>${esc(titleOf(v))} · ${esc(dateText(v.start, false))}</small></h2><button class="iconbtn" data-act="pickdone" aria-label="Close">✕</button></div>
    <div class="vx-ph">From your list · tap ＋ to bring to this visit</div>
    <div class="vx-box">${rows.map(r => `<div class="vx-q"><span class="t">${esc(r.name)}<small>${vacTag(r)}</small></span><button class="chip ${on.has(r.id) ? 'vx-added' : 'vx-add'}" data-vacpick2="${r.id}">${on.has(r.id) ? '✓ Added' : '＋ Add'}</button></div>`).join('')
      || '<div class="empty">No vaccines to give on your list. Add the ones you choose on the Vaccines page.</div>'}</div>
    <p class="fine">Only vaccines on your own list show here (add more on the Vaccines page). Given ones don't show.</p>
    <button class="btn primary vx-done" data-act="pickdone">Done${on.size ? ` · ${on.size} picked` : ''}</button>`;
}
const setVacs = (v, ids) => putV(v, { vacIds: [...new Set(ids)], vacSet: true });
function toggleGiven(v, vacId) {
  const dose = vacsGiven(v.id).find(e => e.vacId === vacId);
  if (dose) { put('entries', dose.id, { deleted: true }, dose); toast('Not given', [{ label: 'Undo', fn: () => db.saveEntry(dose.id, { deleted: false }) }]); return; }
  const vac = (S.vaccines || []).find(x => x.id === vacId); if (!vac) return;
  const id = db.newId();
  put('entries', id, { type: 'vaccine', vacId, name: vac.name, place: 'clinic', start: v.start, end: v.start, visitId: v.id, note: v.location || '', by: S.me, deleted: false });
  if (!(v.vacIds || []).includes(vacId)) putV(v, { vacIds: [...(v.vacIds || []), vacId] });
  toast(`${vac.name} given`, [{ label: 'Undo', fn: () => db.saveEntry(id, { deleted: true }) }]);
}

const doctors = () => [...new Set([...S.contacts.filter(c => !c.deleted && ['Pediatrician', 'Hospital', 'Nurse line'].includes(c.role)).map(c => c.name),
  ...visits().map(v => v.doctor).filter(Boolean)])];

function body() {
  if (S.sheet.id && !S.sheet.edit) return viewBody();
  const d = S.sheet.draft, isToday = d.date === today(), happened = isToday && happenedOf(d);
  const future = !happened && d.date && new Date(`${d.date}T${d.time || '12:00'}`).getTime() > Date.now();
  // On the visit day and after, what happened comes first (questions, vaccines, notes); before it, the details do.
  // Editing a saved visit: only the details (questions, vaccines and notes live on the locked card). A new visit: details + notes.
  const day = false, visit = d.id ? '' : `<label class="field"><span>${future || !d.date ? 'Notes' : 'Visit notes'}</span><textarea id="vi-note" placeholder="${future || !d.date ? 'Things to bring, anything to remember' : 'Weight, length, advice, anything to watch'}">${esc(d.note)}</textarea></label>`;
  return `<div class="sheet-title"><h2>${d.id ? 'Edit details' : 'Add visit'}</h2><button class="iconbtn" data-act="${d.id ? 'vcancel' : 'close'}" aria-label="Close">✕</button></div>
    <div class="two"><div class="field"><span class="vi-dlab">Date${d.date === today() ? '' : '<button class="vi-today" data-vtoday="1">Today</button>'}</span><input type="date" id="vi-date" value="${esc(d.date)}"></div>
      <label class="field"><span>Time</span><input type="time" id="vi-time" value="${esc(d.time)}"></label></div>
    ${d.date ? (d.id ? '<button class="vi-clear" data-vcleardate="1">Clear date (back to To book)</button>' : '')
      : `<p class="vi-hint">No date yet? Leave it empty: it goes under <b>To book</b>. Add the date once the clinic gives you one.</p>${aimBlock(d)}`}
    ${isToday ? `<label class="check"><input type="checkbox" id="vi-done" ${happened ? 'checked' : ''}><span>Already happened <small class="muted">(otherwise it's today's visit until you mark it done)</small></span></label>` : ''}
    ${future ? `<label class="check"><input type="checkbox" id="vi-conf" ${d.confirmed ? 'checked' : ''}><span>Confirmed <small class="muted">(otherwise Planned)</small></span></label>` : ''}
    ${day ? visit : ''}
    <div class="flabel">Type</div>${chips(typeChoices(), d.kind, 'vkind')}
    ${illChips(d)}
    <label class="field"><span>Title</span><input id="vi-title" value="${esc(d.title)}" placeholder="e.g. 1-month check-up" autocomplete="off"></label>
    <label class="field"><span>Doctor</span><input id="vi-doctor" value="${esc(d.doctor)}" list="vi-doctors" placeholder="Name (from Contacts or type one)" autocomplete="off">
      <datalist id="vi-doctors">${doctors().map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
    <label class="field"><span>Location</span><input id="vi-loc" value="${esc(d.location)}" list="vi-locs" placeholder="Clinic or hospital" autocomplete="off">
      <datalist id="vi-locs">${[...new Set(visits().map(v => v.location).filter(Boolean))].map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
    ${day ? '' : visit}
    <div class="btn-row">${d.id ? '<button class="btn" data-act="vcancel">Cancel</button>' : ''}<button class="btn primary" data-act="savevisit">Save</button></div>
    ${d.id ? `<div class="btn-row">${delBtn('delvisit', S.sheet.confirmDelete)}</div>` : ''}`;
}

// Vaccines at this visit (Check-up or Vaccines): the plan's vaccines still to give, plus any already given at this visit.
// Past visit: saving marks the ticked ones as given (date and place of the visit). Upcoming: they show as planned.
function vacBlock(d, future) {
  const rows = vacPlan(S.entries).filter(r => !r.dose || r.dose.visitId === d.id && d.id);
  if (!rows.length) return d.kind === 'vaccines' ? `<div class="vacpick"><div class="flabel">💉 Vaccines at this visit</div><p class="fine">Add the vaccines you choose on the Vaccines page, then tick them here.</p></div>` : '';
  const on = new Set(d.vacIds || []);
  return `<div class="vacpick"><div class="flabel">💉 ${future ? 'Vaccines at this visit' : 'Vaccines given'} <small>· from your list</small></div>
    ${rows.map(r => `<label class="check"><input type="checkbox" data-vacpick="${r.id}" ${on.has(r.id) || r.dose ? 'checked' : ''} ${r.dose ? 'disabled' : ''}><span>${esc(r.name)}<small class="muted" style="display:block">${r.dose ? 'Given at this visit' : r.status === 'overdue' ? 'Overdue' : r.status === 'soon' ? vacSoon(r) : r.due ? `Due ${dateText(r.due)}` : ''}</small></span></label>`).join('')}
    <p class="fine">${future ? 'They show as planned for this visit. Open the visit after it and Save to mark them given.' : 'Saving marks the ticked ones as given, with this visit\'s date and place.'}</p></div>`;
}

// "For illness" chips on the details card: the illnesses near the visit's date, plus None.
function illChips(d) {
  if (!isOn('illness')) return '';
  const at = d.date ? new Date(`${d.date}T12:00`).getTime() : Date.now(), near = illsNear(at), cur = d.illnessId ?? linkOf({ start: at });
  if (!near.length && !cur) return '';
  const opts = [...near, ...(cur && !near.some(i => i.id === cur) ? illnesses().filter(i => i.id === cur) : [])];
  return `<div class="flabel">🤒 For illness</div>${chips([...opts.map(i => [i.id, i.name]), ['', 'None']], cur || '', 'vill')}`;
}
function keep() {
  const d = S.sheet?.draft;
  if (!d || !$('#vi-date')) return;
  d.date = $('#vi-date').value; d.time = $('#vi-time').value; d.title = $('#vi-title').value; d.doctor = $('#vi-doctor').value;
  d.location = $('#vi-loc').value; if ($('#vi-note') && !d.id) d.note = $('#vi-note').value; d.confirmed = !!$('#vi-conf')?.checked;
  if ($('#vi-done')) d.happened = $('#vi-done').checked;
  if ($('#vi-aimn')) { const n = parseInt($('#vi-aimn').value, 10); d.aim = n > 0 ? `${$('#vi-aimu').value}${n}` : ''; }
  if ($('#vi-aimm')) d.aim = $('#vi-aimm').value || '';
}
// The aim saved: only one that matches the Age / Month choice ('' = Not sure, or none picked).
function aimSaved(d) {
  const aim = aimOf(d), mode = d.aimMode || (isMonthAim(aim) ? 'month' : d.aim === '' ? 'none' : 'age');
  return mode === 'none' || !aim || (mode === 'month') !== isMonthAim(aim) ? '' : aim;
}
// Aim for (only while there's no date): the baby's age, a month, or Not sure. A new check-up or vaccines visit starts
// with the age of the next vaccines due on the Vaccines list (no tap); any tap here takes over.
const AGES = ['w6', 'm2', 'm4', 'm6', 'm9', 'm12'];
function autoAim(d) {
  if (d.id || !['checkup', 'vaccines'].includes(d.kind)) return '';
  const r = vacPlan(S.entries).find(x => !x.dose && !x.visit && x.ageM > 0 && x.status !== 'overdue');
  if (!r) return '';
  return Number.isInteger(r.ageM) ? `m${r.ageM}` : `w${Math.round(r.ageM * 30.44 / 7)}`;
}
const aimOf = d => (d.aim !== undefined ? d.aim : autoAim(d));
const nextMonths = () => { const t = new Date(); t.setDate(1); return Array.from({ length: 6 }, (_, i) => { const m = new Date(t.getFullYear(), t.getMonth() + i, 1);
  return `${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`; }); };
function aimBlock(d) {
  const aim = aimOf(d), mode = d.aimMode || (isMonthAim(aim) ? 'month' : d.aim === '' ? 'none' : 'age');
  const seg = [['age', "Baby's age"], ['month', 'Month'], ['none', 'Not sure']].map(([k, l]) => `<button class="${mode === k ? 'on' : ''}" data-vaimmode="${k}">${l}</button>`).join('');
  let list = '';
  if (mode === 'age') {
    const other = d.aimOther || (aim && !isMonthAim(aim) && !AGES.includes(aim));
    list = `<div class="timeline-chips wrap">${AGES.map(a => `<button class="chip ${aim === a && !other ? 'on' : ''}" data-vaim="${a}">${ageWord(a)}</button>`).join('')}<button class="chip ${other ? 'on' : ''}" data-vaimother="1">Other…</button></div>
      ${other ? `<div class="vi-aimother"><input type="number" id="vi-aimn" min="1" max="60" inputmode="numeric" value="${aim && !isMonthAim(aim) ? +aim.slice(1) : ''}" placeholder="8">
        <select id="vi-aimu"><option value="w" ${aim[0] !== 'm' ? 'selected' : ''}>weeks</option><option value="m" ${aim[0] === 'm' ? 'selected' : ''}>months</option></select></div>` : ''}`;
  } else if (mode === 'month') {
    const ms = nextMonths(), later = d.aimOther || (isMonthAim(aim) && !ms.includes(aim));
    list = `<div class="timeline-chips wrap">${ms.map(m => `<button class="chip ${aim === m && !later ? 'on' : ''}" data-vaim="${m}">${monthWord(m, false)}</button>`).join('')}<button class="chip ${later ? 'on' : ''}" data-vaimother="1">Later…</button></div>
      ${later ? `<div class="vi-aimother"><input type="month" id="vi-aimm" value="${isMonthAim(aim) ? aim : ''}"></div>` : ''}`;
  }
  const line = mode !== 'none' && aim && (mode === 'month') === isMonthAim(aim) ? `<div class="vi-aimline">🎯 ${esc(aimText(aim))}${d.aim === undefined ? '<small>Picked by itself: the next vaccines on your list are due then.</small>' : ''}</div>` : '';
  return `<div class="vi-aim"><div class="flabel">Aim for <small class="muted">(optional)</small></div><div class="vi-seg">${seg}</div>${list}${line}</div>`;
}
// A visit dated today: "Already happened" (it's filed under Past) or still to come (today's visit until ✓ Visit done).
// Unless someone changed the tick, it's on when there's no time or the time has passed: logging a visit afterwards
// takes no extra tap, and one with no time is no longer read as "12:00, still to come" in the morning.
function happenedOf(d) {
  if (d.happened != null) return d.happened;
  return !d.time || new Date(`${d.date}T${d.time}`).getTime() <= Date.now();
}

function save() {
  keep();
  const d = S.sheet.draft;
  if (!d.date) return saveToBook(d);
  const start = d.time ? new Date(`${d.date}T${d.time}`).getTime() : (d.id && d.date === dayOf(d.start) ? d.start : startFor(d.date));
  const done = d.date === today() ? happenedOf(d) : !!d.done && start <= Date.now();
  const fields = { done, aim: '', kind: d.kind, title: d.title.trim() || kindName(d.kind), doctor: d.doctor.trim(), location: d.location.trim(), time: d.time || '',
    confirmed: start > Date.now() && !done ? !!d.confirmed : true, note: d.note.trim(), vacIds: ['vaccines', 'checkup'].includes(d.kind) ? [...(d.vacIds || [])] : [] };
  if (d.illnessId !== undefined) fields.illnessId = d.illnessId || '';
  if (d.id) { // details only; back to the locked card
    const { note, vacIds, ...details } = fields;
    const v0 = visits().find(x => x.id === d.id);
    putV(v0, { ...details, start, end: start });
    if (v0 && 'illnessId' in details) { v0.illnessId = details.illnessId; syncRx(v0); }
    S.sheet = { kind: 'visit', id: d.id, edit: false }; drawSheet(); redraw(); return toast('Saved', []);
  }
  closeSheet();
  // A past (or today's) visit: each ticked vaccine not given yet becomes a given dose.
  const visitId = d.id || db.newId();
  if (fields.vacIds.length && (start <= Date.now() || done)) {
    const given = new Set(vacDoses(S.entries).map(e => e.vacId));
    for (const v of S.vaccines.filter(x => fields.vacIds.includes(x.id) && !given.has(x.id))) {
      db.saveEntry(db.newId(), { type: 'vaccine', vacId: v.id, name: v.name, place: 'clinic', start, end: start, visitId, note: fields.location, by: S.me, deleted: false });
    }
  }
  const w = start > Date.now() && !done ? waiting().length : 0;
  logEntry({ id: visitId, type: 'visit', start, end: start, note: fields.note, more: fields }, { toastText: `${fields.title} saved`,
    extra: () => (w ? [{ label: 'Pick questions', fn: () => openSheet('askpick', { visitId }) }] : []) });
}

// No date: a visit to book (start = null keeps it off Activity, Last 24 h, Reports and Notion until it has one).
function saveToBook(d) {
  const fields = { start: null, end: null, done: false, confirmed: false, time: '', aim: aimSaved(d), kind: d.kind, title: d.title.trim() || kindName(d.kind),
    doctor: d.doctor.trim(), location: d.location.trim() };
  if (d.illnessId !== undefined) fields.illnessId = d.illnessId || '';
  if (d.id) { // Clear date on a booked visit: back to To book, with its questions, vaccines and notes
    putV(visits().find(x => x.id === d.id), fields);
    S.sheet = { kind: 'visit', id: d.id, edit: false }; drawSheet(); redraw(); return toast('Back to To book', []);
  }
  const id = db.newId(), w = waiting().length;
  closeSheet(); buzz();
  db.saveEntry(id, { id, type: 'visit', ...fields, note: d.note.trim(), vacIds: ['vaccines', 'checkup'].includes(d.kind) ? [...(d.vacIds || [])] : [],
    kind: d.kind, by: S.me, createdAt: Date.now(), deleted: false });
  toast(`${fields.title} · to book`, [{ label: 'Undo', fn: () => db.saveEntry(id, { deleted: true }) }, ...(w ? [{ label: 'Pick questions', fn: () => openSheet('askpick', { visitId: id }) }] : [])]);
}

// A question written straight into the list (no record behind it).
function addQuestion() {
  const t = ($('#vq-new')?.value || '').trim();
  if (!t) return;
  const id = db.newId(), now = Date.now(), at = S.sheet?.kind === 'askpick' ? S.sheet.visitId : '';
  const open = at && slots().some(u => u.from.id === at);
  put('entries', id, { id, type: 'question', note: t, askDoc: true, ...(at ? { askVisit: at } : {}), askDone: !!at && !open, start: now, end: now, by: S.me, createdAt: now, deleted: false });
  redraw();
  // Say where it went (persona round 2: with no word, "Nothing waiting" stayed on screen and it was added twice).
  const u = at ? slots().find(x => x.from.id === at) : autoSlot();
  toast(u ? `Question added to the ${u.title}` : 'Question saved · waiting for a visit', [{ label: 'Undo', fn: () => put('entries', id, { deleted: true }) }]);
}

// Doctor visits settings → Usual doctor (both phones): a new visit starts with them; Ask each time = empty.
const usualDoctor = () => { const v = opt('visits', 'doctor'); return v === 'ask' ? '' : v || doctors()[0] || ''; };
// A new visit starts with no date (Dec 17): plan it now, add the date once it's booked. "Today" fills it in one tap.
const newDraft = () => ({ date: '', time: '', kind: 'checkup', title: '', doctor: usualDoctor(), location: '', note: '', confirmed: false });
const draftOf = v => ({ ...v, date: isUndated(v) ? '' : dayOf(v.start), aim: v.aim || '', time: v.time || '', title: v.title || '', doctor: v.doctor || '', location: v.location || '', note: v.note || '', confirmed: !!v.confirmed, vacIds: [...(v.vacIds || [])], happened: !isUndated(v) && dayOf(v.start) === today() ? !!v.done : null });
const openVisit = v => openSheet('visit', { id: v.id, edit: false });
const editVisit = v => { S.sheet = { kind: 'visit', id: v.id, edit: true, draft: draftOf(v), confirmDelete: false }; drawSheet(); };
// Back to the card this one was opened from (the visit), or close.
const backOr = () => { const b = S.sheet?.back; if (b) { S.sheet = b; drawSheet(); } else closeSheet(); };
const from = () => (S.sheet?.kind === 'visit' ? (keep(), S.sheet) : null);
const keepNote = v => { const el = $('#vi-note'); if (el && el.dataset.vnote && el.value.trim() !== (v.note || '')) putV(v, { note: el.value.trim() }); };
const fromView = () => (S.sheet?.kind === 'visit' && S.sheet.id && !S.sheet.edit ? S.sheet : null);

// 📅 Add to phone calendar (Extras, off): a small .ics file the phone's calendar opens, with a reminder the day before
// and 2 hours before. Nothing is sent anywhere: the file is made on the phone.
export function icsOf(v) {
  const d = new Date(v.start), pad = n => String(n).padStart(2, '0');
  const stamp = t => `${t.getUTCFullYear()}${pad(t.getUTCMonth() + 1)}${pad(t.getUTCDate())}T${pad(t.getUTCHours())}${pad(t.getUTCMinutes())}00Z`;
  const day = t => `${t.getFullYear()}${pad(t.getMonth() + 1)}${pad(t.getDate())}`;
  const txt = x => String(x || '').replace(/[\\;,]/g, m => `\\${m}`).replace(/\n/g, '\\n');
  const timed = !!v.time, end = new Date(v.start + 60 * 60e3), next = new Date(d); next.setDate(next.getDate() + 1);
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Baby app//Visits//EN', 'BEGIN:VEVENT', `UID:${v.id}@baby-app`, `DTSTAMP:${stamp(new Date())}`,
    ...(timed ? [`DTSTART:${stamp(d)}`, `DTEND:${stamp(end)}`] : [`DTSTART;VALUE=DATE:${day(d)}`, `DTEND;VALUE=DATE:${day(next)}`]),
    `SUMMARY:${txt(titleOf(v))}`, ...(v.location ? [`LOCATION:${txt(v.location)}`] : []), ...(v.doctor ? [`DESCRIPTION:${txt(v.doctor)}`] : []),
    'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${txt(titleOf(v))}`, 'TRIGGER:-P1D', 'END:VALARM',
    ...(timed ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${txt(titleOf(v))}`, 'TRIGGER:-PT2H', 'END:VALARM'] : []),
    'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
}
function downloadIcs(v) {
  const url = URL.createObjectURL(new Blob([icsOf(v)], { type: 'text/calendar' })), a = document.createElement('a');
  a.href = url; a.download = `${(titleOf(v) || 'visit').replace(/[^\w -]+/g, '').trim() || 'visit'}.ics`; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export default {
  id: 'visits', name: 'Doctor visits', emoji: '🩺', group: 'Health', defaultOn: true,
  about: 'Each check-up and appointment in one card: the questions you picked, vaccines and what the doctor said.',
  owns: e => e.type === 'visit' || e.type === 'question',
  filter: ['visit', '🩺 Doctor visits', 62],
  describe: e => (e.type === 'question' ? { ic: '🩺', what: `Question: ${e.note || ''}` } : { ic: kindIc(e.kind), what: `${titleOf(e)}${e.doctor ? ` · ${e.doctor}` : ''}` }),
  openRecord: e => (e.type === 'question' ? openSheet('asklist', {}) : openVisit(e), true),
  health: card,
  options: defineOptions('visits', [
    { id: 'disc', part: 'show', kind: 'note', label: 'Asked questions stay folded on each visit (tap to open).' },
    { id: 'doctor', part: 'rule', kind: 'chips', label: 'Usual doctor', def: () => doctors()[0] || 'ask', choices: () => [...doctors().slice(0, 4).map(n => [n, n]), ['ask', 'Ask each time']],
      note: 'A new visit starts with this doctor. From Contacts (Pediatrician, Hospital, Nurse line) and past visits.' },
    { id: 'report', part: 'extra', kind: 'switch', label: 'Bring the report', def: true, note: '"📄 Pediatrician report" on an upcoming visit, since the last visit, one tap away.' },
    { id: 'types', part: 'extra', kind: 'switch', label: 'Visit types', def: false, note: 'Your own types beside Check-up, Sick visit and Vaccines (e.g. Specialist), and a filter on the Doctor visits page.' },
    { ...listOption('visits', 'kinds', { title: 'Visit types', emoji: '🩺', builtins: KINDS.map(([v, l]) => ({ v, l, e: KIND_IC[v] || '' })), part: 'extra', extra: { addWord: 'a type' } }), when: () => !!opt('visits', 'types') },
    { id: 'cal', part: 'extra', kind: 'switch', label: 'Add to phone calendar', def: false, note: 'An upcoming visit gets "📅 Add to phone calendar": a file your calendar opens, with a reminder the day before.' },
  ]),
  // Arrange views: handoff rows for a visit in the last 24 h and an appointment today or tomorrow; quick ＋ Visit.
  hand: ({ list, now }) => {
    const out = [], last = past(list, now)[0], next = nextAppointment(list, now);
    if (last && inDay(last.start, now)) out.push({ order: 40, html: hrow('var(--sergio)', `🩺 ${esc(titleOf(last))} <b>${esc(agoText(last.start, now))}</b>`, last.by) });
    if (next && next.days <= 1) out.push({ order: 41, html: hrow('var(--warn)', `🩺 ${esc(next.title)} <b>${esc(relDays(next.days))}${next.time ? ` ${esc(next.time)}` : ''}</b>`) });
    return { items: out };
  },
  quick: () => qbtn('＋ Visit', 'data-act="addvisit"'),
  soon,
  watch: () => [db.watchType('visit', ({ list }) => { S.visits = list; render(); }), db.watchAsk(({ list }) => { S.asks = list; render(); })],
  views: { visits: renderPage },
  sheets: { rxpick: { body: rxPickBody }, rxhow: { body: howBody, keep: howKeep }, rxswap: { body: swapBody }, visit: { body, keep, close: () => { if (ED) endEdit(true); } }, askfor: { body: forBody }, askpick: { body: pickBody }, asklist: { body: listBody }, vacpick: { body: vacPickBody } },
  actions: {
    addvisit: () => openSheet('visit', { draft: newDraft(), confirmDelete: false }),
    vreport: () => { S.pedPeriod = 'visit'; closeSheet(); setTimeout(() => { S.view = 'pedreport'; render(); }, 60); },
    // ＋ Book on an illness: a new appointment, already a Sick visit for it.
    illbook: () => { const ill = illnesses().find(i => !i.endDay); openSheet('visit', { draft: { ...newDraft(), kind: 'sick', illnessId: ill?.id || '' }, confirmDelete: false }); },
    savevisit: () => save(),
    pickdone: () => { backOr(); redraw(); },
    rxnew: () => {
      const v = visits().find(x => x.id === S.sheet.visitId), name = ($('#rx-new')?.value || '').trim().replace(/\s+/g, ' ');
      if (!v || !name) return;
      // Typed but it IS in the cabinet (same name): count it as at home instead of buying a second one.
      const m = cabItems().find(x => x.name.trim().toLowerCase() === name.toLowerCase() && medStatus(x) !== 'expired');
      setRx(v, [...rxOf(v), m ? { name: m.name, medId: m.id } : { name, medId: '', buyId: buyRx(v, name) }]);
      toast(m ? `${m.name} is in the cabinet` : isOn('supplies') ? `${name} is on the To buy list` : `${name} added`, []);
    },
    // ✕ on an unlocked visit: ask first when something changed.
    vclose: () => { const v = liveVisit(); if (v) saveBar(v); if (ED?.dirty) return askSave(); ED = null; closeSheet(); },
    rxhowback: () => { howKeep(); S.sheet = S.sheet.back || null; S.sheet ? drawSheet() : closeSheet(); },
    rxhowdone: () => {
      howKeep();
      const sh = S.sheet, d = sh.draft, v = visits().find(x => x.id === sh.visitId); if (!v) return closeSheet();
      const rx = rxOf(v), how = howOf(d);
      const buyId = !d.medId && d.typed && !d.buyId ? buyRx(v, d.name) : d.medId ? '' : d.buyId;
      rx[sh.i] = { ...rx[sh.i], name: d.name, medId: d.medId, buyId: buyId || '', how };
      S.sheet = sh.back || null; setRx(v, rx); if (S.sheet) drawSheet(); else closeSheet();
    },
    rxhowdel: () => {
      const sh = S.sheet, v = visits().find(x => x.id === sh.visitId); if (!v) return closeSheet();
      const before = rxOf(v), r = before[sh.i];
      S.sheet = sh.back || null; setRx(v, before.filter((_, j) => j !== sh.i)); if (S.sheet) drawSheet(); else closeSheet();
      if (r) toast(`${r.name} off this visit`, [{ label: 'Undo', fn: () => setRx(v, before) }]);
    },
    rxswap: () => { howKeep(); S.sheet = { kind: 'rxswap', back: S.sheet }; drawSheet(); },
    rxswapback: () => { S.sheet = S.sheet.back; drawSheet(); },
    rxswaptyped: () => {
      const name = ($('#rx-swapnew')?.value || '').trim().replace(/\s+/g, ' '); if (!name) return;
      const back = S.sheet.back; Object.assign(back.draft, { name, medId: '', buyId: '', typed: true }); S.sheet = back; drawSheet();
    },
    vcancel: () => { S.sheet = { kind: 'visit', id: S.sheet.id, edit: false }; drawSheet(); },
    delvisit: () => {
      if (!S.sheet.confirmDelete) { keep(); S.sheet.confirmDelete = true; return drawSheet(); }
      const { id } = S.sheet.draft;
      ED = null; db.saveEntry(id, { deleted: true }); closeSheet();
      toast('Visit deleted', [{ label: 'Undo', fn: () => db.saveEntry(id, { deleted: false }) }]);
    },
  },
  change(ev) {
    const ds = ev.target.dataset || {};
    if (ds.answer) { const e = findAsk(ds.answer); if (e) putAsk(e, { askAnswer: ev.target.value.trim() }); return true; }
    if (ds.vnote) { const v = visits().find(x => x.id === ds.vnote), t = ev.target.value.trim(); if (v && t !== (v.note || '')) putV(v, { note: t }); return true; }
    if (ds.rhtime) { howKeep(); const d = S.sheet.draft, set = new Set(d.times); ev.target.checked ? set.add(ds.rhtime) : set.delete(ds.rhtime); d.times = [...set]; drawSheet(); return true; }
    if (S.sheet?.kind !== 'visit') return false;
    if (ds.vacpick) { const d = S.sheet.draft, id = ds.vacpick, set = new Set(d.vacIds || []); ev.target.checked ? set.add(id) : set.delete(id); d.vacIds = [...set]; return true; }
    if (['vi-date', 'vi-time', 'vi-done'].includes(ev.target.id)) { keep(); drawSheet(); return true; }
    if (['vi-aimn', 'vi-aimu', 'vi-aimm'].includes(ev.target.id)) { keep(); S.sheet.draft.aimMode = ev.target.id === 'vi-aimm' ? 'month' : 'age'; drawSheet(); return true; }
    return false;
  },
  tap(ds) {
    if (ds.vfilter != null) { S.visitKind = ds.vfilter; render(); return true; }
    if (ds.vcal) { const v = visits().find(x => x.id === ds.vcal); if (v) downloadIcs(v); return true; }
    if (ds.asklist) { openSheet('asklist', {}); return true; }
    if (ds.askpick) { const back = from(); openSheet('askpick', { visitId: ds.askpick, back }); return true; }
    if (ds.pickq) {
      const e = findAsk(ds.pickq), id = S.sheet.visitId, open = slots().some(u => u.from.id === id); if (!e) return true;
      const on = open ? !e.askDone && visitOf(e)?.from.id === id : e.askDone && e.askVisit === id;
      putAsk(e, on ? { askVisit: '', askDone: false } : { askVisit: id, askDone: !open }); redraw(); return true;
    }
    if (ds.newq) { addQuestion(); return true; }
    if (ds.qdel) { const e = findAsk(ds.qdel); if (e) { putAsk(e, { deleted: true }); toast('Question deleted', [{ label: 'Undo', fn: () => putAsk(e, { deleted: false }) }]); } redraw(); return true; }
    if (ds.asked) {
      const e = findAsk(ds.asked); if (!e) return true;
      if (S.sheet?.kind === 'visit') keep();
      const was = { askDone: !!e.askDone, askVisit: e.askVisit ?? null };
      putAsk(e, e.askDone ? { askDone: false } : { askDone: true, askVisit: S.sheet?.draft?.id || S.sheet?.id || e.askVisit });
      if (!e.askDone) toast('Marked as asked', [{ label: 'Undo', fn: () => putAsk(e, was) }]);
      redraw(); return true;
    }
    if (ds.askkeep) { if (S.sheet?.kind === 'visit') keep(); const e = findAsk(ds.askkeep); if (e) putAsk(e, { askVisit: '' }); toast('Kept for next time', []); redraw(); return true; }
    if (ds.askundo) { const e = findAsk(ds.askundo); if (e) { putAsk(e, { askDone: false }); toast('Back on the list to ask', [{ label: 'Undo', fn: () => putAsk(e, { askDone: true }) }]); } redraw(); return true; }
    if (ds.donefold != null) { const o = S.doneOpen ||= {}; o[ds.donefold] = !o[ds.donefold]; if (S.sheet) drawSheet(); else render(); return true; }
    if (ds.askfor) { const back = S.sheet ? S.sheet : null; if (S.sheet?.kind === 'visit') keep(); openSheet('askfor', { askId: ds.askfor, back }); return true; }
    if (ds.askto) {
      const e = findAsk(S.sheet.askId);
      if (e) putAsk(e, { askVisit: ds.askto === 'none' ? '' : ds.askto });
      backOr(); redraw();
      toast(ds.askto === 'none' ? 'Kept waiting' : `Added to ${visits().find(v => v.id === ds.askto)?.title || 'that visit'}`, []);
      return true;
    }
    if (ds.askoff) { if (S.sheet?.kind === 'visit') keep(); const e = findAsk(ds.askoff); if (e) putAsk(e, { askVisit: '' }); redraw(); return true; }
    if (ds.vdone) { // ✓ Visit done: to Past now; questions not ticked Asked go back to waiting by themselves (Undo brings them back)
      const v = visits().find(x => x.id === ds.vdone); if (!v) return true;
      const back = asksFor(v.id).length;
      db.saveEntry(v.id, { done: true }); if (S.sheet) closeSheet(); redraw();
      toast(`Visit done${back ? ` · ${plural(back, 'question')} back to waiting` : ''}`, [{ label: 'Undo', fn: () => db.saveEntry(v.id, { done: false }) }]);
      return true;
    }
    if (ds.rxadd) { openSheet('rxpick', { visitId: ds.rxadd, back: fromView() }); return true; }
    if (ds.rxpick) {
      const v = visits().find(x => x.id === S.sheet.visitId), m = medById(ds.rxpick); if (!v || !m) return true;
      const rx = rxOf(v); setRx(v, rx.some(r => r.medId === m.id) ? rx.filter(r => r.medId !== m.id) : [...rx, { name: m.name, medId: m.id }]); return true;
    }
    if (ds.rxoff) {
      const { v, i, r } = rxAt(ds.rxoff); if (!r) return true;
      const before = rxOf(v); setRx(v, before.filter((_, j) => j !== i));
      toast(`${r.name} off this visit`, [{ label: 'Undo', fn: () => setRx(v, before) }]); return true;
    }
    if (ds.rxbuy) { const { v, i, r } = rxAt(ds.rxbuy); if (r) { setRx(v, rxOf(v).map((x, j) => (j === i ? { ...x, buyId: buyRx(v, x.name) } : x))); toast(`${r.name} is on the To buy list`, []); } return true; }
    if (ds.rxcab) { const { v, i, r } = rxAt(ds.rxcab); if (r) addMedicine({ name: r.name, supplyId: r.buyId || '' }, { ...S.sheet, onMed: id => setRx(v, rxOf(v).map((x, j) => (j === i ? { ...x, medId: id } : x))) }); return true; }
    if (ds.rxgive) { const { r } = rxAt(ds.rxgive); if (r?.medId) newSupplement(r.medId, S.sheet); return true; }
    if (ds.rxhow) { const { v, i, r } = rxAt(ds.rxhow); if (r) { const back = fromView(); if (back) keepNote(v); S.sheet = { kind: 'rxhow', visitId: v.id, i, draft: howDraft(r), back }; drawSheet(); } return true; }
    if (ds.rhmode) { howKeep(); S.sheet.draft.mode = ds.rhmode; drawSheet(); return true; }
    if (ds.rhdd) { howKeep(); S.sheet.draft.ddOpen = !S.sheet.draft.ddOpen; drawSheet(); return true; }
    if (ds.rhother) { howKeep(); S.sheet.draft.otherOpen = true; drawSheet(); setTimeout(() => $('#rh-other')?.focus(), 50); return true; }
    if (ds.rhdur) { howKeep(); const d = S.sheet.draft; d.dur = d.dur === ds.rhdur ? '' : ds.rhdur; drawSheet(); return true; }
    if (ds.rhfood) { howKeep(); const d = S.sheet.draft; d.food = d.food === ds.rhfood ? '' : ds.rhfood; drawSheet(); return true; }
    if (ds.rxswapto) { const m = medById(ds.rxswapto), back = S.sheet.back; if (m) Object.assign(back.draft, { name: m.name, medId: m.id, buyId: '', typed: false }); S.sheet = back; drawSheet(); return true; }
    if (ds.vunlock) { const v = visits().find(x => x.id === ds.vunlock); if (v) { buzz(); startEdit(v); } return true; }
    if (ds.vsave) { const v = liveVisit(); if (v) saveBar(v); endEdit(true); if (!ED && v) { S.sheet = { kind: 'visit', id: v.id, edit: false }; drawSheet(); redraw(); } return true; }
    if (ds.vrevert) { endEdit(false); drawSheet(); redraw(); return true; }
    if (ds.vedit) { const v = visits().find(x => x.id === ds.vedit); if (v) editVisit(v); return true; }
    if (ds.vacpk) { openSheet('vacpick', { visitId: ds.vacpk, back: fromView() }); return true; }
    if (ds.vacpick2) {
      const v = visits().find(x => x.id === S.sheet.visitId); if (!v) return true;
      const cur = vacsDue(v).map(r => r.id), id = ds.vacpick2;
      setVacs(v, cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]); redraw(); return true;
    }
    if (ds.vacoff) { const v = liveVisit(); if (v) setVacs(v, vacsDue(v).map(r => r.id).filter(x => x !== ds.vacoff)); redraw(); return true; }
    if (ds.vacgiven) { const v = liveVisit(); if (v) toggleGiven(v, ds.vacgiven); redraw(); return true; }
    if (ds.vkind) { keep(); S.sheet.draft.kind = ds.vkind; drawSheet(); return true; }
    if (ds.vtoday && S.sheet?.draft) { keep(); S.sheet.draft.date = today(); drawSheet(); return true; }
    if (ds.vcleardate && S.sheet?.draft) { keep(); Object.assign(S.sheet.draft, { date: '', time: '', happened: null, aim: S.sheet.draft.aim || '' }); drawSheet(); return true; }
    if (ds.vaimmode && S.sheet?.draft) { keep(); const d = S.sheet.draft; d.aimMode = ds.vaimmode; d.aimOther = false; if (ds.vaimmode === 'none') d.aim = ''; drawSheet(); return true; }
    if (ds.vaim && S.sheet?.draft) { keep(); const d = S.sheet.draft; d.aim = d.aim === ds.vaim ? '' : ds.vaim; d.aimOther = false; d.aimMode = isMonthAim(ds.vaim) ? 'month' : 'age'; drawSheet(); return true; }
    if (ds.vaimother && S.sheet?.draft) { keep(); S.sheet.draft.aimOther = true; drawSheet(); setTimeout(() => ($('#vi-aimn') || $('#vi-aimm'))?.focus(), 50); return true; }
    if (ds.vsetdate) { const v = visits().find(x => x.id === ds.vsetdate); if (v) { keepNote(v); editVisit(v); setTimeout(() => $('#vi-date')?.click(), 120); } return true; }
    if (ds.vxfold) { store.set(FOLD[ds.vxfold], isOpen(ds.vxfold) ? '0' : '1'); render(); return true; }
    if (ds.vopen) { const o = S.visitOpen ||= {}; o[ds.vopen] = !o[ds.vopen]; render(); return true; }
    if (ds.booknext) { const v = visits().find(x => x.id === ds.booknext); if (v) openSheet('visit', { draft: { ...newDraft(), kind: v.kind || 'checkup', doctor: v.doctor || '', location: v.location || '' }, confirmDelete: false }); return true; }
    if (ds.vill != null && S.sheet?.kind === 'visit' && S.sheet.draft) { keep(); S.sheet.draft.illnessId = ds.vill; drawSheet(); return true; }
    if (ds.visit) { const v = visits().find(x => x.id === ds.visit); if (v) openVisit(v); return true; }
    return false;
  },
};
