// Medicine cabinet: what's at home for the baby (paracetamol syrup, saline drops, vitamins, nappy cream…) and when it
// expires. Since Dec 14 it is THE medicine stock: Supplements picks from it (and only there are dose and schedule set),
// a Doctor visit's 💊 Prescribed part checks against it, and the Supplies list shows it as one 🧴 fold.
//
// One item per medicine in the "medicines" collection: name, contains (active ingredient, e.g. "Paracetamol" for
// Ben-u-ron; typed by the parents from the box), strength ("120 mg/5 ml"), form, usedFor (one of USES, '' = Other),
// expiry ("YYYY-MM", the last day of that month counts), note (shown as Description), deleted.
// Illness picks from these names when a medicine is given.
//
// Health tab: "Medicine cabinet · 4 items · 1 expires in March" (amber "expired" badge when one has).
// Its page: grouped by Used for (empty groups hidden), inside a group by expiry date (expired amber first).
// A medicine that is also a supplement carries a "💊 1× a day" tag. No search on purpose (Sergio, Dec 14): a wrong
// "not at home" is worse than scanning a short list.

import * as db from '../db.js';
import { S, $, esc, toast, closeSheet, drawSheet, openSheet, render, noteFold, store } from '../core.js';
import { chips, healthRow, pageTop, delBtn, hrow, today } from './kit.js';
import { banner as allergyBanner, matchMedicine } from './allergies.js';
import { defineOptions, opt } from '../opts.js';
import { isOn } from '../features.js';
import { addToBuy } from './supplies.js';

export const FORMS = [['syrup', 'Syrup'], ['drops', 'Drops'], ['suppository', 'Suppository'], ['cream', 'Cream'], ['spray', 'Spray'], ['tablet', 'Tablet'], ['other', 'Other']];
export const USES = [['fever', 'Fever & pain', '🌡️'], ['cold', 'Cold & nose', '🤧'], ['tummy', 'Tummy', '🍼'], ['skin', 'Skin', '🧴'], ['vitamins', 'Vitamins', '💊'], ['other', 'Other', '📦']];
export const formName = f => FORMS.find(x => x[0] === f)?.[1] || '';
export const useOf = m => (USES.some(u => u[0] === m.usedFor) ? m.usedFor : 'other');
const soonMonths = () => +opt('cabinet', 'warn') || 2; // Medicine cabinet settings → Warn before expiry (both phones)

export const items = () => S.medicines.filter(m => !m.deleted)
  .sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999') || a.name.localeCompare(b.name));
export const medById = id => (id ? S.medicines.find(m => m.id === id && !m.deleted) || null : null);

// The supplement given from this medicine (not deleted), or null. Read straight from S so this file needs no import.
const perDayOf = s => Math.min(3, Math.max(1, Number(s.perDay) || 1));
const ended = s => !!s.until && today() > s.until;
export const supFor = id => (S.supplements || []).find(s => !s.deleted && s.medId === id) || null;
export function supTag(m) {
  const s = supFor(m.id);
  if (!s) return '';
  return `<span class="med-sup">💊 ${s.paused ? 'paused' : ended(s) ? 'ended' : `${perDayOf(s)}× a day`}</span>`;
}

