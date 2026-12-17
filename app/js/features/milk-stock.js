// Milk Stock (milk bank): the bags in the fridge, freezer and at room temperature, oldest first,
// with use-by dates, Defrost, Use now and Discard. Bags are made by Pumping and used by Bottle Feeding.
// V2 only moved this code into its own file: its behaviour and look are exactly as in V1.
// Data: the "milk" collection (one document per bag), not entries.

import { vol, volNum, volUnit, volIn } from '../units.js';
import * as db from '../db.js';
import * as L from '../logic.js';
import {
  S, $, esc, dur, clock, shortDate, longDate, untilText, side, toast, closeSheet, drawSheet, openSheet, render,
  confirmBox, PLACE, PLACE_EMOJI, PLACE_KEEP, CONTAINER, defrostClass, all,
} from '../core.js';
import { keepFeedInputs, isOther } from './bottle.js';
import { isOn } from '../features.js';
import { defineOptions, opt } from '../opts.js';
import { coloActive, coloInStock, coloStockHtml, cml, contName, fridgeHours } from './colostrum.js';

// "Warn before expiry" off: bags close to their use-by date look like the others. Expired bags always show red.
export const milkFlag = p => { const f = L.milkFlag(p); return f === 'soon' && opt('milkstock', 'warn') === 'off' ? 'ok' : f; };

function milkRow(p, attrs, on, extra = '') {
  const f = milkFlag(p), dc = defrostClass(p);
  return `<button class="milkrow ${on ? 'on' : ''} ${f} ${dc}" ${attrs}>
    <span class="code">${esc(p.code)}</span>
    <span class="mid"><b>${p.left === p.ml ? vol(p.left) : `${volNum(p.left)} of ${vol(p.ml)}`}</b> · ${PLACE[p.place]}${p.hot && p.place === 'room' ? ' 🌡️' : ''}${p.container ? ` · ${CONTAINER[p.container]}` : ''}
      <small>${dc === 'defrosting' ? `<b class="ready-in">ready in ${dur(L.readyAt(p) - Date.now())}</b> · ` : ''}pumped ${shortDate(p.pumpedAt)}, ${clock(p.pumpedAt)} · ${f === 'expired' ? '<b>Expired · check before using</b>' : untilText(L.milkExpiry(p))}</small></span>${extra}</button>`;
}
// "Use now" on a bag that is still defrosting: asks first, then marks it ready.
export function askUseNow(id) {
  const p = S.milk.find(x => x.id === id);
  if (!p) return;
  confirmBox(`Use ${p.code} before the ${L.MILK_RULES.defrostHours} h defrost is over?`, 'Use', () => {
    const at = Date.now();
    S.milk = S.milk.map(x => (x.id === id ? { ...x, readyAt: at, usedEarly: true } : x));
    db.saveMilk(id, { readyAt: at, usedEarly: true });
    if (S.sheet?.kind === 'milk') { S.sheet.draft = { ...S.sheet.draft, readyAt: at, usedEarly: true }; }
    if (S.sheet) { if (S.sheet.kind === 'feed') keepFeedInputs(); drawSheet(); }
    render();
    toast(`${p.code} ready to use`, []);
  });
}

