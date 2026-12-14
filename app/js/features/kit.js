// Small helpers shared by the Health features (Doctor visits, Illness, Medicine cabinet, Milestones, Allergies,
// Pediatrician report). Nothing here is a feature itself.

import * as L from '../logic.js';
import { esc, toInput, fromInput, whoTag } from '../core.js';

// Arrange views (layout.js). A Health handoff row: coloured dot, text (may hold <b>), who did it.
export const hrow = (color, html, by = '') => `<div class="tile hrow" style="--c:${color}"><span class="hdot"></span><span class="htext">${html}</span>${whoTag(by)}</div>`;
// A quick-action button on a row or tile (Give, ＋ Measure, 🌡️ Temp): acts straight away, no page in between.
export const qbtn = (label, attrs, cls = '') => `<button class="act-r ${cls}" ${attrs}>${esc(label)}</button>`;
// A row for the List view: tap the row for its page (nav), or the button on the right to act.
export const listRow = (nav, icon, title, sub, right = '') => `<div class="li lrow" ${nav ? `data-nav="${nav}" role="button"` : ''}><span class="ic">${icon}</span>
  <span class="m"><b>${esc(title)}</b><small>${esc(sub)}</small></span>${right}</div>`;
const H24 = 864e5;
export const inDay = (t, now) => t != null && t > now - H24 && t <= now;

// "2026-12-04" for today (the phone's own day).
export const today = () => toInput(Date.now()).slice(0, 10);
// A date typed for today gets the time now; an earlier (or later) day gets 12:00 that day.
export function startFor(date, now = Date.now()) {
  if (!date || date === toInput(now).slice(0, 10)) return now;
  return fromInput(`${date}T12:00`);
}
export const dayOf = t => toInput(t).slice(0, 10);
// "4 Dec 2026" (or "4 Dec" without the year)
export const dateText = (t, year = true) => new Date(t).toLocaleDateString([], { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}) });
// Whole days from now to t (0 = today, 1 = tomorrow, -1 = yesterday).
export const daysFromNow = (t, now = Date.now()) => Math.round((L.startOfDay(t) - L.startOfDay(now)) / L.DAY);
// "today", "tomorrow", "in 12 days", "yesterday", "5 days ago"
export function relDays(n) {
  if (n === 0) return 'today';
  if (n === 1) return 'tomorrow';
  if (n === -1) return 'yesterday';
  return n > 0 ? `in ${n} days` : `${-n} days ago`;
}
// "today", "yesterday", "3 days ago", "5 weeks ago", "4 months ago"
export function agoText(t, now = Date.now()) {
  const n = -daysFromNow(t, now);
  if (n < 14) return relDays(-n);
  if (n < 60) return `${Math.round(n / 7)} weeks ago`;
  return `${Math.round(n / 30.44)} months ago`;
}

// Every record of one type: the all-time list (from db.watchType) plus any just logged on this phone that it
// hasn't seen yet, without deleted ones, newest first.
export function allOf(type, live = [], allTime = []) {
  const byId = new Map(allTime.map(e => [e.id, e]));
  for (const e of live) if (e.type === type && !byId.has(e.id)) byId.set(e.id, e);
  return L.visible([...byId.values()].filter(e => e.type === type)).sort((a, b) => b.start - a.start);
}

// A row of choice chips: [[value, label]], the one picked, and the data-* attribute they set.
export const chips = (opts, picked, attr, cls = '') => `<div class="timeline-chips wrap ${cls}">${opts.map(([v, l]) =>
  `<button class="chip ${(Array.isArray(picked) ? picked.includes(v) : picked === v) ? 'on' : ''}" data-${attr}="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;

// A Health-tab row: icon, title, line under it, optional badge, ›.
export const healthRow = (nav, icon, title, sub, { cls = '', badge = '', act = false } = {}) =>
  `<button class="li ${cls}" ${act ? `data-act="${nav}"` : `data-nav="${nav}"`}><span class="ic">${icon}</span><span class="m"><b>${esc(title)}</b>
    <small>${esc(sub)}</small></span>${badge}<span class="chev">›</span></button>`;

// A tinted "Coming up" card (Today and the top of Health).
export const remindCard = (nav, icon, title, sub, late = false) =>
  `<button class="remind ${late ? 'late' : ''}" data-nav="${nav}"><span class="ic">${icon}</span><span class="m"><b>${esc(title)}</b>
    <small>${esc(sub)}</small></span><span class="chev">›</span></button>`;

// The top of a feature's own page: ← back, title, optional "+ Add" action.
export const pageTop = (title, sub = '', addAct = '') => `<div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button>
    <div class="grow"><h1>${esc(title)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>
    </div>${addAct ? fab(addAct) : ''}`;
// The round "+" that floats at the bottom right of a feature page, in front of everything (hidden while a card is open).
const FAB_LABELS = { addvisit: 'Add visit', addallergy: 'Add allergy or reaction', addill: 'Add illness', addmed: 'Add medicine', addmile: 'Add milestone',
  solid: 'Add food', addvac: 'Add vaccine', addsup: 'Add supplement', addcontact: 'Add contact', addgrowth: 'Add measurement' };
export const fab = act => `<button class="fab" data-act="${act}" aria-label="${FAB_LABELS[act] || 'Add'}">+</button>`;

// Delete button that asks twice.
// Delete, the same everywhere: plain red text (no button around it); the first tap turns it into "Tap again to delete".
export const delBtn = (act, confirm, label = 'Delete') => `<button class="dellink ${confirm ? 'sure' : ''}" data-act="${act}">${confirm ? `Tap again to ${label.toLowerCase()}` : label}</button>`;
