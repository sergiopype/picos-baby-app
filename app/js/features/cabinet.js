// Medicine cabinet: what's at home for the baby (paracetamol syrup, saline drops, nappy cream…) and when it expires.
//
// One item per medicine in the "medicines" collection: name, strength ("120 mg/5 ml"), form, expiry ("YYYY-MM",
// the last day of that month counts), note, deleted. Illness picks from these names when a medicine is given.
//
// Health tab: "Medicine cabinet · 4 items · 1 expires in March" (amber "expired" badge when one has).
// Its page lists them by expiry date: expired first (amber), then the ones expiring in the next 2 months.

import * as db from '../db.js';
import { S, $, esc, toast, closeSheet, drawSheet, openSheet, render } from '../core.js';
import { chips, healthRow, pageTop, delBtn, hrow } from './kit.js';
import { banner as allergyBanner, matchMedicine } from './allergies.js';

export const FORMS = [['syrup', 'Syrup'], ['drops', 'Drops'], ['suppository', 'Suppository'], ['cream', 'Cream'], ['spray', 'Spray'], ['tablet', 'Tablet'], ['other', 'Other']];
const formName = f => FORMS.find(x => x[0] === f)?.[1] || '';
const SOON_MONTHS = 2;

export const items = () => S.medicines.filter(m => !m.deleted)
  .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999') || a.name.localeCompare(b.name));

// Months from this month to the expiry month: 0 = expires this month, -1 = expired last month. null = no date.
export function monthsLeft(expiry, now = Date.now()) {
  if (!expiry) return null;
  const [y, m] = expiry.split('-').map(Number), d = new Date(now);
  return (y - d.getFullYear()) * 12 + (m - 1 - d.getMonth());
}
const monthName = (expiry, year = false) => { const [y, m] = expiry.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString([], { month: 'long', ...(year ? { year: 'numeric' } : {}) }); };
// status: 'expired' | 'soon' (this month or the next 2) | 'ok' | 'nodate'
export function status(m, now = Date.now()) {
  const n = monthsLeft(m.expiry, now);
  return n == null ? 'nodate' : n < 0 ? 'expired' : n <= SOON_MONTHS ? 'soon' : 'ok';
}
export function expiryText(m, now = Date.now()) {
  const s = status(m, now);
  if (s === 'nodate') return 'No expiry date';
  if (s === 'expired') return `Expired ${monthName(m.expiry, true)}`;
  if (s === 'soon') return monthsLeft(m.expiry, now) === 0 ? 'Expires this month' : `Expires in ${monthName(m.expiry)}`;
  return `Expires ${monthName(m.expiry, true)}`;
}

// ---------- Health tab ----------
function card({ now }) {
  const list = items();
  const expired = list.filter(m => status(m, now) === 'expired'), soon = list.filter(m => status(m, now) === 'soon');
  let sub = list.length ? `${list.length} item${list.length === 1 ? '' : 's'}` : 'Add what you keep at home';
  if (expired.length) sub += ` · ${expired.length} expired`;
  else if (soon.length) sub += ` · ${soon.length === 1 ? expiryText(soon[0], now).replace('Expires', '1 expires') : `${soon.length} expire soon`}`;
  return { order: 50, html: healthRow('cabinet', '🧴', 'Medicine cabinet', sub, { badge: expired.length ? '<span class="badge late">expired</span>' : '' }) };
}

