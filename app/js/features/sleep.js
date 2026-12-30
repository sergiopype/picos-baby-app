// Sleep: one tap starts the timer (the Sleep button shows it counting, like Feed and Pump). Tapping it again opens
// the card for details (day/night, cover, where, sound, night light, room temperature); "Baby woke up" at the
// bottom of the card stops and saves it. Records: type 'sleep'.

import { tempNum, tempIn, tempUnit } from '../units.js';
import * as db from '../db.js';
import * as L from '../logic.js';
import { openPicker } from '../picker.js';
import { defineOptions, opt } from '../opts.js';
import { listOption, shownItems, nameOf } from '../ownlist.js';
import { S, $, esc, initials, dur, ago, clock, clockTimer, whoTag, buzz, toast, logEntry, closeSheet, drawSheet, openSheet, openEdit, noteBlock, readNote, readAsk, readMile, hooks, all, pastLink, cancelLink, cancelRecords, confirmBox } from '../core.js';

// The app's own sleep options: [stored value, label, emoji]. Labels also go to Notion as-is. Parents add their own,
// rename, hide and order them on Sleep settings (ownlist.js: Places, Covers, Sounds); an own one is stored by name.
export const SLEEP_OPTS = {
  cover: [['swaddle', 'Swaddle', '🌯'], ['sleeping_bag', 'Sleeping bag', '🛌'], ['blanket', 'Blanket', '🧣']],
  location: [['bassinet', 'Bedside bassinet', '🧺'], ['crib', 'Crib', '🛏️'], ['cot', 'Cot', '🛏️'], ['other', 'Other', '✏️']],
  sound: [['silence', 'Silence', '🤫'], ['white_noise', 'White noise', '🌊'], ['music', 'Music', '🎵']],
};
const builtins = f => SLEEP_OPTS[f].map(([v, l, e]) => ({ v, l, e }));
export const optLabel = (field, v) => nameOf('sleep', field, v);
// Which details the Sleep card asks for (both phones, so both of you log the same). Proposed defaults: Place only.
const DETAILS = [['location', 'Place', true], ['cover', 'Cover', false], ['sound', 'Sound', false], ['nightLight', 'Night light', false], ['tempC', 'Room temperature', false]];
export const detailOn = f => opt('sleep', `d_${f}`);

// Wake windows by age (months): how long babies are usually awake between sleeps. From 3 months only (before
// that the pattern is mostly noise). A hint on the Sleep button, never an alarm.
const WAKE = [[3, 75, 120], [5, 120, 180], [7, 150, 210], [10, 150, 240], [14, 180, 300]];
export function wakeWindow(birth, now = Date.now()) {
  if (!birth) return null;
  const months = (now - new Date(birth).getTime()) / (30.44 * L.DAY);
  if (months < 3) return null;
  const w = WAKE.find(([m]) => months < m + 2) || WAKE.at(-1);
  return [w[1], w[2]];
}
const hrs = m => (m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : `${m / 60} h`);

// "Baby woke up" in the Sleep card: stops the running sleep and saves it (pop-up with Undo and Edit).
function stopSleep() {
  const running = all().find(e => e.id === S.sheet.runningId);
  if (!running) return closeSheet();
  const end = Date.now();
  closeSheet(); // also saves a changed temperature or note
  db.saveEntry(running.id, { end });
  buzz();
  toast(`Woke up · slept ${dur(end - running.start)}`, [
    { label: 'Undo', fn: () => db.saveEntry(running.id, { end: null }) },
    { label: 'Edit', fn: () => openEdit(running.id) },
  ]);
}
// A forgotten sleep (persona round 3: grandma's nap ran 3.5 h through a bottle and a diaper). When a feed or a diaper
// is logged while a sleep runs, at a time after the sleep started, one question: end the sleep at that time, or keep
// it (a dream feed, a diaper changed asleep). Any length of sleep: Sergio (Dec 30) changed a diaper minutes after
// starting a sleep and got no question (it waited for 10 min). A past record (✍ logged afterwards) never asks.
hooks.afterLog = e => {
  if (e.manual || !(e.type === 'diaper' || (e.type === 'feed' && ['left', 'right', 'bottle'].includes(e.kind)))) return;
  const s = all().find(x => x.type === 'sleep' && x.end == null && !x.deleted && e.start > x.start);
  if (!s || document.querySelector('.confirm')) return;
  confirmBox(`Is the baby awake? End the sleep at ${clock(e.start)}`, 'End the sleep', () => {
    db.saveEntry(s.id, { end: e.start });
    toast(`Sleep ended at ${clock(e.start)} · slept ${dur(e.start - s.start)}`, [{ label: 'Undo', fn: () => db.saveEntry(s.id, { end: null }) }]);
  }, { sub: `Asleep since ${clock(s.start)}.`, no: 'Still asleep' });
};

