// Supplement: vitamins and drops given every day (Vitamin D, iron…).
//
// Two kinds of data:
// - The set-up, one per supplement, in the "supplements" collection: medId (the Medicine cabinet item it gives, Dec 14),
//   name (copied from it), dose, how many times a day (perDay), the time each dose is due (times, "HH:MM" or ""),
//   until ("YYYY-MM-DD" or '': a course; after that day it counts as ended, like paused, with nobody to stop it),
//   paused. The due times are also what Reminders uses (alertrules.js).
// - The cabinet is the stock (name, form, strength, expiry); this is the only place with dose and schedule. With the
//   cabinet switched on, ＋ picks a medicine from it first. Older supplements get a cabinet item once (linkOld).
// - Each dose given is a record (type 'supplement') with supId, name and dose copied in, so the history
//   still reads right if the set-up is renamed, paused or deleted.
//
// Home: one line per supplement with a Give button that turns green once today's doses are given.
// Its page (Dec 22, Sergio's picks): every dose of the day under Morning / Evening / Night with its own Give, the current
// group on top ("Now", or "Next" once that one is done); List or Tiles (this phone); Paused and ended folded; then the
// Medicine cabinet. The day ends when the night ends, not at midnight (L.supDayStart), here, on Today and on Health.

import * as L from '../logic.js';
import * as db from '../db.js';
import { fab, hrow, qbtn, listRow, inDay, today, dateText } from './kit.js';
import { S, $, esc, clock, hm, toast, logEntry, closeSheet, drawSheet, openSheet, render, initials, ago, confirmBox, hooks } from '../core.js';
import { isOn } from '../features.js';
import { defineOptions, opt } from '../opts.js';
import { addToBuy } from './supplies.js';
import { items as cabItems, medById, status as medStatus, stockLine, useOf, addMedicine, supFor } from './cabinet.js';
import { matchMedicine } from './allergies.js';

const TIMES = [1, 2, 3];
const short = by => (opt('supplement', 'who') ? initials(by) : ''); // Supplement settings → Who gave it (this phone, on)

// Set-up rows that are live (not deleted), in the order they were added.
export const setups = () => S.supplements.filter(s => !s.deleted).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
// A course with an Until day is over the day after it (it then counts like paused).
export const ended = (s, day = today()) => !!s.until && day > s.until;
const active = () => setups().filter(s => !s.paused && !ended(s));
// Its name: the cabinet item's (a rename there shows here too), else the one saved on it.
export const nameOf = s => medById(s.medId)?.name || s.name || 'Supplement';
const cabOn = () => isOn('cabinet');
const perDay = s => Math.min(3, Math.max(1, Number(s.perDay) || 1));

// Its due times, one per dose ('' = no time set).
const timesOf = s => Array.from({ length: perDay(s) }, (_, i) => (/^\d{1,2}:\d{2}$/.test(s.times?.[i] || '') ? s.times[i] : ''));
const slotsOf = (list, s, now) => L.supSlots(timesOf(s), list.filter(e => e.type === 'supplement' && e.supId === s.id && !e.deleted), now, s.skips);
// Today's doses of one supplement, newest first (its day ends when the night ends).
export const dosesToday = (list, s, now = Date.now()) => slotsOf(list, s, now).doses;
// Up to date: every dose whose time has come is given (a 9 PM dose isn't missing at 3 PM). Persona round 3: the Today
// tile said "1 of 2" and the Health handoff "still due" while the page showed everything given so far.
const upToDate = (list, s, now = Date.now()) => slotsOf(list, s, now).slots.every(x => L.supClosed(x) || (x.at != null && x.at > now));
// Nothing left to give today: every dose is given, skipped or missed.
const closedToday = (list, s, now = Date.now()) => slotsOf(list, s, now).slots.every(L.supClosed);
// The dose a Give without its own row is for.
const targetOf = (s, now = Date.now()) => L.supTarget(timesOf(s), slotsOf(S.entries, s, now).slots, now);
// Skip a dose nobody will give: kept on the supplement for both phones (the last 2 weeks), never a dose record.
export function setSkip(id, d, t, on) {
  const s = S.supplements.find(x => x.id === id); if (!s) return '';
  const from = L.dayKey(Date.now() - 14 * L.DAY), rest = (s.skips || []).filter(x => x.d >= from && !(x.d === d && x.t === t));
  db.saveSupplement(id, { skips: on ? [...rest, { d, t, by: S.me }] : rest });
  return nameOf(s);
}
// The next dose still to give today ("9:00 PM"), or ''.
const nextLater = (list, s, now = Date.now()) => { const x = slotsOf(list, s, now).slots.find(y => !L.supClosed(y) && y.at != null && y.at > now); return x ? dueText(x.t) : ''; };
// "9:00 AM" or "09:00" (Settings → Clock) for a saved "09:00".
const dueText = t => { const [h, m] = t.split(':').map(Number); return hm(new Date(2000, 0, 1, h, m)); };

