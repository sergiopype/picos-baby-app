// Past records: logging something after it happened, without timers ("✍️ Manual input").
//
// The round "+ Past record" (bottom right) on the Feed card, the Sleep card and the Pump page opens a form for a
// record that already happened; the same "+" on Last 24 hours opens "Add a past record", a list of every timed
// activity that is switched on. Records saved this way carry manual: true and show a ✍️ Manual input tag.
//
// - Past feed: when it started, each breast side ticked with its minutes (or "Not sure"), which side came first,
//   and a bottle: breast milk from stock bags (taken from Milk stock like a normal bottle) or Formula (Made and
//   Left over). Saved as ordinary feed parts in order (side, side, bottle), so next side, Today, Reports and
//   Notion count it like any feed. No time picked = it just finished.
// - Past sleep: fell asleep and woke up, plus the usual sleep details.
// - Past pump: the normal Pump page (pumping.js) with a Started time on top.
// - Diaper, Solids, Temperature and Medicine open their own cards, marked past (their cards already take a time).
// - Tummy time, Baby care, Play and Supplement use one small form here: which one, when, (minutes).
//
// Not a feature with a switch (toggle: false): it is part of the features it logs for.

import { vol, volNum, volIn, volUnit, stepMl } from '../units.js';
import * as db from '../db.js';
import * as L from '../logic.js';
import * as FT from './ftypes.js';
import {
  S, $, esc, dur, clock, buzz, toast, closeSheet, drawSheet, openSheet, openEdit, timeChips, sheetStart, noteBlock,
  readNote, readAsk, readMile, all, hooks, returnMilk, retakeMilk, pastBanner, toInput, fromInput, logEntry,
} from '../core.js';
import { isOn, actionFn } from '../features.js';
import { bottlePanel } from './bottle.js';
import { sleepDetails, readTemp, startValues } from './sleep.js';
import { allTypes as playTypes } from './play.js';
import { setups as supSetups } from './supplement.js';

const MIN_CHIPS = [5, 10, 15, 20];
const CARE = [['bath', '🛁', 'Bath'], ['massage', '💆', 'Massage'], ['nails', '✂️', 'Nails'], ['face', '🧼', 'Face'], ['earnose', '👂', 'Ear & nose'], ['cord', '🩹', 'Cord']];
const head = t => `<div class="sheet-title"><h2>${t}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>`;
const sideName = k => (k === 'left' ? 'Left' : 'Right');

