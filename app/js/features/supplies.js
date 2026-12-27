// Supplies list: a shared shopping list of baby things to restock (diapers, wipes, cloths…), kept as a catalogue.
// On top, "To buy": what someone should pick up. Ticking one (bought) or ✕ takes it off the list, but the item stays
// under "Your items", in folding categories, where ＋ puts it back on To buy (no retyping). Tap an item to rename it,
// move it to another category or delete it. On purpose it doesn't show who added or bought what.
//
// Your items also shows what the app already knows, read from their own features (edited there, never added here):
// - 🧷 Diapers: the diaper types (Diaper used). Tap one = Edit diaper type (rename everywhere, Outgrown, Delete).
// - 🧴 Medicine cabinet (when it's on): every medicine at home, the ones given as supplements tagged "💊 1× a day"
//   (one stock since Dec 14, so nothing shows twice; there's no separate Supplements fold any more), plus anything
//   typed into this list under that category (e.g. a prescription not at home yet). Tap one = its own card.
// Formulas (ftypes.js) sit in Feeding the same way (link 'ft:<id>').
// Their ＋ adds an item linked to them (link 'dt:<id>', 'med:<id>'; older 'sup:<id>' links read through), shown only on To buy.
// Ticking a medicine bought: the pop-up offers "Add to cabinet" (a typed one: Add medicine with the name filled in) or
// "New expiry" (one from the cabinet: its card, to put the new box's date).
//
// Categories: Diapers, Feeding, Bath and care, Clothes, Toys, Home, plus any the parents make (＋ New). A category is
// just the name on its items, so an empty one disappears by itself. Which folds are open is kept per phone.
// Data: the "supplies" collection ({ name, cat, link, bought, boughtAt, addedAt, deleted }), not entries, so it never
// shows in Activity, reports or Notion. Its page is a row on More; the switch in Settings hides it, items stay.

import * as db from '../db.js';
import { S, $, esc, toast, render, store, openSheet, closeSheet, drawSheet, hooks } from '../core.js';
import { isOn } from '../features.js';
import * as DT from './dtypes.js';
import * as FT from './ftypes.js';
import { status as medStatus, expiryText, supTag, addMedicine, editMedicine } from './cabinet.js';
import { setups as supSetups, ended as supEnded, daysLeft, buyLink } from './supplement.js';
import { defineOptions, opt } from '../opts.js';
import { listRow } from './kit.js';

export const CATS = [['Diapers', '🧷'], ['Feeding', '🍼'], ['Bath and care', '🛁'], ['Clothes', '👕'], ['Toys', '🧸'], ['Home', '🏠']];
const SUP = 'Supplements', MED = 'Medicine cabinet', OTHER = 'Other';
const ICON = { ...Object.fromEntries(CATS), [SUP]: '💊', [MED]: '🧴', [OTHER]: '📦' };
const icon = c => ICON[c] || '🏷️';
const key = s => (s || '').trim().toLowerCase();
const tidy = s => (s || '').trim().replace(/\s+/g, ' ');
const live = () => (S.supplies || []).filter(x => !x.deleted);

// Items saved before categories existed get a sensible one.
export function catOf(x) {
  if (x.cat) return x.cat;
  const n = key(x.name);
  if (/diaper|nappy|nappies|wipe/.test(n)) return 'Diapers';
  if (/bottle|milk|formula|bib|burp|teat|nipple|pump|pacifier|dummy/.test(n)) return 'Feeding';
  if (/wash|soap|shampoo|cream|lotion|oil|cotton|towel|bath/.test(n)) return 'Bath and care';
  return OTHER;
}
// A category to show: older Supplements items now live in the one Medicine cabinet category.
const shownCat = x => { const c = catOf(x); return c === SUP ? MED : c; };
const meds = () => (isOn('cabinet') ? (S.medicines || []).filter(m => !m.deleted).sort((a, b) => (a.expiry || '9999').localeCompare(b.expiry || '9999') || a.name.localeCompare(b.name)) : []);
// A linked item reads its name from what it's linked to, so a rename there shows here too.
function nameOf(x) {
  const [k, id] = (x.link || '').split(':');
  if (k === 'dt') { const t = DT.types().find(y => y.id === id); return t ? `Diapers · ${DT.shortLabel(t)}` : x.name; }
  if (k === 'sup') { const sp = (S.supplements || []).find(y => y.id === id); return (S.medicines || []).find(y => y.id === sp?.medId && !y.deleted)?.name || sp?.name || x.name; }
  if (k === 'med') return (S.medicines || []).find(y => y.id === id)?.name || x.name;
  return x.name;
}
const onList = link => live().find(x => x.link === link && !x.bought);
// Categories to choose from: the suggested ones, then the parents' own (from their items).
export function catChoices() {
  const own = [...new Set(live().filter(x => !x.link && x.cat && !ICON[x.cat]).map(x => x.cat))].sort();
  return [...CATS.map(c => c[0]), ...(isOn('cabinet') ? [MED] : []), ...own];
}
const lastCat = () => store.get('supCat') || 'Diapers';
const opened = () => { try { return JSON.parse(store.get('supOpen') || '[]'); } catch { return []; } };
const setOpened = l => store.set('supOpen', JSON.stringify(l));

