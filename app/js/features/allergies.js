// Allergies: what the baby reacts to (a food, a medicine, something else), what happens and how serious it is.
//
// One item per allergy in the "allergies" collection: name, kind ('food' | 'medicine' | 'other'), reaction (text),
// serious (true/false), since ("YYYY-MM-DD" or ''), note, deleted.
//
// Health tab: "Allergies · None known", or "2 known · Penicillin" with a red "serious" badge when one is.
// Also shown: on top of the Medicine cabinet (medicine allergies only, Dec 14), as a warning when a medicine
// given in Illness matches one, and in the Pediatrician report.

import * as db from '../db.js';
import { S, $, esc, toast, closeSheet, drawSheet, openSheet, render, askDocBox, readMile, mileState, hooks, noteFold } from '../core.js';
import { chips, healthRow, pageTop, delBtn, dateText } from './kit.js';
import { isOn } from '../features.js';
import { defineOptions, opt } from '../opts.js';

export const KINDS = [['food', 'Food'], ['medicine', 'Medicine'], ['other', 'Other']];
const kindName = k => KINDS.find(x => x[0] === k)?.[1] || '';

// Serious first, then by name.
export const allergies = () => (isOn('allergies') ? S.allergies : []).filter(a => !a.deleted)
  .sort((a, b) => (b.serious ? 1 : 0) - (a.serious ? 1 : 0) || a.name.localeCompare(b.name));
// The ones to show next to medicines: medicine allergies only (a serious food allergy is noise there; Sergio, Dec 14).
export const forMedicines = () => allergies().filter(a => a.kind === 'medicine');
// An allergy whose name matches a medicine name ("Amoxicillin" and "amoxicillin syrup"), or null.
// Allergies settings → Warn when picked again (both phones): Off = no ⚠️ when a matching food or medicine is picked
// (the cabinet's medicine-allergy banner and this page stay).
export function matchMedicine(name) {
  if (opt('allergies', 'warn') === 'off') return null;
  const n = (name || '').trim().toLowerCase();
  if (n.length < 3) return null;
  return allergies().find(a => { const x = a.name.trim().toLowerCase(); return x.length >= 3 && (n.includes(x) || x.includes(n)); }) || null;
}
const line = a => `${a.name}${a.reaction ? `: ${a.reaction}` : ''}`;
// The red banner used on the cabinet and in the report.
export const banner = (list = forMedicines()) => list.length
  ? `<div class="allergy-banner"><b>⚠️ Medicine allergies</b>${list.map(a => `<span>${esc(line(a))}${a.serious ? ' <em>serious</em>' : ''}</span>`).join('')}</div>` : '';

// ---------- Health tab ----------
function card() {
  const list = allergies(), serious = list.filter(a => a.serious);
  const sub = list.length ? `${list.length} known · ${list.slice(0, 2).map(a => a.name).join(', ')}${list.length > 2 ? '…' : ''}` : 'None known';
  return { order: 70, html: healthRow('allergies', '⚠️', 'Allergies / Reactions', sub, { badge: serious.length ? '<span class="badge danger">serious</span>' : '' }) };
}

// ---------- Page ----------
// Each one: an icon for its type, type tag, red Serious tag, "What happens" split into soft chips, Since line, note.
const KIND_IC = { food: '🥣', medicine: '💊', other: '🌿' };
const reactChips = r => String(r || '').split(/[,;]\s*/).map(x => x.trim()).filter(Boolean).map(x => `<span>${esc(x[0].toUpperCase() + x.slice(1))}</span>`).join('');
function renderPage(app) {
  const list = allergies(), serious = list.filter(a => a.serious).length;
  app.innerHTML = `<div class="screen rp-allergies" style="padding-bottom:40px">${pageTop('Allergies / Reactions', list.length ? `${list.length} known${serious ? ` · ${serious} serious` : ''}` : 'None known', 'addallergy')}
    ${list.map(a => `<button class="ar-card allergy-row ${a.serious ? 'serious' : ''}" data-allergy="${a.id}"><span class="ictile">${KIND_IC[a.kind] || '⚠️'}</span><div class="m">
        <div class="h"><b class="name">${esc(a.name)}</b><span class="tg pc">${esc(kindName(a.kind))}</span>${a.serious ? '<span class="tg bad">Serious</span>' : ''}</div>
        ${a.reaction ? `<div class="rx">${reactChips(a.reaction)}</div>` : ''}
        ${a.since ? `<div class="since">📅 Since ${esc(dateText(new Date(`${a.since}T12:00`).getTime()))}</div>` : ''}${a.note ? `<div class="nt">${esc(a.note)}</div>` : ''}</div></button>`).join('')
      || '<div class="empty">None known. If the baby reacts to a food or a medicine, add it here so both of you, and the pediatrician, can see it. A Solids meal with a reaction picked adds its food here by itself.</div>'}
    <p class="fine">Serious ones are red. Medicine allergies also show on the Medicine cabinet, warn you when you add that medicine in Illness, and are in the Pediatrician report.</p>
  </div>`;
}

