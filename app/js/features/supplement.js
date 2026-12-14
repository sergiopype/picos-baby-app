// Supplement: vitamins and drops given every day (Vitamin D, iron…).
//
// Two kinds of data:
// - The set-up, one per supplement, in the "supplements" collection: name, dose, how many times a day
//   (perDay), the time each dose is due (times, "HH:MM" or ""), paused. The due times are stored for
//   reminders later; nothing reads them for notifications yet.
// - Each dose given is a record (type 'supplement') with supId, name and dose copied in, so the history
//   still reads right if the set-up is renamed, paused or deleted.
//
// Home: one line per supplement with a Give button that turns green once today's doses are given.
// Its page (Manage) opens from that card.

import * as L from '../logic.js';
import * as db from '../db.js';
import { fab, hrow, qbtn, listRow, inDay } from './kit.js';
import { S, $, esc, store, clock, toast, logEntry, closeSheet, drawSheet, openSheet, render } from '../core.js';

const TIMES = [1, 2, 3];
const short = by => (by === 'Ana Rita' ? 'AR' : by || '');

// Set-up rows that are live (not deleted), in the order they were added.
export const setups = () => S.supplements.filter(s => !s.deleted).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
const active = () => setups().filter(s => !s.paused);
const perDay = s => Math.min(3, Math.max(1, Number(s.perDay) || 1));

// Today's doses of one supplement, newest first.
export function dosesToday(list, supId, now = Date.now()) {
  const from = L.startOfDay(now);
  return list.filter(e => e.type === 'supplement' && e.supId === supId && e.start >= from && e.start <= now + L.HOUR);
}

// The line under the name: "not given today · due 09:00", "1 of 2 today · next 21:00", "given 08:12 by Sergio".
export function statusText(s, doses) {
  const n = doses.length, want = perDay(s), due = (s.times || []).filter(Boolean);
  if (!n) return `not given today${due[0] ? ` · due ${due[0]}` : ''}`;
  const last = doses[0];
  if (want === 1) return `given ${clock(last.start)}${last.by ? ` by ${last.by}` : ''}`;
  if (n < want) return `${n} of ${want} today${due[n] ? ` · next ${due[n]}` : ''}`;
  return `${n} of ${want} today · last ${clock(last.start)} ${short(last.by)}`;
}

