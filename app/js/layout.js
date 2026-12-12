// Arrange Today (👁 at the top right of Today, or Settings → Layout → Arrange Today): where things sit on Today,
// chosen on each phone.
//
//   Big buttons   up to 4 of the switched-on ones (Feed, Diaper, Sleep, Pump, Solids), in the order picked.
//                 They always sit at the bottom, above the tab bar.
//   Blocks        Handoff, Baby care, Coming up and each Daily check card (Supplements, Tummy Time, Play, Solids)
//                 in the order picked. Any block can be hidden from Today (Sergio, Dec 13: the Handoff too); the feature stays on.
//   Text size     the same panel as Settings → Appearance (textsize.js).
//   Illness       not movable: while the baby is ill its card sits right under the Handoff (on top if it's hidden).
//
// Stored on this phone only (store keys bigBtns, todayOrder, todayHide): the records are shared by both phones,
// the layout is not, so neither parent changes the other's screen. Nothing saved = the standard layout.
// A block that is new since the order was saved (a feature switched on later) goes after the block before it
// in the standard order.

import { S, esc, store, toast, render, navRow } from './core.js';
import { FEATURES, isOn, active, collectItems } from './features.js';
import { textSizePanel } from './textsize.js';

export const MAX_BUTTONS = 4;
const read = k => { try { const v = JSON.parse(store.get(k) || 'null'); return Array.isArray(v) ? v : null; } catch { return null; } };
const write = (k, v) => store.set(k, JSON.stringify(v));

// ---------- Pure rules (tested in tests/layout.test.mjs) ----------
// The order to show `ids` (standard order) in, given the saved order (or null).
export function orderIds(ids, saved) {
  if (!saved) return [...ids];
  const out = saved.filter((id, i) => ids.includes(id) && saved.indexOf(id) === i);
  ids.forEach((id, i) => {
    if (out.includes(id)) return;
    const prev = ids.slice(0, i).reverse().find(x => out.includes(x));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, id);
  });
  return out;
}
// Which big buttons show, in order: the saved pick (only the available ones), else the first 4.
export function pickButtons(ids, saved) {
  return (saved ? saved.filter(id => ids.includes(id)) : ids).slice(0, MAX_BUTTONS);
}

// ---------- Big buttons ----------
const BTN = { feed: ['🍼', 'Feed'], pumping: ['🫙', 'Pump'], solid: ['🥣', 'Solids'] };
const btnInfo = id => BTN[id] || [FEATURES.find(f => f.id === id)?.emoji || '', FEATURES.find(f => f.id === id)?.name || id];
const btnCls = id => ({ pumping: 'pump' }[id] || id);

export function bigButtons(ctx) {
  const items = collectItems('button', ctx), shown = pickButtons(items.map(x => x.id), read('bigBtns'));
  return shown.map(id => items.find(x => x.id === id).html).join('');
}
// Switched on, but its big button isn't on Today (all 4 places taken): Settings says so with a pop-up.
export function buttonLeftOut(featId, ctx) {
  const items = collectItems('button', ctx), item = items.find(x => x.id === featId);
  return !!item && !pickButtons(items.map(x => x.id), read('bigBtns')).includes(featId);
}

// ---------- Today's blocks ----------
// The blocks this phone can arrange, standard order: [{ id, icon, name, note }].
// Daily check cards in their standard order (the cards' own order numbers), then any that show nothing right now.
function blockDefs(ctx) {
  const has = part => active().some(f => f[part]);
  const shown = collectItems('card', ctx).map(c => c.id), withCard = active().filter(f => f.card && f.id !== 'illness');
  const cards = [...withCard.filter(f => shown.includes(f.id)).sort((a, b) => shown.indexOf(a.id) - shown.indexOf(b.id)), ...withCard.filter(f => !shown.includes(f.id))]
    .map(f => ({ id: f.id, icon: f.emoji, name: f.id === 'supplement' ? 'Supplements' : f.name, note: 'Daily check card' }));
  return [{ id: 'handoff', icon: '🔁', name: 'Handoff', note: "Last feed, diaper, sleep and Today's totals" },
    ...(has('care') ? [{ id: 'care', icon: '🛁', name: 'Baby care', note: 'Bath, Massage, Nails and the others, in one block' }] : []),
    ...cards,
    ...(has('soon') ? [{ id: 'soon', icon: '⏰', name: 'Coming up', note: 'Vaccines due and the next appointment' }] : [])];
}
const hiddenNow = () => read('todayHide') || [];