// ---------- Add / edit ----------
function body() {
  const d = S.sheet.draft;
  return `<div class="sheet-title"><h2>${d.isNew ? 'Add allergy or reaction' : 'Edit allergy or reaction'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <label class="field"><span>Allergic or reacts to</span><input id="al-name" value="${esc(d.name)}" placeholder="e.g. Cow's milk, Amoxicillin" autocomplete="off"></label>
    <div class="flabel">Type</div>${chips(KINDS, d.kind, 'alkind')}
    <label class="field"><span>What happens</span><input id="al-reaction" value="${esc(d.reaction)}" placeholder="e.g. rash, vomiting, swelling" autocomplete="off"></label>
    <div class="flabel">How serious</div>${chips([['mild', 'Mild'], ['serious', 'Serious']], d.serious ? 'serious' : 'mild', 'alsev')}
    <label class="field"><span>Since (optional)</span><input type="date" id="al-since" value="${esc(d.since)}"></label>
    ${noteFold(`<label class="field"><span>Note (optional)</span><textarea id="al-note" placeholder="e.g. confirmed by the pediatrician">${esc(d.note)}</textarea></label>${askDocBox(d.askDoc, { noteId: 'al-note' })}`, !!(d.note || d.askDoc))}
    <div class="btn-row">${d.isNew ? '' : delBtn('delallergy', S.sheet.confirmDelete, 'Remove')}<button class="btn primary" data-act="saveallergy">Save</button></div>`;
}
function keep() {
  const d = S.sheet?.draft;
  if (!d || !$('#al-name')) return;
  d.name = $('#al-name').value; d.reaction = $('#al-reaction').value; d.since = $('#al-since').value; d.note = $('#al-note').value; d.askDoc = !!$('#askdoc')?.checked;
}
function save() {
  keep();
  const d = S.sheet.draft;
  const fields = { name: d.name.trim(), kind: d.kind || 'other', reaction: d.reaction.trim(), serious: !!d.serious, since: d.since || '', note: d.note.trim(), askDoc: !!d.askDoc, deleted: false };
  if (!fields.name) return toast('Add what the baby is allergic to', []);
  if (d.isNew) Object.assign(fields, { createdAt: Date.now(), by: S.me });
  db.saveItem('allergies', d.id, fields);
  const mile = readMile(), since = d.since ? new Date(`${d.since}T12:00`).getTime() : null;
  if (mile.on || d.mileId) hooks.linkMile({ id: d.id, type: 'allergy', start: since ?? d.createdAt ?? Date.now(), mileId: d.mileId }, mile, fields.note, f => db.saveItem('allergies', d.id, f));
  closeSheet();
  toast(d.isNew ? `${fields.name} added` : 'Saved', []);
}

export default {
  id: 'allergies', name: 'Allergies / Reactions', emoji: '⚠️', group: 'Health', defaultOn: true,
  about: 'What the baby is allergic or reacts to and how serious it is. A Solids meal with a reaction adds its food here by itself.',
  health: card,
  options: defineOptions('allergies', [
    { id: 'warn', part: 'rule', kind: 'chips', label: 'Warn when picked again', def: 'on', choices: [['on', 'In Solids and the cabinet'], ['off', 'Off']],
      note: 'A ⚠️ line when a food or medicine with the same name is picked in Solids, Supplements, Illness or the cabinet.' },
  ]),
  watch: () => db.watchCol('allergies', ({ list }) => { S.allergies = list; render(); }),
  views: { allergies: renderPage },
  sheets: { allergy: { body, keep } },
  actions: {
    addallergy: () => openSheet('allergy', { draft: { id: db.newItemId('allergies'), isNew: true, name: '', kind: 'food', reaction: '', serious: false, since: '', note: '' }, confirmDelete: false }),
    saveallergy: () => save(),
    delallergy: () => {
      if (!S.sheet.confirmDelete) { keep(); S.sheet.confirmDelete = true; return drawSheet(); }
      const { id, name } = S.sheet.draft;
      db.saveItem('allergies', id, { deleted: true }); closeSheet();
      toast(`${name} removed`, [{ label: 'Undo', fn: () => db.saveItem('allergies', id, { deleted: false }) }]);
    },
  },
  tap(ds) {
    if (ds.alkind) { keep(); S.sheet.draft.kind = ds.alkind; drawSheet(); return true; }
    if (ds.alsev) { keep(); S.sheet.draft.serious = ds.alsev === 'serious'; drawSheet(); return true; }
    if (ds.allergy) {
      const a = S.allergies.find(x => x.id === ds.allergy);
      if (a) openSheet('allergy', { draft: { ...a, reaction: a.reaction || '', since: a.since || '', note: a.note || '', serious: !!a.serious }, confirmDelete: false, ...mileState(a) });
      return true;
    }
    return false;
  },
};
