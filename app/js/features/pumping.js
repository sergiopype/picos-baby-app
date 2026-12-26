// Pumping: tap once to start a session timer, tap again to stop it and fill in the Pump page
// (ml and minutes per breast, then the bags: Add storage details or Combine all). Saving makes the
// bags in Milk Stock. With bag codes on (Milk stock settings → Code, this phone) a "Pump saved" page shows the codes
// to write on the bags; with codes off there is nothing to write, so the card just closes with a pop-up (Sergio, Dec 20).
// Records: type 'pumpsession' (running or stopped, not saved yet) and type 'pump' (one per breast).
// Pumps logged before Pump had its own button are type 'feed', kind 'pump'.

import { vol, volNum, volUnit, volIn, stepMl, mlText } from '../units.js';
import * as db from '../db.js';
import * as L from '../logic.js';
import {
  S, $, store, esc, dur, hm, shortDate, agoLong, clock, clockTimer, side, navRow, buzz, toast, logEntry, closeSheet, drawSheet, openSheet,
  noteBlock, readNote, readAsk, all, alertBox, whoTag, PLACE, CONTAINER, pastLink, pastBanner, timeChips, sheetStart, cancelLink, cancelRecords,
} from '../core.js';
import { feedEdit } from './bottle.js';
import { coloActive, doneRecord } from './colostrum.js';
import { defineOptions, opt } from '../opts.js';
import { pageTop } from './kit.js';
import { codeFormat } from '../stockrows.js';
import { hoWhen } from '../blocks.js';

// Settings (opts.js). Usual place and container stay this phone's (they follow the last bags saved).
// "Total only": the Pump page has one amount (Left + Right), saved as one record, kind 'both'.
export const options = defineOptions('pumping', [
  { id: 'strip', part: 'show', kind: 'tick', label: 'Show the running timer on every page', def: false,
    note: 'Off Today: one slim strip above the tab bar (or at the bottom of a page) while a pump runs, so it is not forgotten. Tap it to go back to Today.' },
  { id: 'place', part: 'rule', scope: 'P', kind: 'chips', label: 'Usually goes to', get: () => store.get('pumpPlace') || 'fridge', set: v => store.set('pumpPlace', v),
    choices: ['room', 'fridge', 'freezer'].map(v => [v, PLACE[v]]), note: 'Where a new bag starts. It follows the last bags you saved.' },
  { id: 'container', part: 'rule', scope: 'P', kind: 'chips', label: 'Usually in', get: () => store.get('pumpContainer') || 'bag', set: v => store.set('pumpContainer', v),
    choices: ['bag', 'bottle'].map(v => [v, CONTAINER[v]]) },
  { id: 'amounts', part: 'rule', kind: 'chips', label: 'Amounts', def: 'lr', choices: [['lr', 'Left and right'], ['total', 'Total only']],
    note: 'Total only: one amount for both sides. Left and right is for watching the supply per side.' },
  { id: 'again', part: 'extra', kind: 'switch', label: '"Pump again around" hint', def: false, note: 'A quiet "next ~16:30" on the Pump button.' },
  { id: 'againGap', part: 'extra', sub: true, kind: 'chips', label: 'From', def: 180, when: () => opt('pumping', 'again'),
    choices: [[0, 'Your pattern'], [120, '2 h'], [180, '3 h'], [240, '4 h']] },
  { id: 'goal', part: 'extra', kind: 'switch', label: 'Pumps per day target', def: false, note: '"5 of 8 today" in Today\'s totals. Useful for exclusive pumping early on.' },
  { id: 'goalN', part: 'extra', sub: true, kind: 'chips', label: 'Pumps a day', def: 8, when: () => opt('pumping', 'goal'), choices: [6, 7, 8, 9, 10].map(n => [n, String(n)]) },
  { id: 'trend', part: 'extra', kind: 'switch', label: 'Pump output trend', def: false, note: 'A row on Reports: how much was pumped each day, last 7 days.' },
  { id: 'wash', part: 'extra', kind: 'switch', label: 'Wash parts check', def: false, note: 'A small Daily check card on Today. Tap it once the parts are washed; it starts again each day.' },
]);
const totalOnly = () => opt('pumping', 'amounts') === 'total';

// Pump sessions (one start each, both sides share it), oldest first.
export const pumpStarts = list => [...new Set(list.filter(e => e.type === 'pump' || (e.type === 'feed' && e.kind === 'pump')).map(e => e.start))].sort((a, b) => a - b);
export function pumpAgainAt(list, gapMin, now = Date.now()) {
  const starts = pumpStarts(list), last = starts.at(-1);
  if (last == null) return null;
  if (gapMin > 0) return last + gapMin * L.MIN;
  const recent = starts.filter(t => t > now - 3 * L.DAY), gaps = recent.slice(1).map((t, i) => t - recent[i]).sort((a, b) => a - b);
  return gaps.length >= 3 ? last + gaps[Math.floor(gaps.length / 2)] : null;
}
export const pumpsToday = (list, now = Date.now()) => pumpStarts(list).filter(t => t >= L.startOfDay(now)).length;
// ml pumped per day, the last n days (today last).
export function pumpByDay(list, n = 7, now = Date.now()) {
  const days = []; let d = L.startOfDay(now) - (n - 1) * L.DAY;
  for (let i = 0; i < n; i++, d = L.nextDay(d)) days.push({ day: d, ml: L.dayTotals(list, d, L.nextDay(d), now).pumpMl });
  return days;
}