// The line under the name: "not given today · due 9:00 AM", "1 of 2 today · next 9:00 PM", "given 8:12 AM by S".
export function statusText(s, list, now = Date.now()) {
  const { slots, doses } = slotsOf(list, s, now), n = doses.length, want = perDay(s);
  const open = slots.filter(x => !L.supClosed(x) && x.t), next = open.find(x => !L.supMissed(x, now));
  // A dose whose time has passed comes first, so this line says the same as "due now" on Today ("was due 6:39 PM · next 9:00 PM").
  const late = open.find(x => L.supMissed(x, now)), when = nx => `${late ? ` · was due ${dueText(late.t)}` : ''}${next ? ` · ${late ? 'next' : nx} ${dueText(next.t)}` : ''}`;
  const skipped = slots.filter(x => !x.dose && x.skip).length, missed = slots.filter(x => x.old).length;
  const lost = `${missed ? ` · ${missed} missed` : ''}${skipped ? ` · ${skipped} skipped` : ''}`;
  if (!n) return slots.every(L.supClosed) ? `not given today${lost}` : `not given today${when('due')}`;
  const last = doses[0];
  if (want === 1) return `given ${hm(last.start)}${last.by && short(last.by) ? ` by ${short(last.by)}` : ''}`;
  if (n < want) return `${n} of ${want} today${lost}${when('next')}`;
  return `${n} of ${want} today · last ${hm(last.start)}${short(last.by) ? ` ${short(last.by)}` : ''}`;
}

// First of the daily checks on Today (order 25, before Milk stock).
// Hidden or shown from Arrange Today, like every card (this phone).
const card = ctx => ({ order: 25, html: cardHtml(ctx) });
function healthRow({ list, now }) {
  const sups = active(), s = sups[0];
  const sub = !s ? 'Add one, e.g. Vitamin D' : sups.length > 1 ? sups.map(nameOf).join(', ') : `${nameOf(s)} · ${statusText(s, list, now)}`;
  return { order: 5, html: `<button class="li" data-nav="supplements"><span class="ic">💊</span><span class="m"><b>Supplements</b><small>${esc(sub)}</small></span><span class="chev">›</span></button>` };
}
// Arrange views: the Health handoff row, the quick Give button, and the List-view row on Today.
function hand({ list, now }) {
  const sups = active(); if (!sups.length) return '';
  const given = sups.map(s => ({ s, d: dosesToday(list, s, now) })).filter(x => x.d.length), due = sups.filter(s => !upToDate(list, s, now));
  const last = given.map(x => x.d[0]).sort((a, b) => b.start - a.start)[0];
  const g = given.map(x => `${esc(nameOf(x.s))} <b>${clock(x.d[0].start)}</b>`).join(', ');
  const d = due.length ? esc(due.map(nameOf).join(', ')) : '';
  const later = !due.length ? sups.map(s => [s, nextLater(list, s, now)]).find(x => x[1]) : null;
  const text = g ? `${g}${d ? ` <span class="m">· ${d} still due</span>` : later ? ` <span class="m">· next ${esc(nameOf(later[0]))} ${later[1]}</span>` : ''}` : d ? `${d} <b>still due</b>` : later ? `${esc(nameOf(later[0]))} <span class="m">next ${later[1]}</span>` : 'Nothing due yet';
  return { order: 10, html: hrow(due.length ? 'var(--warn)' : 'var(--ok)', `💊 ${text}`, last?.by) };
}
function quick({ list, now }) {
  const sups = active();
  if (!sups.length) return qbtn('＋ Add', 'data-act="addsup"');
  const due = sups.filter(s => !upToDate(list, s, now));
  if (!due.length) return qbtn('✓ Given', 'data-nav="supplements"', 'done');
  return sups.length > 1 ? qbtn('Give', 'data-act="supgive"', 'go') : qbtn('Give', `data-give="${due[0].id}"`, 'go');
}
function cardRow(ctx) {
  const sups = active();
  return { order: 25, html: listRow('supplements', '💊', sups.length > 1 ? 'Supplements' : 'Supplement', sups.length ? sups.map(nameOf).join(' · ') : 'Add one, e.g. Vitamin D', quick(ctx)) };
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
    const done = sups.filter(s => upToDate(list, s, now)).length, full = sups.every(s => closedToday(list, s, now)), all = done === sups.length;
    const later = all && !full ? sups.map(s => nextLater(list, s, now)).filter(Boolean)[0] : '';
    return `<div class="dc supcard multi"><button class="sup-manage" data-nav="supplements" aria-label="Manage supplements"><span class="dc-e">💊</span>
      <span class="dc-t">Supplements</span></button><span class="dc-s">${esc(sups.map(nameOf).join(' · '))}</span>
      <button class="sup-btn ${all ? 'done' : ''}" data-act="supgive">${all ? (later ? `✓ Next ${later}` : '✓ Given') : done ? `${done} of ${sups.length}` : 'Give'}</button></div>`;
  }
  const rows = sups.map(s => {
    const doses = dosesToday(list, s, now), done = closedToday(list, s, now);
    const btn = done && !doses.length ? '<button class="sup-btn done" data-nav="supplements">Skipped</button>' : done
      ? `<button class="sup-btn done" data-edit="${doses[0].id}" aria-label="Given · tap to edit">✓ Given</button>`
      : `<button class="sup-btn" data-give="${s.id}">Give</button>`;
    return `<div class="suprow ${done ? 'done' : ''}" data-sup-row="${s.id}"><span class="sup-text"><b>${esc(nameOf(s))}</b>${s.dose ? ` <span class="sup-dose">· ${esc(s.dose)}</span>` : ''}
      <small>${esc(statusText(s, list, now))}</small></span>${btn}</div>`;
  }).join('');
  return `<div class="dc supcard"><button class="sup-manage" data-nav="supplements" aria-label="Manage supplements"><span class="dc-e">💊</span>
    <span class="dc-t">${sups.length > 1 ? 'Supplements' : 'Supplement'}</span></button>${rows}</div>`;
}

