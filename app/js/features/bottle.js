// Bottle Feeding: pick milk from stock (or Formula), start a timer, stop it and enter what was left over.
// Records: type 'feed', kind 'bottle'. Shares the Feed tile, button and card with Breast Feeding (see feeding.js).
//
// The bottle panel: Breast milk / Formula, the target ml, and the bags to take from. Start only
// works once the bags picked cover the target. Starting takes the picked ml out of stock (the
// bottle is now prepared) and starts a timer. "Stop bottle feeding" then asks how many ml the
// baby left over (thrown away), and Save records eaten = prepared - leftover.

import { vol, volNum, volUnit, volIn, stepMl } from '../units.js';
import * as db from '../db.js';
import * as L from '../logic.js';
import {
  S, $, esc, dur, clock, clockTimer, shortDate, untilText, buzz, toast, logEntry, closeSheet, drawSheet, openSheet,
  openEdit, sheetStart, noteBlock, readNote, readAsk, readMile, mileState, hooks, all, PLACE, defrostClass, fromInput, confirmBox, store,
} from '../core.js';
import { feedTile, feedButton, feedsToday, feedBody } from './feeding.js';
import { defineOptions, opt, setOpt } from '../opts.js';
import { isOn } from '../features.js';
import * as FT from './ftypes.js';

// Settings (opts.js). Bottle usually / Usual amount set where the card starts; "Just the amount" saves a finished
// bottle in one tap; the left-over question can be hidden (then the whole bottle counts as drunk).
export const options = defineOptions('bottle', [
  { id: 'strip', part: 'show', kind: 'tick', label: 'Show the running timer on every page', def: false,
    note: 'Off Today: one slim strip above the tab bar (or at the bottom of a page) while a bottle runs, so it is not forgotten. Tap it to open the Feed card.' },
  { id: 'leftover', part: 'show', kind: 'tick', label: '"Left over" question', def: 'd', note: 'Asked when a bottle stops. Off: the whole bottle counts as drunk.' },
  // Persona pilot (Dec 23): the 3 AM formula bottle took 11 taps. One row on top makes it 1, only for those who want it.
  { id: 'same', part: 'show', kind: 'tick', label: '"Same as last bottle" row', def: false,
    note: 'One line on top of the Feed card: "Same as last · 120 ml" and Start. Breast milk opens the bag list with the same amount. Off: it still shows by itself after 3 bottles in a row that were the same (Hide it there).' },
  { id: 'milk', baby: true, part: 'rule', kind: 'chips', label: 'Bottle usually', def: 'breast', choices: [['breast', 'Breast milk'], ['other', 'Formula'], ['ask', 'Ask each time']],
    note: 'What the Bottle part of the Feed card picks first. Formula skips the bag list.' },
  { id: 'mode', part: 'rule', kind: 'chips', label: 'Bottle', def: 'timer', choices: [['timer', 'Timer'], ['amount', 'Just the amount']],
    note: 'Just the amount: saves the amount and the time in one tap, no start and stop.' },
  { id: 'usual', baby: true, part: 'rule', kind: 'chips', label: 'Usual amount', def: 0, choices: () => [[0, 'Last bottle'], ...[60, 90, 120].map(n => [n, vol(n)])],
    note: 'Where the amount starts. Change it as the baby grows.' },
  // Formula (Dec 20 2026): the formulas themselves are saved like diaper types (ftypes.js); these say what shows.
  { id: 'fline', part: 'rule', sec: 'formula', kind: 'switch', label: '"Formula used" line', def: true,
    note: 'The formula in use, on the Feed card when the bottle is Formula. Saved on every formula bottle, like Diaper used.' },
  { id: 'fscoops', part: 'rule', sec: 'formula', kind: 'switch', label: 'Scoops for the amount', def: true,
    note: '"About 2 scoops" under the amount, from the formula\'s own scoop size (powder only).' },
  { id: 'useby', part: 'extra', sec: 'formula', kind: 'switch', label: 'Formula use-by line', def: true,
    note: '"Use by 15:20" on a formula bottle: within 2 hours of making, 1 hour once the baby starts (CDC). Turns amber, never blocks.' },
  { id: 'tin', part: 'extra', sec: 'formula', kind: 'switch', label: 'Opened tin reminder', def: false,
    note: '"Opened a new tin" on the Formula used card; use it within 1 month (CDC). Amber 3 days before, never blocks.' },
  { id: 'fmanage', part: 'extra', sec: 'formula', kind: 'html', html: () => FT.manageRow() },
  { id: 'target', part: 'extra', kind: 'switch', label: 'Daily total target', def: false,
    note: '"540 of ~650 ml" in Today\'s totals, from the last weight (about 150 ml per kg a day in the early months). A guide, never red.' },
], [
  { key: 'show', title: 'Show', scope: 'P' }, { key: 'rule', title: 'How it works', scope: 'B' },
  { key: 'formula', title: 'Formula', scope: 'B' }, { key: 'extra', title: 'Extras', scope: 'B' },
]);
// Where the Feed card's bottle starts: the milk this family usually gives ('ask' = nothing picked yet).
export const usualSource = () => { const m = opt('bottle', 'milk'); return m === 'ask' ? null : m; };
// Daily total target: about 150 ml per kg a day, from the latest weight (null without one).
export function dayTarget(growth = S.growth || []) {
  const w = growth.filter(g => !g.deleted && g.weightG > 0).sort((a, b) => b.start - a.start)[0];
  return w ? Math.round((w.weightG / 1000) * 150 / 10) * 10 : null;
}

