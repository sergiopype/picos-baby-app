// Diaper used: which diaper (brand, optional line, size) the baby wears, to compare brands later.
//
// No packs and no counting. The parents save a "type" once (Pampers · Size 2). One slim line on the Diaper card
// shows the type in use; whatever it shows is saved on every change, so the same diaper again costs no tap.
// Tapping the line opens the "Diaper used" card: pick another saved type, add a new one, or put outgrown sizes away.
// The line stays on the last type picked, for both phones.
//
// Data: the "diapertypes" collection { brand, line, size, hidden, pickedAt, createdAt, deleted } (not entries).
// Each diaper record keeps a copy: dtype (the type's id), dbrand, dline, dsize, so Reports and Notion still read
// right after a type is put away.
//
// Also here: the rash nudge (3rd rash in 7 days → one tap adds a question to 🩺 Ask the doctor), the Diaper brands
// card on Reports (problems per 10 changes, per type) and the hint on the Supplies list.

import * as db from '../db.js';
import * as L from '../logic.js';
import { S, $, esc, toast, render, drawSheet, openSheet, closeSheet, confirmBox, all, readNote, readAsk, onBaby, hooks } from '../core.js';
import { goalOf, setGoal } from '../features.js';

export const SIZES = ['NB', '1', '2', '3', '4', '5', '6'];
const tidy = s => { const t = (s || '').trim().replace(/\s+/g, ' '); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
const norm = s => (s || '').trim().toLowerCase();

// "Pampers · Size 2", "Pampers Premium Care · Size 2"; short: "Pampers 2".
export const typeLabel = t => t ? `${t.brand}${t.line ? ` ${t.line}` : ''} · Size ${t.size}` : '';
export const shortLabel = t => t ? `${t.brand}${t.line ? ` ${t.line}` : ''} ${t.size}` : '';
// The same, read from a diaper record's copy.
export const fromEntry = e => (e?.dbrand ? { brand: e.dbrand, line: e.dline || '', size: e.dsize } : null);

// The list is the household's; which one is in use, and which are put away, is each baby's own (fields pickedAt_<baby id>
// and hidden_<baby id>; the first baby has the plain ones). With several babies one is only "in use" once it's picked.
const mineKey = f => (S.baby?.id ? `${f}_${S.baby.id}` : f);
export const picked = t => t[mineKey('pickedAt')] || 0;
export const isHidden = t => !!t[mineKey('hidden')];
// The other babies using it now, for the lists: " · Mia's now".
const alsoOf = t => hooks.otherBabies().map(id => hooks.withBaby(id, () => (current()?.id === t.id ? S.baby?.name || 'Baby' : ''))).filter(Boolean).map(n => ` · ${esc(n)}'s now`).join('');
export const types = (list = S.dtypes || []) => list.filter(t => !t.deleted);
export const shownTypes = (list = S.dtypes || []) => types(list).filter(t => !isHidden(t)).sort((a, b) => picked(b) - picked(a));
export const outgrown = (list = S.dtypes || []) => types(list).filter(isHidden).sort((a, b) => picked(b) - picked(a));
// The type in use: the shown type picked last (null when none is saved or all are put away).
export const current = (list = S.dtypes || []) => shownTypes(list).find(t => S.babies.length < 2 || picked(t)) || null;
// Brands typed before, newest first, each once (chips on the New diaper type card).
export function brands(list = S.dtypes || []) {
  const seen = new Set(), out = [];
  for (const t of [...types(list)].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))) if (!seen.has(norm(t.brand))) { seen.add(norm(t.brand)); out.push(t.brand); }
  return out;
}
// Diaper settings: the line can be hidden (shared by both phones). 1 = shown (default), 2 = hidden.
export const lineOn = () => goalOf('dtLine', 1) !== 2;

// The fields a new diaper record gets from the type in use.
export function stamp(t = current()) {
  return t && lineOn() ? { dtype: t.id, dbrand: t.brand, dline: t.line || '', dsize: t.size } : {};
}

// ---------- The line (Diaper card and edit card) ----------
export function lineHtml(t, attr = 'data-act="dtopen"') {
  if (!lineOn()) return '';
  if (!t) return `<button class="dt-line empty" ${attr}><span class="e">🧷</span><span class="t"><b>Which diapers?</b><small>Set once to compare brands later</small></span><span class="ch">Set ›</span></button>`;
  return `<button class="dt-line" ${attr}><span class="e">🧷</span><span class="t"><small>Diaper used</small><b>${esc(typeLabel(t))}</b></span><span class="ch">Change ›</span></button>`;
}