// The "which were given?" card: a tick per supplement still due today; given ones show who and when.
// The other parent may have given it while this phone had the card open: before a dose is saved, look again. Asked when
// all of today's doses are in, or the last one was given under an hour ago. '' = nothing to ask.
function againText(s, now = Date.now()) {
  const doses = dosesToday(S.entries, s, now), last = doses[0];
  if (!last || !(doses.length >= perDay(s) || now - last.start < L.HOUR)) return '';
  const a = ago(last.start), by = initials(last.by);
  return `${nameOf(s)} was given ${a === 'just now' ? a : `${a} ago`}${by ? ` by ${by}` : ''}.`;
}
function askAgain(list, onOk) {
  const said = list.map(s => againText(s)).filter(Boolean);
  if (!said.length) return onOk();
  confirmBox(said.join(' '), 'Yes, a second dose', onOk, { sub: said.length > 1 ? 'Did you give these again?' : 'Did you give it again?', no: 'No, go back' });
}
function giveBody() {
  const sh = S.sheet, list = S.entries, now = Date.now(), open = active().filter(s => !closedToday(list, s, now)).map(s => s.id);
  const on = new Set(sh.picks = (sh.picks || []).filter(id => open.includes(id))); // given on the other phone meanwhile: no longer to tick
  const rows = active().map(s => {
    const done = closedToday(list, s, now);
    return `<label class="check givepick ${done ? 'done' : ''}"><input type="checkbox" data-givepick="${s.id}" ${done || on.has(s.id) ? 'checked' : ''} ${done ? 'disabled' : ''}>
      <span><b>${esc(nameOf(s))}</b>${s.dose ? ` · ${esc(s.dose)}` : ''}<small>${esc(statusText(s, list, now))}</small></span></label>`;
  }).join('');
  const n = on.size;
  return `<div class="sheet-title"><h2>💊 Which were given?</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    ${rows}
    <button class="btn primary wide" data-act="supconfirm" ${n ? '' : 'disabled'}>${n ? `Confirm ${n} given` : 'Tick what was given'}</button>`;
}

// slot: the due time it was given for, from its own Give button on the page ('' = the nearest one).
function give(id, slot = '', late = false) {
  const s = S.supplements.find(x => x.id === id);
  if (!s) return;
  slot ||= targetOf(s);
  // Given late: it may have been given hours ago, so the pop-up offers its time.
  askAgain([s], () => logEntry({ type: 'supplement', supId: s.id, name: nameOf(s), dose: s.dose || '', ...(slot ? { more: { slot } } : {}) }, { toastText: `${nameOf(s)} given`, extra: id => (late ? [{ label: 'Time', fn: () => hooks.openEdit(id) }] : []) }));
}