function add(name) {
  name = tidy(name);
  if (!name) return;
  let cat = S.supNewCat ? tidy($('#sup-cat')?.value || S.supCatDraft || '') : (S.supCatPick || lastCat());
  if (S.supNewCat && !cat) return toast('Type the new category first', []);
  const known = catChoices().find(c => key(c) === key(cat)); if (known) cat = known;
  store.set('supCat', cat);
  const same = live().find(x => !x.link && key(x.name) === key(name));
  S.supDraft = ''; S.supNewCat = false; S.supCatPick = null; S.supCatDraft = '';
  if (same && !same.bought) return toast(`${same.name} is already on the list`, []);
  if (same) db.saveItem('supplies', same.id, { bought: false, boughtAt: null, addedAt: Date.now() }); // back on To buy
  else db.saveItem('supplies', db.newItemId('supplies'), { name, cat, bought: false, boughtAt: null, addedAt: Date.now(), deleted: false });
}
// Other features put things on To buy with this (e.g. Colostrum's cool bag): one linked item, back on the list each time.
export const addToBuy = (name, cat, link = `auto:${key(name)}`) => addLinked(link, name, cat);
// ＋ on a diaper type, supplement or medicine: one linked item, put back on the list each time.
function addLinked(link, name, cat) {
  const old = live().find(x => x.link === link);
  if (old) db.saveItem('supplies', old.id, { bought: false, boughtAt: null, addedAt: Date.now(), name });
  else db.saveItem('supplies', db.newItemId('supplies'), { name, cat, link, bought: false, boughtAt: null, addedAt: Date.now(), deleted: false });
}
// "Add by itself when low" (Extras, on): a supplement with 3 days or less left in its bottle ("Show days left" on) and an
// expired medicine go on To buy without a tap, once: bought after the bottle started (or after the medicine expired)
// means it's done. A new item gets a fixed id from its link, so both phones adding it at once make one item.
const LOW_DAYS = 3;
let lowAt = 0;
export function autoLow(now = Date.now()) {
  if (!S.fid || opt('supplies', 'auto') === false || !isOn('supplies') || now - lowAt < 60e3 || !S.supplies) return [];
  lowAt = now;
  const want = [];
  // Every baby's supplements, whoever is on screen; a bottle they share is listed once.
  const lowSups = () => { if (isOn('supplement')) for (const sp of supSetups().filter(x => !x.paused && !supEnded(x))) {
    const d = daysLeft(sp), link = buyLink(sp); if (d != null && d <= LOW_DAYS && !want.some(w => w[0] === link)) want.push([link, sp.name, MED, sp.bottleFrom || sp.createdAt || 0]);
  } };
  lowSups(); for (const id of hooks.otherBabies()) hooks.withBaby(id, lowSups);
  if (isOn('cabinet')) for (const m of meds()) if (medStatus(m, now) === 'expired') {
    const [y, mo] = (m.expiry || '').split('-').map(Number); want.push([`med:${m.id}`, m.name, MED, y ? new Date(y, mo, 1).getTime() : 0]);
  }
  const added = [];
  for (const [link, name, cat, since] of want) {
    const old = (S.supplies || []).find(x => x.link === link && !x.deleted);
    if (old && (!old.bought || (old.boughtAt || 0) >= since)) continue;
    if (old) db.saveItem('supplies', old.id, { bought: false, boughtAt: null, addedAt: now, name });
    else db.saveItem('supplies', `low_${link.replace(/\W+/g, '_')}`, { name, cat, link, bought: false, boughtAt: null, addedAt: now, deleted: false, auto: true, ...(link.includes(':demo-') ? { demo: true } : {}) }); // 🧪 test items go with Remove test data
    added.push(name);
  }
  return added;
}
function offList(x, label) {
  db.saveItem('supplies', x.id, { bought: true, boughtAt: Date.now() });
  toast(label, [{ label: 'Undo', fn: () => db.saveItem('supplies', x.id, { bought: false, boughtAt: null }) }]);
}