// Not from stock: source 'other' (shown as Formula since Dec 2026; it was "Other" from Nov 2026, and the stored
// value 'formula' before that). Both values mean the same.
export const isOther = e => e.source === 'other' || e.source === 'formula';
function bottleSource(e) {
  if (isOther(e)) return e.fname ? ` · ${esc(e.fname)}` : ' · formula';
  if (e.uses?.length) return ` · ${e.uses.map(u => u.code).join(' + ')}`;
  return '';
}
function bottleWhat(e) {
  if (e.end == null) return `Bottle feeding… · ${vol(e.preparedMl ?? e.ml ?? 0)}${bottleSource(e)}`;
  const timed = e.preparedMl != null && e.end > e.start ? ` · ${dur(e.end - e.start)}` : '';
  const left = e.leftoverMl > 0 ? ` (${vol(e.leftoverMl)} left over)` : '';
  return `Bottle · ${vol(e.ml || 0)}${left}${timed}${bottleSource(e)}`;
}

// Keep typed values when the feed card redraws (a tap, or a change from the other phone).
export function keepFeedInputs() {
  if (S.sheet.showNote) S.sheet.note = readNote();
  S.sheet.keepExtra?.(); // the Past feed form's own boxes
  if (S.sheet.stopping) readLeftover();
}
// Closing the card while a bottle runs saves a changed note.
export function saveRunningBottleNote(sh) {
  if (!sh.runningId) return;
  const e = all().find(x => x.id === sh.runningId), note = readNote(), askDoc = readAsk();
  if (e && e.end == null && (note !== (e.note || '') || askDoc !== !!e.askDoc)) db.saveEntry(e.id, { note, askDoc });
  const mile = readMile(); if (e && e.end == null && (mile.on || e.mileId)) hooks.linkMile(e, mile, note);
}
// The Feed card (shared with Breast Feeding).
export const feedSheet = { body: () => feedBody(), keep: () => keepFeedInputs(), close: sh => saveRunningBottleNote(sh) };

