// "Your own" lists on a settings page (Sergio, Dec 17): the app's built-in choices plus your own, in folds you can
// open and close. Used by Sleep (Places, Covers, Sounds), Play (activities) and Baby care (care items).
//
// A list is stored once for both phones in the features doc (opt.<feature>.list_<key>): the order, renamed or
// hidden built-ins, and your own items { v, l, e, own: true }. An own item's value is its name, so records keep
// the name they were saved with (and Notion gets it as is). "Other" always stays last. Hold ≡ and drag to change
// the order (Sergio, Dec 20: same handle and lift as Arrange Today, no ↑ ↓): the first one is where a new record
// starts when nothing was picked before.
import { S, esc, render, toast } from './core.js';
import { opt, setOpt } from './opts.js';

const LISTS = {}; // 'fid|key' → { builtins, title, emoji, what }
const open = new Set(); // open folds (this visit)
let edit = null; // { k: 'fid|key', v } being renamed, or v = '' for a new one

export function itemsOf(fid, key) {
  const def = LISTS[`${fid}|${key}`], builtins = def?.builtins || [];
  const saved = opt(fid, `list_${key}`) || [];
  const out = saved.map(x => ({ ...(builtins.find(b => b.v === x.v) || {}), ...x })).filter(x => x.v != null);
  for (const b of builtins) if (!out.some(x => x.v === b.v)) out.push({ ...b });
  const oi = out.findIndex(x => x.v === 'other');
  if (oi >= 0 && oi !== out.length - 1) out.push(out.splice(oi, 1)[0]);
  return out;
}
export const shownItems = (fid, key) => itemsOf(fid, key).filter(x => !x.h);
export const itemOf = (fid, key, v) => itemsOf(fid, key).find(x => x.v === v) || null;
// The name to show for a stored value: the item's name now, or the value itself (an own item saved by name).
export const nameOf = (fid, key, v) => (v == null || v === '' ? '' : itemOf(fid, key, v)?.l || String(v));

const save = (fid, key, items) => setOpt(fid, `list_${key}`, items.map(({ v, l, e, h, own, ...rest }) => ({ v, l, e: e || '', h: !!h, own: !!own, ...rest })));

// The option row for defineOptions: one fold per list.
export function listOption(fid, key, { title, emoji, builtins, what = '', part = 'rule', extra = {} }) {
  LISTS[`${fid}|${key}`] = { builtins, title, emoji, what, extra };
  return { id: `list_${key}`, part, kind: 'html', def: [], html: () => foldHtml(fid, key) };
}

function foldHtml(fid, key) {
  const k = `${fid}|${key}`, d = LISTS[k], items = itemsOf(fid, key), isOpen = open.has(k), shown = items.filter(x => !x.h).length;
  const inputs = (x = {}) => `<span class="ol-form"><input id="ol-e" class="ol-emoji" maxlength="4" value="${esc(x.e || '')}" placeholder="🙂" aria-label="Emoji">
    <input id="ol-l" value="${esc(x.l || '')}" placeholder="Name" aria-label="Name"><button class="chip on" data-olsave="${esc(k)}">Save</button><button class="chip" data-olcancel="1">Cancel</button></span>`;
  const row = (x, i) => {
    if (edit?.k === k && edit.v === x.v) return `<div class="ol-row editing">${inputs(x)}</div>`;
    const other = x.v === 'other';
    return `<div class="ol-row ${x.h ? 'hidden' : ''}" ${other ? '' : `data-oldrag="${esc(x.v)}"`}>${other ? '<span class="ol-dh none"></span>' : `<span class="ol-dh" aria-label="Drag ${esc(x.l)} to move">≡</span>`}<span class="ol-e">${esc(x.e || '•')}</span><span class="ol-l"><b>${esc(x.l)}</b>${x.own ? '<small>Your own</small>' : ''}${x.h ? '<small>Hidden</small>' : ''}</span>
      <button class="ol-b" data-oledit="${esc(`${k}|${i}`)}" aria-label="Rename ${esc(x.l)}">✎</button>
      <button class="ol-b ol-h" data-olhide="${esc(`${k}|${i}`)}">${x.h ? 'Show' : x.own ? 'Remove' : 'Hide'}</button></div>`;
  };
  return `<div class="ol-fold ${isOpen ? 'open' : ''}"><button class="ol-head" data-olfold="${esc(k)}" aria-expanded="${isOpen}">
      <span class="ol-he">${d.emoji}</span><span class="ol-ht"><b>${esc(d.title)}</b><small>${shown} shown${d.what ? ` · ${esc(d.what)}` : ''}</small></span><span class="ol-chev">${isOpen ? '▴' : '▾'}</span></button>
    ${isOpen ? `<div class="ol-body" data-ollist="${esc(k)}">${items.map(row).join('')}
      ${edit?.k === k && edit.v === '' ? `<div class="ol-row editing">${inputs()}</div>` : `<button class="ol-add" data-oladd="${esc(k)}">＋ Add ${esc(d.extra.addWord || d.title.toLowerCase().replace(/s$/, ''))}</button>`}
      <p class="fine" style="margin:6px 0 0">Both phones. Hold ≡ and drag to change the order; the first one is where a new record starts. Other always stays last. Records keep the name they were saved with.</p></div>` : ''}</div>`;
}

