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
    const can = S.fakePicker ? ['name', 'tel', 'email', 'address'] : await navigator.contacts.getProperties().catch(() => ['name', 'tel', 'email']);
    const [p] = S.fakePicker ? [S.fakePicker] : await navigator.contacts.select(['name', 'tel', 'email', 'address'].filter(k => can.includes(k)), { multiple: false });
    if (!p || !S.sheet || S.sheet.kind !== 'contact') return;
    const c = S.sheet.draft;
    c.name = p.name?.[0] || c.name || ''; c.phone = p.tel?.[0] || c.phone || ''; c.email = p.email?.[0] || c.email || '';
    const a = p.address?.[0]; if (a && !c.location) c.location = [...(a.addressLine || []), a.city, a.country].filter(Boolean).join(', ');
    drawSheet();
    toast('Added from your phone: pick the role', []);
  } catch { toast('Couldn\'t open your phone contacts', []); }
}
function keep() {
  const c = S.sheet?.draft;
  if (!c || !$('#c-name')) return;
  for (const [k, id] of [['name', '#c-name'], ['role', '#c-role'], ['phone', '#c-phone'], ['email', '#c-email'], ['location', '#c-loc'], ['note', '#c-note']]) if ($(id)) c[k] = $(id).value;
}

// Opens Google Maps (the app on Android): a pasted maps link as it is, otherwise a search for the address.
export const mapsUrl = loc => (/^https?:\/\//.test(loc) ? loc : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(loc)}`);

const ROLES = ['Pediatrician', 'Hospital', 'Emergency', 'Nurse line', 'Pharmacy', 'Family', 'Babysitter', 'Other'];

function renderContacts(app) {
  const list = S.contacts.filter(c => !c.deleted).sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role) || a.name.localeCompare(b.name));
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Contacts</h1></div></div>${fab('addcontact')}
    ${list.map(c => `<div class="contact ccard"><button class="cc-info" data-cview="${c.id}"><span class="name">${esc(c.name)}</span><span class="role">${esc(c.role || '')}</span>
        ${c.location ? `<span class="cc-loc">${esc(c.location)}</span>` : ''}</button>
      <div class="cc-acts">${c.location ? `<a class="cc-btn" href="${esc(mapsUrl(c.location))}" target="_blank" rel="noopener">📍 Map</a>` : ''}
        ${c.phone ? `<a class="cc-btn call" href="tel:${esc(tel(c.phone))}">📞 Call</a>` : ''}</div></div>`).join('')
      || `<div class="empty">No contacts yet. Add the pediatrician, the hospital and the nurse line first.</div>`}
  </div>`;
}

// A contact opened from its card: everything about it, with ← Back and Edit at the bottom right.
const tel = p => String(p || '').replace(/[^\d+]/g, '');
function viewBody() {
  const c = S.contacts.find(x => x.id === S.sheet.id) || {};
  const row = (ic, label, val, href) => val ? `<div class="cv-row"><span class="cv-ic">${ic}</span><span class="cv-m"><small>${label}</small>${href ? `<a href="${esc(href)}" ${href.startsWith('http') ? 'target="_blank" rel="noopener"' : ''}>${esc(val)}</a>` : `<span>${esc(val)}</span>`}</span></div>` : '';
  return `<div class="sheet-title"><h2>${esc(c.name || 'Contact')}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <div class="fine" style="margin-top:-6px">${esc(c.role || '')}</div>
    <div class="panel cv">${row('📞', 'Phone', c.phone, c.phone && `tel:${tel(c.phone)}`)}${row('✉️', 'Email', c.email, c.email && `mailto:${c.email}`)}
      ${row('📍', 'Location', c.location, c.location && mapsUrl(c.location))}${row('🕑', 'Call when', c.when)}${row('📝', 'Note', c.note)}
      ${!c.phone && !c.email && !c.location && !c.note && !c.when ? '<p class="fine" style="margin:0">Nothing else saved yet. Tap Edit to add a phone or location.</p>' : ''}</div>
    <div class="btn-row cv-btns"><button class="btn" data-act="close">← Back</button><button class="btn primary" data-act="editcontact">Edit</button></div>`;
}
const openEditContact = c => { const note = [c.when && `Call when: ${c.when}`, c.note].filter(Boolean).join('\n');
  openSheet('contact', { draft: { ...c, note }, confirmDelete: false, showNote: !!note }); };

function contactBody() {
  const c = S.sheet.draft;
  return `<div class="sheet-title"><h2>${c.isNew ? 'New contact' : 'Edit contact'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    ${c.isNew && canPick() ? '<button class="btn wide pickphone" data-act="pickcontact">📇 From phone contacts</button>' : ''}
    <label class="field"><span>Name</span><input id="c-name" value="${esc(c.name || '')}" autocomplete="off"></label>
    <label class="field"><span>Role</span><select id="c-role">${ROLES.map(r => `<option ${c.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label>
    <label class="field"><span>Phone</span><input id="c-phone" type="tel" value="${esc(c.phone || '')}"></label>
    <label class="field"><span>Email</span><input id="c-email" type="email" value="${esc(c.email || '')}"></label>
    <label class="field"><span>📍 Location</span><input id="c-loc" value="${esc(c.location || '')}" placeholder="Address, or paste a Google Maps link" autocomplete="off"></label>
    ${S.sheet.showNote ? `<label class="field"><span>Note (optional)</span><textarea id="c-note">${esc(c.note || '')}</textarea></label>` : '<button class="notebtn" data-act="cshownote">+ Add a note</button>'}
    <div class="btn-row">${c.isNew ? '' : `<button class="dellink ${S.sheet.confirmDelete ? 'sure' : ''}" data-act="delcontact">${S.sheet.confirmDelete ? 'Tap again to delete' : 'Delete'}</button>`}
      <button class="btn primary" data-act="savecontact">Save</button></div>`;
}

function saveContact() {
  const c = S.sheet.draft;
  keep();
  const t = k => String(c[k] || '').trim();
  // "When to call" became 📍 Location (Dec 10): an older contact's "call when" text moves into its note.
  const fields = { name: t('name'), role: t('role') || 'Other', phone: t('phone'), email: t('email'), location: t('location'), note: t('note'), when: '', deleted: false };
  if (!fields.name) return toast('Add a name first', []);
  db.saveContact(c.id, fields);
  closeSheet();
}

export default {
  id: 'contacts', name: 'Contacts', emoji: '📞', group: 'Health', defaultOn: true,
  about: 'Pediatrician, hospital, nurse line and other numbers, with when to call.',
  nav: { view: 'contacts', icon: '📞', label: 'Contacts' },
  views: { contacts: renderContacts },
  sheets: { contact: { body: contactBody, keep }, contactview: { body: viewBody } },
  actions: {
    addcontact: () => openSheet('contact', { draft: { id: db.newId(), isNew: true, role: 'Pediatrician' }, confirmDelete: false }),
    savecontact: () => saveContact(),
    pickcontact: () => pickFromPhone(),
    editcontact: () => { const c = S.contacts.find(x => x.id === S.sheet.id); if (c) openEditContact(c); },
    cshownote: () => { keep(); S.sheet.showNote = true; drawSheet(); $('#c-note')?.focus(); },
    delcontact: () => {
      if (!S.sheet.confirmDelete) { S.sheet.confirmDelete = true; return drawSheet(); }
      db.saveContact(S.sheet.draft.id, { deleted: true }); closeSheet();
    },
  },
  tap(ds) {
    if (ds.cview) { openSheet('contactview', { id: ds.cview }); return true; }
    if (!ds.contact) return false;
    const c = S.contacts.find(x => x.id === ds.contact);
    if (c) openEditContact(c);
    return true;
  },
};