// Months from this month to the expiry month: 0 = expires this month, -1 = expired last month. null = no date.
export function monthsLeft(expiry, now = Date.now()) {
  if (!expiry) return null;
  const [y, m] = expiry.split('-').map(Number), d = new Date(now);
  return (y - d.getFullYear()) * 12 + (m - 1 - d.getMonth());
}
const monthName = (expiry, year = false) => { const [y, m] = expiry.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString([], { month: 'long', ...(year ? { year: 'numeric' } : {}) }); };
export const shortExpiry = expiry => { const [y, m] = expiry.split('-').map(Number); return new Date(y, m - 1, 1).toLocaleDateString([], { month: 'short', year: 'numeric' }); };
// status: 'expired' | 'soon' (this month or the next 2) | 'ok' | 'nodate'
// Opened on (Extras, off): syrups and drops often keep only a few months once opened. The use-by from the opening
// date counts like an expiry when it comes first.
export function openedUntil(m) {
  if (!opt('cabinet', 'opened') || !m.openedOn || !(+m.useMonths > 0)) return null;
  const d = new Date(`${m.openedOn}T12:00`); d.setMonth(d.getMonth() + +m.useMonths); return d.getTime();
}
const dayText = t => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });
export function status(m, now = Date.now()) {
  const n = monthsLeft(m.expiry, now), ou = openedUntil(m);
  const byDate = n == null ? 'nodate' : n < 0 ? 'expired' : n <= soonMonths() ? 'soon' : 'ok';
  if (ou == null) return byDate;
  const byOpen = ou < now ? 'expired' : ou < now + 31 * 864e5 ? 'soon' : 'ok', rank = { expired: 0, soon: 1, ok: 2, nodate: 3 };
  return rank[byOpen] < rank[byDate] ? byOpen : byDate;
}
export function expiryText(m, now = Date.now()) {
  const ou = openedUntil(m), n = monthsLeft(m.expiry, now);
  if (ou != null && (n == null || ou < new Date(m.expiry + '-01T12:00').getTime())) return ou < now ? `Opened too long (use by ${dayText(ou)})` : `Use by ${dayText(ou)} (opened ${dayText(new Date(`${m.openedOn}T12:00`).getTime())})`;
  const s = status(m, now);
  if (s === 'nodate') return 'No expiry date';
  if (s === 'expired') return `Expired ${monthName(m.expiry, true)}`;
  if (s === 'soon') return monthsLeft(m.expiry, now) === 0 ? 'Expires this month' : `Expires in ${monthName(m.expiry)}`;
  return `Expires ${monthName(m.expiry, true)}`;
}
// "Drops · 400 IU · expires Mar 2027": the stock line shown on Supplements and Doctor visits.
export function stockLine(m, now = Date.now()) {
  const st = status(m, now);
  const exp = st === 'nodate' ? '' : st === 'expired' ? `expired ${shortExpiry(m.expiry)}` : `expires ${shortExpiry(m.expiry)}`;
  return [formName(m.form), m.strength, exp].filter(Boolean).join(' · ');
}