// Both parents tapped Sleep at about the same moment: two sleeps run for one baby. Keep the one that started first (with
// any detail picked on the other) and take the other away. Both phones pick the same one, so it settles by itself.
export function oneSleep(list) {
  const on = list.filter(e => e.type === 'sleep' && e.end == null && !e.deleted).sort((a, b) => a.start - b.start || (a.id < b.id ? -1 : 1)), keep = on[0];
  const twins = on.slice(1).filter(e => e.start - keep.start < 5 * L.MIN);
  if (!twins.length) return list;
  const add = {};
  for (const e of twins) {
    for (const f of [...L.SLEEP_FIELDS, 'tempC', 'note']) if ((keep[f] == null || keep[f] === '') && add[f] == null && e[f]) add[f] = e[f];
    if (S.sheet?.runningId === e.id) S.sheet.runningId = keep.id;
    db.saveEntry(e.id, { deleted: true });
    if (e.by === S.me) toast(`${initials(keep.by)} started this sleep too · one timer kept`, []);
  }
  if (Object.keys(add).length) db.saveEntry(keep.id, add);
  return list.filter(e => !twins.includes(e)).map(e => (e === keep ? { ...e, ...add } : e));
}
// Sleep settings → "Woke briefly" button (both phones, off at first; persona pilot, Dec 23): a short wake that settles
// again is noted on the same sleep (wakes = the times), instead of ending it or typing a note. Night shifts counts them.
export const wakesOf = e => (Array.isArray(e?.wakes) ? e.wakes : []);
export const wakesText = e => { const w = wakesOf(e); return w.length ? `Woke ${w.length}× in this sleep · ${w.map(t => clock(t)).join(', ')}` : ''; };
function wokeBriefly() {
  const running = all().find(e => e.id === S.sheet?.runningId); if (!running) return;
  keepSleepInputs();
  const at = Date.now(), before = wakesOf(running), wakes = [...before, at];
  S.entries = S.entries.map(e => (e.id === running.id ? { ...e, wakes } : e)); // on screen at once
  db.saveEntry(running.id, { wakes }); buzz(); drawSheet();
  toast(`Woke briefly at ${clock(at)} · still asleep`, [{ label: 'Undo', fn: () => db.saveEntry(running.id, { wakes: before }) }]);
}
// While a sleep is running, taps on its options save at once; typed fields save when the card closes.
function saveRunningSleepText() {
  const sh = S.sheet, running = all().find(e => e.id === sh.runningId);
  if (!running) return;
  const fields = {};
  const t = readTemp(); if (t !== (running.tempC ?? null)) fields.tempC = t;
  const note = readNote(), askDoc = readAsk(); if (note !== (running.note || '')) fields.note = note;
  if (askDoc !== !!running.askDoc) fields.askDoc = askDoc;
  if (Object.keys(fields).length) db.saveEntry(running.id, fields);
  const mile = readMile(); if (mile.on || running.mileId) hooks.linkMile(running, mile, note);
}
function openSleep() {
  const list = all(), running = L.runningSleep(list);
  if (!running) {
    // One tap starts the timer, no card: the Sleep button shows it counting. Tap it again for the details.
    const now = Date.now();
    logEntry({ type: 'sleep', ...startValues(list, now), start: now }, { toastText: `Asleep from ${clock(now)}`, extra: () => [] });
    return;
  }
  // Tap while asleep: open the card with the running sleep's details. "Baby woke up" in the card ends it.
  const d = {}; for (const k of L.SLEEP_FIELDS) d[k] = running[k] ?? null;
  openSheet('sleep', { runningId: running.id, sleepStart: running.start, d, showNote: !!(running.note || running.askDoc), note: running.note || '', askDoc: !!running.askDoc });
}
// A new sleep's details start empty (Dec 20, Sergio): nothing picked, night light unticked, no temperature.
// Sleep settings -> "Start with the last sleep's choices" brings back last time's. Day or Night always comes from the clock.
export function startValues(list, now = Date.now()) {
  const d = L.sleepDefaults(list, now), keep = opt('sleep', 'remember');
  for (const f of ['cover', 'location', 'sound']) if (!detailOn(f) || !keep) d[f] = null;
  if (!detailOn('nightLight') || !keep) d.nightLight = detailOn('nightLight') ? false : null;
  // Room temperature: as last time only when remembering (the sleep before it had one), else empty.
  const last = list.find(e => e.type === 'sleep');
  d.tempC = detailOn('tempC') && keep ? (last?.tempC ?? null) : null;
  return d;
}
// Keep typed values when the card redraws after a tap.
function keepSleepInputs() {
  if (S.sheet.d) S.sheet.d.tempC = readTemp();
  if (S.sheet.showNote) S.sheet.note = readNote();
}
// The details asked for (Sleep settings → Details to log). A detail that's off still shows on a record that has it.
// Where, Cover and Sound fold to one row each (shut to start, the pick on the right); a pick shuts the fold.
export function sleepDetails(d) {
  const on = f => detailOn(f) || (f === 'nightLight' ? !!d[f] : f === 'tempC' ? false : d[f] != null);
  const FOLD = { location: ['🛏️', 'Where'], cover: ['🌯', 'Cover'], sound: ['🎵', 'Sound'] };
  const fold = f => { const open = !!S.sheet?.slOpen?.[f], [ic, t] = FOLD[f], picked = d[f] != null;
    return `<button class="section-label fold-h sl-fold ${open ? 'open' : ''}" data-slfold="${f}" aria-expanded="${open}"><span class="sl-ic">${ic}</span>${t}<span class="sl-pick ${picked ? 'on' : ''}">${picked ? esc(optLabel(f, d[f])) : 'Not set'}</span><span class="chev">${open ? '⌄' : '›'}</span></button>${open ? chips(f) : ''}`; };
  const chips = f => { const items = shownItems('sleep', f), own = d[f] != null && !items.some(x => x.v === d[f]) ? [{ v: d[f], l: optLabel(f, d[f]), e: '' }] : [];
    return `<div class="seg wrap">${[...items, ...own].map(x => `<button class="chip ${d[f] === x.v ? 'on' : ''}" data-sl="${esc(`${f}:${x.v}`)}">${x.e ? `${x.e} ` : ''}${esc(x.l)}</button>`).join('')}</div>`; };
  const temp = on('tempC') || (S.sheet?.kind === 'edit' && d.tempC != null);
  return `<div class="daynight">
      <button class="dn ${d.period === 'day' ? 'on' : ''}" data-sl="period:day"><span class="emoji">☀️</span>Day</button>
      <button class="dn ${d.period === 'night' ? 'on' : ''}" data-sl="period:night"><span class="emoji">🌙</span>Night</button></div>
    ${on('location') ? fold('location') : ''}
    ${on('cover') ? fold('cover') : ''}
    ${on('sound') ? fold('sound') : ''}
    ${temp || on('nightLight') ? `<div class="lt-row">
      ${temp ? `<label class="field"><span>Room temperature</span><div class="temp-row"><input type="number" inputmode="decimal" step="0.5" id="sl-temp" value="${d.tempC == null ? '' : tempNum(d.tempC)}"><b>${tempUnit()}</b></div></label>` : ''}
      ${on('nightLight') ? `<label class="check"><input type="checkbox" id="sl-light" ${d.nightLight ? 'checked' : ''}><span>💡 Night light</span></label>` : ''}</div>` : ''}`;
}
export function readTemp() {
  const v = $('#sl-temp')?.value;
  if (v == null) return S.sheet?.d?.tempC ?? null;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? Math.round(tempIn(n) * 10) / 10 : null;
}