// Ticked bought. A medicine gets one more button on the pop-up: a typed one (a prescription, say) → "Add to cabinet"
// (Add medicine with its name filled in; saving links this item and any visit that prescribed it); one from the
// cabinet → "New expiry" (its card, for the new box's date).
function bought(x, n) {
  db.saveItem('supplies', x.id, { bought: true, boughtAt: Date.now() });
  const undo = { label: 'Undo', fn: () => db.saveItem('supplies', x.id, { bought: false, boughtAt: null }) };
  const [k, id] = (x.link || '').split(':'), cab = isOn('cabinet');
  const medId = k === 'med' ? id : k === 'sup' ? [S.baby?.id || '', ...hooks.otherBabies()].map(b => hooks.withBaby(b, () => (S.supplements || []).find(y => y.id === id)?.medId)).find(Boolean) : '';
  if (cab && medId && (S.medicines || []).some(m => m.id === medId && !m.deleted)) return toast(`${n} ✓ got it`, [undo, { label: 'New expiry', fn: () => editMedicine(medId) }]);
  if (cab && !x.link && shownCat(x) === MED) return toast(`${n} ✓ got it`, [undo, { label: 'Add to cabinet', fn: () => addMedicine({ name: x.name, supplyId: x.id }) }]);
  toast(`${n} ✓ got it`, [undo]);
}

// Under "Diapers": the brand and size used lately (Diaper used line), so whoever shops buys the right one.
// Whose it is now: "using now", or with several babies who uses it ("Mia, Leo"). Put away = by every baby.
const usersOf = (T, t) => [S.baby?.id || '', ...hooks.otherBabies()].filter(id => hooks.withBaby(id, () => T.current()?.id === t.id));
const away = (T, t) => T.isHidden(t) && !usersOf(T, t).length;
function inUse(T, t, cur, gone) {
  if (S.babies.length > 1) { const u = usersOf(T, t); if (u.length) return `<span class="sup-pill">${esc(S.babies.filter(b => u.includes(b.id)).map(b => b.name || 'Baby').join(', '))} now</span>`; }
  else if (t.id === cur) return '<span class="sup-pill">using now</span>';
  return T.isHidden(t) ? `<span class="sup-pill old">${gone}</span>` : '';
}
const diaperHint = name => { if (!/^diapers?$|^nappies$/i.test(name.trim()) || !DT.lineOn()) return ''; const h = DT.buyHint(); return h ? `<small class="sup-hint">🧷 ${esc(h)}</small>` : ''; };

const plus = (on, attr, name) => on ? `<button class="sup-plus on" data-supoff="${on.id}" aria-label="${esc(name)} is on the list">✓</button>`
  : `<button class="sup-plus" ${attr} aria-label="Add ${esc(name)} to To buy">＋</button>`;
const row = (tapAttr, name, sub, plusHtml, extra = '', hint = '') => `<div class="li sup-item${extra}"><button class="m" ${tapAttr}><b>${name}</b>${hint}${sub ? `<small>${sub}</small>` : ''}</button>${plusHtml}</div>`;
const sub = (...parts) => parts.filter(Boolean).join(' · ');