// ---------- 🩺 What the doctors said ----------
// A visit's Prescribed item can hold how (the doctor's instructions, Dec 16): { dose, everyH, times: ['morning', …],
// other (their own words: "before going to bed"), maxDay, days, untilBetter, whenNeeded, food: 'with'|'before'|'', note }.
// Nothing is copied onto the cabinet item: its latest instructions are read from the visits, newest first.
export const TIMES = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['night', 'Night']];
export function howText(h) {
  if (!h) return '';
  const times = (h.times || []).map(t => TIMES.find(x => x[0] === t)?.[1]).filter(Boolean);
  return [h.dose, h.everyH ? `every ${h.everyH} h` : times.join(', '), h.other,
    h.whenNeeded ? 'only when needed' : h.untilBetter ? 'until better' : h.days ? `${h.days} day${h.days === 1 ? '' : 's'}` : '',
    h.maxDay ? `max ${h.maxDay} a day` : '', h.food === 'with' ? 'with food' : h.food === 'before' ? 'before food' : '']
    .map(x => String(x || '').trim()).filter(Boolean).join(' · ');
}
// Every visit that prescribed this medicine with instructions: [{ v, r, text }], newest visit first.
export function rxHistory(medId) {
  if (!medId) return [];
  return (S.visits || []).filter(v => !v.deleted).sort((a, b) => b.start - a.start)
    .flatMap(v => (v.rx || []).filter(r => r && r.medId === medId && howText(r.how)).map(r => ({ v, r, text: howText(r.how) })));
}
export const latestRx = medId => rxHistory(medId)[0] || null;
// Times of day → hours apart, for anything that needs a number (the illness Treatment): 2 a day = every 12 h.
export const everyOf = h => h?.everyH || ({ 1: 24, 2: 12, 3: 8, 4: 6 })[(h?.times || []).length] || null;
const visitWhen = v => `${v.title || 'Doctor visit'} · ${new Date(v.start).toLocaleDateString([], { month: 'short', day: 'numeric' })}`;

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
// Each medicine: a form icon, name with what it contains under it, strength/form tags, the supplement tag, and the
// expiry as a tag (amber when soon, filled amber when expired, the card tinted too).
const FORM_IC = { syrup: '🥄', drops: '💧', suppository: '💊', cream: '🧴', spray: '💨', tablet: '💊', other: '📦' };
function medRow(m, now) {
  const st = status(m, now), when = expiryText(m, now);
  const exp = st === 'expired' ? `<span class="tg warn when">${esc(when)}</span>` : st === 'soon' ? `<span class="tg soonw when">${esc(when)}</span>` : st === 'nodate' ? '' : `<span class="tg when">${esc(when)}</span>`;
  const tags = [m.strength, formName(m.form)].filter(Boolean).map(x => `<span class="tg pc">${esc(x)}</span>`).join('');
  const listed = (S.supplies || []).some(x => !x.deleted && !x.bought && x.link === `med:${m.id}`);
  const buy = st === 'expired' && opt('cabinet', 'rebuy') && isOn('supplies') ? `<div class="med-buyrow">${listed ? '🛒 On the To buy list' : `<button class="sup-buy" data-medbuy="${m.id}">＋ Add to Supplies to rebuy</button>`}</div>` : '';
  return `${medRowInner(m, st, exp, tags)}${buy}`;
}
function medRowInner(m, st, exp, tags) {
  return `<button class="mr med-row ${st}" data-med="${m.id}"><span class="ictile">${FORM_IC[m.form] || '📦'}</span><div class="m">
    <b class="n name">${matchMedicine(m.name) ? '⚠️ ' : ''}${esc(m.name)}</b>${m.contains ? `<div class="ct">${esc(m.contains)}</div>` : ''}
    <div class="tags">${tags}${supTag(m)}${exp}</div>${drLine(m)}${m.note ? `<div class="nt">${esc(m.note)}</div>` : ''}</div></button>`;
}
function drLine(m) {
  const x = latestRx(m.id);
  return x ? `<div class="med-dr">🩺 ${esc(x.text)} · ${esc(visitWhen(x.v))}</div>` : '';
}
function drBox(id) {
  const hs = rxHistory(id);
  return hs.length ? `<div class="dr-box"><div class="vx-ph">🩺 What the doctors said</div>${hs.map((x, i) => `<button class="dr-row ${i ? 'old' : ''}" data-visit="${x.v.id}"><b>${esc(x.text)}</b>
    <small>${esc([visitWhen(x.v), x.v.doctor].filter(Boolean).join(' · '))} ›</small>${x.r.how?.note ? `<small class="dr-note">${esc(x.r.how.note)}</small>` : ''}</button>`).join('')}</div>` : '';
}
// Grouped by Used for; each group folds by tapping its title (folded groups remembered on this phone).
const shutGroups = () => (store.get('medShut') || '').split(',').filter(Boolean);
function renderPage(app) {
  const list = items(), now = Date.now(), shut = shutGroups();
  const groups = USES.map(([k, label, ic]) => [k, label, ic, list.filter(m => useOf(m) === k)]).filter(g => g[3].length);
  app.innerHTML = `<div class="screen rp-cabinet" style="padding-bottom:40px">${pageTop('Medicine cabinet', list.length ? `${list.length} item${list.length === 1 ? '' : 's'}` : '', 'addmed')}
    ${allergyBanner()}
    ${groups.map(([k, label, ic, ms]) => { const open = !shut.includes(k);
      return `<button class="section-label fold-h med-group" data-medgroup="${k}" aria-expanded="${open}"><span class="sl-ic">${ic}</span> ${esc(label)} <span class="sl-n">${ms.length}</span><span class="chev">${open ? '⌄' : '›'}</span></button>${open ? ms.map(m => medRow(m, now)).join('') : ''}`; }).join('')
      || '<div class="empty">Nothing yet. Add the medicines you keep for the baby, e.g. paracetamol syrup, saline drops, Vitamin D.</div>'}
    <p class="fine">Grouped by what each one is for (tap a title to fold it); the ones expiring first come first. Expired ones are amber: throw them away (a pharmacy can take them). Always follow your pediatrician's advice on what to give and how much.</p>
  </div>`;
}