function sleepBody() {
  const sh = S.sheet, st = sh.sleepStart, back = [[5, '5 min'], [10, '10 min'], [15, '15 min']];
  return `<div class="sleepcard"><div class="sheet-title"><h2>Sleep <small class="sleep-timer" data-timer="${st}">${clockTimer(Date.now() - st)}</small></h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
      <div class="section-label">Fell asleep earlier?</div>
      <div class="timeline-chips fit">${back.map(([m, l]) => `<button class="chip" data-sback="${m}">${l}</button>`).join('')}<button class="chip" data-spick="1">Pick a time</button><input type="time" id="sl-pick" hidden value="${new Date(st).toTimeString().slice(0, 5)}"></div>
      ${sleepDetails(sh.d)}
      ${noteBlock()}
      ${opt('sleep', 'woke') ? (() => { const run = all().find(e => e.id === sh.runningId), t = wakesText(run);
        return `<button class="woke-btn" data-act="wokebriefly">😌 Woke briefly, back asleep</button>${t ? `<p class="fine center woke-line">${esc(t)}</p>` : ''}`; })() : ''}
      <button class="save stop-feeding stop-sleep" data-act="stopsleep">🌤️ Baby woke up</button>
      <p class="fine center">Changes save as you make them.</p>${pastLink('pastsleep', 'sleep')}${cancelLink('cancelsleep', 'sleep')}</div>`;
}