// ---------- Past feed ----------
export function openPastFeed() {
  const list = all();
  openSheet('pastfeed', { past: true, startOffset: null, sides: { left: { on: false, min: null }, right: { on: false, min: null } },
    first: L.nextSide(list), bottleOpen: !isOn('breast'), source: 'breast', picks: [], target: L.lastTarget(list, 60), leftover: 0,
    keepExtra: readPastLeftover }); // the bottle panel's taps (bags, Breast milk / Formula) keep the typed left over too
}
const sideMs = sd => (typeof sd.min === 'number' ? sd.min * L.MIN : 0);
const usedSides = sh => {
  const ks = ['left', 'right'].filter(k => sh.sides[k].on);
  return ks.length === 2 && sh.first === 'right' ? ['right', 'left'] : ks;
};
// What the bottle part would hold: prepared and eaten ml, or null when it isn't filled in.
function pastBottle(sh) {
  if (!sh.bottleOpen) return null;
  const prepared = sh.source === 'other' ? sh.target : L.pickedMl(sh.picks || []);
  if (!(prepared > 0)) return null;
  return { prepared, ...L.bottleResult(prepared, sh.leftover || 0) };
}
function pastFeedBody() {
  const sh = S.sheet, breastOn = isOn('breast'), bottleOn = isOn('bottle') || !breastOn;
  const sideCard = k => {
    const sd = sh.sides[k];
    return `<div class="sidecard ${sd.on ? 'on' : ''}"><button class="sc-head" data-pside="${k}"><span class="emoji">🤱</span>${sideName(k)}<span class="tick">${sd.on ? '✓' : ''}</span></button>
      ${sd.on ? `<div class="sc-lbl">How long? (if you remember)</div><div class="timeline-chips fit">${MIN_CHIPS.map(m => `<button class="chip ${sd.min === m ? 'on' : ''}" data-pmin="${k}:${m}">${m === 20 ? '20 min' : m}</button>`).join('')}<button class="chip ${sd.min === 'unsure' ? 'on' : ''}" data-pmin="${k}:unsure">Not sure</button></div>`
        : '<div class="sc-lbl" style="margin:0">Tap if this side was used</div>'}</div>`;
  };
  const sides = usedSides(sh), b = pastBottle(sh);
  const both = sh.sides.left.on && sh.sides.right.on;
  const bottle = sh.bottleOpen ? `${bottlePanel()}
    <div class="amount"><div class="top"><span class="label">Left over</span>
      <span class="num-in big"><button data-plstep="-5">−</button><input type="number" inputmode="decimal" min="0" step="any" id="pf-leftover" value="${volNum(sh.leftover || 0)}"><span>${volUnit()}</span><button data-plstep="5">+</button></span></div>
      <p class="fine" id="pf-eaten" style="margin:8px 0 0">${b ? `Baby ate <b>${vol(b.ml)}</b> of ${vol(b.prepared)}${sh.source !== 'other' && sh.picks.length ? ` · taken from ${sh.picks.map(x => esc(S.milk.find(m => m.id === x.id)?.code || '')).join(' + ')}` : ''}.` : sh.source === 'other' ? 'Set how much was made.' : 'Pick the bag(s) you used.'}</p></div>` : '';
  const nextLine = sides.length ? `<p class="fine center">Next side will be <b>${sideName(sides.at(-1) === 'left' ? 'right' : 'left')}</b>.</p>` : '';
  return `${head('Past feed')}${pastBanner()}
    <div class="section-label">When did the feed start?</div>${timeChips()}
    ${sh.startOffset == null ? '<p class="fine" style="margin:-6px 0 8px">No time picked = it just finished.</p>' : ''}
    ${breastOn ? `${sideCard('left')}${sideCard('right')}` : ''}
    ${both ? `<div class="section-label">Which side first?</div><div class="seg">${['left', 'right'].map(k => `<button class="chip ${sh.first === k ? 'on' : ''}" data-pfirst="${k}">${sideName(k)} first</button>`).join('')}</div>` : ''}
    ${bottleOn && breastOn ? `<button class="bottle-btn ${sh.bottleOpen ? 'on' : ''}" data-act="pastbottle" style="margin-top:12px"><span class="emoji">🍼</span>${sh.bottleOpen ? 'Bottle' : sides.length ? 'Bottle too?' : 'Bottle'}<small>${sh.bottleOpen ? 'tap to hide' : sides.length ? 'top-up after the breast' : 'breast milk or formula'}</small></button>` : ''}
    ${bottle}
    ${noteBlock()}
    <button class="save wide pastsave" data-act="savepastfeed">Save past feed</button>
    ${nextLine}`;
}
function keepPastFeed() {
  if (S.sheet.showNote) S.sheet.note = readNote();
  readPastLeftover();
}
function readPastLeftover() {
  const sh = S.sheet, el = $('#pf-leftover');
  if (el && el.value !== String(volNum(sh.leftover || 0))) sh.leftover = Math.max(0, volIn(el.value) || 0);
}
function savePastFeed() {
  keepPastFeed();
  const sh = S.sheet, sides = usedSides(sh), b = pastBottle(sh), now = Date.now();
  if (!sides.length && !b) return toast(sh.bottleOpen ? (sh.source === 'other' ? 'Set how much formula was made' : 'Pick the bag you used') : 'Tick a side, or add a bottle', []);
  const total = sides.reduce((a, k) => a + Math.max(sideMs(sh.sides[k]), 1000), 0);
  const start = sh.startOffset != null ? sheetStart() : now - total;
  if (start + total > now + L.MIN) return toast('That would end in the future. Pick an earlier start.', []);
  const note = readNote(), askDoc = readAsk(), mile = readMile(), made = [];
  const base = () => ({ ml: null, color: null, by: S.me, createdAt: Date.now(), deleted: false, manual: true, open: false, note: '' });
  let t = start;
  for (const k of sides) {
    const ms = sideMs(sh.sides[k]), id = db.newId();
    const e = { ...base(), id, type: 'feed', kind: k, start: t, end: t + ms };
    made.push(e); t += Math.max(ms, 1000); // "Not sure" = no minutes; a second apart keeps the order (next side)
  }
  if (b) {
    const source = sh.source === 'other' ? 'other' : 'breast';
    const uses = source === 'breast' ? sh.picks.map(x => {
      const p = S.milk.find(m => m.id === x.id);
      return { id: x.id, code: p?.code || '', ml: x.ml, place: p?.place, pumpedAt: p?.pumpedAt, window: p ? L.timeWindow(p.pumpedAt) : null };
    }) : [];
    made.push({ ...base(), id: db.newId(), type: 'feed', kind: 'bottle', start: t, end: t, source, uses, targetMl: b.prepared, preparedMl: b.prepared,
      ml: b.ml, leftoverMl: b.leftoverMl, window: L.timeWindow(t), ...(source === 'other' ? FT.stamp() : {}) });
  }
  made[0].note = note; if (askDoc) made[0].askDoc = true;
  for (const e of made) { db.saveEntry(e.id, e); for (const u of e.uses || []) db.adjustMilk(u.id, -u.ml); }
  if (mile.on) hooks.linkMile(made[0], mile, note);
  closeSheet(); buzz();
  const what = [...sides.map(k => `${sideName(k)}${typeof sh.sides[k].min === 'number' ? ` ${sh.sides[k].min} min` : ''}`), b && `bottle ${vol(b.ml)}`].filter(Boolean).join(' + ');
  toast(`Past feed saved · ${clock(start)} · ${what}`, [
    { label: 'Undo', fn: () => { for (const e of made) { db.saveEntry(e.id, { deleted: true }); returnMilk(e); } } },
    { label: 'Edit', fn: () => openEdit(made[0].id) },
  ]);
}