// Bottle settings → "Same as last bottle" row (this phone, off at first): the last finished bottle, again in one tap.
// Formula starts at once (or saves, with Just the amount), with today's formula; breast milk needs its bags picked,
// so it opens the Bottle part with the same amount.
export function lastBottle(list = all()) {
  return list.find(e => L.isBottle(e) && !e.deleted && e.end != null && (e.preparedMl ?? e.ml) > 0) || null;
}
// Persona round 3 (Sergio: yes): the row also shows by itself once the last 3 bottles were the same (same milk, same
// amount), with a small Hide (this phone). The amount comes first: the formula's name cut it off.
const bottleKey = e => `${isOther(e) ? `f:${e.ftype || e.fname || ''}` : 'b'}:${e.preparedMl ?? e.ml}`;
export function sameRun(list = all()) {
  const last3 = list.filter(e => L.isBottle(e) && !e.deleted && e.end != null && (e.preparedMl ?? e.ml) > 0).slice(0, 3);
  return last3.length === 3 && last3.every(e => bottleKey(e) === bottleKey(last3[0]));
}
export function sameRow() {
  if (!isOn('bottle')) return '';
  const ticked = !!opt('bottle', 'same'), auto = !ticked && !store.get('sameHidden') && sameRun();
  if (!ticked && !auto) return '';
  const e = lastBottle(); if (!e) return '';
  const ml = e.preparedMl ?? e.ml, other = isOther(e), name = other ? (FT.current() ? FT.typeLabel(FT.current()) : e.fname || 'Formula') : 'Breast milk';
  const go = !other ? 'Pick bags ›' : opt('bottle', 'mode') === 'amount' ? '💾 Save' : '▶ Start';
  return `<div class="same-row" title="${esc(name)}"><span class="m">↻ Same as last · ${vol(ml)}</span><button class="btn primary" data-act="samebottle">${go}</button></div>
    ${auto ? '<p class="fine same-why">Shown because your last 3 bottles were the same. <button class="linkbtn" data-act="samehide">Hide</button></p>' : ''}`;
}
// Ask once (this phone): Milk stock and Pumping both off, bottles still start on Breast milk → offer Formula (both phones).
function askFormula() {
  if (!isOn('bottle') || isOn('pumping') || isOn('milkstock') || opt('bottle', 'milk') !== 'breast' || store.get('formulaAsked')) return;
  store.set('formulaAsked', 1);
  confirmBox('Milk stock and Pumping are off. Start bottles on Formula from now on?', 'Yes, Formula', () => {
    setOpt('bottle', 'milk', 'other');
    if (S.sheet?.kind === 'feed') { S.sheet.source = 'other'; drawSheet(); }
  }, { sub: 'For both phones. You can still pick Breast milk on any bottle.', no: 'Not now' });
}
function sameBottle() {
  const e = lastBottle(); if (!e) return;
  keepFeedInputs();
  const sh = S.sheet; sh.target = e.preparedMl ?? e.ml; sh.source = isOther(e) ? 'other' : 'breast'; sh.coloOpen = false;
  if (sh.source === 'other') return startBottle();
  sh.bottleOpen = true; sh.picks = []; drawSheet();
}