// ---------- Manage page ----------
// Each one: its schedule, then its stock line from the cabinet ("🧴 Drops · 400 IU · expires Mar 2027"); an expired
// bottle turns that line amber with "＋ To buy" (only on this page: Today's Give card doesn't change).
// Show days left (Supplement settings → Extras, off): "About 12 days left" from the doses in a bottle (set on the
// supplement) minus the doses given since it was opened; 5 days or less = amber with "＋ To buy".
// Babies who take the same medicine from the cabinet share its bottle: everyone's doses count, and so do everyone's
// doses a day. The phone keeps the last week live; the days before that count as given on schedule.
export function sharing(s) {
  const same = x => !x.deleted && (x.id === s.id || (s.medId && x.medId === s.medId)), pick = () => S.supplements.filter(same).map(x => ({ s: x, list: S.entries }));
  const all = [...pick(), ...hooks.otherBabies().flatMap(id => hooks.withBaby(id, pick))];
  return all.some(x => x.s.id === s.id) ? all : [{ s, list: S.entries }, ...all];
}
const bottleOf = all => all.map(x => x.s).filter(x => +x.bottleDoses > 0).sort((a, b) => (b.bottleFrom || b.createdAt || 0) - (a.bottleFrom || a.createdAt || 0))[0];
export function daysLeft(s) {
  if (!opt('supplement', 'left')) return null;
  const all = sharing(s), bottle = bottleOf(all); if (!bottle) return null;
  const opened = bottle.bottleFrom || bottle.createdAt || 0, live = S.since || 0;
  let given = 0, rate = 0;
  for (const { s: x, list } of all) {
    const from = Math.max(opened, x.createdAt || 0), on = !x.paused && !ended(x);
    given += list.filter(e => e.type === 'supplement' && e.supId === x.id && !e.deleted && e.start >= Math.max(from, live)).length;
    if (on && from < live) given += Math.round((live - from) / L.DAY) * perDay(x);
    if (on) rate += perDay(x);
  }
  return Math.max(0, Math.floor((+bottle.bottleDoses - given) / (rate || perDay(s))));
}
// The first supplement that shares this bottle and is on To buy already, so one bottle is listed once.
export const buyLink = s => { const links = sharing(s).map(x => `sup:${x.s.id}`); return (S.supplies || []).find(x => !x.deleted && links.includes(x.link))?.link || links.sort()[0]; };
function leftHtml(s) {
  const d = daysLeft(s); if (d == null) return '';
  const low = d <= 5, listed = (S.supplies || []).some(x => !x.deleted && !x.bought && x.link === buyLink(s));
  return `<div class="sup-stock ${low ? 'warn' : ''}">🧴 ${d ? `About ${d} day${d === 1 ? '' : 's'} left` : 'Bottle probably empty'}${low && isOn('supplies') ? ` · ${listed ? 'on the To buy list' : `<button class="sup-buy" data-supbuy="${s.id}">＋ To buy</button>`}` : ''}
    <button class="sup-buy" data-supnewbottle="${s.id}">New bottle</button></div>`;
}
function stockHtml(s) {
  return leftHtml(s) + cabStock(s);
}
function cabStock(s) {
  if (!cabOn()) return '';
  const m = medById(s.medId);
  if (!m) return s.medId ? '<div class="sup-stock">🧴 Not in the cabinet any more</div>' : '';
  const st = medStatus(m);
  if (st !== 'expired') return `<div class="sup-stock">🧴 ${esc(stockLine(m) || 'In the cabinet')}</div>`;
  const listed = (S.supplies || []).some(x => !x.deleted && !x.bought && x.link === `med:${m.id}`);
  return `<div class="sup-stock warn">🧴 ${esc(stockLine(m))} · ${isOn('supplies') ? (listed ? 'on the To buy list' : `<button class="sup-buy" data-suplink="med:${m.id}">＋ To buy</button>`) : 'replace it'}</div>`;
}
function roleOf(s) {
  if (s.paused) return 'Paused';
  if (ended(s)) return `Ended ${dateText(new Date(`${s.until}T12:00`).getTime(), false)}`;
  return `${perDay(s)}× a day${s.until ? ` · until ${dateText(new Date(`${s.until}T12:00`).getTime(), false)}` : ''}`;
}
// Its picture and colours, from the name, else from the form in the cabinet: [emoji, tint, Give button].
const LOOKS = [[/omega|\bdha\b|fish/i, '🐟', '#2f7fa8', '#23688c'], [/\biron\b|ferr/i, '🩸', '#c0533f', '#b04634'], [/magnes/i, '🌿', '#6b72c9', '#5a61b8'],
  [/probio|bifido|lacto/i, '🦠', '#4b8f5a', '#3b7a49'], [/vit\w*\.?\s*d\d?\b|\bd3\b/i, '☀️', '#e0a81c', '#8f680a'], [/vit\w*\.?\s*c\b/i, '🍊', '#d9772a', '#ad5714'],
  [/vit\w*\.?\s*k\d?\b/i, '🥬', '#5b9440', '#477a2f'], [/calcium/i, '🥛', '#5f7fb0', '#4b6a99'], [/multi/i, '🌈', '#a45fb0', '#8c4a98']];