function describe(e) {
  const extra = [e.period === 'night' ? '🌙' : e.period === 'day' ? '☀️' : '', optLabel('location', e.location), optLabel('cover', e.cover)].filter(Boolean);
  const w = wakesOf(e).length; if (w) extra.push(`woke ${w}×`);
  return { ic: '😴', what: (e.end == null ? 'Sleeping…' : `Slept ${dur(e.end - e.start)}`) + (extra.length ? ` · ${extra.join(' · ')}` : '') };
}

function sleepTile({ list, now }) {
  const sl = L.sleepState(list, now);
  // One line in the handoff card: "Asleep since 13:55 · 37 min" or "Awake for 1h 10m · since 12:45".
  const last = list.find(e => e.type === 'sleep');
  const text = !sl ? 'Sleep <b>–</b> <span class="m">· none yet</span>'
    : sl.asleep ? `Asleep <b>since ${clock(sl.since)}</b> <span class="m">· <span data-timer="${sl.since}">${clockTimer(now - sl.since)}</span></span>`
    : `Awake <b>for ${ago(sl.since)}</b> <span class="m">· since ${clock(sl.since)}</span>`;
  return { order: 30, html: `<div class="tile sleep hrow ${sl?.asleep ? 'running' : ''}"><span class="hdot"></span>
    <span class="htext">${text}</span>${whoTag(last?.by)}</div>` };
}

// Sleep settings → Wake window hint (an Extra).
function wakeLine(sl) {
  const w = sl && !sl.asleep && opt('sleep', 'wake') ? wakeWindow(S.baby?.birth) : null;
  return w ? `<span class="feed-hint">usually ${hrs(w[0])}–${hrs(w[1])}</span>` : '';
}
function sleepButton({ list, now }) {
  const sl = L.sleepState(list, now);
  return { order: 30, html: sl?.asleep
    ? `<button class="act sleep running" data-act="sleep"><span class="emoji">😴</span>Sleeping<span class="hint" data-timer="${sl.since}">${clockTimer(now - sl.since)}</span></button>`
    : `<button class="act sleep" data-act="sleep"><span class="emoji">😴</span>Sleep<span class="hint">${sl ? `awake ${ago(sl.since)}` : 'start'}</span>${wakeLine(sl)}</button>` };
}