// ---------- Past sleep ----------
// From the Sleep card: a sleep that started in the last 5 minutes was most likely started by mistake (tapping Sleep
// starts the timer), so it is removed, with Undo. An older running sleep is left alone.
export function openPastSleep() {
  const sh = S.sheet, now = Date.now();
  if (sh?.kind === 'sleep' && sh.runningId) {
    const r = all().find(e => e.id === sh.runningId);
    if (r && r.end == null && now - (r.createdAt || r.start) < 5 * L.MIN) {
      db.saveEntry(r.id, { deleted: true });
      toast('Sleep timer removed', [{ label: 'Undo', fn: () => db.saveEntry(r.id, { deleted: false }) }]);
    }
  }
  const from = now - L.HOUR, d = startValues(all());
  openSheet('pastsleep', { past: true, from, to: now, d: { ...d, period: L.dayOrNight(from) }, moreOpen: false });
}
function pastSleepBody() {
  const sh = S.sheet, ok = sh.to > sh.from;
  return `<div class="sleepcard">${head('Past sleep')}${pastBanner('. Nothing starts counting.')}
    <label class="field"><span>Fell asleep</span><input type="datetime-local" id="ps-from" value="${toInput(sh.from)}"></label>
    <label class="field" style="margin-bottom:0"><span>Woke up</span><input type="datetime-local" id="ps-to" value="${toInput(sh.to)}"></label>
    <div class="sum ${ok ? '' : 'bad'}">${ok ? `<b>Slept ${dur(sh.to - sh.from)}</b> · ${sh.d.period === 'night' ? '🌙 night sleep' : '☀️ day sleep'}` : 'Woke up must be after Fell asleep'}</div>
    ${sh.moreOpen ? sleepDetails(sh.d) : '<button class="notebtn" data-act="pastsleepmore">+ Details (day or night, cover, where, sound…)</button>'}
    ${noteBlock()}
    <button class="save wide pastsave sleep" data-act="savepastsleep">Save past sleep</button></div>`;
}
function keepPastSleep() {
  const sh = S.sheet;
  const f = fromInput($('#ps-from')?.value), t = fromInput($('#ps-to')?.value);
  if (f) sh.from = f; if (t) sh.to = t;
  if ($('#sl-temp')) sh.d.tempC = readTemp();
  if (sh.showNote) sh.note = readNote();
}
function savePastSleep() {
  keepPastSleep();
  const sh = S.sheet;
  if (!(sh.to > sh.from)) return toast('Woke up must be after Fell asleep', []);
  if (sh.to > Date.now() + L.MIN) return toast('Woke up is in the future', []);
  const note = readNote(), askDoc = readAsk(), mile = readMile(), from = sh.from, to = sh.to;
  closeSheet();
  logEntry({ type: 'sleep', start: from, end: to, ...sh.d, note, askDoc, mile, manual: true }, { toastText: `Past sleep saved · ${clock(from)}–${clock(to)} · ${dur(to - from)}`, extra: id => [{ label: 'Edit', fn: () => openEdit(id) }] });
}

