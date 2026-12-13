// Sleep: one tap starts the timer and opens the card for details (day/night, cover, where, sound,
// night light, room temperature); "Woke up" on home stops it. Records: type 'sleep'.

import { tempNum, tempIn, tempUnit } from '../units.js';
import * as db from '../db.js';
import * as L from '../logic.js';
import { openPicker } from '../picker.js';
import { S, $, dur, ago, clock, whoTag, buzz, toast, logEntry, closeSheet, drawSheet, openSheet, openEdit, noteBlock, readNote, readAsk, readMile, hooks, all, pastFab } from '../core.js';

// Sleep options: [stored value, label]. Labels also go to Notion as-is.
export const SLEEP_OPTS = {
  cover: [['swaddle', 'Swaddle'], ['sleeping_bag', 'Sleeping bag'], ['blanket', 'Blanket']],
  location: [['bassinet', 'Bedside bassinet'], ['crib', 'Crib'], ['cot', 'Cot'], ['other', 'Other']],
  sound: [['silence', 'Silence'], ['white_noise', 'White noise'], ['music', 'Music']],
};
export const optLabel = (field, v) => (SLEEP_OPTS[field]?.find(o => o[0] === v) || [])[1] || '';

// Sleep card: Start saves a new sleep with the chosen details; Woke up stops the running one.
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
    // One tap starts the timer; the card opens so details can be set while it counts.
    const d = L.sleepDefaults(list);
    const id = logEntry({ type: 'sleep', ...d }, { toastText: 'Asleep from now', extra: () => [] });
    return openSheet('sleep', { runningId: id, sleepStart: Date.now(), d });
  }
  // Tap while asleep (home "Woke up"): stop and save at once, no card. Changes are made on the record in Activity.
  const end = Date.now();
  db.saveEntry(running.id, { end });
  buzz();
  toast(`Woke up · slept ${dur(end - running.start)}`, [
    { label: 'Undo', fn: () => db.saveEntry(running.id, { end: null }) },
    { label: 'Edit', fn: () => openEdit(running.id) },
  ]);
}
// Keep typed values when the card redraws after a tap.
function keepSleepInputs() {
  if (S.sheet.d) S.sheet.d.tempC = readTemp();
  if (S.sheet.showNote) S.sheet.note = readNote();
}
export function sleepDetails(d) {
  const chips = f => `<div class="seg">${SLEEP_OPTS[f].map(([v, l]) => `<button class="chip ${d[f] === v ? 'on' : ''}" data-sl="${f}:${v}">${l}</button>`).join('')}</div>`;
  return `<div class="daynight">
      <button class="dn ${d.period === 'day' ? 'on' : ''}" data-sl="period:day"><span class="emoji">☀️</span>Day</button>
      <button class="dn ${d.period === 'night' ? 'on' : ''}" data-sl="period:night"><span class="emoji">🌙</span>Night</button></div>
    <div class="section-label">Cover</div>${chips('cover')}
    <div class="section-label">Where</div>${chips('location')}
    <div class="section-label">Sound</div>${chips('sound')}
    <div class="lt-row">
      <label class="field"><span>Room temperature</span><div class="temp-row"><input type="number" inputmode="decimal" step="0.5" id="sl-temp" value="${d.tempC == null ? '' : tempNum(d.tempC)}"><b>${tempUnit()}</b></div></label>
      <label class="check"><input type="checkbox" id="sl-light" ${d.nightLight ? 'checked' : ''}><span>💡 Night light</span></label></div>`;
}
export function readTemp() {
  const v = $('#sl-temp')?.value;
  if (v == null) return S.sheet?.d?.tempC ?? L.SLEEP_TEMP_DEFAULT;
  const n = parseFloat(String(v).replace(',', '.'));
  return Number.isFinite(n) ? Math.round(tempIn(n) * 10) / 10 : null;
}

function sleepBody() {
  const sh = S.sheet, st = sh.sleepStart, back = [[5, '5 min'], [10, '10 min'], [15, '15 min']];
  return `<div class="sleepcard"><div class="sheet-title"><h2>Sleep</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
      <div class="sleep-status"><span class="emoji">😴</span><div><b>Sleeping since ${clock(st)}</b><small>${dur(Date.now() - st)} so far</small></div></div>
      <div class="section-label">Fell asleep earlier?</div>
      <div class="timeline-chips fit">${back.map(([m, l]) => `<button class="chip" data-sback="${m}">${l}</button>`).join('')}<button class="chip" data-spick="1">Pick a time</button><input type="time" id="sl-pick" hidden value="${new Date(st).toTimeString().slice(0, 5)}"></div>
      ${sleepDetails(sh.d)}
      ${noteBlock()}
      <p class="fine">Changes are saved as you make them. Close the card any time; it keeps counting. Tap Woke up at the bottom of Today when the baby wakes.</p>
      <button class="btn wide closebtn" data-act="close">Close</button></div>${pastFab('pastsleep')}`;
}

function describe(e) {
  const extra = [e.period === 'night' ? '🌙' : e.period === 'day' ? '☀️' : '', optLabel('location', e.location), optLabel('cover', e.cover)].filter(Boolean);
  return { ic: '😴', what: (e.end == null ? 'Sleeping…' : `Slept ${dur(e.end - e.start)}`) + (extra.length ? ` · ${extra.join(' · ')}` : '') };
}

function sleepTile({ list, now }) {
  const sl = L.sleepState(list, now);
  // One line in the handoff card: "Asleep since 13:55 · 37 min" or "Awake for 1h 10m · since 12:45".
  const last = list.find(e => e.type === 'sleep');
  const text = !sl ? 'Sleep <b>–</b> <span class="m">· none yet</span>'
    : sl.asleep ? `Asleep <b>since ${clock(sl.since)}</b> <span class="m">· ${ago(sl.since)}</span>`
    : `Awake <b>for ${ago(sl.since)}</b> <span class="m">· since ${clock(sl.since)}</span>`;
  return { order: 30, html: `<div class="tile sleep hrow ${sl?.asleep ? 'running' : ''}"><span class="hdot"></span>
    <span class="htext">${text}</span>${whoTag(last?.by)}</div>` };
}

function sleepButton({ list, now }) {
  const sl = L.sleepState(list, now);
  return { order: 30, html: sl?.asleep
    ? `<button class="act sleep running" data-act="sleep"><span class="emoji">🌤️</span>Woke up<span class="hint" data-ago="${sl.since}">${ago(sl.since)}</span></button>`
    : `<button class="act sleep" data-act="sleep"><span class="emoji">😴</span>Sleep<span class="hint">${sl ? `awake ${ago(sl.since)}` : 'start'}</span></button>` };
}

export default {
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
    if (ds.sl) {
      const [f, v] = ds.sl.split(':');
      const edit = S.sheet.kind === 'edit';
      if (edit) readEditInputs(); else keepSleepInputs();
      const d = edit ? S.sheet.draft : S.sheet.d;
      d[f] = f !== 'period' && d[f] === v ? null : v; // tap a picked option again to clear it
      if (f === 'period') S.sheet.periodTouched = true;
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
