// App-styled date and time pickers. Replaces the phone's own pickers (grey and blue dial) on every
// <input type="date|time|datetime-local"> in the app, without changing the inputs themselves: a tap on
// one opens this card instead, and "Done" writes the value back and fires input + change as before.
//
// Time: quick chips (Now, 5/15/30 min ago, 1 h ago) and wheels (hour, minute, and AM/PM on a 12 hour clock).
// The highlight band stays still in the middle; the numbers scroll under it and loop (after 12 comes 1, after 59
// comes 00). Whatever stops in the band is the value. 12 or 24 hour comes from Settings → General (h24).
// Date: day chips (Today, Yesterday) and a month calendar that always has 6 rows (days of the months before and
// after in grey), so the card never changes height. datetime-local shows both, with the calendar folded behind
// "Other day…" (most records are today or yesterday).

import { pad, hm, h24 } from './core.js';

const TYPES = ['date', 'time', 'datetime-local'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const ROW = 40; // one wheel row in px (matches .pk-cell height in styles.css)
let P = null; // { input, type, d: Date, month: Date, el }

const parse = (type, v) => {
  if (!v) return new Date();
  if (type === 'time') { const d = new Date(); const [h, m] = v.split(':'); d.setHours(+h, +m, 0, 0); return d; }
  return new Date(type === 'date' ? `${v}T12:00` : v);
};
const out = (type, d) => {
  const day = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, t = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return type === 'date' ? day : type === 'time' ? t : `${day}T${t}`;
};
const sameDay = (a, b) => a.toDateString() === b.toDateString();
const head = () => {
  const { type, d } = P, hasT = type !== 'date', hasD = type !== 'time';
  return `${hasD ? d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) : ''}${hasD && hasT ? ' · ' : ''}${hasT ? hm(d) : ''}`;
};

// The wheels' items and which one is picked now. A looping wheel repeats its items many times and starts in the
// middle copy, so it can be scrolled a long way either way; when it stops, it jumps back to the middle copy
// (same number, same place, so nothing moves on screen).
function wheels() {
  const h = P.d.getHours(), m = P.d.getMinutes(), w24 = h24();
  const list = [
    { kind: 'h', loop: true, items: w24 ? Array.from({ length: 24 }, (_, i) => [i, pad(i)]) : Array.from({ length: 12 }, (_, i) => [i + 1, String(i + 1)]), sel: w24 ? h : (h % 12 || 12) },
    { kind: 'm', loop: true, items: Array.from({ length: 60 }, (_, i) => [i, pad(i)]), sel: m },
  ];
  if (!w24) list.push({ kind: 'ap', loop: false, items: [[1, 'AM'], [0, 'PM']], sel: h < 12 ? 1 : 0 });
  return list.map(w => ({ ...w, reps: w.loop ? Math.max(9, 2 * Math.ceil(150 / w.items.length) + 1) : 1 }));
}
const midIndex = (w, i) => (w.loop ? Math.floor(w.reps / 2) * w.items.length : 0) + i;

function wheel(w) {
  const cells = [];
  for (let r = 0; r < w.reps; r++) w.items.forEach(([v, l]) => cells.push(`<button class="pk-cell" data-pkv="${v}" tabindex="-1">${l}</button>`));
  return `<div class="pk-wheel"><span class="pk-band"></span><div class="pk-col" data-pkcol="${w.kind}"><span class="pk-pad"></span>${cells.join('')}<span class="pk-pad"></span></div></div>`;
}

function draw() {
  const { type, d, month } = P, hasT = type !== 'date', hasD = type !== 'time', now = new Date();
  let html = `<div class="pk-card"><div class="pk-head"><b>${head()}</b></div>`;
  if (hasD) {
    const y = new Date(now); y.setDate(y.getDate() - 1);
    const lead = (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7;
    html += `<div class="pk-chips"><button class="chip ${sameDay(d, now) ? 'on' : ''}" data-pkday="0">Today</button><button class="chip ${sameDay(d, y) ? 'on' : ''}" data-pkday="-1">Yesterday</button>${type === 'datetime-local' && !P.cal ? `<button class="chip ${!sameDay(d, now) && !sameDay(d, y) ? 'on' : ''}" data-pkcal="1">${!sameDay(d, now) && !sameDay(d, y) ? d.toLocaleDateString([], { day: 'numeric', month: 'short' }) : 'Other day…'}</button>` : ''}</div>
      ${type === 'datetime-local' && !P.cal ? '' : `<div class="pk-month"><button class="pk-nav" data-pkmon="-1" aria-label="Previous month">‹</button><b>${MONTHS[month.getMonth()]} ${month.getFullYear()}</b><button class="pk-nav" data-pkmon="1" aria-label="Next month">›</button></div>
      <div class="pk-cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<span class="pk-dow">${x}</span>`).join('')}${Array.from({ length: 42 }, (_, i) => {
        const c = new Date(month.getFullYear(), month.getMonth(), 1 - lead + i);
        return `<button class="pk-day ${c.getMonth() !== month.getMonth() ? 'out' : ''} ${sameDay(c, d) ? 'on' : ''} ${sameDay(c, now) ? 'today' : ''}" data-pkdate="${c.getFullYear()}-${c.getMonth()}-${c.getDate()}">${c.getDate()}</button>`;
      }).join('')}</div>`}`;
  }
  const ws = hasT ? wheels() : [];
  if (hasT) {
    html += `${type === 'datetime-local' ? '<div class="pk-chips">' + [['now', 'Now'], ['5', '5 min ago'], ['15', '15 min ago'], ['30', '30 min ago'], ['60', '1 h ago']].map(([k, l]) => `<button class="chip" data-pkago="${k}">${l}</button>`).join('') + '</div>' : ''}
      <div class="pk-time ${h24() ? 'h24' : ''}">${wheel(ws[0])}<span class="pk-colon">:</span>${ws.slice(1).map(wheel).join('')}</div>`;
  }
  html += `<div class="pk-btns"><button class="btn" data-pk="cancel">Cancel</button><button class="btn primary" data-pk="done">Done</button></div></div>`;
  P.el.innerHTML = html;
  P.el.querySelectorAll('.pk-col').forEach((c, i) => {
    const w = ws[i];
    c._w = w;
    c.scrollTop = midIndex(w, w.items.findIndex(([v]) => v === w.sel)) * ROW;
    mark(c);
    let t;
    c.addEventListener('scroll', () => { mark(c); clearTimeout(t); t = setTimeout(() => settle(c), 140); }, { passive: true });
    c.addEventListener('scrollend', () => { clearTimeout(t); settle(c); });
  });
}