// Every fold: { cat, rows: [html], n, listed, note, extra }.
function folds() {
  const items = live().filter(x => !x.link && !(isOn('cabinet') && shownCat(x) === MED)), by = new Map();
  for (const x of items) { const c = shownCat(x); if (!by.has(c)) by.set(c, []); by.get(c).push(x); }
  const order = [...CATS.map(c => c[0]), ...[...by.keys()].filter(c => !ICON[c]).sort(), OTHER];
  const out = [];
  for (const cat of order) {
    const mine = (by.get(cat) || []).sort((a, b) => a.name.localeCompare(b.name)), rows = [];
    let listed = mine.filter(x => !x.bought).length, note = '';
    if (cat === 'Diapers') {
      const cur = DT.current()?.id, ts = [...DT.shownTypes(), ...DT.outgrown()];
      for (const t of ts) {
        const on = onList(`dt:${t.id}`), n = DT.usedThisWeek(t.id, db.everyBaby());
        if (on) listed++;
        rows.push(row(`data-dtform="${t.id}"`, `${esc(DT.typeLabel(t))}${inUse(DT, t, cur, 'outgrown')}`,
          sub(n ? `${n} change${n === 1 ? '' : 's'} this week` : '', on && 'on the list'), plus(on, `data-supdt="${t.id}"`, DT.typeLabel(t)), away(DT, t) ? ' old' : ''));
      }
      if (ts.length) note = 'Diaper types come from the Diaper card. Tap one to edit or delete it.';
    }
    if (cat === 'Feeding') { // formulas (Formula used, ftypes.js), like diaper types
      const cur = FT.current()?.id, ts = [...FT.shownTypes(), ...FT.stopped()];
      for (const t of ts) {
        const on = onList(`ft:${t.id}`), n = FT.usedThisWeek(t.id, db.everyBaby());
        if (on) listed++;
        rows.push(row(`data-ftopenform="${t.id}"`, `🥫 ${esc(FT.typeLabel(t))}${inUse(FT, t, cur, 'stopped')}`,
          sub(n ? `${n} bottle${n === 1 ? '' : 's'} this week` : '', on && 'on the list'), plus(on, `data-supft="${t.id}"`, FT.typeLabel(t)), away(FT, t) ? ' old' : ''));
      }
      if (ts.length) note = 'Formulas come from the Feed card (Bottle → Formula). Tap one to edit or delete it.';
    }
    for (const x of mine) rows.push(row(`data-supitem="${x.id}"`, esc(x.name), sub(!x.bought && 'on the list'), plus(x.bought ? null : x, `data-supback="${x.id}"`, x.name), '', diaperHint(x.name)));
    if (rows.length) out.push({ cat, rows, n: rows.length, listed, note });
  }
  const ms = meds(), typed = isOn('cabinet') ? live().filter(x => !x.link && shownCat(x) === MED).sort((a, b) => a.name.localeCompare(b.name)) : [];
  if (ms.length || typed.length) {
    let listed = typed.filter(x => !x.bought).length;
    const soon = ms.filter(m => ['expired', 'soon'].includes(medStatus(m))).length;
    const rows = ms.map(m => { const on = onList(`med:${m.id}`), st = medStatus(m); if (on) listed++;
      return row(`data-med="${m.id}"`, `${esc(m.name)}${supTag(m)}`, sub(`<span class="${st === 'expired' || st === 'soon' ? 'sup-warn' : ''}">${esc(expiryText(m))}</span>`, on && 'on the list'), plus(on, `data-suplink="med:${m.id}"`, m.name)); });
    for (const x of typed) rows.push(row(`data-supitem="${x.id}"`, esc(x.name), sub(x.bought ? 'not in the cabinet' : 'on the list'), plus(x.bought ? null : x, `data-supback="${x.id}"`, x.name)));
    out.push({ cat: MED, rows, n: rows.length, listed, soon, note: 'From the Medicine cabinet. Tap one to edit it. New medicines:', go: ['cabinet', 'Medicine cabinet'] });
  }
  return out;
}

function catChips(pick, attr) {
  return `<div class="seg sup-cats">${catChoices().map(c => `<button class="chip ${!S.supNewCat && key(c) === key(pick) ? 'on' : ''}" ${attr}="${esc(c)}">${icon(c)} ${esc(c)}</button>`).join('')}
    <button class="chip ${S.supNewCat ? 'on' : ''}" ${attr}="+new">＋ New</button></div>
    ${S.supNewCat ? `<label class="field sup-newcat"><span>New category</span><input id="sup-cat" value="${esc(S.supCatDraft || '')}" placeholder="e.g. Travel" autocomplete="off"></label>` : ''}`;
}