// First of the daily checks on Today (order 25, before Milk stock).
// The Give card on Today can be hidden from this feature's ⚙️ (per phone); the Health row always stays.
const onToday = () => store.get('supToday') !== 'off';
const card = ctx => (onToday() || !active().length ? { order: 25, html: cardHtml(ctx) } : null);
function healthRow({ list, now }) {
  const sups = active(), s = sups[0];
  const sub = !s ? 'Add one, e.g. Vitamin D' : sups.length > 1 ? sups.map(x => x.name).join(', ') : `${s.name} · ${statusText(s, dosesToday(list, s.id, now))}`;
  return { order: 5, html: `<button class="li" data-nav="supplements"><span class="ic">💊</span><span class="m"><b>Supplements</b><small>${esc(sub)}</small></span><span class="chev">›</span></button>` };
}
// Arrange views: the Health handoff row, the quick Give button, and the List-view row on Today.
function hand({ list, now }) {
  const sups = active(); if (!sups.length) return '';
  const given = sups.map(s => ({ s, d: dosesToday(list, s.id, now) })).filter(x => x.d.length), due = sups.filter(s => dosesToday(list, s.id, now).length < perDay(s));
  const last = given.map(x => x.d[0]).sort((a, b) => b.start - a.start)[0];
  const g = given.map(x => `${esc(x.s.name)} <b>${clock(x.d[0].start)}</b>`).join(', ');
  const d = due.length ? esc(due.map(s => s.name).join(', ')) : '';
  const text = g ? `${g}${d ? ` <span class="m">· ${d} still due</span>` : ''}` : `${d} <b>still due</b>`;
  return { order: 10, html: hrow(due.length ? 'var(--warn)' : 'var(--ok)', `💊 ${text}`, last?.by) };
}
function quick({ list, now }) {
  const sups = active();
  if (!sups.length) return qbtn('＋ Add', 'data-act="addsup"');
  const due = sups.filter(s => dosesToday(list, s.id, now).length < perDay(s));
  if (!due.length) return qbtn('✓ Given', 'data-nav="supplements"', 'done');
  return sups.length > 1 ? qbtn('Give', 'data-act="supgive"', 'go') : qbtn('Give', `data-give="${due[0].id}"`, 'go');
}
function cardRow(ctx) {
  const sups = active();
  return { order: 25, html: listRow('supplements', '💊', sups.length > 1 ? 'Supplements' : 'Supplement', sups.length ? sups.map(s => s.name).join(' · ') : 'Add one, e.g. Vitamin D', quick(ctx)) };
}
function gearBody() {
  return `<div class="sheet-title"><h2>⚙️ Supplement settings</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <label class="check"><input type="checkbox" id="sup-today" ${onToday() ? 'checked' : ''}><span>Show the Give card on Today<small class="muted" style="display:block">Off: give from here or from Health. Nothing is lost. This phone only.</small></span></label>
    <p class="fine">More settings for supplements will live here.</p>
    <button class="btn wide closebtn" data-act="close">Done</button>`;
}
// A small card in Daily checks: 💊, "Supplement" (tap it to manage), then each supplement with its
// dose, its status and a Give button (a green ✓ once today's doses are given; tap it to fix the last one).
function cardHtml({ list, now }) {
  const sups = active();
  if (!sups.length) {
    return `<button class="dc supline" data-act="addsup"><span class="dc-e">💊</span><span class="dc-t sl-title">Supplement</span>
      <span class="dc-s">Add one, e.g. Vitamin D</span><span class="dc-st">+ Add</span></button>`;
  }
  // More than one: one button that opens a card to tick which were given (Dec 9); it shows the status.
  if (sups.length > 1) {
    const done = sups.filter(s => dosesToday(list, s.id, now).length >= perDay(s)).length, all = done === sups.length;
    return `<div class="dc supcard multi"><button class="sup-manage" data-nav="supplements" aria-label="Manage supplements"><span class="dc-e">💊</span>
      <span class="dc-t">Supplements</span></button><span class="dc-s">${esc(sups.map(s => s.name).join(' · '))}</span>
      <button class="sup-btn ${all ? 'done' : ''}" data-act="supgive">${all ? '✓ Given' : done ? `${done} of ${sups.length}` : 'Give'}</button></div>`;
  }
  const rows = sups.map(s => {
    const doses = dosesToday(list, s.id, now), done = doses.length >= perDay(s);
    const btn = done
      ? `<button class="sup-btn done" data-edit="${doses[0].id}" aria-label="Given · tap to edit">✓ Given</button>`
      : `<button class="sup-btn" data-give="${s.id}">Give</button>`;
    return `<div class="suprow ${done ? 'done' : ''}" data-sup-row="${s.id}"><span class="sup-text"><b>${esc(s.name)}</b>${s.dose ? ` <span class="sup-dose">· ${esc(s.dose)}</span>` : ''}
      <small>${esc(statusText(s, doses))}</small></span>${btn}</div>`;
  }).join('');
  return `<div class="dc supcard"><button class="sup-manage" data-nav="supplements" aria-label="Manage supplements"><span class="dc-e">💊</span>
    <span class="dc-t">${sups.length > 1 ? 'Supplements' : 'Supplement'}</span></button>${rows}</div>`;
}