// ---------- "Diaper used" card ----------
// Opened from the Diaper card (picking sets the type in use) or from the edit card (picking changes that record only).
// `back` is the card it came from; it comes back exactly as it was.
export function openPicker() {
  const sh = S.sheet;
  if (sh.kind === 'diaper' && sh.showNote) { sh.note = readNote(); sh.askDoc = readAsk(); }
  openSheet('dtypes', { back: sh });
}
const isEdit = sh => sh?.back?.kind === 'edit';
const goBack = back => openSheet(back.kind, back);
export const usedThisWeek = (id, list = S.entries || []) => list.filter(e => e.type === 'diaper' && !e.deleted && e.dtype === id).length;

function pickerBody() {
  const sh = S.sheet, edit = isEdit(sh), on = edit ? sh.back.draft.dtype : current()?.id;
  const row = t => {
    const n = usedThisWeek(t.id), here = t.id === on;
    return `<div class="dt-row ${here ? 'on' : ''}"><button class="dt-pick" data-dtpick="${t.id}"><b>${esc(typeLabel(t))}</b>
      <small>${here ? (edit ? 'on this change' : 'using now') : n ? `${n} change${n === 1 ? '' : 's'} this week` : 'not used this week'}${alsoOf(t)}</small></button>
      ${here ? '<span class="dt-tick">✓</span>' : `<button class="dt-small" data-dthide="${t.id}">Outgrown</button>`}</div>`;
  };
  return `<div class="sheet-title"><h2>Diaper used</h2><button class="iconbtn" data-act="dtback" aria-label="Back">✕</button></div>
    <div class="dt-list">${shownTypes().map(row).join('') || '<p class="fine" style="margin:0 0 10px">Nothing saved yet. Add the diaper you use: brand and size, once.</p>'}</div>
    <button class="dt-add" data-act="dtnew">+ Add a new type</button>
    <p class="fine">${edit ? 'Changes this one record only.' : `Tap one: it's saved on every change ${S.babies.length > 1 ? `of ${esc(S.baby?.name || 'this baby')} ` : ''}from now on, on both phones, until you pick another.`}</p>
    ${edit || !types().length ? '' : `<div class="dt-manage"><button class="dt-managebtn" data-act="dtmanage"><b>Edit or delete diaper types</b><span class="go">›</span></button>
      <p class="fine">Diaper types are edited in the Supplies list. Back brings you here.</p></div>`}`;
}

// "Edit or delete diaper types": the Supplies list, Diapers open. Its Back comes back to this card (supplies.js).
function manage() {
  const sh = S.sheet;
  S.supReturn = { ...sh };
  S.sheet = null; $('#sheet').hidden = true; document.documentElement.classList.remove('sheet-open');
  S.stack = S.view === S.tab ? [] : [...(S.stack || []), S.view];
  history.replaceState({ view: 'supplies' }, ''); // the card's history step becomes the page's
  S.supOpenNext = 'Diapers';
  S.view = 'supplies'; window.scrollTo(0, 0); render();
}

function pick(id) {
  const sh = S.sheet, t = types().find(x => x.id === id);
  if (!t) return;
  if (isEdit(sh)) Object.assign(sh.back.draft, { dtype: t.id, dbrand: t.brand, dline: t.line || '', dsize: t.size });
  else setPicked(t);
  goBack(sh.back);
}
function setPicked(t) {
  const at = Date.now();
  t[mineKey('pickedAt')] = at; t[mineKey('hidden')] = false; // shows at once; the database copy follows
  db.saveItem('diapertypes', t.id, { [mineKey('pickedAt')]: at, [mineKey('hidden')]: false });
}

// ---------- New diaper type ----------
function newBody() {
  const d = S.sheet.draft, bs = brands().filter(b => norm(b) !== norm(d.brand));
  return `<div class="sheet-title"><h2>New diaper type</h2><button class="iconbtn" data-act="dtnewback" aria-label="Back">✕</button></div>
    <label class="field"><span>Brand</span><input id="dt-brand" value="${esc(d.brand)}" placeholder="e.g. Pampers" autocomplete="off"></label>
    ${bs.length ? `<div class="section-label">Brands you saved before</div><div class="seg dt-chips">${bs.map(b => `<button class="chip" data-dtbrand="${esc(b)}">${esc(b)}</button>`).join('')}</div>` : ''}
    <label class="field" style="margin-top:12px"><span>Line (optional)</span><input id="dt-lineinp" value="${esc(d.line)}" placeholder="e.g. Premium Care" autocomplete="off"></label>
    <div class="section-label">Size</div><div class="dt-sizes">${SIZES.map(s => `<button class="chip ${d.size === s ? 'on' : ''}" data-dtsize="${s}">${s}</button>`).join('')}</div>
    <button class="btn primary wide dt-save" data-act="dtsave">Save</button>`;
}
function keepNew() {
  const d = S.sheet?.draft;
  if (!d) return;
  if ($('#dt-brand')) d.brand = $('#dt-brand').value;
  if ($('#dt-lineinp')) d.line = $('#dt-lineinp').value;
}
function saveNew() {
  keepNew();
  const sh = S.sheet, d = sh.draft, brand = tidy(d.brand), line = tidy(d.line);
  if (!brand) return toast('Type the brand first', []);
  if (!d.size) return toast('Pick a size', []);
  const at = Date.now(), same = types().find(t => norm(t.brand) === norm(brand) && norm(t.line) === norm(line) && t.size === d.size);
  let t = same;
  if (!t) {
    t = { id: db.newItemId('diapertypes'), brand, line, size: d.size, hidden: false, pickedAt: S.baby?.id ? 0 : at, createdAt: at, deleted: false, by: S.me };
    S.dtypes = [...(S.dtypes || []), t]; // shows at once
    const { id, ...fields } = t; db.saveItem('diapertypes', id, fields);
  }
  const root = sh.root, edit = root.kind === 'edit';
  if (edit) Object.assign(root.draft, { dtype: t.id, dbrand: t.brand, dline: t.line || '', dsize: t.size });
  else setPicked(t);
  if (same && isHidden(same)) db.saveItem('diapertypes', t.id, { [mineKey('hidden')]: false });
  goBack(root);
  toast(same ? `${shortLabel(t)} is already saved${edit ? '' : ': using it now'}` : `${shortLabel(t)} saved`, same ? [] : [{ label: 'Undo', fn: () => {
    db.saveItem('diapertypes', t.id, { deleted: true });
    if (S.sheet?.kind === 'edit' && S.sheet.draft.dtype === t.id) { for (const k of ['dtype', 'dbrand', 'dline', 'dsize']) S.sheet.draft[k] = null; drawSheet(); }
  } }]);
}

// ---------- Edit diaper type (opened from the Supplies list) ----------
// Save fixes the type everywhere: the type itself, every change already logged with it (Reports, Notion) and its
// Supplies list item. Delete keeps the changes but takes the brand off them, so they stop counting on Reports.
export function openForm(id) {
  const t = types().find(x => x.id === id);
  if (t) openSheet('dtform', { id, draft: { brand: t.brand, line: t.line || '', size: t.size, hidden: isHidden(t) } });
}
function formBody() {
  const d = S.sheet.draft;
  return `<div class="sheet-title"><h2>Edit diaper type</h2><button class="iconbtn" data-act="dtformback" aria-label="Back">←</button></div>
    <label class="field"><span>Brand</span><input id="dt-brand" value="${esc(d.brand)}" autocomplete="off"></label>
    <label class="field" style="margin-top:12px"><span>Line (optional)</span><input id="dt-lineinp" value="${esc(d.line)}" placeholder="e.g. Premium Care" autocomplete="off"></label>
    <div class="section-label">Size</div><div class="dt-sizes">${SIZES.map(s => `<button class="chip ${d.size === s ? 'on' : ''}" data-dtsize="${s}">${s}</button>`).join('')}</div>
    <div class="dt-swrow"><span class="m"><b>Outgrown</b><small>Hidden from the Diaper used card, kept on Reports</small></span>
      <button class="switch ${d.hidden ? 'on' : ''}" role="switch" aria-checked="${d.hidden}" aria-label="Outgrown" data-dtout="1"><span></span></button></div>
    <button class="btn primary wide dt-save" data-act="dtformsave">Save</button>
    <button class="dt-del dellink" data-act="dtformdel">Delete this type</button>
    <p class="fine">Save fixes it everywhere: the changes already logged with it, Reports and Notion.</p>`;
}
// Every diaper record of one type: the live week plus older ones from the cloud (the live week only when offline).
async function recordsOf(id) {
  const byId = new Map();
  try { for (const e of await db.loadWith('dtype', true)) byId.set(e.id, e); } catch { /* offline: the live week only */ }
  for (const e of [...db.everyBaby(), ...all()]) if (e.type === 'diaper') byId.set(e.id, e);
  hist.at = 0; // Reports reads again
  return [...byId.values()].filter(e => !e.deleted && e.dtype === id);
}
const usedFields = t => ({ dbrand: t.brand, dline: t.line || '', dsize: t.size });
async function saveForm() {
  keepNew();
  const sh = S.sheet, d = sh.draft, t = types().find(x => x.id === sh.id);
  if (!t) return closeSheet();
  const brand = tidy(d.brand), line = tidy(d.line);
  if (!brand) return toast('Type the brand first', []);
  const twin = types().find(x => x.id !== t.id && norm(x.brand) === norm(brand) && norm(x.line) === norm(line) && x.size === d.size);
  if (twin) return toast(`${shortLabel(twin)} is already saved`, []);
  const renamed = norm(brand) !== norm(t.brand) || norm(line) !== norm(t.line) || d.size !== t.size || brand !== t.brand || line !== (t.line || '');
  const now = { brand, line, size: d.size, [mineKey('hidden')]: !!d.hidden };
  Object.assign(t, now); // shows at once
  db.saveItem('diapertypes', t.id, now);
  closeSheet();
  if (!renamed) return toast(`${shortLabel(t)} saved`, []);
  const recs = await recordsOf(t.id);
  for (const e of recs) db.saveEntry(e.id, usedFields(t));
  for (const x of (S.supplies || []).filter(x => x.link === `dt:${t.id}`)) db.saveItem('supplies', x.id, { name: `Diapers · ${shortLabel(t)}` });
  toast(`${shortLabel(t)} saved${recs.length ? ` · ${recs.length} change${recs.length === 1 ? '' : 's'} updated` : ''}`, []);
}
async function deleteForm() {
  keepNew();
  const sh = S.sheet, t = types().find(x => x.id === sh.id);
  if (!t) return closeSheet();
  const recs = await recordsOf(t.id), n = recs.length;
  confirmBox(`Delete ${typeLabel(t)}? ${n ? `The ${n === 1 ? 'change' : `${n} changes`} logged with it ${n === 1 ? 'is' : 'are'} kept but will show no brand, so ${n === 1 ? 'it doesn\'t' : 'they don\'t'} count on Reports.` : 'No changes were logged with it.'}`, 'Delete', () => {
    const before = recs.map(e => ({ id: e.id, dtype: e.dtype, dbrand: e.dbrand, dline: e.dline || '', dsize: e.dsize }));
    const items = (S.supplies || []).filter(x => x.link === `dt:${t.id}` && !x.deleted);
    t.deleted = true; db.saveItem('diapertypes', t.id, { deleted: true });
    for (const e of recs) db.saveEntry(e.id, { dtype: '', dbrand: '', dline: '', dsize: '' });
    for (const x of items) db.saveItem('supplies', x.id, { deleted: true });
    hist.at = 0;
    if (S.sheet?.kind === 'dtform') closeSheet();
    toast(`${shortLabel(t)} deleted`, [{ label: 'Undo', fn: () => {
      t.deleted = false; db.saveItem('diapertypes', t.id, { deleted: false });
      for (const { id, ...f } of before) db.saveEntry(id, f);
      for (const x of items) db.saveItem('supplies', x.id, { deleted: false });
      hist.at = 0;
    } }]);
  });
}

// ---------- Rash nudge ----------
// Rashes in the 7 days before `now` (live week), plus the one being logged.
export function rashWeek(list = S.entries || [], now = Date.now()) {
  return L.visible(list).filter(e => e.type === 'diaper' && (e.flags || []).includes('rash') && e.start > now - 7 * L.DAY && e.start <= now);
}
export function rashNudge(sh, list = S.entries || [], now = Date.now()) {
  if (!(sh.flags || []).includes('rash') || sh.rashAsked) return '';
  const past = rashWeek(list, now);
  if (past.length < 2) return '';
  const asked = (S.asks || []).some(q => !q.deleted && q.from === 'diaperrash' && q.start > now - 7 * L.DAY);
  if (asked) return '';
  const cur = lineOn() ? current() : null, same = cur && past.every(e => e.dtype === cur.id);
  return `<div class="dt-nudge"><span class="e">🔴</span><span class="t"><b>Rash ${past.length + 1} times this week</b>${same ? `<small>all in ${esc(shortLabel(cur))}</small>` : ''}</span>
    <button data-act="dtrashask">🩺 Ask the doctor</button></div>`;
}
function rashAsk() {
  const sh = S.sheet, n = rashWeek().length + 1, cur = lineOn() ? current() : null, same = cur && rashWeek().every(e => e.dtype === cur.id);
  const id = db.newId(), now = Date.now(), note = `Diaper rash ${n} times in 7 days${same ? ` (${shortLabel(cur)})` : ''}`;
  db.saveEntry(id, { id, type: 'question', note, askDoc: true, askDone: false, from: 'diaperrash', start: now, end: now, by: S.me, createdAt: now, deleted: false });
  if (sh.showNote) { sh.note = readNote(); sh.askDoc = readAsk(); }
  sh.rashAsked = true; drawSheet();
  toast('Added to 🩺 Ask the doctor', [{ label: 'Undo', fn: () => db.saveEntry(id, { deleted: true }) }]);
}

// ---------- Reports: Diaper brands ----------
// Diapers older than the live week come from the cloud once when Reports opens (only those with a type).
let hist = { list: [], at: 0, loading: false };
onBaby.push(() => { hist = { list: [], at: 0, loading: false }; });
function loadHistory() {
  if (hist.loading || Date.now() - hist.at < 5 * L.MIN) return;
  const own = hist; own.loading = true;
  db.loadTyped().then(list => { if (own !== hist) return; hist = { list, at: Date.now(), loading: false }; if (S.view === 'reports') render(); })
    .catch(() => { if (own === hist) hist = { ...hist, at: Date.now(), loading: false }; });
}
const typedAll = () => { const byId = new Map(); for (const e of [...hist.list, ...all()]) byId.set(e.id, e); return L.visible([...byId.values()]).filter(e => e.type === 'diaper' && e.dtype); };

const MIN_N = 10; // changes before a type's rates show
const per10 = (n, of) => (of ? Math.round(n / of * 100) : 0) / 10;
const has = (e, f) => (e.flags || []).includes(f);
// One row per type: { id, label, n, leak, blowout, rash, marks, last } (per 10 changes), most recently used first.
export function brandStats(list) {
  const by = new Map();
  for (const e of list) {
    const x = by.get(e.dtype) || { id: e.dtype, label: shortLabel(fromEntry(e)), n: 0, c: { leak: 0, blowout: 0, rash: 0, marks: 0 }, last: 0 };
    x.n++; for (const f of Object.keys(x.c)) if (has(e, f)) x.c[f]++;
    x.last = Math.max(x.last, e.start);
    by.set(e.dtype, x);
  }
  return [...by.values()].map(x => ({ id: x.id, label: x.label, n: x.n, last: x.last, ...Object.fromEntries(Object.entries(x.c).map(([k, v]) => [k, per10(v, x.n)])) }))
    .sort((a, b) => b.last - a.last);
}
// "Time to size up?": leaks and blowouts in the type used last, the last 7 days against before.
export function sizeUpHint(list, now = Date.now()) {
  const last = [...list].sort((a, b) => b.start - a.start)[0];
  if (!last) return null;
  const mine = list.filter(e => e.dtype === last.dtype), cut = now - 7 * L.DAY;
  const bad = es => es.filter(e => has(e, 'leak') || has(e, 'blowout')).length;
  const recent = mine.filter(e => e.start > cut), before = mine.filter(e => e.start <= cut);
  if (recent.length < 15) return null;
  const r = per10(bad(recent), recent.length), b = per10(bad(before), before.length);
  if (r < 1) return null;
  if (before.length >= 20 && r < b * 1.5) return null;
  return { label: shortLabel(fromEntry(last)), size: last.dsize, rising: before.length >= 20 };
}
export function brandsCard() {
  loadHistory();
  const list = typedAll(), rows = brandStats(list);
  brandsCard.shown = rows.length >= 2;
  if (rows.length < 2) return '';
  // A rate from only a few changes says little: under 10 changes it shows a dash.
  const cell = (v, r) => (r.n < MIN_N ? '<td class="few">–</td>' : `<td class="${v >= 1 ? 'hi' : ''}">${v}</td>`);
  const day = t => (L.startOfDay(t) === L.startOfDay(Date.now()) ? 'today' : new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' }));
  const hint = sizeUpHint(list);
  return `<div class="panel dt-report"><h3>🧷 Diaper brands</h3><p style="margin:0 0 4px">Problems per 10 changes, counted from the changes logged with each type.</p>
    <table class="dt-table"><tr><th>Type</th><th>Changes</th><th>💦 Leak</th><th>💩 Blowout</th><th>🔴 Rash</th></tr>
    ${rows.map(r => `<tr><td><b>${esc(r.label)}</b><small>last used ${day(r.last)}</small></td><td>${r.n}</td>${cell(r.leak, r)}${cell(r.blowout, r)}${cell(r.rash, r)}</tr>`).join('')}</table>
    ${rows.some(r => r.n < MIN_N) ? `<p class="fine" style="margin:6px 0 0">– = fewer than ${MIN_N} changes so far.</p>` : ''}
    ${hint ? `<div class="dt-hint"><span>💡</span><span><b>${hint.rising ? 'Leaks are going up' : 'Lots of leaks'} in ${esc(hint.label)}.</b> Leaks often mean it's time to size up. Check the tab at the waist and the leg cuffs.</span></div>` : ''}</div>`;
}

// Before a 2nd type: one slim, untappable row on Reports, so the card isn't a surprise later.
export function brandsRow() {
  if (!lineOn() || brandsCard.shown) return '';
  const cur = current(), n = types().length;
  if (!n) return '';
  return `<div class="li dt-soon"><span class="ic">🧷</span><span class="m"><b>Diaper brands</b><small>Starts once you've used 2 types${cur ? ` · using ${esc(shortLabel(cur))}` : ''}</small></span></div>`;
}