const PLAIN = [['#0e8a72', '#0b7560'], ['#2f7fa8', '#23688c'], ['#a45fb0', '#8c4a98'], ['#b8683c', '#9c532a']];
function lookOf(s) {
  const n = nameOf(s), hit = LOOKS.find(([re]) => re.test(n));
  if (hit) return { e: hit[1], k: hit[2], kb: hit[3] };
  const [k, kb] = PLAIN[[...n].reduce((a, c) => a + c.charCodeAt(0), 0) % PLAIN.length];
  return { e: medById(s.medId)?.form === 'drops' ? '💧' : '💊', k, kb };
}
const GROUP = { morning: ['🌅', 'Morning'], evening: ['🌇', 'Evening'], night: ['🌙', 'Night'], any: ['🕑', 'Any time'] };
// One dose: a List row or a Tile. Tapping it opens the supplement; Give logs this dose, ✓ Given opens its record.
function doseHtml({ s, slot, stock }, now, tiles) {
  const { e, k, kb } = lookOf(s), d = slot.dose, late = L.supMissed(slot, now), who = d && short(d.by);
  const by = !d && slot.skip && opt('supplement', 'who') ? short(slot.skip.by) : '';
  const when = d ? `${hm(d.start)}${who ? ` · ${esc(who)}` : ''}` : slot.skip ? `Skipped · ${dueText(slot.t)}${by ? ` · ${esc(by)}` : ''}` : slot.old ? `Missed · ${dueText(slot.t)}` : late ? `<span class="late">was due ${dueText(slot.t)}</span>` : slot.t ? `due ${dueText(slot.t)}` : 'not given yet';
  const btn = d ? `<button class="sp-give done" data-edit="${d.id}" aria-label="${esc(nameOf(s))} given, tap to fix">✓ Given</button>`
    : slot.skip ? `<button class="sp-give quiet" data-supunskip="${s.id}|${slot.skip.d}|${slot.skip.t}" aria-label="Undo skip, ${esc(nameOf(s))}">Undo</button>`
    : slot.old ? `<button class="sp-give line" data-give="${s.id}" data-slot="${esc(slot.t)}" data-late="1" aria-label="${esc(nameOf(s))} was given late">Given late</button>`
    : `<button class="sp-give" data-give="${s.id}" data-slot="${esc(slot.t)}" aria-label="Give ${esc(nameOf(s))}">Give</button>`;
  return `<div class="${tiles ? 'sp-tile' : 'sp-row'}" data-sup="${s.id}" role="button" tabindex="0" style="--k:${k};--kb:${kb};--pc:${k}">
    ${tiles ? `<span class="sp-e">${e}</span>` : `<span class="ictile">${e}</span>`}
    <span class="m"><b>${esc(nameOf(s))}</b><small>${esc(s.dose || 'No dose set')}</small><small>${when}</small>${stock}</span>${btn}</div>`;
}
// Under the name only when it needs something: Show days left (an Extra), an expired bottle, or gone from the cabinet.
const stockAlert = s => leftHtml(s) + (cabOn() && s.medId && (!medById(s.medId) || medStatus(medById(s.medId)) === 'expired') ? cabStock(s) : '');
const headText = g => [g.given || !(g.old || g.skipped) ? `${g.given} of ${g.rows.length} given` : '', g.old ? `${g.old} missed` : '', g.skipped ? `${g.skipped} skipped` : ''].filter(Boolean).join(' · ');
function renderPage(app) {
  const now = Date.now(), tiles = opt('supplement', 'view') === 'tiles', act = active(), rest = setups().filter(s => s.paused || ended(s));
  const rows = act.flatMap(s => slotsOf(S.entries, s, now).slots.map(slot => ({ s, slot, stock: '' })));
  const groups = L.supOrder(rows, now), told = new Set();
  for (const r of groups.flatMap(g => g.rows)) if (!told.has(r.s.id)) { told.add(r.s.id); r.stock = stockAlert(r.s); } // once per supplement
  const group = g => {
    const [e, name] = GROUP[g.key];
    const head = `<div class="sp-h">${g.tag ? `<span class="sp-now">${g.tag === 'now' ? 'Now' : 'Next'}</span>` : ''}<span>${e} ${name}</span>
      <em class="${g.missed > g.old ? 'late' : ''}">${g.missed > g.old ? `${g.missed - g.old} not given` : headText(g)}</em></div>`;
    return `<section class="sp-g ${g.tag ? 'top' : ''}" data-spg="${g.key}">${head}<div class="${tiles ? 'sp-tiles' : 'sp-list'}">${g.rows.map(r => doseHtml(r, now, tiles)).join('')}</div></section>`;
  };
  const open = S.supRest || !act.length;
  app.innerHTML = `<div class="screen sup-page" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Supplements</h1></div></div>${fab('addsup')}
    ${groups.map(group).join('')}
    ${act.length || rest.length ? '' : '<div class="empty">No supplements yet. Add the ones your pediatrician recommends, for example Vitamin D.</div>'}
    ${rest.length ? `<button class="sp-fold" data-act="suprest" aria-expanded="${!!open}"><b>Paused and ended</b><span>${rest.length} ${open ? '▾' : '›'}</span></button>` : ''}
    ${rest.length && open ? `<div class="sp-list sp-rest">${rest.map(s => { const { e, k } = lookOf(s);
      return `<div class="sp-row" data-sup="${s.id}" role="button" tabindex="0" style="--pc:${k}"><span class="ictile">${e}</span><span class="m"><b>${esc(nameOf(s))}</b>
        <small>${esc(s.dose || 'No dose set')}</small><small>${esc(roleOf(s))}</small>${stockHtml(s)}</span><span class="chev">›</span></div>`; }).join('')}</div>` : ''}
    ${cabOn() ? '<button class="sp-cab" data-nav="cabinet"><span class="ictile">🧴</span><span class="m"><b>Medicine cabinet</b><small>What you have at home</small></span><span class="chev">›</span></button>' : ''}
  </div>`;
}