export function bottlePanel() {
  const sh = S.sheet;
  const srcChips = `<div class="seg src"><button class="chip ${sh.source === 'breast' ? 'on' : ''}" data-src="breast">Breast milk</button>
    <button class="chip ${sh.source === 'other' ? 'on' : ''}" data-src="other">Formula</button></div>`;
  if (!sh.source) return `${srcChips}<p class="fine">Pick Breast milk or Formula.</p>`; // Bottle settings → Ask each time
  const target = `<div class="amount"><div class="top"><span class="label">${sh.source === 'other' ? (sh.past ? 'Made' : 'Amount') : sh.past ? 'Amount' : 'Target'}</span>
      <div class="stepper"><button data-step="target:-10">−</button><span class="val">${vol(sh.target)}</span><button data-step="target:10">+</button></div></div></div>`;
  if (sh.source === 'other') {
    const use = opt('bottle', 'useby') && !sh.past ? `<p class="fine">Formula: use within 2 h of making it, 1 h once the baby starts.</p>` : '';
    return `${srcChips}${FT.lineHtml(FT.current())}${target}${FT.panelLines(sh.target)}${use}`;
  }
  return `${srcChips}${target}${bagList()}`;
}
// The bag list for a breast-milk bottle. Tapping a bag picks it (taking only what's still needed);
// a picked bag gets − / + to change how much comes from it. Tap the bag again to unpick it.
function bagList() {
  const sh = S.sheet;
  const live = new Set(S.milk.filter(L.inStock).map(p => p.id));
  sh.picks = (sh.picks || []).filter(x => live.has(x.id)); // a bag used up on the other phone drops out
  const feedAt = sheetStart(), w = L.timeWindow(feedAt);
  const rows = L.bottleStock(S.milk, feedAt);
  const selected = L.pickedMl(sh.picks);
  const counter = `<p class="counter ${selected >= sh.target ? '' : 'off'}" id="bottle-count">${volNum(selected)} of ${vol(sh.target)} selected${selected >= sh.target ? ' ✓' : ''}</p>`;
  if (!rows.length) return `<p class="fine">No milk in the fridge or at room temperature. Defrost a bag in Milk stock, or switch to Formula.</p>${counter}`;
  let html = '', group = null;
  for (const { p, same, expired, defrosting } of rows) {
    const g = expired ? 'expired' : defrosting ? 'defrosting' : same ? 'same' : 'other';
    if (g !== group) {
      group = g;
      html += `<div class="section-label">${g === 'same' ? `Pumped in the ${L.WINDOWS[w].toLowerCase()} · use first` : g === 'other' ? 'Other times of day' : g === 'defrosting' ? `Defrosting · not ready yet (tap to use now)` : 'Expired · check before using'}</div>`;
    }
    const pick = sh.picks.find(x => x.id === p.id);
    const pf = L.milkFlag(p);
    const extra = pick ? `<span class="num-in take-in"><button data-bstep="${p.id}:-5" aria-label="Less">−</button><b>${vol(pick.ml)}</b><button data-bstep="${p.id}:5" aria-label="More">+</button></span>` : '';
    const dc = defrostClass(p);
    html += `<div class="milkpick ${pick ? 'on' : ''} ${expired ? 'expired' : pf} ${dc}">
      <button class="milkrow ${pick ? 'on' : ''} ${pf} ${dc}" ${defrosting ? `data-usenow="${p.id}"` : `data-pick="${p.id}"`}>
        <span class="code">${esc(p.code)}</span>
        <span class="mid"><b>${p.left === p.ml ? vol(p.left) : `${volNum(p.left)} of ${vol(p.ml)}`}</b> · ${PLACE[p.place]} · ${L.WINDOWS[L.timeWindow(p.pumpedAt)]}
          <small>${defrosting ? `<b class="ready-in">ready in ${dur(L.readyAt(p) - Date.now())}</b> · ` : ''}pumped ${shortDate(p.pumpedAt)}, ${clock(p.pumpedAt)} · ${expired ? '<b class="exp-red">Expired · check before using</b>' : untilText(L.milkExpiry(p))}</small></span></button>${extra}</div>`;
  }
  return `${html}${counter}`;
}
export function startBottleButton() {
  const sh = S.sheet, ok = L.canStartBottle(sh.source, sh.target, sh.picks || []);
  const short = sh.target - L.pickedMl(sh.picks || []);
  const amount = opt('bottle', 'mode') === 'amount'; // Bottle settings → Just the amount
  return `<button class="save bottle-go" data-act="startbottle" ${ok ? '' : 'disabled'}>${amount ? `💾 Save bottle · ${vol(sh.target)}` : '▶ Start bottle feeding'}</button>
    ${ok ? '' : `<p class="fine center">${!sh.source ? 'Pick Breast milk or Formula first.' : sh.source === 'other' ? 'Set how much formula was made first.' : `Pick ${vol(short)} more from the bags to start.`}</p>`}`;
}
// Pressing Stop freezes the timer: the moment is saved on the bottle as stoppedAt (so the other phone
// and the home screen freeze too) and becomes the end time on Save. Back clears it and the timer carries on.
// Stopped: how long it lasted in words ("18 min"), so it can't be read as a time of day.
export const bottleClock = e => e.stoppedAt
  ? `<span>${dur(e.stoppedAt - e.start)}</span>`
  : `<span data-timer="${e.start}">${clockTimer(Date.now() - e.start)}</span>`;