// Settings (opts.js). "Night is from … to …" is one setting for the whole app (both phones): Sleep's day or night,
// Daily rhythm, Night shifts, the Last 24 hours groups and the night look all use it (L.NIGHT).
const options = defineOptions('sleep', [
  { id: 'strip', part: 'show', kind: 'tick', label: 'Show the running timer on every page', def: false,
    note: 'Off Today: one slim strip above the tab bar (or at the bottom of a page) while a sleep runs, so it is not forgotten. Tap it to open the Sleep card.' },
  // The night hours are drawn on Settings → Baby (Sergio, Dec 26: a general setting); a line here points there.
  { id: 'nightAt', part: 'rule', kind: 'note', label: () => `Night hours: ${L.nightText()}. Change them in Settings → Baby.` },
  { id: 'nightFrom', part: 'rule', elsewhere: true, kind: 'chips', label: 'Night is from', def: L.NIGHT_DEFAULT.from, choices: [19, 20, 21, 22, 23].map(h => [h, L.hourText(h)]),
    note: 'One night for the whole app: a new sleep is Day or Night by it, and Daily rhythm, Night shifts, Last 24 hours and the night look use it too.' },
  { id: 'nightTo', part: 'rule', elsewhere: true, kind: 'chips', label: 'Night ends at', def: L.NIGHT_DEFAULT.to, choices: [5, 6, 7, 8].map(h => [h, L.hourText(h)]) },
  { id: 'dnote', part: 'rule', kind: 'note', label: 'Details to log (both of you log the same):' },
  ...DETAILS.map(([f, l, def]) => ({ id: `d_${f}`, part: 'rule', kind: 'tick', label: l, def })),
  { id: 'woke', part: 'rule', kind: 'tick', label: '"Woke briefly" button', def: false,
    note: 'A soft "Woke briefly, back asleep" button on a running sleep: one tap notes the time and the same sleep carries on. Night shifts counts the wakes.' },
  { id: 'remember', part: 'rule', kind: 'tick', label: 'Start with the last sleep\'s choices', def: false,
    note: 'Off: every new sleep starts with nothing picked. On: Where, Cover, Sound, Night light and Room temperature start as last time.' },
  listOption('sleep', 'location', { title: 'Places', emoji: '🛏️', builtins: builtins('location'), extra: { addWord: 'a place' } }),
  listOption('sleep', 'cover', { title: 'Covers', emoji: '🌯', builtins: builtins('cover'), extra: { addWord: 'a cover' } }),
  listOption('sleep', 'sound', { title: 'Sounds', emoji: '🎵', builtins: builtins('sound'), extra: { addWord: 'a sound' } }),
  { id: 'wake', part: 'extra', kind: 'switch', label: 'Wake window hint', def: false,
    note: 'From 3 months: "awake 1 h 10 · usually 1 h 15 to 2 h" on the Sleep button, by age. A hint, never an alarm.' },
]);

