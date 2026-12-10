// Milestones: the baby's firsts (first smile, rolls over, first tooth…) with the date and the age, plus the Milestone
// report on Reports to share or print.
//
// Each milestone is a record (type 'milestone') in "entries": key (one of SUGGESTIONS, or '' for their own), title,
// start (the day, 12:00 for another day), age ("6 weeks", worked out from the birth date when saved, for Notion), note.
//
// Health tab: "Milestones · First smile · 2 days ago". Its page: the firsts, newest first, then "Coming up next":
// the suggestions for around the baby's age not done yet (tap one to add it).
//
// ⭐ Milestone tick under any note (Feed, Diaper, Sleep, edit card, Illness, Allergies): saving makes a milestone
// on the record's day with the note, plus fromId/fromType (shown as "from Feed"). The record keeps mileId.
// Unticking later deletes that milestone; changing the note doesn't touch it.

import * as db from '../db.js';
import * as L from '../logic.js';
import { S, $, esc, toast, closeSheet, drawSheet, openSheet, render, logEntry, navRow, store, hooks, mileTitle } from '../core.js';
import { today, startFor, dayOf, dateText, agoText, allOf, healthRow, pageTop, delBtn } from './kit.js';

// [key, title, usual age in months] (CDC "Learn the signs. Act early." milestones; every baby has their own pace)
export const SUGGESTIONS = [
  ['smile', 'First smile', 2], ['head', 'Holds head up', 2], ['coos', 'Coos and makes sounds', 2],
  ['laugh', 'First laugh', 4], ['reach', 'Reaches for a toy', 4], ['hands', 'Brings hands to mouth', 4],
  ['roll', 'Rolls over', 6], ['tooth', 'First tooth', 6], ['solid', 'First solid food', 6], ['babble', 'Babbles', 6],
  ['sit', 'Sits without support', 9], ['crawl', 'Crawls', 9], ['name', 'Knows own name', 9],
  ['stand', 'Pulls up to stand', 12], ['wave', 'Waves bye-bye', 12], ['word', 'First word', 12],
  ['steps', 'First steps', 15],
];
const NEXT_MONTHS = 3; // "Coming up next": suggestions up to this many months past the baby's age

export const milestones = (list = S.entries) => allOf('milestone', list, S.milestones || []);

// Where a milestone made from a note came from: "from Feed".
const FROM = { feed: 'Feed', diaper: 'Diaper', sleep: 'Sleep', illness: 'Illness', allergy: 'Allergies', tummy: 'Tummy time', solids: 'Solid food' };
export const fromText = m => (m.fromType ? `from ${FROM[m.fromType] || m.fromType[0].toUpperCase() + m.fromType.slice(1)}` : '');
const keyOf = title => SUGGESTIONS.find(s => s[1].toLowerCase() === title.toLowerCase())?.[0] || '';

// Adds, renames or removes the milestone linked to a record (src: { id, type, start, mileId }).
// saveSrc writes mileId back on the record (entries by default; items such as allergies pass their own).
// Returns the milestone's id, or null when there is none.
export function linkMile(src, { on, name } = {}, note = src.note || '', saveSrc = f => db.saveEntry(src.id, f)) {
  const cur = src.mileId ? milestones().find(m => m.id === src.mileId) : null;
  const title = (name || '').trim() || mileTitle(note);
  if (on && title) {
    if (cur) { if (cur.title !== title) db.saveEntry(cur.id, { title, key: keyOf(title) }); return cur.id; }
    const id = db.newId(), start = src.start ?? Date.now();
    db.saveEntry(id, { id, type: 'milestone', kind: null, start, end: start, ml: null, color: null, note: String(note || '').trim(),
      by: S.me, createdAt: Date.now(), deleted: false, key: keyOf(title), title, age: ageAt(start), fromId: src.id, fromType: src.type || '' });
    saveSrc({ mileId: id }); src.mileId = id;
    return id;
  }
  if (!on && cur) { db.saveEntry(cur.id, { deleted: true }); saveSrc({ mileId: null }); src.mileId = null; }
  return null;
}
hooks.linkMile = linkMile;
hooks.mileOf = id => milestones().find(m => m.id === id) || null;