// ---------- Add / edit ----------
function body() {
  const d = S.sheet.draft, s = !d.isNew && supFor(d.id);
  const supBox = s ? `<button class="med-supbox" data-act="medsup"><span class="ic">💊</span><span class="m"><b>Given as a supplement</b>
      <small>${esc([s.dose, s.paused ? 'paused' : ended(s) ? 'ended' : perDayOf(s) === 1 ? 'once a day' : `${perDayOf(s)} times a day`, (s.times || []).filter(Boolean).length ? `due ${(s.times || []).filter(Boolean).join(', ')}` : ''].filter(Boolean).join(' · '))}</small></span><span class="go">Schedule ›</span></button>` : '';
  return `<div class="sheet-title"><h2>${d.isNew ? 'Add medicine' : 'Edit medicine'}</h2><button class="iconbtn" data-act="${S.sheet.back ? 'medback' : 'close'}" aria-label="Close">✕</button></div>
    ${d.isNew ? '' : drBox(d.id)}
    <label class="field"><span>Name</span><input id="md-name" value="${esc(d.name)}" placeholder="e.g. Ben-u-ron, Vitamin D" autocomplete="off"></label>
    ${supBox}
    <label class="field"><span>Contains (optional)</span><input id="md-contains" value="${esc(d.contains)}" placeholder="Active ingredient, e.g. Paracetamol" autocomplete="off"></label>
    <label class="field"><span>Strength (optional)</span><input id="md-strength" value="${esc(d.strength)}" placeholder="e.g. 120 mg/5 ml" autocomplete="off"></label>
    <div class="flabel">Form</div>${chips(FORMS, d.form, 'mform')}
    <div class="flabel">Used for</div>${chips(USES.map(u => [u[0], u[1]]), d.usedFor, 'muse')}
    <label class="field"><span>Expires (month)</span><input type="month" id="md-exp" value="${esc(d.expiry)}"></label>
    ${opt('cabinet', 'opened') ? `<div class="med-opened"><label class="field"><span>Opened on</span><input type="date" id="md-open" value="${esc(d.openedOn || '')}"></label>
      <label class="field"><span>Use within (months)</span><input type="number" id="md-usem" inputmode="numeric" min="0" value="${esc(d.useMonths || '')}" placeholder="from the label, e.g. 6"></label></div>` : ''}
    ${noteFold(`<label class="field"><span>Description (optional)</span><textarea id="md-note" placeholder="e.g. opened 1 Dec, keep in the fridge">${esc(d.note)}</textarea></label>`, !!d.note, '+ Add a description')}
    <button class="btn primary wide" data-act="savemed">Save</button>
    ${d.isNew ? '' : delBtn('delmed', S.sheet.confirmDelete, 'Remove')}
    ${!d.isNew && S.sheet.confirmDelete && s && !s.paused ? `<p class="fine">${esc(d.name)} is also a supplement: removing it pauses that too (its history stays).</p>` : ''}`;
}
function keep() {
  const d = S.sheet?.draft;
  if (!d || !$('#md-name')) return;
  d.name = $('#md-name').value; d.contains = $('#md-contains').value; d.strength = $('#md-strength').value; d.expiry = $('#md-exp').value; d.note = $('#md-note').value;
  if ($('#md-open')) { d.openedOn = $('#md-open').value; d.useMonths = $('#md-usem').value; }
}
// Where the card goes after Save: back to the card it was opened from (Illness medicine, Pick from the cabinet,
// a visit), with the new medicine's id handed over; otherwise it closes.
function save() {
  keep();
  const d = S.sheet.draft;
  const fields = { name: d.name.trim(), contains: (d.contains || '').trim(), strength: d.strength.trim(), form: d.form || '', usedFor: d.usedFor || '',
    expiry: d.expiry || '', note: d.note.trim(), deleted: false };
  if (d.openedOn !== undefined) Object.assign(fields, { openedOn: d.openedOn || '', useMonths: Math.max(0, Math.round(+d.useMonths || 0)) || null });
  if (!fields.name) return toast('Add a name first', []);
  if (d.isNew) Object.assign(fields, { createdAt: Date.now(), by: S.me });
  db.saveItem('medicines', d.id, fields);
  if (d.supplyId) db.saveItem('supplies', d.supplyId, { link: `med:${d.id}`, name: fields.name }); // bought from the Supplies list
  for (const v of d.supplyId ? (S.visits || []).filter(v => (v.rx || []).some(r => r.buyId === d.supplyId)) : []) // a prescription bought: now at home
    db.saveEntry(v.id, { rx: v.rx.map(r => (r.buyId === d.supplyId ? { ...r, medId: d.id } : r)) });
  const back = S.sheet.back;
  if (back) { S.sheet = back; drawSheet(); back.onMed?.(d.id, fields.name); const sh = S.sheet; setTimeout(() => { if (S.sheet === sh) drawSheet(); }, 150); } // again once the new item is in S
  else closeSheet();
  toast(d.isNew ? `${fields.name} added to the cabinet` : 'Saved', []);
}