// Formula safety (CDC): once the baby starts drinking, finish within 1 hour, then throw away what's left.
// Amber after the hour. Only for formula bottles while they're open.
const FORMULA_MS = L.HOUR;
function formulaLine(e) {
  if (!isOther(e) || !opt('bottle', 'useby')) return ''; // Bottle settings → Formula use-by line
  const until = e.start + FORMULA_MS, over = (e.stoppedAt ?? Date.now()) > until;
  return `<p class="formula-safe ${over ? 'over' : ''}">${over ? '⚠️ Over 1 h since the formula feed started: throw away what\'s left.' : `Formula: use within 1 h of starting · until ${clock(until)}. Throw away leftovers.`}</p>`;
}
export function runningBottleBody(e) {
  const sh = S.sheet;
  sh.runningId = e.id;
  if (sh.showNote == null || sh.noteFor !== e.id) { sh.noteFor = e.id; sh.note = e.note || ''; sh.showNote = !!e.note; sh.askDoc = !!e.askDoc; Object.assign(sh, mileState(e)); }
  if (sh.stopping == null) sh.stopping = !!e.stoppedAt; // reopened while stopped: straight to the leftover step
  const prepared = e.preparedMl ?? e.ml ?? 0;
  const from = isOther(e) ? 'Formula' : (e.uses || []).map(u => `${vol(u.ml)} from ${esc(u.code)}`).join(' + ') || 'Breast milk';
  const info = `<div class="bottle-running"><div class="label">🍼 Bottle feeding</div>
      <div class="clock ${e.stoppedAt ? 'stopped' : ''}">${bottleClock(e)}</div>
      <div class="fine">${e.stoppedAt ? `Stopped at ${clock(e.stoppedAt)} · ` : ''}${vol(prepared)} prepared · ${from}<br>started ${clock(e.start)} · target ${vol(e.targetMl ?? prepared)}</div>${formulaLine(e)}</div>`;
  if (!sh.stopping) return `${info}${noteBlock()}
    <button class="save stop-feeding" data-act="stopbottle">⏹ Stop feeding</button>`;
  sh.leftover ??= 0;
  const eaten = L.bottleResult(prepared, sh.leftover).ml;
  return `${info}
    <div class="amount"><div class="top"><span class="label">Left over, thrown away</span>
      <span class="num-in big"><button data-lstep="-5">−</button><input type="number" inputmode="decimal" min="0" step="${volUnit() === 'oz' ? 0.5 : 1}" id="leftover" value="${volNum(sh.leftover)}"><span>${volUnit()}</span><button data-lstep="5">+</button></span></div>
      <p class="fine" id="eaten" style="margin:8px 0 0">Baby ate <b>${vol(eaten)}</b> of ${vol(prepared)}.</p></div>
    ${noteBlock()}
    <div class="btn-row"><button class="btn" data-act="stopback">Back</button><button class="btn primary" data-act="savebottle">Save</button></div>`;
}
function readLeftover() {
  const el = $('#leftover');
  // An untouched box keeps the ml exactly (no rounding drift through oz).
  if (el && el.value !== String(volNum(S.sheet.leftover || 0))) S.sheet.leftover = Math.max(0, volIn(el.value) || 0);
  return S.sheet.leftover ?? 0;
}
function startBottle() {
  const sh = S.sheet;
  if (!L.canStartBottle(sh.source, sh.target, sh.picks || [])) return;
  const startAt = sheetStart(), note = readNote(), askDoc = readAsk(), mile = readMile(), source = sh.source === 'other' ? 'other' : 'breast';
  const uses = source === 'breast' ? sh.picks.map(x => {
    const p = S.milk.find(m => m.id === x.id);
    return { id: x.id, code: p.code, ml: x.ml, place: p.place, pumpedAt: p.pumpedAt, window: L.timeWindow(p.pumpedAt) };
  }) : [];
  const preparedMl = source === 'breast' ? L.pickedMl(uses) : sh.target;
  const backdated = Date.now() - startAt > L.MIN;
  // The card stays open (the running bottle shows in it). A breast side still running stops: bottle instead.
  const of = L.openFeed(all()); if (of?.running) db.saveEntry(of.running.id, { end: Date.now() });
  if (opt('bottle', 'mode') === 'amount') { // Just the amount: a finished bottle, all of it drunk
    closeSheet();
    logEntry({ type: 'feed', kind: 'bottle', start: startAt, end: startAt, note, askDoc, mile, source, uses, targetMl: sh.target, preparedMl, ml: preparedMl,
      leftoverMl: 0, window: L.timeWindow(startAt), more: source === 'other' ? FT.stamp() : {} }, { toastText: `Bottle · ${vol(preparedMl)} saved${backdated ? ` at ${clock(startAt)}` : ''}`, extra: () => [] });
    return;
  }
  sh.bottleOpen = false; sh.note = ''; sh.showNote = false;
  logEntry({ type: 'feed', kind: 'bottle', start: startAt, note, askDoc, mile, source, uses, targetMl: sh.target, preparedMl, ml: preparedMl,
    leftoverMl: null, window: L.timeWindow(startAt), more: { open: true, ...(source === 'other' ? FT.stamp() : {}) } },
    { toastText: `Bottle started · ${vol(preparedMl)}${backdated ? ` at ${clock(startAt)}` : ''}`, extra: () => [] });
}
function saveBottle() {
  const sh = S.sheet, e = all().find(x => x.id === sh.runningId);
  if (!e) return closeSheet();
  const prepared = e.preparedMl ?? e.ml ?? 0;
  const { ml, leftoverMl } = L.bottleResult(prepared, readLeftover());
  const end = Math.max(e.stoppedAt ?? Date.now(), e.start), note = readNote(), askDoc = readAsk();
  db.saveEntry(e.id, { end, ml, leftoverMl, note, askDoc });
  const mile = readMile(); if (mile.on || e.mileId) hooks.linkMile(e, mile, note);
  sh.runningId = null;
  const of = L.openFeed(all()), parts = of ? of.parts : [];
  for (const p of parts) db.saveEntry(p.id, { open: false }); // Save also ends the whole feed
  closeSheet();
  buzz();
  const sides = of ? [of.left && `Left ${dur(of.left)}`, of.right && `Right ${dur(of.right)}`].filter(Boolean) : [];
  toast(sides.length ? `${sides.join(' + ')} + bottle ${vol(ml)} saved` : `Bottle · ate ${vol(ml)}${leftoverMl ? `, ${vol(leftoverMl)} thrown away` : ''} · ${dur(end - e.start)}`, [
    { label: 'Undo', fn: () => { db.saveEntry(e.id, { end: null, ml: prepared, leftoverMl: null }); for (const p of parts) db.saveEntry(p.id, { open: true }); } }, // stays stopped, leftover step again
    { label: 'Edit', fn: () => openEdit(e.id) },
  ]);
}