// Two tabs at the top when Colostrum is on (or colostrum is still in stock): 🍯 Colostrum | 🍼 Milk.
// It opens on Colostrum while colostrum is being collected, on Milk after.
function renderStock(app) {
  const tabs = isOn('colostrum') || coloInStock().length > 0;
  const tab = !tabs ? 'milk' : S.stockTab || (coloActive() ? 'colostrum' : 'milk');
  const tabBar = tabs ? `<div class="stock-tabs" role="tablist"><button class="${tab === 'colostrum' ? 'on' : ''}" data-stocktab="colostrum" role="tab">🍯 Colostrum</button><button class="${tab === 'milk' ? 'on' : ''}" data-stocktab="milk" role="tab">🍼 Milk</button></div>` : '';
  if (tab === 'colostrum') {
    const cs = coloInStock();
    app.innerHTML = `<div class="screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Milk stock</h1>
      <div class="sub">${cml(cs.reduce((a, p) => a + p.left, 0))} colostrum in ${cs.length} container${cs.length === 1 ? '' : 's'}</div></div></div>
    ${tabBar}${coloStockHtml()}</div>`;
    return;
  }
  const milk = S.milk.filter(p => !p.colostrum);
  const stock = L.stockList(milk), st = L.stockTotals(milk);
  const room = stock.filter(p => p.place === 'room'), fridge = stock.filter(p => L.inFridge(p) && p.place !== 'room'), frozen = stock.filter(p => !L.inFridge(p));
  const section = (name, list, empty) => `<div class="day">${PLACE_EMOJI[{ 'Room temp': 'room', Fridge: 'fridge', Freezer: 'freezer' }[name]]} ${name} · ${vol(list.reduce((a, p) => a + p.left, 0))}</div>
    ${list.length ? list.map(p => milkRow(p, `data-milk="${p.id}"`, false, `${S.milkPending.has(p.id) ? '<span class="waiting-mark" title="Not synced yet">🔄</span>' : ''}<span class="chev">›</span>`)).join('') : `<div class="empty" style="padding:12px">${empty}</div>`}`;
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Milk stock</h1>
      <div class="sub">${vol(st.fridge + st.freezer)} in ${stock.length} bag${stock.length === 1 ? '' : 's'}${st.expired ? ` · <span class="flag bad">${st.expired} expired</span>` : ''}${st.soon && opt('milkstock', 'warn') !== 'off' ? ` · <span class="flag soon">${st.soon} use soon</span>` : ''}</div></div></div>
    ${tabBar}${stashLine(st)}
    ${room.length ? section('Room temp', room, '') : ''}
    ${section('Fridge', fridge, 'Nothing in the fridge.')}
    ${section('Freezer', frozen, 'Nothing in the freezer.')}
    <p class="fine" style="margin-top:18px">Oldest first. Room temperature: ${L.MILK_RULES.roomHours} hours from pumping (${L.MILK_RULES.hotHours} hour if the bag is ticked 🌡️ hot room or outside). Fridge: ${L.MILK_RULES.fridgeDays} days from pumping, also after moving from room to fridge. Freezer: ${L.MILK_RULES.freezerMonths} months. Defrosted: ${L.MILK_RULES.thawedHours} hours from fully thawed, and it can't go back in the freezer. Expired bags turn red: check before using; the app never picks them for you.</p>
  </div>`;
}
// The bag card: code, place, pumped, side and container, expiry, milk left, note, Defrost, Discard / Save.
function milkBody() {
  const sh = S.sheet, p = sh.draft, f = milkFlag(p), dc = defrostClass(p);
  if (p.colostrum) return coloBody(sh, p, f);
  const defrostLine = p.place === 'thawed'
    ? `<p class="mk-line defrost-state ${dc}">${dc === 'defrosting'
        ? `⏳ Defrosting since ${clock(p.thawedAt)} · ready in <b>${dur(L.readyAt(p) - Date.now())}</b>`
        : `✅ Ready to use${p.usedEarly ? ' (used before the 12 h)' : ''} · defrosted ${shortDate(p.thawedAt)}, ${clock(p.thawedAt)}`}</p>` : '';
  const note = sh.showNote
    ? `<label class="field"><span>Note (optional)</span><textarea id="mk-note">${esc(sh.note)}</textarea></label>`
    : `<button class="notebtn" data-act="mknote">+ Add a note</button>`;
  return `<div class="sheet-title"><h2 class="code-title">${esc(p.code)}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <p class="mk-line mk-place"><span class="emoji">${PLACE_EMOJI[p.place]}</span> <b>${PLACE[p.place]}</b> <span class="muted">(${PLACE_KEEP[p.place]})</span></p>
    <p class="mk-line mk-pumped">🫙 Pumped ${shortDate(p.pumpedAt)}, ${clock(p.pumpedAt)}</p>
    <p class="mk-line mk-side">🤱 ${side(p.side)} breast${p.container ? ` · ${CONTAINER[p.container]}` : ''}</p>
    ${defrostLine}
    ${p.place === 'room' ? `<label class="check hotroom"><input type="checkbox" data-hot="${p.id}" ${p.hot ? 'checked' : ''}><span>🌡️ Hot room or outside (over 25 °C)<small>Keeps ${L.MILK_RULES.hotHours} hour instead of ${L.MILK_RULES.roomHours}</small></span></label>` : ''}
    <div class="expiry ${f}"><span>${f === 'expired' ? 'Expired:' : 'Use by:'}</span><b>${longDate(L.milkExpiry(p))}</b></div>
    ${f === 'expired' ? `<p class="exp-warn">⚠️ Expired · check before using. You can still pick it for a bottle.</p>` : ''}
    <label class="field"><span>Milk left (${volUnit()}, of ${volNum(p.ml)})</span><input type="number" inputmode="decimal" step="any" id="mk-left" value="${sh.leftVal ?? volNum(p.left)}"></label>
    ${note}
    ${p.place === 'freezer' ? '<button class="btn wide defrost-btn" data-act="defrost">💧 Defrost · move to fridge</button>' : ''}
    ${p.place === 'room' ? `<button class="btn wide defrost-btn" data-tofridge="${p.id}">❄️ Move to fridge · keeps ${L.MILK_RULES.fridgeDays} days from pumping</button>` : ''}
    ${dc === 'defrosting' ? `<button class="btn wide defrost-btn" data-usenow="${p.id}">Use now</button>` : ''}
    <div class="btn-row"><button class="btn danger" data-act="discard">${S.sheet.confirmDiscard ? 'Tap again to discard' : 'Discard'}</button>
      <button class="btn primary" data-act="savemilk">Save</button></div>
    <button class="dellink mk-delete ${S.sheet.confirmDelete ? 'sure' : ''}" data-act="delmilk">${S.sheet.confirmDelete ? 'Tap again to delete this bag for good' : 'Delete · logged by mistake'}</button>
    <p class="fine center mk-why">Discard = the milk was thrown away (it stays in the history). Delete = this bag was never real.</p>`;
}
// A colostrum container: same card, one decimal, "first drop", its fridge time, and Move to freezer.
function coloBody(sh, p, f) {
  const keep = { room: `use within ${L.MILK_RULES.roomHours} hours`, fridge: `use within ${p.fridgeHours || fridgeHours()} h of the first drop`,
    freezer: `use within ${L.MILK_RULES.freezerMonths} months`, thawed: `use within ${L.MILK_RULES.thawedHours} h` }[p.place];
  const note = sh.showNote
    ? `<label class="field"><span>Note (optional)</span><textarea id="mk-note">${esc(sh.note)}</textarea></label>`
    : `<button class="notebtn" data-act="mknote">+ Add a note</button>`;
  return `<div class="sheet-title"><h2 class="code-title">${esc(p.code)}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <p class="mk-line mk-place"><span class="emoji">${PLACE_EMOJI[p.place]}</span> <b>${PLACE[p.place]}</b> <span class="muted">(${keep})</span></p>
    <p class="mk-line mk-pumped">🍯 Colostrum · first drop ${shortDate(p.pumpedAt)}, ${clock(p.pumpedAt)}</p>
    <p class="mk-line mk-side">🤱 ${side(p.side)} · ${esc(contName(p))}</p>
    ${p.place === 'thawed' ? `<p class="mk-line defrost-state defrosted">✅ Defrosted ${shortDate(p.thawedAt)}, ${clock(p.thawedAt)} · ready to give</p>` : ''}
    ${p.place === 'room' ? `<label class="check hotroom"><input type="checkbox" data-hot="${p.id}" ${p.hot ? 'checked' : ''}><span>🌡️ Hot room or outside (over 25 °C)<small>Keeps ${L.MILK_RULES.hotHours} hour instead of ${L.MILK_RULES.roomHours}</small></span></label>` : ''}
    <div class="expiry ${f}"><span>${f === 'expired' ? 'Expired:' : 'Use by:'}</span><b>${longDate(L.milkExpiry(p))}</b></div>
    ${f === 'expired' ? '<p class="exp-warn">⚠️ Expired · check before using. You can still pick it in the Feed card.</p>' : ''}
    <label class="field"><span>Colostrum left (ml, of ${L.r1(p.ml)})</span><input type="number" inputmode="decimal" step="0.1" id="mk-left" value="${sh.leftVal ?? L.r1(p.left)}"></label>
    ${note}
    ${p.place === 'fridge' || p.place === 'room' ? `<button class="btn wide defrost-btn" data-tofreezer="${p.id}">🧊 Move to freezer · keeps ${L.MILK_RULES.freezerMonths} months</button>` : ''}
    ${p.place === 'room' ? `<button class="btn wide defrost-btn" data-tofridge="${p.id}">❄️ Move to fridge · ${p.fridgeHours || fridgeHours()} h from the first drop</button>` : ''}
    ${p.place === 'freezer' ? '<button class="btn wide defrost-btn" data-act="defrost">💧 Defrost · ready at once</button>' : ''}
    <div class="btn-row"><button class="btn danger" data-act="discard">${sh.confirmDiscard ? 'Tap again to discard' : 'Discard'}</button>
      <button class="btn primary" data-act="savemilk">Save</button></div>
    <button class="dellink mk-delete ${sh.confirmDelete ? 'sure' : ''}" data-act="delmilk">${sh.confirmDelete ? 'Tap again to delete this container for good' : 'Delete · logged by mistake'}</button>
    <p class="fine center mk-why">Discard = it was thrown away (it stays in the history). Delete = this container was never real.</p>`;
}
function saveMilkEdit() {
  const p = S.sheet.draft, fields = {};
  // Typed in this phone's units; an untouched box keeps the ml exactly. Colostrum: ml with one decimal.
  const box = $('#mk-left').value, left = p.colostrum ? (box === String(L.r1(p.left)) ? p.left : L.r1(Math.max(0, parseFloat(box.replace(',', '.')) || 0)))
    : box === String(volNum(p.left)) ? p.left : Math.max(0, volIn(box) || 0);
  if (left !== p.left) fields.left = left;
  const note = ($('#mk-note')?.value ?? p.note ?? '').trim(); if (note !== (p.note || '')) fields.note = note;
  if (Object.keys(fields).length) db.saveMilk(p.id, fields);
  closeSheet();
  if (Object.keys(fields).length) toast(left === 0 ? `${p.code} used up` : 'Saved', []);
}
function defrostMilk() {
  const p = S.sheet.draft, now = Date.now();
  db.saveMilk(p.id, { place: 'thawed', thawedAt: now, readyAt: null, usedEarly: false });
  closeSheet();
  if (p.colostrum) return toast(`${p.code} defrosted · use within ${L.MILK_RULES.thawedHours} h`, [{ label: 'Undo', fn: () => db.saveMilk(p.id, { place: 'freezer', thawedAt: null }) }]);
  toast(`${p.code} defrosting · ready in ${L.MILK_RULES.defrostHours} h, use within ${L.MILK_RULES.thawedHours} h`, [{ label: 'Undo', fn: () => db.saveMilk(p.id, { place: 'freezer', thawedAt: null }) }]);
}
// Delete: the bag never existed (logged twice by mistake). It leaves the stock and the history, with Undo.
function deleteMilk() {
  const p = S.sheet.draft;
  db.saveMilk(p.id, { deleted: true });
  closeSheet();
  toast(`${p.code} deleted`, [{ label: 'Undo', fn: () => db.saveMilk(p.id, { deleted: false }) }]);
}
function discardMilk() {
  const p = S.sheet.draft;
  db.saveMilk(p.id, { discarded: true, discardedAt: Date.now() });
  closeSheet();
  toast(`${p.code} discarded`, [{ label: 'Undo', fn: () => db.saveMilk(p.id, { discarded: false, discardedAt: null }) }]);
}

// ---------- Settings ----------
// Average breast milk drunk from bottles a day, over the last 7 full days (0 = no bottles yet).
export function dailyBottleMl(list = L.visible(all()), now = Date.now()) {
  const from = L.startOfDay(now) - 7 * L.DAY, to = L.startOfDay(now);
  const ml = list.filter(e => e.type === 'bottle' && e.start >= from && e.start < to && !isOther(e)).reduce((a, e) => a + (e.ml || 0), 0);
  return ml / 7;
}
// Stash goal (Extra, off): "2.1 of 3 days' worth" from what's in the fridge and freezer and the bottles of the last 7 days.
function stashLine(st) {
  if (!opt('milkstock', 'stash')) return '';
  const per = dailyBottleMl(), goal = +opt('milkstock', 'stashDays') || 3;
  if (!per) return `<p class="fine stash">🎯 Stash goal: ${goal} days' worth. It shows once bottles of breast milk are logged.</p>`;
  const days = Math.round((st.fridge + st.freezer) / per * 10) / 10;
  return `<p class="stash ${days >= goal ? 'ok' : ''}">🎯 <b>${days} of ${goal} days' worth</b> <span class="m">· about ${vol(per)} a day</span></p>`;
}
// The daily check card on Today (this phone): what's in stock, with expired or use-soon bags flagged. Only shows with bags.
function stockCard() {
  if (opt('milkstock', 'card') === false) return '';
  const milk = S.milk.filter(p => !p.colostrum), st = L.stockTotals(milk), n = L.stockList(milk).length;
  if (!n) return '';
  const soon = opt('milkstock', 'warn') !== 'off' && st.soon;
  const sub = st.expired ? `<b class="flag bad">${st.expired} expired</b>` : soon ? `<b class="flag soon">${st.soon} use soon</b>` : `${n} bag${n === 1 ? '' : 's'}`;
  return { order: 27, html: `<button class="dc milkcard" data-nav="stock"><span class="dc-e">🥛</span><span class="dc-t">Milk stock</span>
    <span class="dc-s">${vol(st.fridge + st.freezer + st.room)} · ${sub}</span></button>` };
}
// Usual bag size: "+ Add bag" on the Pump card fills the bag before up to this size and puts the rest in the new one.
export const bagSize = () => +opt('milkstock', 'bag') || 90;