const centre = c => Math.max(0, Math.min(c.querySelectorAll('.pk-cell').length - 1, Math.round(c.scrollTop / ROW)));
// Bold the number in the band while it scrolls, and keep the header in step.
function mark(c) {
  const i = centre(c), cells = c.querySelectorAll('.pk-cell');
  c.querySelector('.pk-cell.on')?.classList.remove('on');
  cells[i]?.classList.add('on');
  apply(c._w.kind, +cells[i].dataset.pkv);
  P.el.querySelector('.pk-head b').textContent = head();
}
// Scrolling stopped: jump back to the middle copy of a looping wheel (same number, same spot).
function settle(c) {
  if (!P || !c.isConnected) return;
  const w = c._w, i = centre(c), n = w.items.length;
  if (w.loop && Math.abs(i - midIndex(w, i % n)) >= n) { c.scrollTop = midIndex(w, i % n) * ROW; }
  mark(c);
}
function apply(kind, v) {
  const d = P.d;
  if (kind === 'h') d.setHours(h24() ? v : (v % 12) + (d.getHours() >= 12 ? 12 : 0));
  if (kind === 'm') d.setMinutes(v);
  if (kind === 'ap') { const h = d.getHours() % 12; d.setHours(v ? h : h + 12); }
}

export function openPicker(input) {
  const type = input.type;
  const d = parse(type, input.value);
  const el = document.createElement('div'); el.className = 'pk'; document.body.append(el);
  P = { input, type, d, month: new Date(d.getFullYear(), d.getMonth(), 1), el };
  draw();
}
function close() { P?.el.remove(); P = null; }
// For Android back (nav.js): is the picker open, and close it without changing the value.
export const pickerOpen = () => !!P;
export const closePicker = () => close();