// Today's middle part, in this phone's order. parts = { handoff, care, soon } (HTML, with their section titles).
export function todayBlocks(ctx, parts) {
  const cards = collectItems('card', ctx), hide = hiddenNow();
  const ill = cards.find(c => c.id === 'illness')?.html || '';
  const ids = orderIds(blockDefs(ctx).map(b => b.id), read('todayOrder')).filter(id => !hide.includes(id));
  let out = !ids.includes('handoff') && ill ? `<div class="daily ill-pin">${ill}</div>` : '', run = '', labelled = false; // Handoff hidden: Illness goes on top
  const flush = () => { if (!run) return; out += `${labelled ? '' : '<div class="section-label">Daily checks</div>'}<div class="daily">${run}</div>`; labelled = true; run = ''; };
  for (const id of ids) {
    const card = cards.find(c => c.id === id);
    if (card) { run += card.html; continue; }
    flush();
    if (id === 'handoff') out += parts.handoff + (ill ? `<div class="daily ill-pin">${ill}</div>` : '');
    else out += parts[id] || '';
  }
  flush();
  return out;
}

// ---------- The Arrange Today page ----------
export function renderArrange(app, ctx) {
  const items = collectItems('button', ctx), ids = items.map(x => x.id), on = pickButtons(ids, read('bigBtns'));
  const btnOrder = [...on, ...ids.filter(id => !on.includes(id))];
  const tile = id => { const [e, n] = btnInfo(id); return `<div class="ab-tile ${btnCls(id)}"><span>${e}</span>${esc(n)}</div>`; };
  const btnRow = id => { const [e, n] = btnInfo(id), isOnNow = on.includes(id);
    return `<div class="ar-row ${isOnNow ? '' : 'off'}" data-drag="btn" data-id="${id}"><span class="drag-h" aria-label="Drag to move">≡</span><span class="ar-e">${e}</span>
      <span class="ar-m"><b>${esc(n)}</b><small>${isOnNow ? 'On Today' : 'Not on Today'}</small></span>
      <button class="switch ${isOnNow ? 'on' : ''}" role="switch" aria-checked="${isOnNow}" aria-label="${esc(n)} button on Today" data-bigbtn="${id}"><span></span></button></div>`; };
  const defs = blockDefs(ctx), hide = hiddenNow(), order = orderIds(defs.map(b => b.id), read('todayOrder'));
  const def = id => defs.find(b => b.id === id);
  const blkRow = id => { const b = def(id);
    return `<div class="ar-row" data-drag="blk" data-id="${id}"><span class="drag-h" aria-label="Drag to move">≡</span><span class="ar-e">${b.icon}</span>
      <span class="ar-m"><b>${esc(b.name)}</b><small>${esc(b.note)}</small></span>
      <button class="ar-eye" data-blkhide="${id}" aria-label="Hide ${esc(b.name)} from Today">👁</button></div>`; };
  const hidRow = id => { const b = def(id);
    return `<div class="ar-row off"><span class="ar-e">${b.icon}</span><span class="ar-m"><b>${esc(b.name)}</b><small>Hidden from Today · the feature stays on</small></span>
      <button class="btn ar-show" data-blkshow="${id}">Show</button></div>`; };
  const custom = read('bigBtns') || read('todayOrder') || hiddenNow().length;
  app.innerHTML = `<div class="screen arrange-screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Arrange Today</h1><div class="sub">Just for this phone</div></div>
      <button class="btn primary ar-done" data-nav="home">Done</button></div>
    <p class="fine ar-note">Drag ≡ to move a row. The other phone keeps its own layout; the records are shared.</p>
    <div class="section-label">Big buttons · up to ${MAX_BUTTONS}</div>
    <div class="ab-preview">${on.map(tile).join('') || '<p class="fine">No big buttons. Switch one on below.</p>'}</div>
    <div class="ar-list" data-list="btn">${btnOrder.map(btnRow).join('')}</div>
    <div class="section-label">Blocks on Today</div>
    <div class="ar-list" data-list="blk">${order.filter(id => !hide.includes(id)).map(blkRow).join('')}</div>
    ${isOn('illness') ? '<p class="fine ar-note">📌 While the baby is ill, the Illness card sits right under the Handoff (on top if the Handoff is hidden).</p>' : ''}
    ${order.some(id => hide.includes(id)) ? `<div class="section-label">Hidden from Today</div><div class="ar-list">${order.filter(id => hide.includes(id)).map(hidRow).join('')}</div>` : ''}
    <div class="section-label">Text size</div>${textSizePanel().replace('<h3>Text size</h3>', '')}
    <div class="list" style="margin-top:14px">${navRow('set-features', '🧩', 'Switch features on or off', 'For both phones · in Settings → Features')}</div>
    ${custom ? '<button class="arrange-link" data-act="layoutreset">↺ Back to the standard layout</button>' : ''}
  </div>`;
}