// Tap 1 starts a session timer (no card). Tap 2 stops it and opens the card, where each breast gets
// its ml, its own minutes and its bags. Closing the card without saving keeps the session as
// "Finish pump" so nothing is lost.
function pumpTap() {
  const ps = L.openPumpSession(all());
  if (!ps) {
    const id = logEntry({ type: 'pumpsession' }, { toastText: 'Pumping started', extra: () => [] });
    return id;
  }
  if (ps.end == null) {
    const end = Date.now();
    db.saveEntry(ps.id, { end });
    buzz();
    return openPumpCard({ ...ps, end });
  }
  openPumpCard(ps);
}
function newBag(ml) { return { ml, place: store.get('pumpPlace') || 'fridge', container: store.get('pumpContainer') || 'bag' }; }
// Each side stores its milk separately ("Add storage details") or both sides go into shared bags ("Combine all"),
// never both. Combined bags: the first bag holds whatever the other bags don't, so they always add up to Left + Right.
function openPumpCard(ps) {
  const mins = Math.max(1, Math.round((ps.end - ps.start) / L.MIN));
  const sideState = () => ({ ml: 0, min: mins, bags: [newBag(0)], open: false });
  openSheet('pump', { sessionId: ps.id, pStart: ps.start, pEnd: ps.end, sides: { left: sideState(), right: sideState() },
    combo: { open: false, bags: [newBag(0)] }, note: ps.note || '', showNote: !!ps.note });
}
// Past pump ("+ Past record"): the same Pump page with a Started time on top and no timer. From the Pump page of a
// session that just stopped, it keeps that session (most likely started by mistake) and only changes its times.
// Saved records get manual: true (✍️ Manual input). No time picked = it just finished.
export function openPastPump() {
  const sh = S.sheet;
  if (sh?.kind === 'pump' && !sh.saved) { sh.past = true; sh.startOffset = null; keepPumpNote(); drawSheet(); $('#sheet').scrollTop = 0; return; }
  const sideState = () => ({ ml: 0, min: 15, bags: [newBag(0)], open: false });
  const now = Date.now();
  openSheet('pump', { past: true, sessionId: null, pStart: now - 15 * L.MIN, pEnd: now, sides: { left: sideState(), right: sideState() },
    combo: { open: false, bags: [newBag(0)] }, startOffset: null });
}
function keepPumpNote() { if (S.sheet.showNote) S.sheet.note = readNote(); }
// A past pump's times: the picked start (or "just finished"), and as long as its longest side.
function pastTimes(sh) {
  const mins = Math.max(0, ...['left', 'right'].filter(k => sh.sides[k].ml > 0).map(k => sh.sides[k].min || 0));
  const start = sh.startOffset != null ? sheetStart() : Date.now() - mins * L.MIN;
  return { pStart: start, pEnd: start + mins * L.MIN };
}
const pumpTotal = sh => sh.sides.left.ml + sh.sides.right.ml;
const pumpMode = sh => (sh.combo.open ? 'combined' : sh.sides.left.open || sh.sides.right.open ? 'separate' : null);
// The first combined bag is the rest of the total.
function fixCombo(sh) {
  const total = pumpTotal(sh), bags = sh.combo.bags;
  let rest = bags.slice(1).reduce((a, b) => a + (b.ml || 0), 0);
  for (let i = bags.length - 1; i > 0 && rest > total; i--) { const cut = Math.min(bags[i].ml, rest - total); bags[i].ml -= cut; rest -= cut; }
  bags[0].ml = total - rest;
}
function pumpProblem(sh) {
  const mode = pumpMode(sh);
  if (mode === 'combined') return mlText(L.comboProblem(sh.combo.bags));
  if (mode === 'separate') return mlText(['left', 'right'].map(k => sh.sides[k].open && L.sideProblem(sh.sides[k]) && `${side(k)}: ${L.sideProblem(sh.sides[k])}`).filter(Boolean)[0] || null);
  return null;
}
const pumpHint = (sh, total) => !total ? `Add the ${volUnit()} for at least one side.`
  : !pumpMode(sh) ? (bothSides(sh) ? 'Choose Add storage details or Combine all.' : 'Choose Add storage details.') : (codesOn() ? 'The codes to write on the bags show after saving.' : 'Saving puts the bags in Milk stock.');
const placeChips = (b, attr) => `<div class="seg">${['room', 'fridge', 'freezer'].map(v => `<button class="chip ${b.place === v ? 'on' : ''}" ${attr('place', v)}>${PLACE[v]}</button>`).join('')}</div>
      <div class="seg" style="margin-top:6px">${['bag', 'bottle'].map(v => `<button class="chip ${b.container === v ? 'on' : ''}" ${attr('cont', v)}>${CONTAINER[v]}</button>`).join('')}</div>`;