// ---------- Page ----------
function renderPage(app) {
  const list = items(), now = Date.now();
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">${pageTop('Medicine cabinet', list.length ? `${list.length} item${list.length === 1 ? '' : 's'}` : '', 'addmed')}
    ${allergyBanner()}
    ${list.map(m => `<button class="contact rec-row med-row ${status(m, now)}" data-med="${m.id}"><div class="head"><span class="name">${matchMedicine(m.name) ? '⚠️ ' : ''}${esc(m.name)}</span>
        <span class="role">${esc([m.strength, formName(m.form)].filter(Boolean).join(' · '))}</span></div>
        <div class="when">${esc(expiryText(m, now))}</div>${m.note ? `<div class="note">${esc(m.note)}</div>` : ''}</button>`).join('')
      || '<div class="empty">Nothing yet. Add the medicines you keep for the baby, e.g. paracetamol syrup, saline drops, nappy cream.</div>'}
    <p class="fine">Sorted by expiry. Expired ones are amber; throw them away (a pharmacy can take them). Always follow your pediatrician's advice on what to give and how much.</p>
  </div>`;
}

// ---------- Add / edit ----------
function body() {
  const d = S.sheet.draft;
  return `<div class="sheet-title"><h2>${d.isNew ? 'Add medicine' : 'Edit medicine'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <label class="field"><span>Name</span><input id="md-name" value="${esc(d.name)}" placeholder="e.g. Paracetamol" autocomplete="off"></label>
    <label class="field"><span>Strength (optional)</span><input id="md-strength" value="${esc(d.strength)}" placeholder="e.g. 120 mg/5 ml" autocomplete="off"></label>
    <div class="flabel">Form</div>${chips(FORMS, d.form, 'mform')}
    <label class="field"><span>Expires (month)</span><input type="month" id="md-exp" value="${esc(d.expiry)}"></label>
    <label class="field"><span>Note (optional)</span><textarea id="md-note" placeholder="e.g. opened 1 Dec, keep in the fridge">${esc(d.note)}</textarea></label>
    <div class="btn-row">${d.isNew ? '' : delBtn('delmed', S.sheet.confirmDelete, 'Remove')}<button class="btn primary" data-act="savemed">Save</button></div>`;
}
function keep() {
  const d = S.sheet?.draft;
  if (!d || !$('#md-name')) return;
  d.name = $('#md-name').value; d.strength = $('#md-strength').value; d.expiry = $('#md-exp').value; d.note = $('#md-note').value;
}
function save() {
  keep();
  const d = S.sheet.draft;
  const fields = { name: d.name.trim(), strength: d.strength.trim(), form: d.form || '', expiry: d.expiry || '', note: d.note.trim(), deleted: false };
  if (!fields.name) return toast('Add a name first', []);
  if (d.isNew) Object.assign(fields, { createdAt: Date.now(), by: S.me });
  db.saveItem('medicines', d.id, fields);
  closeSheet();
  toast(d.isNew ? `${fields.name} added` : 'Saved', []);
}

export default {
  id: 'cabinet', name: 'Medicine cabinet', emoji: '🧴', group: 'Health', defaultOn: true,
  about: 'The medicines you keep at home for the baby, and when they expire.',
  health: card,
  // Arrange views: a Health handoff row while something in the cabinet has expired.
  hand: ({ now }) => { const n = items().filter(m => status(m, now) === 'expired').length; return n ? { order: 60, html: hrow('var(--warn)', `🧴 <b>${n} medicine${n === 1 ? '' : 's'} expired</b>`) } : ''; },
  watch: () => db.watchCol('medicines', ({ list }) => { S.medicines = list; render(); }),
  views: { cabinet: renderPage },
  sheets: { med: { body, keep } },
  actions: {
    addmed: () => openSheet('med', { draft: { id: db.newItemId('medicines'), isNew: true, name: '', strength: '', form: 'syrup', expiry: '', note: '' }, confirmDelete: false }),
    savemed: () => save(),
    delmed: () => {
      if (!S.sheet.confirmDelete) { keep(); S.sheet.confirmDelete = true; return drawSheet(); }
      const { id, name } = S.sheet.draft;
      db.saveItem('medicines', id, { deleted: true }); closeSheet();
      toast(`${name} removed`, [{ label: 'Undo', fn: () => db.saveItem('medicines', id, { deleted: false }) }]);
    },
  },
  tap(ds) {
    if (ds.mform) { keep(); S.sheet.draft.form = ds.mform; drawSheet(); return true; }
    if (ds.med) {
      const m = S.medicines.find(x => x.id === ds.med);
      if (m) openSheet('med', { draft: { ...m, strength: m.strength || '', form: m.form || '', expiry: m.expiry || '', note: m.note || '' }, confirmDelete: false });
      return true;
    }
    return false;
  },
};