// ---------- Pick from the cabinet ----------
// The cabinet's items, vitamins first; one that's already a supplement can't be picked twice. ＋ New medicine adds it
// to the cabinet and comes back here with it picked.
function pickBody() {
  const taken = new Set(setups().map(s => s.medId).filter(Boolean)), cur = S.sheet.cur;
  const list = cabItems().sort((a, b) => (useOf(a) === 'vitamins' ? 0 : 1) - (useOf(b) === 'vitamins' ? 0 : 1));
  return `<div class="sheet-title"><h2>Pick from the cabinet</h2><button class="iconbtn" data-act="${S.sheet.back ? 'suppickback' : 'close'}" aria-label="Close">✕</button></div>
    <div class="list sup-picks">${list.map(m => { const off = taken.has(m.id) && m.id !== cur, warn = matchMedicine(m.name);
      return `<button class="li sup-pick ${off ? 'off' : ''}" ${off ? 'disabled' : `data-suppick="${m.id}"`}><span class="m"><b>${warn ? '⚠️ ' : ''}${esc(m.name)}</b>
        <small class="${medStatus(m) === 'expired' ? 'sup-warn' : ''}">${esc(off ? 'Already a supplement' : stockLine(m) || 'In the cabinet')}</small></span>${off ? '' : '<span class="chev">›</span>'}</button>`; }).join('')
      || '<div class="empty">The cabinet is empty. Add the medicine first.</div>'}
      ${opt('supplement', 'suggest') && !list.some(m => /vitamin\s*d/i.test(m.name)) ? `<button class="li sup-pick sup-sugg" data-act="supsuggmed"><span class="m"><b>☀️ Vitamin D drops</b><small>Suggested: 400 IU once a day for breastfed babies (AAP)</small></span><span class="chev">＋</span></button>` : ''}
      <button class="li sup-pick sup-newmed" data-act="supnewmed"><span class="m"><b>＋ New medicine</b></span></button></div>
    <p class="fine">＋ New medicine adds it to the Medicine cabinet, then comes back here.</p>`;
}

// ---------- Set-up card ----------
function setupBody() {
  const d = S.sheet.draft, n = perDay(d), m = medById(d.medId), linked = cabOn() && (d.medId || d.isNew), fresh = !m && d.medId && !S.medicines.some(x => x.id === d.medId); // just added: not synced back yet
  const allergy = matchMedicine(m?.name || d.name);
  const top = linked
    ? `<div class="sup-medbox"><span class="ic">🧴</span><span class="m"><b>${esc(m?.name || d.name || 'Pick a medicine')}</b><small>${esc(m ? stockLine(m) || 'In the Medicine cabinet' : fresh ? 'In the Medicine cabinet' : 'Not in the cabinet')}</small></span>
        <button class="sup-change" data-act="supchange">Change</button></div>`
    : `<label class="field"><span>Name</span><input id="sp-name" value="${esc(d.name)}" placeholder="e.g. Vitamin D" autocomplete="off"></label>`;
  return `<div class="sheet-title"><h2>${d.isNew ? 'New supplement' : 'Edit supplement'}</h2><button class="iconbtn" data-act="${S.sheet.back ? 'supsetupback' : 'close'}" aria-label="Close">✕</button></div>
    ${top}
    ${allergy ? `<div class="allergy-banner"><b>⚠️ Allergy: ${esc(allergy.name)}</b>${allergy.reaction ? `<span>${esc(allergy.reaction)}</span>` : ''}</div>` : ''}
    ${d.isNew && opt('supplement', 'suggest') && !(m?.name || d.name) && !cabOn() ? `<button class="chip sup-sugg" data-act="supsugg">☀️ Vitamin D · 400 IU once a day</button>
      <p class="fine">Suggested for breastfed babies from the first days (AAP). Check with the doctor.</p>` : ''}
    <label class="field"><span>Dose</span><input id="sp-dose" value="${esc(d.dose)}" placeholder="e.g. 1 drop, 400 IU" autocomplete="off"></label>
    <div class="section-label">How often</div>
    <div class="timeline-chips">${TIMES.map(k => `<button class="chip ${n === k ? 'on' : ''}" data-sp-per="${k}">${k === 1 ? 'Once a day' : `${k} times a day`}</button>`).join('')}</div>
    <div class="section-label">Due time (optional)</div>
    <div class="sp-times">${Array.from({ length: n }, (_, i) => `<label class="field"><span>${n === 1 ? 'Due at' : `Dose ${i + 1}`}</span><input type="time" id="sp-t${i}" value="${esc(d.times?.[i] || '')}"></label>`).join('')}</div>
    ${opt('supplement', 'left') ? `<label class="field"><span>Doses in a bottle (optional)</span><input id="sp-bottle" type="number" inputmode="numeric" min="0" value="${esc(d.bottleDoses || '')}" placeholder="e.g. 50"><small class="muted">For "About 12 days left". Counts from when it's saved or New bottle.</small></label>` : ''}
    <label class="field"><span>Until (optional)</span><input type="date" id="sp-until" value="${esc(d.until || '')}"><small class="muted">For a course: it stops by itself after this day.</small></label>
    ${d.isNew ? '' : `<label class="check"><input type="checkbox" id="sp-paused" ${d.paused ? 'checked' : ''}> Paused (hide from home, keep history)</label>`}
    <button class="btn primary wide" data-act="savesup">Save</button>
    ${d.isNew ? '' : `<button class="dellink ${S.sheet.confirmDelete ? 'sure' : ''}" data-act="delsup">${S.sheet.confirmDelete ? 'Tap again to delete' : 'Delete'}</button>`}`;
}

// Keeps what's typed when the card redraws (e.g. after picking "2 times a day").
function keepSetup() {
  const d = S.sheet?.draft;
  if (!d || !$('#sp-dose')) return;
  if ($('#sp-name')) d.name = $('#sp-name').value;
  d.dose = $('#sp-dose').value;
  d.times = Array.from({ length: perDay(d) }, (_, i) => $(`#sp-t${i}`)?.value ?? d.times?.[i] ?? '');
  d.until = $('#sp-until')?.value || '';
  if ($('#sp-bottle')) d.bottleDoses = $('#sp-bottle').value;
  if ($('#sp-paused')) d.paused = $('#sp-paused').checked;
}