// With Combine all chosen, each side folds into one slim line ("Left 30 ml · 8 min") so only the
// combined storage stays open. Tapping the line opens that side again to change its numbers.
function pumpSideBlock(k, label = side(k)) {
  const sd = S.sheet.sides[k];
  if (S.sheet.combo.open && !sd.peek) {
    return `<button class="pside-slim" data-ppeek="${k}" aria-label="Change ${side(k)}"><span class="label">${side(k)}</span>
      <span>${sd.ml > 0 ? `<b>${vol(sd.ml)}</b> · ${sd.min} min` : 'not pumped'}</span><span class="edit">✎</span></button>`;
  }
  const many = sd.bags.length > 1;
  const assigned = sd.bags.reduce((a, b) => a + (b.ml || 0), 0);
  const bag = (b, i) => `<div class="bag">
      <div class="bag-top"><b>${many ? `Bag ${i + 1}` : 'Storage'}</b>
        ${many ? `<span class="num-in"><button data-pstep="${k}.bags.${i}.ml:-5">−</button><input type="number" inputmode="decimal" min="0" step="any" data-pin="${k}.bags.${i}.ml" value="${volNum(b.ml || 0)}"><span>${volUnit()}</span><button data-pstep="${k}.bags.${i}.ml:5">+</button></span>
          <button class="rm" data-rmbag="${k}:${i}" aria-label="Remove bag">✕</button>` : ''}</div>
      ${placeChips(b, (w, v) => `data-p${w}="${k}:${i}:${v}"`)}
    </div>`;
  const left = sd.ml - assigned;
  return `<div class="amount pside ${sd.ml > 0 ? 'on' : ''}"><div class="top"><span class="label">${label}</span>
      <span class="num-in big"><button data-pstep="${k}.ml:-5">−</button><input type="number" inputmode="decimal" min="0" step="any" data-pin="${k}.ml" value="${volNum(sd.ml)}"><span>${volUnit()}</span><button data-pstep="${k}.ml:5">+</button></span></div>
    ${sd.ml > 0 ? `<div class="top" style="margin-top:8px"><span class="fine" style="margin:0">Minutes</span>
      <span class="num-in"><button data-pstep="${k}.min:-1">−</button><input type="number" inputmode="numeric" min="0" data-pin="${k}.min" value="${sd.min}"><span>min</span><button data-pstep="${k}.min:1">+</button></span></div>
      <button class="storebtn ${sd.open ? 'on' : ''}" data-pstore="${k}" aria-expanded="${sd.open}">Add storage details<span>${sd.open ? '▴' : '▾'}</span></button>
      ${sd.open ? `${sd.bags.map(bag).join('')}
      ${many ? `<p class="counter ${left ? 'off' : ''}" id="cnt-${k}">${left > 0 ? `${vol(left)} still to put in a bag` : left < 0 ? `${vol(-left)} too many` : 'All milk in bags ✓'}</p>` : ''}
      <button class="notebtn" data-addbag="${k}">+ Add bag</button>` : ''}` : `<p class="fine" style="margin:6px 0 0">0 ${volUnit()} = not pumped</p>`}
  </div>`;
}
function comboBlock() {
  const sh = S.sheet, c = sh.combo, total = pumpTotal(sh);
  if (!bothSides(sh)) return ''; // Combine all only makes sense with milk on both sides
  const many = c.bags.length > 1;
  const bag = (b, i) => `<div class="bag">
      <div class="bag-top"><b>${many ? `Bag ${i + 1}` : 'Quantity'}</b>
        ${many || i > 0 ? `<span class="num-in"><button data-cstep="${i}:-5">−</button><input type="number" inputmode="decimal" min="0" step="any" data-cin="${i}" value="${volNum(b.ml || 0)}"><span>${volUnit()}</span><button data-cstep="${i}:5">+</button></span>
          <button class="rm" data-crmbag="${i}" aria-label="Remove bag">✕</button>` : `<span class="combo-ml"><b data-cml="0">${volNum(b.ml)}</b> ${volUnit()}</span>`}</div>
      ${placeChips(b, (w, v) => `data-c${w}="${i}:${v}"`)}
    </div>`;
  return `<button class="btn wide storebtn-all ${c.open ? 'on' : ''}" data-act="combine" aria-expanded="${c.open}">Combine all${c.open ? ` · ${vol(total)} ▴` : ' ▾'}</button>
    ${c.open ? `<div class="amount pside on combo"><div class="top"><span class="label">Left + Right</span><span class="label">${vol(total)}</span></div>
      ${c.bags.map(bag).join('')}
      ${many ? '<p class="fine" style="margin:8px 0 0">Bag 1 holds what the other bags don\'t, so the bags always add up to the total.</p>' : ''}
      <button class="notebtn" data-caddbag="1">+ Add bag</button></div>` : ''}`;
}
const bothSides = sh => sh.sides.left.ml > 0 && sh.sides.right.ml > 0;
function pumpBody() {
  const sh = S.sheet;
  if (!bothSides(sh)) sh.combo.open = false;
  sh.needsRedraw = false;
  for (const k of ['left', 'right']) sh.sides[k].shown = sh.sides[k].ml > 0;
  sh.comboShown = bothSides(sh);
  fixCombo(sh);
  const problem = pumpProblem(sh), total = pumpTotal(sh);
  return `<div class="sheet-title"><h2>${sh.past ? 'Past pump' : `Pump · ${dur(sh.pEnd - sh.pStart)}`}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    ${sh.past ? `${pastBanner('. No timer.')}<div class="section-label">When did the pump start?</div>${timeChips()}${sh.startOffset == null ? '<p class="fine" style="margin:-6px 0 8px">No time picked = it just finished.</p>' : ''}` : ''}
    ${totalOnly() ? pumpSideBlock('left', 'Total') : `${pumpSideBlock('left')}${pumpSideBlock('right')}
    ${comboBlock()}`}
    ${noteBlock({ mile: false })}
    <p class="fine" id="pump-problem">${problem || pumpHint(sh, total)}</p>
    <button class="btn primary wide pumpsave" data-act="savepump" ${sh.saving || problem || !total ? 'disabled' : ''}>${sh.saving ? 'Saving…' : `Save · ${vol(total)}`}</button>
    ${sh.past ? '' : pastLink('pastpump', 'pump')}
    ${sh.saved || !sh.sessionId ? '' : cancelLink('discardsession', 'pump')}`;
}
// Number fields in the pump card update the state as you type (no redraw, so the keyboard stays up).
function pumpInput(el) {
  const sh = S.sheet;
  const v = Math.max(0, volIn(el.value) || 0); // typed in this phone's units, kept in ml
  if (el.dataset.cin != null) return setComboMl(sh, +el.dataset.cin, v);
  const path = el.dataset.pin.split('.');
  let o = sh.sides;
  for (const k of path.slice(0, -1)) o = o[k];
  o[path.at(-1)] = v;
  const [k, f] = path;
  if (f === 'ml' && path.length === 2) {
    const sd = sh.sides[k];
    if (sd.bags.length === 1) sd.bags[0].ml = v;
    if ((v > 0) !== !!sd.shown || bothSides(sh) !== !!sh.comboShown) sh.needsRedraw = true; // bags appear/disappear
    fixCombo(sh);
  }
}
// Setting a combined bag: bag 1 takes the difference. Setting bag 1 itself moves the difference to the last bag.
function setComboMl(sh, i, v) {
  const bags = sh.combo.bags, total = pumpTotal(sh);
  if (i === 0) {
    if (bags.length < 2) return fixCombo(sh);
    const last = bags.at(-1), others = bags.slice(1, -1).reduce((a, b) => a + (b.ml || 0), 0);
    last.ml = Math.max(0, total - others - Math.min(v, total - others));
  } else {
    const others = bags.slice(1).reduce((a, b, j) => a + (j + 1 === i ? 0 : b.ml || 0), 0);
    bags[i].ml = Math.min(v, Math.max(0, total - others));
  }
  fixCombo(sh);
}
// Saving with no storage chosen: say so and open Add storage details on each side that has milk.
function needStorage(sh) {
  const missing = ['left', 'right'].filter(k => sh.sides[k].ml > 0 && !sh.sides[k].open);
  if (pumpMode(sh) === 'combined' || !missing.length) return false;
  sh.combo.open = false;
  for (const k of ['left', 'right']) if (sh.sides[k].ml > 0) sh.sides[k].open = true;
  drawSheet();
  // The storage now shows, already filled in (persona pilot: the old text read as "nothing is picked yet").
  alertBox('Check where the milk goes', `${missing.length === 2 || !pumpMode(sh) ? 'Left and Right now show' : `${side(missing[0])} now shows`} where each bag goes, already filled in. Change anything you need, then tap Save again.`);
  return true;
}
// Saves the pump. After Back on the codes page, saving again updates the same records, bags and codes.
async function savePump() {
  const sh = S.sheet;
  if (sh.saving) return;
  sh.note = readNote(); sh.askDoc = readAsk();
  if (needStorage(sh)) return;
  if (sh.past) {
    Object.assign(sh, pastTimes(sh));
    if (sh.pEnd > Date.now() + L.MIN) return toast('That would end in the future. Pick an earlier start.', []);
  }
  sh.saving = true; drawSheet();
  const prev = sh.saved || { entry: {}, milk: [], seq: {} };
  const pool = [...prev.milk];
  const saved = { entry: {}, milk: [], seq: { ...prev.seq } };
  const labels = [], made = [];
  let offline = false;
  // Milk stock settings → Bag codes (both phones): own start, side, place letter. Side off = one count for all bags.
  const fmt = codeFormat();
  const seqFor = async side => {
    const key = fmt.side ? side : `all.${side}`; // side off: each side still gets its own number, from the one count
    if (saved.seq[key]) return saved.seq[key];
    const k = fmt.side ? side : 'all', mine = fmt.side ? 0 : Math.max(0, ...Object.entries(saved.seq).filter(([x]) => x.startsWith('all.')).map(([, n]) => n));
    const r = await db.nextPumpSeq(k, Math.max(L.maxSeq(all())[k], mine));
    offline ||= r.offline;
    return (saved.seq[key] = r.seq);
  };
  const codeOf = (side, seq) => L.pumpCode(side, seq, fmt);
  // Which count a record's number belongs to (L.maxSeq reads them back).
  const seqFields = (side, seq) => (!fmt.side ? { seq: null, lrSeq: null, allSeq: seq } : side === 'both' ? { seq: null, lrSeq: seq, allSeq: null } : { seq, lrSeq: null, allSeq: null });
  const makeBags = (code, bags, sideKey, pumpedAt) => {
    const codes = L.bagCodes(code, bags, fmt.place);
    const portions = bags.map((b, i) => {
      const id = pool.shift() || db.newMilkId();
      db.saveMilk(id, { code: codes[i], pumpCode: code, side: sideKey, place: b.place, container: b.container, ml: b.ml, left: b.ml, pumpedAt,
        thawedAt: null, by: S.me, note: '', deleted: false, discarded: false, createdAt: Date.now() });
      labels.push({ side: sideKey, code: codes[i], place: b.place, container: b.container, ml: b.ml, pumpedAt });
      saved.milk.push(id);
      return id;
    });
    return { portions, bags: bags.map((b, i) => ({ code: codes[i], place: b.place, container: b.container, ml: b.ml })) };
  };
  const sideEnd = k => Math.min(sh.pEnd, sh.pStart + sh.sides[k].min * L.MIN);
  const sidesWithMilk = ['left', 'right'].filter(k => sh.sides[k].ml > 0);
  const saveSide = (k, fields) => {
    const sd = sh.sides[k], id = prev.entry[k] || db.newId();
    db.saveEntry(id, { id, type: 'pump', kind: k, start: sh.pStart, end: sideEnd(k), ml: sd.ml, sessionId: sh.sessionId,
      note: sh.note, ...(sh.askDoc ? { askDoc: true } : {}), ...(sh.past ? { manual: true } : {}), by: S.me, createdAt: Date.now(), deleted: false, color: null, ...fields });
    saved.entry[k] = id;
    made.push({ id, portions: fields.portions });
  };
  if (totalOnly() && !sh.sides.right.ml) { // Pumping settings → Total only: one record for both sides
    const sd = sh.sides.left;
    if (sd.bags.length === 1) sd.bags[0].ml = sd.ml;
    const seq = await seqFor('both'), code = codeOf('both', seq);
    const { portions, bags } = makeBags(code, sd.bags, 'both', sideEnd('left'));
    saveSide('left', { kind: 'both', code, ...seqFields('both', seq), combined: false, combinedMl: null, bags, portions });
    const last = sd.bags.at(-1); store.set('pumpPlace', last.place); store.set('pumpContainer', last.container);
  } else if (pumpMode(sh) === 'combined') {
    fixCombo(sh);
    const seq = await seqFor('both'), code = codeOf('both', seq), total = pumpTotal(sh);
    const { portions, bags } = makeBags(code, sh.combo.bags, 'both', Math.max(...sidesWithMilk.map(sideEnd)));
    for (const k of sidesWithMilk) saveSide(k, { code, ...seqFields('both', seq), combined: true, combinedMl: total, bags, portions });
    const last = sh.combo.bags.at(-1); store.set('pumpPlace', last.place); store.set('pumpContainer', last.container);
  } else {
    for (const k of sidesWithMilk) {
      const sd = sh.sides[k];
      if (sd.bags.length === 1) sd.bags[0].ml = sd.ml;
      const seq = await seqFor(k), code = codeOf(k, seq);
      const { portions, bags } = makeBags(code, sd.bags, k, sideEnd(k));
      saveSide(k, { code, ...seqFields(k, seq), combined: false, combinedMl: null, bags, portions });
      const last = sd.bags.at(-1); store.set('pumpPlace', last.place); store.set('pumpContainer', last.container);
    }
  }
  // Bags and records from the earlier save that aren't needed any more.
  for (const id of pool) db.saveMilk(id, { deleted: true });
  for (const k of ['left', 'right']) if (prev.entry[k] && !saved.entry[k]) db.saveEntry(prev.entry[k], { deleted: true });
  if (sh.sessionId) db.saveEntry(sh.sessionId, { deleted: true });
  buzz();
  const undo = [{ label: 'Undo', fn: () => {
    for (const m of made) { db.saveEntry(m.id, { deleted: true }); for (const pid of m.portions) db.saveMilk(pid, { deleted: true }); }
    if (sh.sessionId) db.saveEntry(sh.sessionId, { deleted: false });
  } }];
  const total = pumpTotal(sh);
  if (!codesOn()) { // nothing to write on the bags: no page, just say what went where
    toast(`Pump saved · ${vol(total)} · ${bagsWhere(labels)}`, undo);
    if (S.sheet) closeSheet();
    return;
  }
  toast(`Pump saved · ${labels.map(l => l.code).join(', ')}`, undo);
  if (!S.sheet) return; // closed while saving
  const form = { ...sh, saving: false, saved };
  S.sheet = { kind: 'pumped', labels, offline, total, minutes: Math.round((sh.pEnd - sh.pStart) / L.MIN), end: sh.pEnd, by: S.me, form };
  drawSheet();
}
// Milk stock settings → Code (per phone). Off = this phone hides bag codes, so there is nothing to write.
const codesOn = () => opt('milkstock', 'code') !== false;
// "2 bags in Fridge", "1 bag in Freezer", "3 bags in Milk stock" (different places).
export function bagsWhere(labels) {
  const n = labels.length, places = [...new Set(labels.map(l => l.place))];
  return `${n} ${n === 1 ? 'bag' : 'bags'} in ${places.length === 1 ? PLACE[places[0]] : 'Milk stock'}`;
}
// "use by Thu 24 Dec, 2:10 PM" (room and fridge), "use by Mon 21 Jun" (freezer).
function useBy(l) {
  const t = L.milkExpiry({ place: l.place, pumpedAt: l.pumpedAt });
  return `use by ${shortDate(t)}${l.place === 'freezer' ? '' : `, ${hm(t)}`}`;
}
function pumpedBody() {
  const sh = S.sheet, many = sh.labels.length > 1;
  const sideName = k => (k === 'both' ? 'Left + Right' : side(k));
  const when = sh.end ? `${shortDate(sh.end)}, ${hm(sh.end)} · ` : '';
  return `<div class="pumped-page"><div class="sheet-title"><h2>Pump saved · ${vol(sh.total)}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <p class="pumped-sum">${when}${sh.minutes} min ${whoTag(sh.by)}</p>
    <div class="section-label">Write on the bag${many ? 's' : ''}</div>
    ${sh.labels.map(l => `<div class="label-card ${l.place}"><span class="code">${esc(l.code)}</span><span class="lc-m"><b>${sideName(l.side)} · ${PLACE[l.place]} · ${vol(l.ml)}</b>
      <small>${CONTAINER[l.container]} · ${useBy(l)}</small></span></div>`).join('')}
    ${sh.offline ? '<p class="fine">No signal, so the numbers were given on this phone. They only clash if the other phone saved the same breast while offline too.</p>' : ''}
    <p class="fine">The codes match the bags in Milk stock. To stop using codes: Milk stock settings → Code.</p>
    <div class="btn-row sheet-foot"><button class="btn" data-act="pumpback">← Back</button><button class="btn primary" data-act="close">Done</button></div></div>`;
}
// Back on the codes page: the Pump page again, as it was, to change the storage.
function pumpBack() {
  const form = S.sheet?.form;
  if (!form) return;
  S.sheet = form;
  drawSheet();
  $('#sheet').scrollTop = 0;
}
// "Cancel this pump": a session started by mistake. Asks first, then deletes it (Pop-up with Undo).
// Only on a session not saved yet: after Back from the codes page, ✕ closes and keeps what was saved.
function discardSession() {
  const id = S.sheet.sessionId;
  if (!id) return closeSheet(); // a past pump has no timer session
  if (S.sheet.showNote) S.sheet.note = readNote(); // kept if Keep it
  const e = all().find(x => x.id === id) || { id };
  cancelRecords('pump', [e], 'Nothing will be saved. No bags go into Milk stock.');
}

