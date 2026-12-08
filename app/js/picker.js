// App-styled date and time pickers. Replaces the phone's own pickers (grey and blue dial) on every
// <input type="date|time|datetime-local"> in the app, without changing the inputs themselves: a tap on
// one opens this card instead, and "Done" writes the value back and fires input + change as before.
//
// Time: quick chips (Now, 5/15/30 min ago, 1 h ago) and three scroll columns (hour, minute, AM/PM).
// Date: day chips (Today, Yesterday) and a small month calendar. datetime-local shows both, with the
// calendar folded behind "Other day…" (most records are today or yesterday).

import { pad } from './core.js';

const TYPES = ['date', 'time', 'datetime-local'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
let P = null; // { input, type, d: Date, month: Date }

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

function col(kind, items, sel) {
  // Spacers above and below let the first and last values (and AM/PM) sit in the middle row, in line with the others.
  return `<div class="pk-col" data-pkcol="${kind}"><span class="pk-pad"></span>${items.map(([v, l]) => `<button class="pk-cell ${v === sel ? 'on' : ''}" data-pkset="${kind}:${v}">${l}</button>`).join('')}<span class="pk-pad"></span></div>`;
}

function draw() {
  const { type, d, month } = P, hasT = type !== 'date', hasD = type !== 'time', now = new Date();
  let html = `<div class="pk-card"><div class="pk-head"><b>${hasD ? d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) : ''}${hasD && hasT ? ' · ' : ''}${hasT ? d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : ''}</b></div>`;
  if (hasD) {
    const y = new Date(now); y.setDate(y.getDate() - 1);
    const first = new Date(month.getFullYear(), month.getMonth(), 1), lead = (first.getDay() + 6) % 7, days = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
    html += `<div class="pk-chips"><button class="chip ${sameDay(d, now) ? 'on' : ''}" data-pkday="0">Today</button><button class="chip ${sameDay(d, y) ? 'on' : ''}" data-pkday="-1">Yesterday</button>${type === 'datetime-local' && !P.cal ? `<button class="chip ${!sameDay(d, now) && !sameDay(d, y) ? 'on' : ''}" data-pkcal="1">${!sameDay(d, now) && !sameDay(d, y) ? d.toLocaleDateString([], { day: 'numeric', month: 'short' }) : 'Other day…'}</button>` : ''}</div>
      ${type === 'datetime-local' && !P.cal ? '' : `<div class="pk-month"><button class="pk-nav" data-pkmon="-1" aria-label="Previous month">‹</button><b>${MONTHS[month.getMonth()]} ${month.getFullYear()}</b><button class="pk-nav" data-pkmon="1" aria-label="Next month">›</button></div>
      <div class="pk-cal">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(x => `<span class="pk-dow">${x}</span>`).join('')}${'<span></span>'.repeat(lead)}${Array.from({ length: days }, (_, i) => {
        const c = new Date(month.getFullYear(), month.getMonth(), i + 1);
        return `<button class="pk-day ${sameDay(c, d) ? 'on' : ''} ${sameDay(c, now) ? 'today' : ''}" data-pkdate="${i + 1}">${i + 1}</button>`;
      }).join('')}</div>`}`;
  }
  if (hasT) {
    const h12 = d.getHours() % 12 || 12, am = d.getHours() < 12;
    html += `${type === 'datetime-local' ? '<div class="pk-chips">' + [['now', 'Now'], ['5', '5 min ago'], ['15', '15 min ago'], ['30', '30 min ago'], ['60', '1 h ago']].map(([k, l]) => `<button class="chip" data-pkago="${k}">${l}</button>`).join('') + '</div>' : ''}
      <div class="pk-time">${col('h', Array.from({ length: 12 }, (_, i) => [i + 1, i + 1]), h12)}<span class="pk-colon">:</span>${col('m', Array.from({ length: 60 }, (_, i) => [i, pad(i)]), d.getMinutes())}${col('ap', [[1, 'AM'], [0, 'PM']], am ? 1 : 0)}</div>`;
  }
  html += `<div class="pk-btns"><button class="btn" data-pk="cancel">Cancel</button><button class="btn primary" data-pk="done">Done</button></div></div>`;
  P.el.innerHTML = html;
  P.el.querySelectorAll('.pk-col').forEach(c => { const b = c.querySelector('.on'); if (b) c.scrollTop = b.offsetTop - (c.clientHeight - b.offsetHeight) / 2; });
}

export function openPicker(input) {
  const type = input.type;
  const d = parse(type, input.value);
  const el = document.createElement('div'); el.className = 'pk'; document.body.append(el);
  P = { input, type, d, month: new Date(d.getFullYear(), d.getMonth(), 1), el };
  draw();
}
function close() { P?.el.remove(); P = null; }

function onTap(ev) {
  const b = ev.target.closest('button'); if (!P) return;
  if (ev.target === P.el) return close();
  if (!b) return;
  const ds = b.dataset, d = P.d;
  if (ds.pk === 'cancel') return close();
  if (ds.pk === 'done') { const i = P.input; i.value = out(P.type, d); if (i.max && i.value > i.max) i.value = i.max; close(); i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); return; }
  if (ds.pkday) { const n = new Date(); n.setDate(n.getDate() + +ds.pkday); d.setFullYear(n.getFullYear(), n.getMonth(), n.getDate()); P.month = new Date(d.getFullYear(), d.getMonth(), 1); }
  if (ds.pkcal) P.cal = true;
  if (ds.pkmon) P.month = new Date(P.month.getFullYear(), P.month.getMonth() + +ds.pkmon, 1);
  if (ds.pkdate) d.setFullYear(P.month.getFullYear(), P.month.getMonth(), +ds.pkdate);
  if (ds.pkago) { const t = Date.now() - (ds.pkago === 'now' ? 0 : +ds.pkago * 60e3); P.d = new Date(t); P.d.setSeconds(0, 0); P.month = new Date(P.d.getFullYear(), P.d.getMonth(), 1); }
  if (ds.pkset) {
    const [k, n] = ds.pkset.split(':'), v = +n;
    if (k === 'h') d.setHours((v % 12) + (d.getHours() >= 12 ? 12 : 0));
    if (k === 'm') d.setMinutes(v);
    if (k === 'ap') { const h = d.getHours() % 12; d.setHours(v ? h : h + 12); }
  }
  draw();
}

// Every date/time input in the app opens this card instead of the phone's picker.
export function installPickers() {
  const grab = ev => {
    const i = ev.target.closest?.('input'); if (!i || !TYPES.includes(i.type) || i.disabled) return;
    ev.preventDefault(); if (ev.type === 'click' && !P) { i.blur(); openPicker(i); }
  };
  document.addEventListener('mousedown', grab, true);
  document.addEventListener('click', grab, true);
  document.addEventListener('click', ev => { if (P && P.el.contains(ev.target)) onTap(ev); });
  document.addEventListener('keydown', ev => { const i = ev.target; if (i?.tagName === 'INPUT' && TYPES.includes(i.type) && ev.key === 'Enter') { ev.preventDefault(); openPicker(i); } });
}
