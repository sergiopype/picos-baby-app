// Milk stock rows and bands, shared by the Milk tab (milk-stock.js) and the Colostrum tab (colostrum.js),
// so both look the same (Sergio, Dec 17: option 1 "Amount first").
//
//   Band   Fridge (grey, like the Colostrum button) · Freezer (very light icy blue) · Room temp
//          icon, name, "6 bags · 2 use soon", the total, ▴/▾. Tap to fold or open (Fridge and Freezer).
//   Row    the amount big on the left, then
//            line 1  use-by in its colour (amber soon, red expired, blue defrosted) · code at the top right
//            line 2  Bag or Bottle · time of day (coloured word) · who pumped
//            line 3  "Pumped Mon 14 Dec, 7:51 AM" (12 or 24 h, as Settings → Clock)
//          Compact (Row size): one line, code · amount · "12 h left".
// What each row shows is Milk stock settings → Show on each bag (this phone). Amber and red borders always show (safety).
import * as L from './logic.js';
import { opt } from './opts.js';
import { S, esc, dur, hm, shortDate, untilText, initials, CONTAINER, defrostClass, store } from './core.js';
import { vol, volNum, volUnit } from './units.js';

const show = id => opt('milkstock', id) !== false;
export const compact = () => opt('milkstock', 'rowSize') === 'compact';

// "Warn before expiry" off: bags close to their use-by date look like the others. Expired bags always show red.
export const milkFlag = p => { const f = L.milkFlag(p); return f === 'soon' && opt('milkstock', 'warn') === 'off' ? 'ok' : f; };