// Pumping settings → "Pump again around" (an Extra).
function againLine(list, now) {
  const at = opt('pumping', 'again') ? pumpAgainAt(list, opt('pumping', 'againGap'), now) : null;
  const word = L.againHint(at, now);
  return word ? `<span class="feed-hint">${word} ~${clock(at)}</span>` : '';
}
// Pumping settings → Wash parts check (an Extra): a Daily check card, ticked once a day (record type 'pumpwash').
const washedToday = (list, now) => list.find(e => e.type === 'pumpwash' && !e.deleted && e.start >= L.startOfDay(now));
function washCard({ list, now }) {
  if (!opt('pumping', 'wash')) return '';
  const done = washedToday(list, now);
  return { order: 29, html: `<button class="dc washcard ${done ? 'done' : ''}" data-act="pumpwash" aria-label="Pump parts washed">
    <span class="dc-e">🧽</span><span class="dc-t">Pump parts</span><span class="dc-s">${done ? `washed ${clock(done.start)}` : 'not washed yet today'}</span>
    <span class="dc-st ${done ? 'tt-done' : 'tt-left'}">${done ? '✓ Done' : 'Wash'}</span></button>` };
}
// Pumping settings → Pump output trend (an Extra): a row on Reports and its page.
function trendRow({ list, now }) {
  if (!opt('pumping', 'trend')) return '';
  const days = pumpByDay(list, 7, now).slice(0, -1), full = days.filter(d => d.ml > 0), avg = full.length ? full.reduce((a, d) => a + d.ml, 0) / full.length : 0;
  return { order: 40, html: navRow('pumptrend', '🫙', 'Pump output', avg ? `About ${vol(Math.round(avg))} a day, last 7 days` : 'How much was pumped each day') };
}
function trendPage(app) {
  const now = Date.now(), days = pumpByDay(all(), 7, now), max = Math.max(1, ...days.map(d => d.ml));
  const bars = days.map(d => `<div class="pt-row"><span class="pt-d">${new Date(d.day).toLocaleDateString([], { weekday: 'short', day: 'numeric' })}</span>
    <span class="pt-bar"><i style="width:${Math.round(d.ml / max * 100)}%"></i></span><b>${d.ml ? vol(d.ml) : '–'}</b></div>`).join('');
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">${pageTop('Pump output', 'Last 7 days')}
    <div class="panel pumptrend">${bars}<p class="fine">Today is still going. Supply changes from day to day; the trend over a week says more than one day.</p></div></div>`;
}

// Happened today row (Happened today settings → Last pump, on in Detailed): "Last pump 2h ago · 120 ml" · who pumped.
// Left and Right of one session (same start) add up.
function pumpTile({ list }) {
  const p = L.lastPump(list);
  if (!p || coloActive()) return '';
  const ml = list.filter(e => e.type === 'pump' && !e.deleted && e.start === p.start).reduce((a, e) => a + (e.ml || 0), 0);
  return { order: 40, html: `<div class="tile pump hrow"><span class="hdot"></span>
    <span class="htext">Last pump <b>${hoWhen(p.start)}</b> <span class="m">· ${vol(ml)}</span></span>${whoTag(p.by)}</div>` };
}

function pumpButton({ list, now }) {
  const lastP = L.lastPump(list), ps = L.openPumpSession(list);
  if (coloActive()) return ''; // Colostrum sits in Pump's place until colostrum is gone (colostrum.js)
  // Just switched over from Colostrum (3 days, until the first pump): say so on the button.
  const done = doneRecord(), fresh = done && now - done.start < 3 * L.DAY && !(lastP && lastP.start > done.start);
  const html = ps && ps.end == null
    ? `<button class="act pump running" data-act="pump"><span class="emoji">⏹️</span>Stop pump<span class="hint" data-timer="${ps.start}">${clockTimer(now - ps.start)}</span></button>`
    : ps ? `<button class="act pump running" data-act="pump"><span class="emoji">🫙</span>Finish pump<span class="hint">not saved · ${dur(ps.end - ps.start)}</span></button>`
    : `<button class="act pump" data-act="pump"><span class="emoji">🫙</span>Pump<span class="hint">${fresh ? 'new · replaces Colostrum' : lastP ? agoLong(lastP.start) : 'starts timer'}</span>${againLine(list, now)}</button>`;
  return { order: 40, html };
}

function describe(e) {
  if (e.type === 'pumpwash') return { ic: '🧽', what: 'Pump parts washed' };
  if (e.type === 'feed') return { ic: '🫙', what: `Pumped · ${vol(e.ml || 0)}` }; // logged before Pump had its own button
  if (e.type === 'pumpsession') return { ic: '🫙', what: e.end == null ? 'Pumping…' : `Pump ${dur(e.end - e.start)} · not saved yet, tap to finish` };
  const m = e.end > e.start ? ` · ${dur(e.end - e.start)}` : '';
  return { ic: '🫙', what: `Pumped ${side(e.kind)} · ${vol(e.ml || 0)}${m}${e.code ? ` · ${e.code}` : ''}` };
}

function pumpEdit(d) {
  if (d.type === 'feed') return feedEdit(d);
  return {
    title: `Edit pump${d.code ? ` · ${d.code}` : ''}`,
    hasEnd: d.end != null && d.end !== d.start,
    extra: `<p class="fine">${side(d.kind)} breast · ${vol(d.ml || 0)}${d.bags?.length ? ` · ${d.bags.map(b => `${esc(b.code)} ${PLACE[b.place]} ${vol(b.ml)}`).join(', ')}`
        : `${d.fridgeMl ? ` · fridge ${vol(d.fridgeMl)} (${esc(d.code)})` : ''}${d.freezerMl ? ` · freezer ${vol(d.freezerMl)} (${esc(d.code)}-F)` : ''}`}.
        Changing the end time also moves the use-by dates. To change amounts, open the bag in Milk stock. Deleting this removes its bags from stock.</p>`,
    // Moving a pump's time moves its bags' pumped time (and so their use-by dates).
    afterSave(x, changed) { if ('start' in changed || 'end' in changed) for (const pid of x.portions || []) db.saveMilk(pid, { pumpedAt: x.end ?? x.start }); },
  };
}

export default {
  id: 'pumping', name: 'Pumping', emoji: '🫙', group: 'Activities', defaultOn: true,
  about: 'Pump sessions per breast, and the bags they go into.',
  owns: e => e.type === 'pump' || e.type === 'pumpsession' || e.type === 'pumpwash' || (e.type === 'feed' && e.kind === 'pump'),
  filter: ['pump', '🫙 Pump', 40],
  describe,
  edit: pumpEdit,
  button: pumpButton,
  // Pumping settings → Pumps per day target (an Extra): "· 5 of 8" after the ml.
  today: ({ totals: t, list, now }) => { const goal = opt('pumping', 'goal') ? ` · ${pumpsToday(list, now)} of ${opt('pumping', 'goalN')}` : '';
    return t.pumpMl || goal ? { order: 30, html: `<b>${volNum(t.pumpMl)}</b><span>${volUnit()} pumped${goal}</span>` } : ''; },
  options,
  card: washCard, cardOn: () => !!opt('pumping', 'wash'), cardInfo: { icon: '🧽', name: 'Pump parts', note: 'Washed today or not yet' },
  tile: pumpTile,
  reportrow: trendRow,
  views: { pumptrend: trendPage },
  sheets: { pump: { body: () => pumpBody() }, pumped: { body: () => pumpedBody() } },
  // A pump session opens the Pump page (once stopped) instead of the edit card.
  openRecord: e => (e.type === 'pumpsession' ? (e.end != null && openPumpCard(e), true) : false),
  actions: {
    pump: () => pumpTap(),
    pumpwash: ({ list }) => { const d = washedToday(all(), Date.now());
      if (d) { db.saveEntry(d.id, { deleted: true }); toast('Pump parts: not washed', [{ label: 'Undo', fn: () => db.saveEntry(d.id, { deleted: false }) }]); return; }
      logEntry({ type: 'pumpwash', start: Date.now(), end: Date.now() }, { toastText: 'Pump parts washed 🧽', extra: () => [] }); },
    pastpump: () => openPastPump(),
    savepump: () => savePump(),
    pumpback: () => pumpBack(),
    combine: () => {
      const sh = S.sheet; if (sh.showNote) sh.note = readNote();
      sh.combo.open = !sh.combo.open;
      for (const k of ['left', 'right']) sh.sides[k].peek = false;
      if (sh.combo.open) for (const k of ['left', 'right']) sh.sides[k].open = false;
      drawSheet();
    },
    discardsession: () => discardSession(),
  },
  tap(ds) {
    if (!(ds.pstep || ds.pplace || ds.pcont || ds.addbag || ds.rmbag || ds.pstore || ds.ppeek || ds.cstep || ds.cplace || ds.ccont || ds.caddbag || ds.crmbag)) return false;
    const sh = S.sheet; if (sh.showNote) sh.note = readNote();
    if (ds.pstep) {
      const [path, d] = ds.pstep.split(':'), parts = path.split('.');
      let o = sh.sides; for (const k of parts.slice(0, -1)) o = o[k];
      const f = parts.at(-1); o[f] = Math.max(0, (o[f] || 0) + stepMl(+d));
      if (parts.length === 2 && f === 'ml' && sh.sides[parts[0]].bags.length === 1) sh.sides[parts[0]].bags[0].ml = o[f];
    }
    if (ds.ppeek) sh.sides[ds.ppeek].peek = true;
    if (ds.pstore) { const sd = sh.sides[ds.pstore]; sd.open = !sd.open; if (sd.open) sh.combo.open = false; }
    if (ds.cstep) { const [i, d] = ds.cstep.split(':').map(Number); setComboMl(sh, i, Math.max(0, (sh.combo.bags[i].ml || 0) + stepMl(d))); }
    if (ds.cplace) { const [i, v] = ds.cplace.split(':'); sh.combo.bags[+i].place = v; }
    if (ds.ccont) { const [i, v] = ds.ccont.split(':'); sh.combo.bags[+i].container = v; }
    if (ds.caddbag) { const prev = sh.combo.bags.at(-1); sh.combo.bags.push({ ml: 0, place: prev.place, container: prev.container }); }
    if (ds.crmbag) sh.combo.bags.splice(+ds.crmbag, 1);
    if (ds.pplace) { const [k, i, v] = ds.pplace.split(':'); sh.sides[k].bags[+i].place = v; }
    if (ds.pcont) { const [k, i, v] = ds.pcont.split(':'); sh.sides[k].bags[+i].container = v; }
    if (ds.addbag) {
      const sd = sh.sides[ds.addbag], used = sd.bags.reduce((a, b) => a + (b.ml || 0), 0);
      const prev = sd.bags.at(-1), size = +opt('milkstock', 'bag') || 90; // Milk stock › Usual bag size
      // The bag before keeps up to the usual size; the rest goes in the new one.
      const cut = prev.ml > size ? prev.ml - size : 0; if (cut) prev.ml = size;
      sd.bags.push({ ml: Math.max(0, sd.ml - used + cut), place: prev.place, container: prev.container });
    }
    if (ds.rmbag) {
      const [k, i] = ds.rmbag.split(':'), sd = sh.sides[k];
      sd.bags.splice(+i, 1);
      if (sd.bags.length === 1) sd.bags[0].ml = sd.ml;
    }
    drawSheet();
    return true;
  },
  // Number fields in the Pump page update counters, combined bags and the Save button as you type
  // (no redraw, so the keyboard stays up).
  input(ev) {
    const isPin = ev.target.dataset.pin || ev.target.dataset.cin != null;
    if (!S.sheet || S.sheet.kind !== 'pump' || !isPin) return false;
    pumpInput(ev.target);
    const sh = S.sheet;
    for (const k of ['left', 'right']) {
      const el = document.getElementById('cnt-' + k), sd = sh.sides[k];
      if (el) { const l = sd.ml - sd.bags.reduce((a, b) => a + (b.ml || 0), 0); el.textContent = l > 0 ? `${vol(l)} still to put in a bag` : l < 0 ? `${vol(-l)} too many` : 'All milk in bags ✓'; el.classList.toggle('off', !!l); }
    }
    sh.combo.bags.forEach((b, i) => {
      const inp = document.querySelector(`[data-cin="${i}"]`); if (inp && inp !== ev.target) inp.value = volNum(b.ml);
      const t = document.querySelector(`[data-cml="${i}"]`); if (t) t.textContent = volNum(b.ml);
    });
    const problem = pumpProblem(sh), total = pumpTotal(sh), btn = $('[data-act="savepump"]');
    if (btn) { btn.disabled = !!problem || !total; btn.textContent = `Save · ${vol(total)}`; }
    const pr = $('#pump-problem'); if (pr) pr.textContent = problem || pumpHint(sh, total);
    return true;
  },
  // A side's ml going from 0 to more (or back) shows/hides its bags, and a typed combined bag may have been capped:
  // redraw when the field is left.
  change(ev) {
    if (S.sheet?.kind !== 'pump') return false;
    if ((ev.target.dataset.pin && S.sheet.needsRedraw) || ev.target.dataset.cin != null || (ev.target.dataset.pin && S.sheet.combo.open)) { if (S.sheet.showNote) S.sheet.note = readNote(); drawSheet(); }
    return true;
  },
};