// How feed records (breast, bottle, and pumps logged before Pump had its own button) look in the edit card.
export function feedEdit(d) {
  const timed = L.isBottle(d) && d.preparedMl != null; // bottles from Nov 2026 on have a timer
  const milkInfo = d.kind === 'bottle' && d.uses?.length
    ? `<p class="fine">Took ${d.uses.map(u => `${vol(u.ml)} from ${esc(u.code)}`).join(', ')}. Changing amounts here doesn't change the stock; deleting puts the milk back.</p>`
    : d.kind === 'bottle' && isOther(d) ? (FT.lineOn() ? FT.lineHtml(FT.types().find(t => t.id === d.ftype) || (d.fname ? { brand: d.fname } : null), 'data-ftedit="1"') : '<p class="fine">Formula (not from stock)</p>') : '';
  const bottleFields = timed ? `<p class="fine">Target ${d.targetMl != null ? vol(d.targetMl) : '–'} · prepared ${vol(d.preparedMl)}${d.window ? ` · ${L.WINDOWS[d.window]}` : ''}</p>
    <label class="field"><span>Left over, thrown away (${volUnit()})</span><input type="number" inputmode="decimal" min="0" step="any" id="ed-leftover" value="${volNum(d.leftoverMl ?? 0)}"></label>
    <p class="fine">Baby ate ${vol(L.bottleResult(d.preparedMl, d.leftoverMl).ml)}.</p>` : '';
  return {
    title: 'Edit feed',
    kinds: [['left', 'Left'], ['right', 'Right'], ['bottle', 'Bottle'], ...(d.kind === 'pump' ? [['pump', 'Pump']] : [])],
    hasEnd: L.isBreast(d) || timed,
    hasMl: (d.kind === 'bottle' || d.kind === 'pump') && !timed,
    extra: milkInfo + bottleFields,
    keys: ['ftype', 'fname', 'fkind'],
    beforeSave(x) {
      const t = L.isBottle(x) && x.preparedMl != null;
      if (!L.isBreast(x) && !t) x.end = x.start;
      if (t) x.window = L.timeWindow(x.start);
    },
  };
}