// ---------- Supplies list: what to buy ----------
// The type used most in the last 7 days ("Mostly Pampers 2 lately"), or the one in use.
export function buyHint(list = S.entries || [], now = Date.now()) {
  const n = new Map();
  for (const e of L.visible(list)) if (e.type === 'diaper' && e.dtype && e.start > now - 7 * L.DAY) { const k = shortLabel(fromEntry(e)); n.set(k, (n.get(k) || 0) + 1); }
  const top = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (top) return `Mostly ${top} lately`;
  const cur = current();
  return cur ? `Using ${shortLabel(cur)}` : '';
}

// ---------- Settings ----------
// "Diaper used line" (Show · Hide, both phones) is on the Diaper settings page (diaper.js options).
export const setLine = on => setGoal('dtLine', on ? 1 : 2);

// ---------- Wiring (used by diaper.js) ----------
export const sheets = { dtypes: { body: pickerBody }, dtnew: { body: newBody, keep: keepNew }, dtform: { body: formBody, keep: keepNew } };
export const actions = {
  dtopen: () => openPicker(),
  dtback: () => goBack(S.sheet.back),
  dtnew: () => openSheet('dtnew', { draft: { brand: '', line: '', size: current()?.size || null }, back: S.sheet, root: S.sheet.back }),
  dtnewback: () => { keepNew(); goBack(S.sheet.back); },
  dtsave: () => saveNew(),
  dtrashask: () => rashAsk(),
  dtmanage: () => manage(),
  dtformback: () => closeSheet(),
  dtformsave: () => saveForm(),
  dtformdel: () => deleteForm(),
};
export function tap(ds) {
  if (ds.dtpick) { pick(ds.dtpick); return true; }
  if (ds.dthide) {
    const t = types().find(x => x.id === ds.dthide);
    if (t) confirmBox(`Put ${typeLabel(t)} away as outgrown? It leaves this list. Its changes stay on Reports, and you can bring it back from the Supplies list.`, 'Outgrown', () => {
      const hk = mineKey('hidden'); t[hk] = true; db.saveItem('diapertypes', t.id, { [hk]: true }); if (S.sheet?.kind === 'dtypes') drawSheet();
      toast(`${shortLabel(t)} put away as outgrown`, [{ label: 'Undo', fn: () => { t[hk] = false; db.saveItem('diapertypes', t.id, { [hk]: false }); if (S.sheet?.kind === 'dtypes') drawSheet(); } }]);
    });
    return true;
  }
  if (ds.dtout) { keepNew(); S.sheet.draft.hidden = !S.sheet.draft.hidden; drawSheet(); return true; }
  if (ds.dtbrand) { keepNew(); S.sheet.draft.brand = ds.dtbrand; drawSheet(); return true; }
  if (ds.dtsize) { keepNew(); S.sheet.draft.size = ds.dtsize; drawSheet(); return true; }
  return false;
}
export const watch = () => db.watchCol('diapertypes', ({ list }) => { S.dtypes = list; if (S.sheet?.kind === 'dtypes') drawSheet(); else if (!S.sheet) render(); });