// ---------- Add a past record (the "+" on Last 24 hours) ----------
function choices() {
  const out = [];
  const add = (on, act, emoji, name, sub, color) => { if (on) out.push({ act, emoji, name, sub, color }); };
  add(isOn('breast') || isOn('bottle'), 'pastfeed', '🍼', 'Feed', isOn('breast') ? 'breast or bottle' : 'bottle', 'feed');
  add(isOn('sleep'), 'pastsleep', '😴', 'Sleep', 'fell asleep · woke up', 'sleep');
  add(isOn('pumping'), 'pastpump', '🧴', 'Pump', 'ml and minutes', 'pump');
  add(isOn('diaper'), 'past:diaper', '🧷', 'Diaper', 'wet · dirty', 'diaper');
  add(isOn('solid'), 'past:solid', '🥣', 'Solids', 'foods tried', 'feed');
  add(isOn('tummy'), 'pastone:tummy', '🧸', 'Tummy time', 'minutes', 'ok');
  add(CARE.some(([k]) => isOn(k)), 'pastone:care', '🛁', 'Baby care', CARE.filter(([k]) => isOn(k)).map(c => c[2].toLowerCase()).slice(0, 3).join(' · '), 'sleep');
  add(isOn('play'), 'pastone:play', '🎲', 'Play', 'which game', 'pump');
  add(isOn('supplement') && supSetups().length > 0, 'pastone:supplement', '💊', 'Supplement', 'given', 'ok');
  add(isOn('illness'), 'past:addtemp', '🌡️', 'Temperature', 'taken', 'danger');
  add(isOn('illness'), 'past:addmedgiven', '💊', 'Medicine', 'given', 'danger');
  return out;
}
export const openPastAdd = () => openSheet('pastadd', {});
function pastAddBody() {
  const cs = choices();
  return `${head('Add a past record')}
    <p class="fine" style="margin-top:0">Forgot to log something? Pick what happened. It's saved as ✍️ Manual input.</p>
    <div class="choices pastgrid">${cs.map(c => `<button class="big-choice" style="--c:var(--${c.color})" data-act="${c.act.split(':')[0]}" data-what="${c.act.split(':')[1] || ''}"><span class="emoji">${c.emoji}</span>${c.name}<small>${esc(c.sub)}</small></button>`).join('')}</div>
    ${cs.length ? '' : '<div class="empty">Switch on a feature in Settings → Features first.</div>'}
    <p class="fine">Growth, Doctor visits and Vaccines aren't here: their own pages already ask for the date.</p>`;
}
// A feature's own card, marked past: its time chips go back further and its record gets ✍️ Manual input.
function openPastOf(act) {
  const fn = actionFn(act);
  if (!fn) return;
  S.pastNext = true;
  fn(all(), {});
  S.pastNext = false;
}

// ---------- Tummy time, Baby care, Play, Supplement ----------
const ONE = {
  tummy: { title: 'Past tummy time', opts: () => [], mins: true },
  care: { title: 'Past baby care', opts: () => CARE.filter(([k]) => isOn(k)).map(([k, e, n]) => [k, `${e} ${n}`]) },
  play: { title: 'Past play', opts: () => playTypes().filter(t => !t.h).map(t => [t.k, `${t.e} ${t.n}`]) },
  supplement: { title: 'Past supplement', opts: () => supSetups().map(s => [s.id, `💊 ${s.name}${s.dose ? ` · ${s.dose}` : ''}`]) },
};
function openPastOne(what) {
  const opts = ONE[what].opts();
  openSheet('pastone', { past: true, what, pick: opts.length === 1 ? opts[0][0] : null, when: toInput(Date.now() - 30 * L.MIN), min: 5 });
}
function pastOneBody() {
  const sh = S.sheet, o = ONE[sh.what], opts = o.opts();
  return `${head(o.title)}${pastBanner()}
    ${opts.length ? `<div class="section-label">Which one</div><div class="seg">${opts.map(([v, l]) => `<button class="chip ${sh.pick === v ? 'on' : ''}" data-ppick="${esc(v)}">${esc(l)}</button>`).join('')}</div>` : ''}
    <label class="field" style="margin-top:12px"><span>When</span><input type="datetime-local" id="po-when" value="${esc(sh.when)}"></label>
    ${o.mins ? `<div class="section-label">How long</div><div class="timeline-chips fit">${[3, 5, 10, 15, 20].map(m => `<button class="chip ${sh.min === m ? 'on' : ''}" data-pomin="${m}">${m} min</button>`).join('')}</div>` : ''}
    ${noteBlock()}
    <button class="save wide pastsave" data-act="savepastone">Save</button>`;
}
function keepPastOne() {
  const sh = S.sheet, w = $('#po-when')?.value;
  if (w) sh.when = w;
  if (sh.showNote) sh.note = readNote();
}
function savePastOne() {
  keepPastOne();
  const sh = S.sheet, start = Math.min(fromInput(sh.when) || Date.now(), Date.now());
  if (ONE[sh.what].opts().length && !sh.pick) return toast('Pick which one first', []);
  const note = readNote(), askDoc = readAsk(), mile = readMile(), common = { note, askDoc, mile, manual: true, start };
  const what = sh.what, pick = sh.pick, min = sh.min;
  closeSheet();
  const t = `${clock(start)}`;
  if (what === 'tummy') return logEntry({ ...common, type: 'tummy', end: start + min * L.MIN }, { toastText: `Past tummy time saved · ${t} · ${min} min`, extra: () => [] });
  if (what === 'care') return logEntry({ ...common, type: 'care', kind: pick, end: start }, { toastText: `${CARE.find(c => c[0] === pick)?.[2] || 'Baby care'} saved · ${t}`, extra: () => [] });
  if (what === 'play') return logEntry({ ...common, type: 'play', kind: pick, end: start }, { toastText: `${playTypes().find(x => x.k === pick)?.n || 'Play'} saved · ${t}`, extra: () => [] });
  const s = supSetups().find(x => x.id === pick);
  if (s) logEntry({ ...common, type: 'supplement', supId: s.id, name: s.name, dose: s.dose || '' }, { toastText: `${s.name} saved · given ${t}`, extra: () => [] });
}