// The "which were given?" card: a tick per supplement still due today; given ones show who and when.
function giveBody() {
  const sh = S.sheet, list = S.entries, now = Date.now(), on = new Set(sh.picks || []);
  const rows = active().map(s => {
    const doses = dosesToday(list, s.id, now), done = doses.length >= perDay(s);
    return `<label class="check givepick ${done ? 'done' : ''}"><input type="checkbox" data-givepick="${s.id}" ${done || on.has(s.id) ? 'checked' : ''} ${done ? 'disabled' : ''}>
      <span><b>${esc(s.name)}</b>${s.dose ? ` · ${esc(s.dose)}` : ''}<small>${esc(statusText(s, doses))}</small></span></label>`;
  }).join('');
  const n = on.size;
  return `<div class="sheet-title"><h2>💊 Which were given?</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    ${rows}
    <button class="btn primary wide" data-act="supconfirm" ${n ? '' : 'disabled'}>${n ? `Confirm ${n} given` : 'Tick what was given'}</button>`;
}

function give(id) {
  const s = S.supplements.find(x => x.id === id);
  if (!s) return;
  logEntry({ type: 'supplement', supId: s.id, name: s.name, dose: s.dose || '' }, { toastText: `${s.name} given`, extra: () => [] });
}

// ---------- Manage page ----------
function renderPage(app) {
  const list = setups();
  const times = s => (s.times || []).filter(Boolean);
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Supplements</h1></div>
      <button class="iconbtn" data-act="supgear" aria-label="Supplement settings">⚙️</button></div>${fab('addsup')}
    ${list.map(s => `<div class="contact ${s.paused ? 'paused' : ''}"><div class="head"><span class="name">${esc(s.name)}</span><span class="role">${s.paused ? 'Paused' : `${perDay(s)}× a day`}</span></div>
      <div class="when">${s.dose ? `${esc(s.dose)}` : 'No dose set'}${times(s).length ? ` · due ${times(s).join(', ')}` : ''}</div>
      <div class="actions"><button data-sup="${s.id}">Edit</button></div></div>`).join('')
      || `<div class="empty">No supplements yet. Add the ones your pediatrician recommends, for example Vitamin D.</div>`}
    <p class="fine">Each one shows on the home screen with a Give button. A paused supplement leaves the home screen but keeps its history. Due times are kept for reminders later.</p>
  </div>`;
}

function setupBody() {
  const d = S.sheet.draft, n = perDay(d);
  return `<div class="sheet-title"><h2>${d.isNew ? 'New supplement' : 'Edit supplement'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <label class="field"><span>Name</span><input id="sp-name" value="${esc(d.name)}" placeholder="e.g. Vitamin D" autocomplete="off"></label>
    <label class="field"><span>Dose</span><input id="sp-dose" value="${esc(d.dose)}" placeholder="e.g. 1 drop, 400 IU" autocomplete="off"></label>
    <div class="section-label">How often</div>
    <div class="timeline-chips">${TIMES.map(k => `<button class="chip ${n === k ? 'on' : ''}" data-sp-per="${k}">${k === 1 ? 'Once a day' : `${k} times a day`}</button>`).join('')}</div>
    <div class="section-label">Due time (optional)</div>
    <div class="sp-times">${Array.from({ length: n }, (_, i) => `<label class="field"><span>${n === 1 ? 'Due at' : `Dose ${i + 1}`}</span><input type="time" id="sp-t${i}" value="${esc(d.times?.[i] || '')}"></label>`).join('')}</div>
    ${d.isNew ? '' : `<label class="check"><input type="checkbox" id="sp-paused" ${d.paused ? 'checked' : ''}> Paused (hide from home, keep history)</label>`}
    <div class="btn-row">${d.isNew ? '' : `<button class="dellink ${S.sheet.confirmDelete ? 'sure' : ''}" data-act="delsup">${S.sheet.confirmDelete ? 'Tap again to delete' : 'Delete'}</button>`}
      <button class="btn primary" data-act="savesup">Save</button></div>`;
}

// Keeps what's typed when the card redraws (e.g. after picking "2 times a day").
function keepSetup() {
  const d = S.sheet?.draft;
  if (!d || !$('#sp-name')) return;
  d.name = $('#sp-name').value; d.dose = $('#sp-dose').value;
  d.times = Array.from({ length: perDay(d) }, (_, i) => $(`#sp-t${i}`)?.value ?? d.times?.[i] ?? '');
  if ($('#sp-paused')) d.paused = $('#sp-paused').checked;
}

function saveSetup() {
  keepSetup();
  const d = S.sheet.draft, n = perDay(d);
  const fields = { name: d.name.trim(), dose: (d.dose || '').trim(), perDay: n,
    times: Array.from({ length: n }, (_, i) => d.times?.[i] || '').map(t => t.trim()), paused: !!d.paused, deleted: false };
  if (!fields.name) return toast('Add a name first', []);
  if (d.isNew) Object.assign(fields, { createdAt: Date.now(), by: S.me });
  db.saveSupplement(d.id, fields);
  closeSheet();
  toast(d.isNew ? `${fields.name} added` : 'Saved', []);
}

const newDraft = () => ({ id: db.newSupplementId(), isNew: true, name: '', dose: '', perDay: 1, times: [''], paused: false });

export default {
  id: 'supplement', name: 'Supplement', emoji: '💊', group: 'Health', defaultOn: true,
  about: 'Daily vitamins and drops (e.g. Vitamin D): one tap to give, so nobody doubles a dose.',
  owns: e => e.type === 'supplement',
  filter: ['supplement', '💊 Supplement', 50],
  describe: e => ({ ic: '💊', what: `${e.name || 'Supplement'}${e.dose ? ` · ${e.dose}` : ''}` }),
  edit: d => ({
    title: 'Edit supplement',
    hasEnd: false,
    extra: `<label class="field"><span>Dose</span><input id="ed-dose" value="${esc(d.dose)}" autocomplete="off"></label>`,
    keys: ['dose'],
    beforeSave(x) { x.end = x.start; if ($('#ed-dose')) x.dose = $('#ed-dose').value.trim(); },
  }),
  card,
  watch: () => db.watchSupplements(({ list }) => { S.supplements = list; render(); }),
  views: { supplements: renderPage },
  health: healthRow,
  hand, quick, cardRow,
  sheets: { supsetup: { body: setupBody, keep: keepSetup }, supgear: { body: gearBody }, supgive: { body: giveBody } },
  actions: {
    addsup: () => openSheet('supsetup', { draft: newDraft(), confirmDelete: false }),
    supgear: () => openSheet('supgear', {}),
    supgive: () => openSheet('supgive', { picks: [] }),
    supconfirm: () => {
      const ids = S.sheet.picks || []; closeSheet();
      const made = ids.map(id => S.supplements.find(x => x.id === id)).filter(Boolean)
        .map(s => logEntry({ type: 'supplement', supId: s.id, name: s.name, dose: s.dose || '' }, { undo: false, extra: () => [] }));
      toast(`${made.length} given`, [{ label: 'Undo', fn: () => made.forEach(id => db.saveEntry(id, { deleted: true })) }]);
    },
    savesup: () => saveSetup(),
    delsup: () => {
      if (!S.sheet.confirmDelete) { keepSetup(); S.sheet.confirmDelete = true; return drawSheet(); }
      const { id, name } = S.sheet.draft;
      db.saveSupplement(id, { deleted: true }); closeSheet();
      toast(`${name} deleted · its history stays`, [{ label: 'Undo', fn: () => db.saveSupplement(id, { deleted: false }) }]);
    },
  },
  change(ev) {
    if (ev.target.dataset?.givepick) { const p = new Set(S.sheet.picks || []), id = ev.target.dataset.givepick; ev.target.checked ? p.add(id) : p.delete(id); S.sheet.picks = [...p]; drawSheet(); return true; }
    if (ev.target.id !== 'sup-today') return false; store.set('supToday', ev.target.checked ? 'on' : 'off'); render(); return true; },
  tap(ds) {
    if (ds.give) { give(ds.give); return true; }
    if (ds.spPer) { keepSetup(); S.sheet.draft.perDay = +ds.spPer; drawSheet(); return true; }
    if (ds.sup) {
      const s = S.supplements.find(x => x.id === ds.sup);
      if (s) openSheet('supsetup', { draft: { ...s, times: [...(s.times || [])] }, confirmDelete: false });
      return true;
    }
    return false;
  },
};