// Taps in a list fold. Returns true when handled.
export function ownListTap(ds) {
  if (ds.olfold) { open.has(ds.olfold) ? open.delete(ds.olfold) : open.add(ds.olfold); edit = null; render(); return true; }
  if (ds.olcancel) { edit = null; render(); return true; }
  if (ds.oladd) { edit = { k: ds.oladd, v: '' }; render(); setTimeout(() => document.getElementById('ol-l')?.focus(), 50); return true; }
  const parse = s => { const p = s.split('|'); return { fid: p[0], key: p[1], i: +p[2], dir: +p[3] }; };
  if (ds.oledit) { const { fid, key, i } = parse(ds.oledit); edit = { k: `${fid}|${key}`, v: itemsOf(fid, key)[i]?.v }; render(); return true; }
  if (ds.olhide) {
    const { fid, key, i } = parse(ds.olhide), items = itemsOf(fid, key), x = items[i];
    if (!x) return true;
    if (x.own && !x.h) { items.splice(i, 1); save(fid, key, items); toast(`${x.l} removed · records keep it`, [{ label: 'Undo', fn: () => { const l = itemsOf(fid, key); l.splice(i, 0, x); save(fid, key, l); render(); } }]); }
    else { x.h = !x.h; save(fid, key, items); }
    render(); return true;
  }
  if (ds.olsave) {
    const [fid, key] = ds.olsave.split('|'), items = itemsOf(fid, key);
    const l = (document.getElementById('ol-l')?.value || '').trim().replace(/\s+/g, ' '), e = (document.getElementById('ol-e')?.value || '').trim();
    if (!l) { toast('Type a name first', []); return true; }
    if (edit?.v === '') {
      if (items.some(x => x.l.toLowerCase() === l.toLowerCase())) { toast(`${l} is already there`, []); return true; }
      const oi = items.findIndex(x => x.v === 'other'), item = { v: l, l, e, own: true, ...(LISTS[ds.olsave].extra.newItem || {}) };
      oi >= 0 ? items.splice(oi, 0, item) : items.push(item);
    } else { const x = items.find(y => y.v === edit?.v); if (x) { x.l = l; x.e = e; } }
    save(fid, key, items); edit = null; render(); return true;
  }
  return false;
}
// ---------- Dragging (≡ handle), like Arrange Today (layout.js) ----------
// The row follows the finger inside its fold; the others move out of the way. Saved for both phones on release.
let drag = null;
document.addEventListener('pointerdown', ev => {
  const h = ev.target.closest('.ol-dh:not(.none)');
  if (!h || edit) return;
  const row = h.closest('[data-oldrag]'), list = row?.closest('[data-ollist]');
  if (!row || !list) return;
  ev.preventDefault();
  drag = { row, list, id: ev.pointerId };
  S.dragging = true;
  row.classList.add('lift');
  navigator.vibrate?.(10);
});
document.addEventListener('pointermove', ev => {
  if (!drag || ev.pointerId !== drag.id) return;
  ev.preventDefault();
  const rows = [...drag.list.querySelectorAll('[data-oldrag]')].filter(r => r !== drag.row);
  const next = rows.find(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
  const last = rows.at(-1);
  if (next) { if (drag.row.nextElementSibling !== next) drag.list.insertBefore(drag.row, next); }
  else if (last && last.nextElementSibling !== drag.row) last.after(drag.row); // never below Other
}, { passive: false });
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, ev => {
  if (!drag || ev.pointerId !== drag.id) return;
  const { list, row } = drag;
  row.classList.remove('lift'); drag = null; S.dragging = false;
  const [fid, key] = list.dataset.ollist.split('|'), items = itemsOf(fid, key);
  const order = [...list.querySelectorAll('[data-oldrag]')].map(r => r.dataset.oldrag);
  const moved = order.map(v => items.find(x => String(x.v) === v)).filter(Boolean);
  const rest = items.filter(x => !moved.includes(x)); // Other (and anything not shown) stays after
  const next = [...moved, ...rest];
  if (next.some((x, i) => x !== items[i])) save(fid, key, next);
  render();
});

// Typing in a fold: the name and emoji boxes keep what was typed through a redraw (read when saving).
export const listEditing = () => !!edit;