// The baby's age on a day: "3 days", "6 weeks", "4 months", "1 year 2 months", "before birth". '' without a birth date.
export function ageAt(t, birth = S.baby?.birth) {
  if (!birth) return '';
  const b = new Date(`${birth}T00:00`), d = new Date(L.startOfDay(t));
  const days = Math.round((d - b) / L.DAY);
  if (days < 0) return 'before birth';
  if (days < 14) return days === 1 ? '1 day' : `${days} days`;
  if (days < 91) return `${Math.floor(days / 7)} weeks`;
  let m = (d.getFullYear() - b.getFullYear()) * 12 + d.getMonth() - b.getMonth() - (d.getDate() < b.getDate() ? 1 : 0);
  if (m < 24) return m === 12 ? '1 year' : m > 12 ? `1 year ${m - 12} month${m === 13 ? '' : 's'}` : `${m} months`;
  const y = Math.floor(m / 12); m %= 12;
  return `${y} years${m ? ` ${m} month${m === 1 ? '' : 's'}` : ''}`;
}
// "at 6 weeks", or "before birth".
export const ageLabel = (t, birth) => { const a = ageAt(t, birth); return a === 'before birth' || !a ? a : `at ${a}`; };
const ageMonths = (now = Date.now(), birth = S.baby?.birth) => birth ? (now - new Date(`${birth}T00:00`)) / (30.44 * L.DAY) : 0;
const usual = m => (m < 12 ? `around ${m} months` : m === 12 ? 'around 1 year' : `around ${m} months`);

// The suggestions not done yet, up to NEXT_MONTHS past the baby's age (the first 4 if no birth date).
export function upNext(list = S.entries, now = Date.now(), birth = S.baby?.birth) {
  const done = new Set(milestones(list).map(m => m.key).filter(Boolean));
  const left = SUGGESTIONS.filter(s => !done.has(s[0]));
  return birth ? left.filter(s => s[2] <= ageMonths(now, birth) + NEXT_MONTHS) : left.slice(0, 4);
}

// ---------- Health tab ----------
function card({ list, now }) {
  if (store.get('mileTab') !== 'health') return ''; // it's its own tab
  const last = milestones(list)[0];
  return { order: 60, html: healthRow('milestones', '⭐', 'Milestones', last ? `${last.title} · ${ageAt(last.start) ? ageLabel(last.start) : agoText(last.start, now)}` : 'Add the firsts as they happen') };
}

// ---------- Page ----------
function renderPage(app) {
  const ms = milestones(), next = upNext();
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">${pageTop('Milestones', ms.length ? `${ms.length} first${ms.length === 1 ? '' : 's'}` : '', 'addmile')}
    ${ms.length && !S.baby?.birth ? '<p class="fine mile-nobirth">Add the birth date in <button class="inlink" data-nav="set-baby">Settings</button> to see the baby\'s age at each milestone.</p>' : ''}
    ${ms.map(m => `<button class="contact rec-row" data-mile="${m.id}"><div class="head"><span class="name">⭐ ${esc(m.title)}</span>
        <span class="role">${esc(dateText(m.start))}</span></div>
        ${ageAt(m.start) || m.fromType ? `<div class="when">${[ageAt(m.start) ? `at ${esc(ageAt(m.start))}` : '', fromText(m)].filter(Boolean).join(' · ')}</div>` : ''}${m.note ? `<div class="note">${esc(m.note)}</div>` : ''}</button>`).join('')
      || '<div class="empty">No milestones yet. When the baby does something for the first time, add it here.</div>'}
    ${next.length ? `<div class="section-label">Coming up next</div><div class="list">${next.map(([k, t, mo]) =>
      `<button class="li" data-milesug="${k}"><span class="ic">☆</span><span class="m"><b>${esc(t)}</b><small>Usually ${usual(mo)}</small></span><span class="chev">+</span></button>`).join('')}</div>` : ''}
    <p class="fine">Ages are when most babies do it (CDC); every baby has their own pace. If something worries you, ask your pediatrician. The Milestone report on Reports lists them all with the age, to share or print.</p>
  </div>`;
}

// ---------- Milestone report (Reports) ----------
export function reportText(ms = milestones(), name = S.baby?.name || 'Baby') {
  const lines = [...ms].reverse().map(m => `${dateText(m.start)}${ageAt(m.start) ? ` (${ageAt(m.start)})` : ''}: ${m.title}${m.note ? `. ${m.note}` : ''}`);
  return `${name}'s milestones\n\n${lines.join('\n') || 'None yet.'}`;
}
function renderReport(app) {
  const ms = [...milestones()].reverse(), name = S.baby?.name || 'Baby';
  app.innerHTML = `<div class="screen report-screen" style="padding-bottom:40px">${pageTop('Milestone report', ms.length ? `${ms.length} milestone${ms.length === 1 ? '' : 's'}` : '')}
    <div class="panel report-doc"><h2>${esc(name)}'s milestones</h2>${S.baby?.birth ? `<p>Born ${esc(dateText(new Date(`${S.baby.birth}T12:00`).getTime()))}</p>` : ''}
      ${ms.length ? `<ol class="mile-timeline">${ms.map(m => `<li><span class="age">${esc(ageAt(m.start) || '')}</span><b>${esc(m.title)}</b><small>${esc(dateText(m.start))}${m.note ? ` · ${esc(m.note)}` : ''}</small></li>`).join('')}</ol>`
        : `<div class="empty">No milestones yet. Add them on ${store.get('mileTab') === 'health' ? 'Health → Milestones' : 'the Milestones tab'}.</div>`}</div>
    <div class="btn-row noprint"><button class="btn" data-act="mileshare">Share as text</button><button class="btn" data-act="mileprint">Print or PDF</button></div>
  </div>`;
}
function reportRow({ list }) {
  const n = milestones(list).length;
  return { order: 20, html: navRow('milereport', '⭐', 'Milestone report', n ? `${n} milestone${n === 1 ? '' : 's'}, with the age · share or print` : 'Every first, with the age · share or print') };
}