// Opens Add medicine from anywhere (Illness, Supplements, Supplies, a visit). prefill: { name, usedFor, supplyId };
// back: the card to return to (it gets onMed(id, name) once saved).
export function addMedicine(prefill = {}, back = null) {
  const draft = { id: db.newItemId('medicines'), isNew: true, name: '', contains: '', strength: '', form: 'syrup', usedFor: '', expiry: '', note: '', ...prefill };
  if (back) { S.sheet = { kind: 'med', draft, back, confirmDelete: false }; drawSheet(); }
  else openSheet('med', { draft, confirmDelete: false });
}
export function editMedicine(id, back = null) {
  const m = S.medicines.find(x => x.id === id); if (!m) return;
  const draft = { ...m, contains: m.contains || '', strength: m.strength || '', form: m.form || '', usedFor: m.usedFor || '', expiry: m.expiry || '', note: m.note || '' };
  if (back) { S.sheet = { kind: 'med', draft, back, confirmDelete: false }; drawSheet(); }
  else openSheet('med', { draft, confirmDelete: false });
}

export default {
  id: 'cabinet', name: 'Medicine cabinet', emoji: '🧴', group: 'Health', defaultOn: true,
  about: 'The medicines and vitamins you keep at home for the baby, and when they expire. Supplements and visits pick from it.',
  health: card,
  options: defineOptions('cabinet', [
    { id: 'warn', part: 'rule', kind: 'chips', label: 'Warn before expiry', def: 2, choices: [[1, '1 month'], [2, '2 months'], [3, '3 months']],
      note: 'Amber on the cabinet and on Health from this long before the expiry month.' },
    { id: 'rebuy', part: 'extra', kind: 'switch', label: 'Expired → Supplies', def: true, note: 'An expired medicine offers "＋ Add to Supplies to rebuy" (with the Supplies list on).' },
    { id: 'opened', part: 'extra', kind: 'switch', label: 'Opened on date', def: false,
      note: 'For syrups and drops: "opened 3 Dec · use within 6 months" from the label. Counts like an expiry when it comes first.' },
  ]),
  // Arrange views: a Health handoff row while something in the cabinet has expired.
  hand: ({ now }) => { const n = items().filter(m => status(m, now) === 'expired').length; return n ? { order: 60, html: hrow('var(--warn)', `🧴 <b>${n} medicine${n === 1 ? '' : 's'} expired</b>`) } : ''; },
  watch: () => db.watchCol('medicines', ({ list }) => { S.medicines = list; S.medicinesLoaded = true; render(); }),
  views: { cabinet: renderPage },
  sheets: { med: { body, keep } },
  actions: {
    addmed: () => addMedicine(),
    savemed: () => save(),
    medback: () => { S.sheet = S.sheet.back; drawSheet(); },
    // "Given as a supplement · Schedule ›": that supplement's card, and back here after.
    medsup: () => { keep(); const s = supFor(S.sheet.draft.id); if (s) { const back = S.sheet; S.sheet = { kind: 'supsetup', draft: { ...s, times: [...(s.times || [])], until: s.until || '' }, confirmDelete: false, back }; drawSheet(); } },
    delmed: () => {
      if (!S.sheet.confirmDelete) { keep(); S.sheet.confirmDelete = true; return drawSheet(); }
      const { id, name } = S.sheet.draft, s = supFor(id), pause = s && !s.paused;
      db.saveItem('medicines', id, { deleted: true });
      if (pause) db.saveSupplement(s.id, { paused: true });
      closeSheet();
      toast(`${name} removed`, [{ label: 'Undo', fn: () => { db.saveItem('medicines', id, { deleted: false }); if (pause) db.saveSupplement(s.id, { paused: false }); } }]);
    },
  },
  tap(ds) {
    if (ds.medgroup) { const sh = shutGroups(), k = ds.medgroup; store.set('medShut', (sh.includes(k) ? sh.filter(x => x !== k) : [...sh, k]).join(',')); render(); return true; }
    if (ds.mform) { keep(); S.sheet.draft.form = ds.mform; drawSheet(); return true; }
    if (ds.muse) { keep(); S.sheet.draft.usedFor = S.sheet.draft.usedFor === ds.muse ? '' : ds.muse; drawSheet(); return true; }
    if (ds.medbuy) { const m = S.medicines.find(x => x.id === ds.medbuy); if (m) { addToBuy(m.name, 'Medicine cabinet', `med:${m.id}`); toast(`${m.name} on the To buy list`, []); render(); } return true; }
    if (ds.med) { editMedicine(ds.med); return true; }
    return false;
  },
};