export default {
  id: 'bottle', name: 'Bottle feeding', emoji: '🍼', group: 'Activities', defaultOn: true,
  about: 'Bottles from the milk stock or formula, with a timer and what was left over.',
  owns: e => L.isBottle(e),
  filter: ['feed', '🍼 Feed', 10], // one Feed chip for breast and bottle, as in V1
  describe: e => ({ ic: '🍼', what: bottleWhat(e) }),
  edit: feedEdit,
  tile: ctx => feedTile(ctx),
  button: ctx => feedButton(ctx),
  // Bottle settings → Daily total target (an Extra): "540 of ~650 ml".
  today: ctx => { const goal = opt('bottle', 'target') ? dayTarget() : null;
    return [feedsToday(ctx), ctx.totals.bottleMl || goal ? { order: 20, html: `<b>${volNum(ctx.totals.bottleMl)}</b><span>${goal ? `of ~${vol(goal)}` : volUnit()} bottle</span>` } : null]; },
  options,
  sheets: { feed: feedSheet, ...FT.sheets },
  watch: FT.watch,
  // A running bottle opens its card instead of the edit card.
  openRecord: e => (e.end == null ? (openSheet('feed', { source: usualSource(), picks: [], showNote: null }), true) : false),
  actions: {
    feed: () => { openSheet('feed', { source: usualSource(), picks: [], bottleOpen: false, showNote: null, target: opt('bottle', 'usual') || undefined }); askFormula(); },
    samehide: () => { store.set('sameHidden', 1); drawSheet(); toast('Hidden on this phone · turn it on in Bottle feeding settings', []); },
    bottle: () => { keepFeedInputs(); S.sheet.bottleOpen = !S.sheet.bottleOpen; if (S.sheet.bottleOpen) S.sheet.coloOpen = false; drawSheet(); },
    startbottle: () => startBottle(),
    samebottle: () => sameBottle(),
    stopbottle: () => {
      keepFeedInputs(); const at = Date.now(), id = S.sheet.runningId;
      S.entries = S.entries.map(e => (e.id === id ? { ...e, stoppedAt: at } : e)); // freeze on screen at once
      db.saveEntry(id, { stoppedAt: at }); S.sheet.stopping = true; S.sheet.leftover = 0; buzz();
      if (!opt('bottle', 'leftover')) return saveBottle(); // Bottle settings → no "left over" question: all of it drunk
      drawSheet();
    },
    stopback: () => {
      keepFeedInputs(); const id = S.sheet.runningId;
      S.entries = S.entries.map(e => (e.id === id ? { ...e, stoppedAt: null } : e));
      db.saveEntry(id, { stoppedAt: null }); S.sheet.stopping = false; drawSheet();
    },
    savebottle: () => saveBottle(),
    ...FT.actions,
  },
  tap(ds, list, h = {}) {
    if (ds.ftedit) { h.readEditInputs?.(); FT.openPicker(); return true; }
    if (ds.step) {
      const [k, d] = ds.step.split(':');
      keepFeedInputs();
      S.sheet[k] = Math.max(0, S.sheet[k] + stepMl(+d));
      drawSheet(); return true;
    }
    if (FT.tap(ds)) return true;
    if (ds.src) { keepFeedInputs(); S.sheet.source = ds.src; drawSheet(); return true; }
    if (ds.pick) {
      keepFeedInputs();
      const sh = S.sheet, p = S.milk.find(x => x.id === ds.pick);
      if (!p) { drawSheet(); return true; }
      if (sh.picks.some(x => x.id === p.id)) sh.picks = sh.picks.filter(x => x.id !== p.id);
      else sh.picks.push({ id: p.id, ml: L.takeFrom(p.left, sh.target, L.pickedMl(sh.picks)) });
      drawSheet(); return true;
    }
    if (ds.bstep) {
      keepFeedInputs();
      const [id, d] = ds.bstep.split(':'), x = S.sheet.picks.find(y => y.id === id), p = S.milk.find(m => m.id === id);
      if (x && p) x.ml = Math.max(1, Math.min(p.left, x.ml + stepMl(+d)));
      drawSheet(); return true;
    }
    if (ds.lstep) { keepFeedInputs(); S.sheet.leftover = Math.max(0, (S.sheet.leftover || 0) + stepMl(+ds.lstep)); drawSheet(); return true; }
    return false;
  },
  // Typing the left-over ml updates "Baby ate" without a redraw.
  input(ev) {
    if (S.sheet?.kind !== 'feed' || ev.target.id !== 'leftover') return false;
    const e = all().find(x => x.id === S.sheet.runningId), prepared = e ? e.preparedMl ?? e.ml ?? 0 : 0;
    const r = L.bottleResult(prepared, readLeftover());
    const el = $('#eaten'); if (el) el.innerHTML = `Baby ate <b>${vol(r.ml)}</b> of ${vol(prepared)}.${r.leftoverMl !== S.sheet.leftover ? ' (left over can\'t be more than prepared)' : ''}`;
    return true;
  },
};