// Taps on the Arrange page. Returns true when handled.
export function layoutTap(ds, ctx) {
  if (ds.bigbtn) {
    const ids = collectItems('button', ctx).map(x => x.id), on = pickButtons(ids, read('bigBtns'));
    if (on.includes(ds.bigbtn)) {
      if (on.length === 1) { toast('Keep at least one big button', []); return true; }
      write('bigBtns', on.filter(id => id !== ds.bigbtn));
    } else {
      if (on.length >= MAX_BUTTONS) { toast(`Up to ${MAX_BUTTONS} big buttons: switch one off first`, []); return true; }
      write('bigBtns', [...on, ds.bigbtn]);
    }
    render(); return true;
  }
  if (ds.blkhide) { write('todayHide', [...hiddenNow(), ds.blkhide]); render(); return true; }
  if (ds.blkshow) { write('todayHide', hiddenNow().filter(id => id !== ds.blkshow)); render(); return true; }
  if (ds.act === 'layoutreset') { for (const k of ['bigBtns', 'todayOrder', 'todayHide']) store.set(k, ''); toast('Back to the standard layout', []); render(); return true; }
  return false;
}

// ---------- Dragging (≡ handle) ----------
// The row follows the finger inside its own list; the others move out of the way. Saved when the finger lifts.
let drag = null;
document.addEventListener('pointerdown', ev => {
  const h = ev.target.closest('.arrange-screen .drag-h');
  if (!h) return;
  const row = h.closest('.ar-row');
  ev.preventDefault();
  drag = { row, list: row.parentElement, id: ev.pointerId };
  S.dragging = true;
  row.classList.add('lift');
  navigator.vibrate?.(10);
});
document.addEventListener('pointermove', ev => {
  if (!drag || ev.pointerId !== drag.id) return;
  ev.preventDefault();
  const rows = [...drag.list.children].filter(r => r !== drag.row && r.classList.contains('ar-row'));
  const next = rows.find(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
  if (next) { if (drag.row.nextElementSibling !== next) drag.list.insertBefore(drag.row, next); }
  else if (drag.list.lastElementChild !== drag.row) drag.list.append(drag.row);
}, { passive: false });
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, ev => {
  if (!drag || ev.pointerId !== drag.id) return;
  const { list } = drag, ids = [...list.querySelectorAll('.ar-row')].map(r => r.dataset.id);
  drag.row.classList.remove('lift'); drag = null; S.dragging = false;
  if (list.dataset.list === 'btn') {
    write('bigBtns', [...list.querySelectorAll('.ar-row:not(.off)')].map(r => r.dataset.id).slice(0, MAX_BUTTONS));
  } else write('todayOrder', [...ids, ...hiddenNow()]);
  render();
});