const options = defineOptions('milkstock', [
  { id: 'card', part: 'show', kind: 'tick', label: 'Daily check card on Today', def: true, note: 'Only when there are bags' },
  { id: 'bag', part: 'rule', kind: 'chips', label: 'Usual bag size', def: '90', choices: () => [60, 90, 120].map(n => [String(n), vol(n)]),
    note: '+ Add bag on the Pump card splits the milk into bags this size' },
  { id: 'warn', part: 'rule', kind: 'chips', label: 'Warn before expiry', def: 'on', choices: [['on', 'On'], ['off', 'Off']] },
  { id: 'safe', part: 'rule', kind: 'note', label: 'Expired bags always show red (safety).' },
  { id: 'stash', part: 'extra', kind: 'switch', label: 'Stash goal', def: false, note: '"2.1 of 3 days\' worth", from the bottles of the last 7 days' },
  { id: 'stashDays', part: 'extra', kind: 'chips', sub: true, when: () => !!opt('milkstock', 'stash'), label: 'Goal', def: '3',
    choices: [['1', '1 day'], ['3', '3 days'], ['5', '5 days'], ['7', '7 days']] },
]);

export default {
  id: 'milkstock', options, card: stockCard, name: 'Milk stock', emoji: '🥛', group: 'Tools', defaultOn: true,
  about: 'The milk bank: bags in the fridge and freezer, use-by dates, defrosting.',
  views: { stock: renderStock },
  sheets: { milk: { body: () => milkBody() } },
  actions: {
    defrost: () => defrostMilk(),
    mknote: () => { S.sheet.leftVal = $('#mk-left')?.value; S.sheet.showNote = true; drawSheet(); $('#mk-note')?.focus(); },
    discard: () => {
      if (!S.sheet.confirmDiscard) {
        if (S.sheet.kind === 'milk') { S.sheet.leftVal = $('#mk-left')?.value; S.sheet.note = $('#mk-note')?.value ?? S.sheet.note; }
        S.sheet.confirmDiscard = true; return drawSheet();
      }
      discardMilk();
    },
    savemilk: () => saveMilkEdit(),
    delmilk: () => {
      if (!S.sheet.confirmDelete) { S.sheet.leftVal = $('#mk-left')?.value; S.sheet.note = $('#mk-note')?.value ?? S.sheet.note; S.sheet.confirmDelete = true; return drawSheet(); }
      deleteMilk();
    },
  },
  // The "Hot room or outside" tick on a room-temperature bag: 1 hour instead of 4, saved right away.
  change(ev) {
    const id = ev.target.dataset?.hot; if (!id || S.sheet?.kind !== 'milk') return false;
    S.sheet.leftVal = $('#mk-left')?.value; S.sheet.draft = { ...S.sheet.draft, hot: ev.target.checked };
    db.saveMilk(id, { hot: ev.target.checked }); drawSheet(); return true;
  },
  tap(ds) {
    if (ds.usenow) { askUseNow(ds.usenow); return true; }
    if (ds.stocktab) { S.stockTab = ds.stocktab; render(); return true; }
    // Colostrum: fridge or room → freezer (6 months from the first drop).
    if (ds.tofreezer && S.sheet?.kind === 'milk') {
      const p = S.sheet.draft; db.saveMilk(p.id, { place: 'freezer', hot: false }); closeSheet();
      toast(`${p.code} moved to the freezer`, [{ label: 'Undo', fn: () => db.saveMilk(p.id, { place: p.place, hot: !!p.hot }) }]);
      return true;
    }
    // Room → fridge keeps counting from pumping (4 days), so only the place changes.
    if (ds.tofridge && S.sheet?.kind === 'milk') {
      const p = S.sheet.draft; db.saveMilk(p.id, { place: 'fridge', hot: false }); closeSheet();
      toast(`${p.code} moved to the fridge · use by ${shortDate(L.milkExpiry({ ...p, place: 'fridge' }))}`, [{ label: 'Undo', fn: () => db.saveMilk(p.id, { place: 'room', hot: !!p.hot }) }]);
      return true;
    }
    if (ds.milk) { const p = S.milk.find(x => x.id === ds.milk); if (p) openSheet('milk', { id: p.id, draft: { ...p }, confirmDiscard: false, showNote: !!p.note, note: p.note || '' }); return true; }
    return false;
  },
};