// Bag codes (both phones): own start (letters and numbers only, up to 4), side on or off, place letter on or off.
export function codeFormat() {
  const prefix = String(opt('milkstock', 'prefix') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  return { prefix, side: opt('milkstock', 'cside') !== false, place: opt('milkstock', 'cplace') !== false };
}
// The preview on the settings page: a new left bag in the fridge.
export const codePreview = () => { const f = codeFormat(); return L.bagCodes(L.pumpCode('left', 59, f), [{ place: 'fridge' }], f.place)[0]; };

// Time of day as a coloured word: Morning (golden yellow), Afternoon (soft orange), Night (blue).
export const todWord = t => { const w = L.timeWindow(t); return `<span class="tod tod-${w}">${L.WINDOWS[w]}</span>`; };

const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
const shortDay = t => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short' });

// Line 1: how long the bag keeps. { text, cls } — cls: soon | expired | defrost | ''.
function useLine(p, f, dc, colo) {
  if (f === 'expired') return { text: 'Expired · check first', cls: 'expired' };
  if (dc === 'defrosting') return { text: `Defrosting · ready in ${dur(L.readyAt(p) - Date.now())}`, cls: 'defrost' };
  const left = L.milkExpiry(p) - Date.now();
  let text = left > 60 * L.DAY ? `Use by ${shortDay(L.milkExpiry(p))}` : cap(untilText(L.milkExpiry(p)));
  if (colo && p.place === 'fridge' && Date.now() - p.pumpedAt < L.COLO_RULES.topUpHours * L.HOUR) text = `Filling today · ${text.toLowerCase()}`;
  if (dc === 'defrosted') return { text: `Defrosted · ${text.toLowerCase()}`, cls: 'defrost' };
  if (p.hot && p.place === 'room') text += ' 🌡️';
  return { text, cls: f === 'soon' ? 'soon' : '' };
}
// Compact: the short version ("12 h left", "Expired", "Defrosted · 20 h").
function shortUse(p, f, dc) {
  if (f === 'expired') return { text: 'Expired', cls: 'expired' };
  if (dc === 'defrosting') return { text: `Ready in ${dur(L.readyAt(p) - Date.now())}`, cls: 'defrost' };
  const left = L.milkExpiry(p) - Date.now();
  const s = left > 60 * L.DAY ? `${Math.round(left / (30.44 * L.DAY))} months` : untilText(L.milkExpiry(p)).replace('use within ', '');
  return dc === 'defrosted' ? { text: `Defrosted · ${s}`, cls: 'defrost' } : { text: `${s} left`, cls: f === 'soon' ? 'soon' : '' };
}

// One bag (or colostrum container). extra = what goes at the right (🔄, ›).
export function stockRow(p, extra = '') {
  const colo = !!p.colostrum, f = milkFlag(p), dc = colo ? (p.place === 'thawed' ? 'defrosted' : '') : defrostClass(p);
  const where = dc ? 'df' : p.place === 'freezer' ? 'fz' : p.place === 'room' ? 'rm' : 'fr';
  const code = show('code') ? `<span class="code">${esc(p.code)}</span>` : '';
  const partly = p.left !== p.ml && show('amount');
  const n = colo ? L.r1(p.left) : volNum(p.left), unit = colo ? 'ml' : volUnit();
  const ofTxt = partly ? `of ${colo ? `${L.r1(p.ml)} ml` : vol(p.ml)}` : unit;
  const cls = `milkrow srow ${where} ${f} ${dc} ${colo ? 'colorow' : ''}`;
  if (compact()) {
    const u = shortUse(p, f, dc);
    return `<button class="${cls} compact" data-milk="${p.id}">${code}<span class="amt1">${n} <small>${ofTxt}</small></span>
      <span class="ut ${u.cls}">${u.text}</span>${extra}</button>`;
  }
  const u = useLine(p, f, dc, colo);
  const top = show('use') || u.cls === 'soon' || u.cls === 'expired' || dc ? u : { text: '', cls: '' }; // soon, expired and defrost always say so
  const kind = colo ? `${p.container === 'collector' ? '🫙' : p.container === 'other' ? '✏️' : '💉'} ${esc(p.container === 'other' && p.otherName ? p.otherName : p.container === 'collector' ? 'Collector' : p.container === 'other' ? 'Other' : 'Syringe')}`
    : CONTAINER[p.container] || '';
  const l2 = [show('bag') ? kind : '', show('tod') ? todWord(p.pumpedAt) : '', opt('milkstock', 'who') && p.by ? `<span class="by">${initials(p.by)}</span>` : ''].filter(Boolean).join(' · ');
  const l3 = show('pumped') ? `${colo ? 'Collected' : 'Pumped'} ${shortDate(p.pumpedAt)}, ${hm(p.pumpedAt)}` : ''; // "7:51 AM" or "07:51"
  const l4 = opt('milkstock', 'note') && p.note ? `📝 ${esc(p.note)}` : '';
  return `<button class="${cls}" data-milk="${p.id}"><span class="amt">${n}<small>${ofTxt}</small></span>
    <span class="mid">${top.text || code ? `<span class="top1"><span class="ut ${top.cls}">${top.text}</span>${code}</span>` : ''}
      ${l2 ? `<span class="l2">${l2}</span>` : ''}${l3 ? `<span class="l3">${l3}</span>` : ''}${l4 ? `<span class="l3 note">${l4}</span>` : ''}</span>${extra}</button>`;
}

// ---------- Bands and folds ----------
// Fridge and Freezer fold. Freezer starts as Milk stock settings → Freezer list says (Open, Folded or the last one
// used on this phone); the Fridge starts open, or as last used. Tapping a band flips it for as long as the app is open.
export function folded(key) {
  S.stockFold ||= {};
  if (S.stockFold[key] != null) return S.stockFold[key];
  const mode = opt('milkstock', 'fzList') || 'folded';
  if (mode === 'last') return store.get(`stockFold.${key}`) === '1';
  return key === 'freezer' ? mode === 'folded' : false;
}
export function flipFold(key) {
  const now = !folded(key);
  S.stockFold[key] = now;
  store.set(`stockFold.${key}`, now ? '1' : '');
}

const BAND = { room: ['🏠', 'Room temp', 'rm'], fridge: ['❄️', 'Fridge', 'fr'], freezer: ['🧊', 'Freezer', 'fz'] };
// A band and its rows. list = the bags in it; total = '450 ml'; opts: { noun: ['bag', 'bags'], empty, extraLine, row }.
export function stockBand(key, list, total, o) {
  const [icon, name, cls] = BAND[key], canFold = key !== 'room', shut = canFold && folded(key);
  const soon = list.filter(p => milkFlag(p) === 'soon').length, exp = list.filter(p => milkFlag(p) === 'expired').length;
  const count = `${list.length} ${list.length === 1 ? o.noun[0] : o.noun[1]}${soon ? ` · <b class="b-soon">${soon} use soon</b>` : ''}${exp ? ` · <b class="b-bad">${exp} expired</b>` : ''}`;
  const head = `<${canFold ? `button data-sfold="${key}" aria-expanded="${!shut}"` : 'div'} class="sband ${cls}"><span class="ic">${icon}</span>
    <span class="nm"><b>${name}</b><small>${count}</small></span>
    <span class="ml">${total}${o.extraLine ? `<small>${o.extraLine}</small>` : ''}</span>${canFold ? `<span class="fold">${shut ? '▾' : '▴'}</span>` : ''}</${canFold ? 'button' : 'div'}>`;
  if (shut) return head;
  return head + (list.length ? list.map(o.row).join('') : `<div class="empty" style="padding:12px">${o.empty}</div>`);
}