function page(app) {
  if (S.supOpenNext) { const o = opened(); if (!o.includes(S.supOpenNext)) setOpened([...o, S.supOpenNext]); S.supOpenNext = null; }
  const all = live(), want = all.filter(x => !x.bought).sort((a, b) => a.addedAt - b.addedAt), open = opened(), fs = folds();
  const typing = !!tidy(S.supDraft);
  app.innerHTML = `<div class="screen supplies-screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Supplies list</h1>
      <div class="sub">${want.length ? `${want.length} to buy` : 'Nothing to buy'}</div></div></div>
    <div class="sup-add"><input id="sup-new" placeholder="Add something to buy…" autocomplete="off" enterkeyhint="done" value="${esc(S.supDraft || '')}">
      <button class="btn primary" data-act="supadd">Add</button></div>
    ${typing ? `<div class="section-label">Category</div>${catChips(S.supCatPick || lastCat(), 'data-supcat')}` : ''}
    <div class="section-label">To buy</div>
    ${want.length ? `<div class="list sup-list">${want.map(x => { const c = shownCat(x), n = nameOf(x);
      return `<div class="li sup-row"><button class="sup-tick" data-supbuy="${x.id}" aria-label="Got ${esc(n)}"></button>
        <span class="m"><b>${esc(n)}</b>${diaperHint(n)}<span class="sup-cat">${icon(c)} ${esc(c)}${shopOf(x)}</span></span><button class="sup-x" data-suprm="${x.id}" aria-label="Take ${esc(n)} off the list">✕</button></div>`; }).join('')}</div>`
      : `<div class="empty">All stocked up. ＋ anything below that's running low.</div>`}
    ${boughtRows(all)}
    ${fs.length ? `<div class="section-label">Your items</div>
      ${fs.map(f => { const o = open.includes(f.cat), info = sub(String(f.n), f.listed && `${f.listed} on the list`, f.soon && `${f.soon} expire${f.soon === 1 ? 's' : ''} soon`);
        return `<button class="sup-fold ${o ? 'open' : ''}" data-supfold="${esc(f.cat)}" aria-expanded="${o}"><span class="ic">${icon(f.cat)}</span><b>${esc(f.cat)}</b><small>${info}</small><span class="ar">${o ? '▾' : '▸'}</span></button>
        ${o ? `<div class="sup-foldbody">${f.rows.join('')}${f.note ? `<p class="fine">${esc(f.note)}${f.go ? ` <button class="sup-go" data-nav="${f.go[0]}">${esc(f.go[1])} ›</button>` : ''}</p>` : ''}</div>` : ''}`; }).join('')}
      <p class="fine">＋ puts an item back on To buy. Tap an item to edit it.</p>`
      : ''}
  </div>`;
}

// "Bought items: Keep at bottom" (this phone): what was bought in the last 3 days stays under To buy, ticked and faded.
function boughtRows(all) {
  if (opt('supplies', 'bought') !== 'bottom') return '';
  const got = all.filter(x => x.bought && x.boughtAt > Date.now() - 3 * 864e5).sort((a, b) => b.boughtAt - a.boughtAt).slice(0, 12);
  return got.length ? `<div class="list sup-list sup-got">${got.map(x => `<div class="li sup-row got"><span class="sup-tick on" aria-hidden="true">✓</span>
    <span class="m"><b>${esc(nameOf(x))}</b><span class="sup-cat">bought</span></span><button class="sup-x" data-supback="${x.id}" aria-label="Back on the list">＋</button></div>`).join('')}</div>` : '';
}
// "Where to buy" (Extras, off): a shop per item, typed on Edit item, shown under its name.
const shopOn = () => !!opt('supplies', 'shop');
const shopOf = x => (shopOn() && x.shop ? ` · 🏪 ${esc(x.shop)}` : '');

// ---------- Edit item ----------
function itemBody() {
  const d = S.sheet.draft;
  return `<div class="sheet-title"><h2>Edit item</h2><button class="iconbtn" data-act="supitemback" aria-label="Back">✕</button></div>
    <label class="field"><span>Name</span><input id="sup-name" value="${esc(d.name)}" autocomplete="off"></label>
    ${shopOn() ? `<label class="field"><span>Where to buy</span><input id="sup-shop" value="${esc(d.shop || '')}" placeholder="e.g. the pharmacy downstairs" autocomplete="off"></label>` : ''}
    <div class="section-label">Category</div>${catChips(d.cat, 'data-supicat')}
    <button class="btn primary wide sup-save" data-act="supitemsave">Save</button>
    <button class="dt-del dellink" data-act="supitemdel">Delete this item</button>`;
}
function keepItem() {
  const d = S.sheet?.draft;
  if (!d) return;
  if ($('#sup-name')) d.name = $('#sup-name').value;
  if ($('#sup-shop')) d.shop = $('#sup-shop').value;
  if ($('#sup-cat')) S.supCatDraft = $('#sup-cat').value;
}
function saveItem() {
  keepItem();
  const d = S.sheet.draft, name = tidy(d.name);
  let cat = S.supNewCat ? tidy(S.supCatDraft) : d.cat;
  if (!name) return toast('Type a name first', []);
  if (!cat) return toast('Type the new category first', []);
  const known = catChoices().find(c => key(c) === key(cat)); if (known) cat = known;
  const x = live().find(y => y.id === d.id);
  S.supNewCat = false; S.supCatDraft = '';
  closeSheet();
  if (!x) return;
  const before = { name: x.name, cat: x.cat || '', shop: x.shop || '' };
  db.saveItem('supplies', x.id, { name, cat, ...(shopOn() ? { shop: tidy(d.shop || '') } : {}) });
  if (cat !== catOf(x)) { const o = opened(); if (!o.includes(cat)) setOpened([...o, cat]); }
  toast(`${name} saved`, [{ label: 'Undo', fn: () => db.saveItem('supplies', x.id, before) }]);
}

document.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && ev.target.id === 'sup-new') { ev.preventDefault(); add(ev.target.value); render(); setTimeout(() => $('#sup-new')?.focus()); }
});
// The category chips show while something is typed: draw them when typing starts or the box is emptied.
document.addEventListener('input', ev => {
  if (ev.target.id === 'sup-cat' && !S.sheet) S.supCatDraft = ev.target.value;
  if (ev.target.id !== 'sup-new') return;
  const was = !!tidy(S.supDraft); S.supDraft = ev.target.value;
  if (was !== !!tidy(S.supDraft)) { const at = ev.target.selectionStart; render(); const el = $('#sup-new'); if (el) { el.focus(); el.setSelectionRange(at, at); } }
});
// "Edit or delete diaper types" on the Diaper used card brings this page; its Back returns to that card.
window.addEventListener('popstate', () => {
  const ret = S.supReturn;
  if (!ret || S.view !== 'supplies' || S.sheet) return;
  S.supReturn = null;
  setTimeout(() => { if (!S.sheet) openSheet(ret.kind, ret); });
});
document.addEventListener('click', ev => { const t = ev.target.closest('[data-nav], [data-tab]'); if (t && !(t.dataset.nav === 'home' && S.view === 'supplies')) S.supReturn = null; }, true);

const options = defineOptions('supplies', [
  { id: 'bought', part: 'show', kind: 'chips', label: 'Bought items', def: 'hide', choices: [['hide', 'Hide'], ['bottom', 'Keep at bottom']],
    note: 'Keep at bottom: bought in the last 3 days stays under To buy, with ＋ to put it back' },
  { id: 'auto', part: 'extra', kind: 'switch', label: 'Add by itself when low', def: true,
    note: `A supplement with ${LOW_DAYS} days or less left ("Show days left" on) and an expired medicine go on To buy` },
  { id: 'shop', part: 'extra', kind: 'switch', label: 'Where to buy', def: false, note: 'A shop per item, on Edit item' },
]);

// The daily check card on Today: only while something is on To buy. Tapping it opens the list.
const toBuy = () => live().filter(x => !x.bought).sort((a, b) => a.addedAt - b.addedAt);
const buyText = l => `${l.length} to buy: ${l.map(nameOf).join(', ')}`;
function card() {
  autoLow();
  const l = toBuy(); if (!l.length) return '';
  return { order: 28, html: `<button class="dc buycard" data-nav="supplies"><span class="dc-e">🛒</span><span class="dc-t">Supplies</span>
    <span class="dc-s">${esc(buyText(l))}</span></button>` };
}
const cardRow = () => { const l = toBuy(); return l.length ? { order: 28, html: listRow('supplies', '🛒', 'Supplies', buyText(l), '<span class="chev">›</span>') } : ''; };

export default {
  id: 'supplies', options, card, cardRow, cardInfo: { note: 'Shows while something is to buy' }, name: 'Supplies list', emoji: '🛒', group: 'Tools', defaultOn: true,
  about: 'A shared list of things to restock: diapers, wipes, cloths, bottles. Tick them off when bought.',
  nav: { view: 'supplies', icon: '🛒', label: 'Supplies list' },
  // The low check runs when the list loads and every 5 minutes after (supplements and medicines change on the other pages).
  watch: () => { const t = setInterval(() => autoLow(), 5 * 60e3);
    return [db.watchCol('supplies', ({ list }) => { S.supplies = list; autoLow(); if (S.view === 'home' || (S.view === 'supplies' && !S.sheet)) render(); }), () => clearInterval(t)]; },
  views: { supplies: page },
  sheets: { supitem: { body: itemBody, keep: keepItem } },
  actions: {
    supadd: () => { if ($('#sup-cat')) S.supCatDraft = $('#sup-cat').value; add($('#sup-new')?.value || ''); render(); },
    supitemback: () => { S.supNewCat = false; closeSheet(); },
    supitemsave: () => saveItem(),
    supitemdel: () => {
      const x = live().find(y => y.id === S.sheet.draft.id);
      S.supNewCat = false; closeSheet();
      if (!x) return;
      db.saveItem('supplies', x.id, { deleted: true });
      toast(`${x.name} deleted`, [{ label: 'Undo', fn: () => db.saveItem('supplies', x.id, { deleted: false }) }]);
    },
  },
  tap(ds) {
    if (ds.supfold) { const o = opened(); setOpened(o.includes(ds.supfold) ? o.filter(c => c !== ds.supfold) : [...o, ds.supfold]); render(); return true; }
    if (ds.supcat) {
      if ($('#sup-cat')) S.supCatDraft = $('#sup-cat').value;
      if (ds.supcat === '+new') S.supNewCat = true; else { S.supNewCat = false; S.supCatPick = ds.supcat; }
      render(); if (S.supNewCat) setTimeout(() => $('#sup-cat')?.focus()); return true;
    }
    if (ds.supicat) {
      keepItem();
      if (ds.supicat === '+new') S.supNewCat = true; else { S.supNewCat = false; S.sheet.draft.cat = ds.supicat; }
      drawSheet(); if (S.supNewCat) setTimeout(() => $('#sup-cat')?.focus()); return true;
    }
    if (ds.dtform) { DT.openForm(ds.dtform); return true; }
    if (ds.ftopenform) { FT.openForm(ds.ftopenform); return true; }
    if (ds.supft) { const t = FT.types().find(y => y.id === ds.supft); if (t) addLinked(`ft:${t.id}`, `Formula · ${FT.shortLabel(t)}`, 'Feeding'); return true; }
    if (ds.supdt) { const t = DT.types().find(y => y.id === ds.supdt); if (t) addLinked(`dt:${t.id}`, `Diapers · ${DT.shortLabel(t)}`, 'Diapers'); return true; }
    if (ds.suplink) {
      const [k, id] = ds.suplink.split(':'), src = k === 'sup' ? (S.supplements || []).find(y => y.id === id) : (S.medicines || []).find(y => y.id === id);
      if (src) { addLinked(ds.suplink, src.name, k === 'sup' ? SUP : MED); if (S.view !== 'supplies') toast(`${src.name} is on the To buy list`, []); render(); }
      return true;
    }
    if (ds.supitem) {
      const x = live().find(y => y.id === ds.supitem);
      if (x) { S.supNewCat = false; S.supCatDraft = ''; openSheet('supitem', { draft: { id: x.id, name: x.name, cat: catOf(x), shop: x.shop || '' } }); }
      return true;
    }
    const id = ds.supbuy || ds.suprm || ds.supback || ds.supoff;
    if (!id) return false;
    const x = live().find(y => y.id === id);
    if (!x) return true;
    const n = nameOf(x);
    if (ds.supbuy) bought(x, n);
    if (ds.suprm || ds.supoff) offList(x, `${n} off the list`);
    if (ds.supback) db.saveItem('supplies', id, { bought: false, boughtAt: null, addedAt: Date.now() });
    return true;
  },
};