export default {
  id: 'past', name: 'Past records', emoji: '✍️', group: 'Tools', toggle: false,
  sheets: {
    pastfeed: { body: pastFeedBody, keep: keepPastFeed },
    pastsleep: { body: pastSleepBody, keep: keepPastSleep },
    pastadd: { body: pastAddBody },
    pastone: { body: pastOneBody, keep: keepPastOne },
  },
  actions: {
    pastfeed: () => openPastFeed(),
    pastsleep: () => openPastSleep(),
    pastadd: () => openPastAdd(),
    past: (list, ds) => openPastOf(ds.what),
    pastone: (list, ds) => openPastOne(ds.what),
    pastbottle: () => { keepPastFeed(); S.sheet.bottleOpen = !S.sheet.bottleOpen; drawSheet(); },
    savepastfeed: () => savePastFeed(),
    pastsleepmore: () => { keepPastSleep(); S.sheet.moreOpen = true; drawSheet(); },
    savepastsleep: () => savePastSleep(),
    savepastone: () => savePastOne(),
  },
  tap(ds) {
    const k = S.sheet?.kind;
    if (k === 'pastfeed') {
      if (ds.pside) { keepPastFeed(); const sd = S.sheet.sides[ds.pside]; sd.on = !sd.on; drawSheet(); return true; }
      if (ds.pmin) { keepPastFeed(); const [s, m] = ds.pmin.split(':'), sd = S.sheet.sides[s], v = m === 'unsure' ? 'unsure' : +m; sd.min = sd.min === v ? null : v; drawSheet(); return true; }
      if (ds.pfirst) { keepPastFeed(); S.sheet.first = ds.pfirst; drawSheet(); return true; }
      if (ds.plstep) { keepPastFeed(); S.sheet.leftover = Math.max(0, (S.sheet.leftover || 0) + stepMl(+ds.plstep)); drawSheet(); return true; }
    }
    if (k === 'pastone') {
      if (ds.ppick) { keepPastOne(); S.sheet.pick = ds.ppick; drawSheet(); return true; }
      if (ds.pomin) { keepPastOne(); S.sheet.min = +ds.pomin; drawSheet(); return true; }
    }
    return false;
  },
  // Typing the left-over ml updates "Baby ate"; changing a sleep time updates "Slept …".
  input(ev) {
    if (S.sheet?.kind === 'pastfeed' && ev.target.id === 'pf-leftover') {
      keepPastFeed(); const b = pastBottle(S.sheet), el = $('#pf-eaten');
      if (el && b) el.innerHTML = `Baby ate <b>${vol(b.ml)}</b> of ${vol(b.prepared)}.`;
      return true;
    }
    return false;
  },
  change(ev) {
    if (S.sheet?.kind !== 'pastsleep' || !['ps-from', 'ps-to'].includes(ev.target.id)) return false;
    const sh = S.sheet, before = sh.from;
    keepPastSleep();
    if (sh.from !== before && !sh.periodTouched) sh.d.period = L.dayOrNight(sh.from);
    drawSheet(); return true;
  },
};
