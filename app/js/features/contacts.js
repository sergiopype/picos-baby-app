// Contacts: important phone numbers (pediatrician, hospital, nurse line…) with "call when" notes.
// Data: the "contacts" collection, not entries. Its page opens from 📞 in the home top bar.

import { tempNum, tempUnit } from '../units.js';
import * as db from '../db.js';
import { fab } from './kit.js';
import { S, $, esc, toast, closeSheet, drawSheet, openSheet } from '../core.js';

// 📇 From phone contacts: Chrome on Android's Contact Picker (navigator.contacts.select). Android shows its own list,
// the parent picks one contact, and only that contact's name, phone and email come back. Not on iPhone or computers,
// so the button only shows where the phone supports it.
export const canPick = () => !!(navigator.contacts && window.ContactsManager) || !!S.fakePicker;
async function pickFromPhone() {
  keep();
  try {
    const [p] = S.fakePicker ? [S.fakePicker] : await navigator.contacts.select(['name', 'tel', 'email'], { multiple: false });
    if (!p || !S.sheet || S.sheet.kind !== 'contact') return;
    const c = S.sheet.draft;
    c.name = p.name?.[0] || c.name || ''; c.phone = p.tel?.[0] || c.phone || ''; c.email = p.email?.[0] || c.email || '';
    drawSheet();
    toast('Added from your phone: pick the role', []);
  } catch { toast('Couldn\'t open your phone contacts', []); }
}
function keep() {
  const c = S.sheet?.draft;
  if (!c || !$('#c-name')) return;
  for (const [k, id] of [['name', '#c-name'], ['role', '#c-role'], ['phone', '#c-phone'], ['email', '#c-email'], ['when', '#c-when'], ['note', '#c-note']]) c[k] = $(id).value;
}

const ROLES = ['Pediatrician', 'Hospital', 'Emergency', 'Nurse line', 'Pharmacy', 'Family', 'Babysitter', 'Other'];

function renderContacts(app) {
  const list = S.contacts.filter(c => !c.deleted).sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
  const tel = p => String(p || '').replace(/[^\d+]/g, '');
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Contacts</h1></div></div>${fab('addcontact')}
    ${list.map(c => `<div class="contact"><div class="head"><span class="name">${esc(c.name)}</span><span class="role">${esc(c.role || '')}</span></div>
      ${c.when ? `<div class="when"><b>Call when:</b> ${esc(c.when)}</div>` : ''}
      ${c.note ? `<div class="when" style="color:var(--muted)">${esc(c.note)}</div>` : ''}
      <div class="actions">${c.phone ? `<a class="call" href="tel:${esc(tel(c.phone))}">📞 Call</a>` : ''}
        ${c.email ? `<a href="mailto:${esc(c.email)}">✉️ Email</a>` : ''}
        <button data-contact="${c.id}">Edit</button></div></div>`).join('')
      || `<div class="empty">No contacts yet. Add the pediatrician, the hospital and the nurse line first.</div>`}
  </div>`;
}

function contactBody() {
  const c = S.sheet.draft;
  return `<div class="sheet-title"><h2>${c.isNew ? 'New contact' : 'Edit contact'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    ${c.isNew && canPick() ? '<button class="btn wide pickphone" data-act="pickcontact">📇 From phone contacts</button>' : ''}
    <label class="field"><span>Name</span><input id="c-name" value="${esc(c.name || '')}" autocomplete="off"></label>
    <label class="field"><span>Role</span><select id="c-role">${ROLES.map(r => `<option ${c.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
    <label class="field"><span>Phone</span><input id="c-phone" type="tel" value="${esc(c.phone || '')}"></label>
    <label class="field"><span>Email</span><input id="c-email" type="email" value="${esc(c.email || '')}"></label>
    <label class="field"><span>When to call</span><textarea id="c-when" placeholder="e.g. fever over ${tempNum(38)} ${tempUnit()}, fewer than 6 wet diapers a day">${esc(c.when || '')}</textarea></label>
    <label class="field"><span>Notes</span><textarea id="c-note">${esc(c.note || '')}</textarea></label>
    <div class="btn-row">${c.isNew ? '' : `<button class="btn danger" data-act="delcontact">${S.sheet.confirmDelete ? 'Tap again to delete' : 'Delete'}</button>`}
      <button class="btn primary" data-act="savecontact">Save</button></div>`;
}

function saveContact() {
  const c = S.sheet.draft;
  const v = id => $(id).value.trim();
  const fields = { name: v('#c-name'), role: v('#c-role'), phone: v('#c-phone'), email: v('#c-email'), when: v('#c-when'), note: v('#c-note'), deleted: false };
  if (!fields.name) return toast('Add a name first', []);
  db.saveContact(c.id, fields);
  closeSheet();
}

export default {
  id: 'contacts', name: 'Contacts', emoji: '📞', group: 'Health', defaultOn: true,
  about: 'Pediatrician, hospital, nurse line and other numbers, with when to call.',
  nav: { view: 'contacts', icon: '📞', label: 'Contacts' },
  views: { contacts: renderContacts },
  sheets: { contact: { body: contactBody, keep } },
  actions: {
    addcontact: () => openSheet('contact', { draft: { id: db.newId(), isNew: true, role: 'Pediatrician' }, confirmDelete: false }),
    savecontact: () => saveContact(),
    pickcontact: () => pickFromPhone(),
    delcontact: () => {
      if (!S.sheet.confirmDelete) { S.sheet.confirmDelete = true; return drawSheet(); }
      db.saveContact(S.sheet.draft.id, { deleted: true }); closeSheet();
    },
  },
  tap(ds) {
    if (!ds.contact) return false;
    const c = S.contacts.find(x => x.id === ds.contact);
    openSheet('contact', { draft: { ...c }, confirmDelete: false });
    return true;
  },
};