function saveSetup() {
  keepSetup();
  const d = S.sheet.draft, n = perDay(d), m = medById(d.medId);
  if (cabOn() && d.isNew && !d.medId) return toast('Pick a medicine first', []);
  const fields = { name: (m?.name || d.name || '').trim(), medId: d.medId || '', dose: (d.dose || '').trim(), perDay: n, until: d.until || '',
    times: Array.from({ length: n }, (_, i) => d.times?.[i] || '').map(t => t.trim()), paused: !!d.paused, deleted: false };
  if (d.bottleDoses !== undefined) { const b = Math.max(0, Math.round(+d.bottleDoses || 0)); fields.bottleDoses = b || null; if (b && !d.bottleFrom) fields.bottleFrom = Date.now(); }
  if (!fields.name) return toast('Add a name first', []);
  if (d.isNew) Object.assign(fields, { createdAt: Date.now(), by: S.me });
  db.saveSupplement(d.id, fields);
  if (fields.bottleDoses) for (const x of sharing({ ...d, ...fields })) if (x.s.id !== d.id && x.s.bottleDoses) db.saveSupplement(x.s.id, { bottleDoses: fields.bottleDoses }); // the same bottle
  const back = S.sheet.back;
  if (back) { back.onSup?.(d.id); S.sheet = back; drawSheet(); setTimeout(() => { if (S.sheet === back) drawSheet(); }, 150); } else closeSheet(); // again once it's in S
  toast(d.isNew ? `${fields.name} added` : 'Saved', []);
}

// A medicine picked (or just added from ＋ New medicine): back to the set-up card it came from with it, or a new one.
function pickMed(pick, medId, name = '') {
  const back = pick?.back;
  if (back?.kind === 'supsetup') { back.draft.medId = medId; back.draft.name = medById(medId)?.name || name || back.draft.name; S.sheet = back; drawSheet(); }
  else { S.sheet = { kind: 'supsetup', draft: { ...newDraft(medId), ...(name && !medById(medId) ? { name } : {}) }, confirmDelete: false }; drawSheet(); }
}
const newDraft = (medId = '') => ({ id: db.newSupplementId(), isNew: true, name: medById(medId)?.name || '', medId, dose: '', perDay: 1, times: [''], until: '', paused: false });
// ＋ on Supplements (and "💊 Give it" on a visit's prescription): with the cabinet on, pick a medicine first.
// medId given: straight to the set-up card for it. back: the card to return to after Save (gets onSup(id)).
export function newSupplement(medId = '', back = null) {
  if (medId || !cabOn()) {
    const sheet = { kind: 'supsetup', draft: newDraft(medId), confirmDelete: false, ...(back ? { back } : {}) };
    if (S.sheet) { S.sheet = sheet; drawSheet(); } else openSheet('supsetup', sheet);
    return;
  }
  openSheet('suppick', {});
}

// Older supplements (from before Dec 14) get their own cabinet item once, so everything is one stock: an item with
// the same name is linked, otherwise a new one (id 'sup-<supplement id>', so both phones doing it at once make one).
// Supplies items linked to a supplement move to that medicine. Test baby data is left alone (it carries its own links).
let linking = false;
function linkOld() {
  if (linking || !cabOn() || !S.medicinesLoaded || !S.supplementsLoaded) return;
  const todo = S.supplements.filter(s => !s.deleted && !s.medId && !s.demo);
  if (!todo.length) return;
  linking = true;
  for (const s of todo) {
    const same = cabItems().find(m => m.name.trim().toLowerCase() === (s.name || '').trim().toLowerCase());
    const medId = same?.id || `sup-${s.id}`;
    if (!same) db.saveItem('medicines', medId, { name: s.name || 'Supplement', contains: '', strength: '', form: '', usedFor: 'vitamins', expiry: '', note: '', deleted: false, createdAt: s.createdAt || Date.now(), by: s.by || S.me });
    db.saveSupplement(s.id, { medId });
    for (const x of (S.supplies || []).filter(x => x.link === `sup:${s.id}`)) db.saveItem('supplies', x.id, { link: `med:${medId}`, cat: 'Medicine cabinet' });
  }
  setTimeout(() => { linking = false; }, 3000);
}