// ---------- Add / edit card ----------
function body() {
  const d = S.sheet.draft;
  return `<div class="sheet-title"><h2>${d.id ? 'Edit milestone' : 'Add milestone'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <label class="field"><span>What happened?</span><input id="mi-title" value="${esc(d.title)}" placeholder="e.g. First smile" autocomplete="off"></label>
    <label class="field"><span>When</span><input type="date" id="mi-date" value="${esc(d.date)}"></label>
    <div class="fine" id="mi-age">${ageAt(startFor(d.date)) ? `At ${esc(ageAt(startFor(d.date)))}` : ''}</div>
    <label class="field"><span>Note (optional)</span><textarea id="mi-note" placeholder="e.g. at Grandma's, looking at Dad">${esc(d.note)}</textarea></label>
    <div class="btn-row">${d.id ? delBtn('delmile', S.sheet.confirmDelete) : ''}<button class="btn primary" data-act="savemile">Save</button></div>`;
}
function keep() {
  const d = S.sheet?.draft;
  if (!d || !$('#mi-title')) return;
  d.title = $('#mi-title').value; d.date = $('#mi-date').value; d.note = $('#mi-note').value;
}
function save() {
  keep();
  const d = S.sheet.draft, title = d.title.trim();
  if (!title) return toast('Say what happened first', []);
  const key = keyOf(title);
  closeSheet();
  if (d.id) {
    const start = d.date === dayOf(d.start) ? d.start : startFor(d.date);
    db.saveEntry(d.id, { key, title, note: d.note.trim(), start, end: start, age: ageAt(start) });
    return toast('Saved', []);
  }
  const start = startFor(d.date);
  logEntry({ type: 'milestone', start, end: start, note: d.note.trim(), more: { key, title, age: ageAt(start) } }, { toastText: `⭐ ${title}`, extra: () => [] });
}
const openNew = (title = '') => openSheet('mile', { draft: { title, date: today(), note: '' }, confirmDelete: false });
const openMile = m => openSheet('mile', { draft: { ...m, date: dayOf(m.start), note: m.note || '' }, confirmDelete: false });

export default {
  id: 'milestones', name: 'Milestones', emoji: '⭐', group: 'Health', defaultOn: true,
  about: 'The baby\'s firsts with the date and age, and a Milestone report to share or print.',
  owns: e => e.type === 'milestone',
  filter: ['milestone', '⭐ Milestones', 64],
  describe: e => ({ ic: '⭐', what: e.title || 'Milestone' }),
  openRecord: e => (openMile(e), true),
  health: card,
  reportrow: reportRow,
  watch: () => db.watchType('milestone', ({ list }) => { S.milestones = list; render(); }),
  views: { milestones: renderPage, milereport: renderReport },
  sheets: { mile: { body, keep } },
  actions: {
    addmile: () => openNew(),
    savemile: () => save(),
    delmile: () => {
      if (!S.sheet.confirmDelete) { keep(); S.sheet.confirmDelete = true; return drawSheet(); }
      const { id } = S.sheet.draft;
      db.saveEntry(id, { deleted: true }); closeSheet();
      toast('Milestone deleted', [{ label: 'Undo', fn: () => db.saveEntry(id, { deleted: false }) }]);
    },
    mileshare: () => {
      const text = reportText();
      if (navigator.share) return navigator.share({ title: 'Milestones', text }).catch(() => {});
      navigator.clipboard?.writeText(text).then(() => toast('Copied: paste it in a message', []));
    },
    mileprint: () => window.print(),
  },
  tap(ds) {
    if (ds.milesug) { const s = SUGGESTIONS.find(x => x[0] === ds.milesug); if (s) openNew(s[1]); return true; }
    if (ds.mile) { const m = milestones().find(x => x.id === ds.mile); if (m) openMile(m); return true; }
    return false;
  },
};