function onTap(ev) {
  const b = ev.target.closest('button'); if (!P) return;
  if (ev.target === P.el) return close();
  if (!b) return;
  const ds = b.dataset, d = P.d;
  if (ds.pk === 'cancel') return close();
  if (ds.pk === 'done') { const i = P.input; i.value = out(P.type, d); if (i.max && i.value > i.max) i.value = i.max; close(); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return; }
  // A number above or below the band rolls into it.
  if (ds.pkv != null) { const c = b.closest('.pk-col'); c.scrollTo({ top: [...c.querySelectorAll('.pk-cell')].indexOf(b) * ROW, behavior: 'smooth' }); return; }
  if (ds.pkday) { const n = new Date(); n.setDate(n.getDate() + +ds.pkday); d.setFullYear(n.getFullYear(), n.getMonth(), n.getDate()); P.month = new Date(d.getFullYear(), d.getMonth(), 1); }
  if (ds.pkcal) P.cal = true;
  if (ds.pkmon) P.month = new Date(P.month.getFullYear(), P.month.getMonth() + +ds.pkmon, 1);
  if (ds.pkdate) { const [yy, mm, dd] = ds.pkdate.split('-').map(Number); d.setFullYear(yy, mm, dd); P.month = new Date(yy, mm, 1); }
  if (ds.pkago) { const t = Date.now() - (ds.pkago === 'now' ? 0 : +ds.pkago * 60e3); P.d = new Date(t); P.d.setSeconds(0, 0); P.month = new Date(P.d.getFullYear(), P.d.getMonth(), 1); }
  draw();
}
// Every date/time input in the app opens this card instead of the phone's picker.
// What the date and time boxes show. The phone draws them in its language's order, so an English phone in Dubai
// showed "12/27/2026" (persona round 3). Sergio (Dec 27): follow the region, dd/mm/yyyy by default. Month first only
// for a US phone that is also on an American time zone. The box keeps its real value; only the text on it changes
// (data-shown, drawn by styles.css over the phone's own text).
const monthFirst = () => {
  try { const loc = new Intl.Locale(navigator.language || 'en'), tz = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    return ['US', 'PH', 'FM', 'MH', 'PW'].includes(loc.maximize().region) && /^(America|Pacific|US)\//.test(tz); } catch { return false; }
};
export const dayNum = d => (monthFirst() ? `${pad(d.getMonth() + 1)}/${pad(d.getDate())}/${d.getFullYear()}` : `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`);
export function shownText(type, v) {
  if (!v) return '';
  const d = parse(type, v); if (isNaN(d)) return '';
  return type === 'date' ? dayNum(d) : type === 'time' ? hm(d) : `${dayNum(d)}, ${hm(d)}`;
}
const label = i => { if (i?.tagName === 'INPUT' && TYPES.includes(i.type)) { const t = shownText(i.type, i.value); i.classList.toggle('pk-l', !!t); if (t) i.dataset.shown = t; } };
function labelAll(root = document) { (root.querySelectorAll ? root.querySelectorAll('input') : []).forEach(label); }

export function installPickers() {
  labelAll();
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { label(n); labelAll(n); } })
    .observe(document.body, { childList: true, subtree: true });
  for (const ev of ['input', 'change']) document.addEventListener(ev, e => label(e.target), true);
  const grab = ev => {
    const i = ev.target.closest?.('input'); if (!i || !TYPES.includes(i.type) || i.disabled) return;
    ev.preventDefault(); if (ev.type === 'click' && !P) { i.blur(); openPicker(i); }
  };
  document.addEventListener('mousedown', grab, true);
  document.addEventListener('click', grab, true);
  document.addEventListener('click', ev => { if (P && P.el.contains(ev.target)) onTap(ev); });
  document.addEventListener('keydown', ev => { const i = ev.target; if (i?.tagName === 'INPUT' && TYPES.includes(i.type) && ev.key === 'Enter') { ev.preventDefault(); openPicker(i); } });
}