export default {
  id: 'supplement', name: 'Supplement', emoji: '💊', group: 'Health', defaultOn: true,
  options: defineOptions('supplement', [
    { id: 'view', part: 'show', kind: 'view', label: 'View', def: 'list', choices: [['list', 'List', 'One row each'], ['tiles', 'Tiles', 'Cards side by side']] },
    { id: 'who', part: 'show', kind: 'tick', label: 'Who gave it (initials)', def: true, note: '"given 8:12 AM by S". It\'s what stops a double dose.' },
    { id: 'tnote', part: 'rule', kind: 'note', label: 'Each supplement keeps its own dose, times a day, due time and Until: tap it on the Supplements page.' },
    { id: 'suggest', part: 'extra', kind: 'switch', label: 'Suggestions when adding', def: true, note: 'Vitamin D 400 IU a day (AAP, for breastfed babies) as a one-tap suggestion.' },
    { id: 'left', part: 'extra', kind: 'switch', label: 'Show days left', def: false, note: '"About 12 days left" from the doses in a bottle; 5 days or less offers ＋ To buy.' },
  ]),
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
  watch: () => db.watchSupplements(({ list }) => { S.supplements = list; S.supplementsLoaded = true; linkOld(); render(); }),
  views: { supplements: renderPage },
  health: healthRow,
  hand, quick, cardRow,
  sheets: { supsetup: { body: setupBody, keep: keepSetup }, suppick: { body: pickBody }, supgive: { body: giveBody } },
  actions: {
    addsup: () => newSupplement(),
    supsetupback: () => { S.sheet = S.sheet.back; drawSheet(); },
    suppickback: () => { S.sheet = S.sheet.back; drawSheet(); },
    // Change on the set-up card: pick another medicine, and come back to the same card.
    supchange: () => { keepSetup(); const back = S.sheet; S.sheet = { kind: 'suppick', back, cur: back.draft.medId }; drawSheet(); },
    supsugg: () => { keepSetup(); Object.assign(S.sheet.draft, { name: 'Vitamin D', dose: '400 IU', perDay: 1 }); drawSheet(); },
    supsuggmed: () => { const here = S.sheet; addMedicine({ name: 'Vitamin D', form: 'drops', strength: '400 IU', usedFor: 'vitamins' }, { ...here, onMed: (id, name) => { pickMed(here, id, name); if (S.sheet?.draft && !S.sheet.draft.dose) { S.sheet.draft.dose = '400 IU'; drawSheet(); } } }); },
    supnewmed: () => { const here = S.sheet; addMedicine({ usedFor: 'vitamins' }, { ...here, onMed: (id, name) => pickMed(here, id, name) }); },
    suprest: () => { S.supRest = !S.supRest; render(); },
    supgive: () => openSheet('supgive', { picks: [] }),
    supconfirm: () => {
      const list = (S.sheet.picks || []).map(id => S.supplements.find(x => x.id === id)).filter(Boolean);
      if (!list.length) return drawSheet();
      askAgain(list, () => { closeSheet();
      const made = list
        .map(s => logEntry({ type: 'supplement', supId: s.id, name: nameOf(s), dose: s.dose || '', more: { slot: targetOf(s) || null } }, { undo: false, extra: () => [] }));
      toast(list.length === 1 ? `${nameOf(list[0])} given` : `${made.length} given`, [{ label: 'Undo', fn: () => made.forEach(id => db.saveEntry(id, { deleted: true })) }]); });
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
    if (ev.target.dataset?.givepick) { const p = new Set(S.sheet.picks || []), id = ev.target.dataset.givepick; ev.target.checked ? p.add(id) : p.delete(id); S.sheet.picks = [...p]; drawSheet(); return true; } return false; },
  tap(ds) {
    if (ds.give) { give(ds.give, ds.slot, !!ds.late); return true; }
    if (ds.supunskip) { const [id, d, t] = ds.supunskip.split('|'); setSkip(id, d, t, false); render(); return true; }
    if (ds.supbuy) { const x = S.supplements.find(y => y.id === ds.supbuy); if (x) { addToBuy(nameOf(x), 'Medicine cabinet', buyLink(x)); toast(`${nameOf(x)} on the To buy list`, []); render(); } return true; }
    if (ds.supnewbottle) { const s = S.supplements.find(y => y.id === ds.supnewbottle); if (!s) return true;
      const all = sharing(s).map(x => [x.s.id, x.s.bottleFrom || null]), at = Date.now(); for (const [id] of all) db.saveSupplement(id, { bottleFrom: at }); // one bottle, whoever takes it
      toast('New bottle · counting from now', [{ label: 'Undo', fn: () => all.forEach(([id, was]) => db.saveSupplement(id, { bottleFrom: was })) }]); return true; }
    if (ds.spPer) { keepSetup(); S.sheet.draft.perDay = +ds.spPer; drawSheet(); return true; }
    if (ds.sup) {
      const s = S.supplements.find(x => x.id === ds.sup);
      if (s) openSheet('supsetup', { draft: { ...s, times: [...(s.times || [])], until: s.until || '' }, confirmDelete: false });
      return true;
    }
    if (ds.suppick) { pickMed(S.sheet, ds.suppick); return true; }
    return false;
  },
};