export default {
  options,
  id: 'sleep', name: 'Sleep', emoji: '😴', group: 'Activities', defaultOn: true,
  about: 'Sleep timer with day or night, cover, place, sound, night light and room temperature.',
  owns: e => e.type === 'sleep',
  filter: ['sleep', '😴 Sleep', 30],
  describe,
  edit: d => ({ title: 'Edit sleep', hasEnd: true, extra: sleepDetails(d), keys: L.SLEEP_FIELDS }),
  tile: sleepTile,
  button: sleepButton,
  today: ({ totals: t }) => ({ order: 50, html: `<b>${dur(t.sleepMs)}</b><span>sleep</span>` }),
  sheets: { sleep: { body: sleepBody, keep: () => keepSleepInputs(), close: sh => { if (sh.runningId) saveRunningSleepText(); } } },
  actions: {
    sleep: () => openSleep(),
    stopsleep: () => stopSleep(),
    wokebriefly: () => wokeBriefly(),
    // "Cancel this sleep": a sleep started by mistake. Asks first, then deletes it (Pop-up with Undo).
    cancelsleep: () => { const e = all().find(x => x.id === S.sheet?.runningId) || L.runningSleep(all()); cancelRecords('sleep', e ? [e] : []); },
  },
  // edit: true when the tap comes from the edit card (the sleep options are shown there too).
  tap(ds, list, { readEditInputs }) {
    if (ds.spick) { keepSleepInputs(); const i = $('#sl-pick'); if (i) openPicker(i); return true; }
    if (ds.sback) {
      keepSleepInputs();
      const sh = S.sheet; sh.sleepStart -= +ds.sback * L.MIN;
      db.saveEntry(sh.runningId, { start: sh.sleepStart });
      if (!sh.periodTouched && L.dayOrNight(sh.sleepStart) !== sh.d.period) { sh.d.period = L.dayOrNight(sh.sleepStart); db.saveEntry(sh.runningId, { period: sh.d.period }); }
      toast(`Asleep since ${clock(sh.sleepStart)}`, []);
      drawSheet(); return true;
    }
    if (ds.slfold) { if (S.sheet.kind === 'edit') readEditInputs(); else keepSleepInputs(); const o = S.sheet.slOpen ||= {}; o[ds.slfold] = !o[ds.slfold]; drawSheet(); return true; }
    if (ds.sl) {
      const cut = ds.sl.indexOf(':'), f = ds.sl.slice(0, cut), v = ds.sl.slice(cut + 1); // an own name may hold ':'
      const edit = S.sheet.kind === 'edit';
      if (edit) readEditInputs(); else keepSleepInputs();
      const d = edit ? S.sheet.draft : S.sheet.d;
      d[f] = f !== 'period' && d[f] === v ? null : v; // tap a picked option again to clear it
      if (f === 'period') S.sheet.periodTouched = true;
      else if (d[f] != null && S.sheet.slOpen) S.sheet.slOpen[f] = false; // a pick folds it shut, showing the choice
      if (!edit && S.sheet.runningId) db.saveEntry(S.sheet.runningId, { [f]: d[f] });
      drawSheet(); return true;
    }
    return false;
  },
  // Night light checkbox and temperature (sleep card and edit card).
  change(ev) {
    if (!S.sheet) return false;
    // "Pick a time": the latest moment at that clock time that isn't in the future (so 11:50 PM picked at 00:10 is last night).
    if (ev.target.id === 'sl-pick' && S.sheet.kind === 'sleep' && S.sheet.runningId && ev.target.value) {
      const sh = S.sheet, [h, m] = ev.target.value.split(':').map(Number), d = new Date(); d.setHours(h, m, 0, 0);
      if (d.getTime() > Date.now()) d.setDate(d.getDate() - 1);
      sh.sleepStart = d.getTime(); db.saveEntry(sh.runningId, { start: sh.sleepStart });
      if (!sh.periodTouched && L.dayOrNight(sh.sleepStart) !== sh.d.period) { sh.d.period = L.dayOrNight(sh.sleepStart); db.saveEntry(sh.runningId, { period: sh.d.period }); }
      toast(`Asleep since ${clock(sh.sleepStart)}`, []);
      drawSheet(); return true;
    }
    if (ev.target.id === 'sl-temp' && S.sheet.kind === 'sleep' && S.sheet.runningId) { saveRunningSleepText(); return true; }
    if (ev.target.id !== 'sl-light') return false;
    if (S.sheet.kind === 'edit') { S.sheet.draft.nightLight = ev.target.checked; return true; }
    S.sheet.d.nightLight = ev.target.checked;
    if (S.sheet.runningId) db.saveEntry(S.sheet.runningId, { nightLight: ev.target.checked });
    return true;
  },
};
