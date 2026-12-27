// Shared building blocks that every feature uses: the app's state, formatting, logging a record,
// the toast at the bottom, and opening/closing cards ("sheets").
// Features import from here. This file never imports a feature, so there are no loops.

import * as db from './db.js';
import * as L from './logic.js';

export const APP_VERSION = 'V2';
export const PEOPLE = ['Sergio', 'Ana Rita'];
export const WINDOW_DAYS = 7; // the live view keeps the last week; older days load on request

export const store = {
  get: k => { try { return localStorage.getItem('picos.' + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem('picos.' + k, v); } catch {} },
};

export const S = {
  fid: store.get('family'),
  me: store.get('me'),
  baby: null, babies: [], // the baby on screen, and every baby of the family (babies.js)
  entries: [], older: [], olderFrom: null,
  pending: new Set(),
  contacts: [], contactsPending: new Set(),
  milk: [], milkPending: new Set(), // milk portions still holding milk
  supplements: [], // supplement set-up (Supplement feature)
  growth: [], // every growth measurement ever, not just the last week (Growth feature)
  care: [], // every bath, massage and nail trim ever (Baby care features)
  vaccines: [], // the vaccines the parents chose (Vaccines feature)
  vacDoses: [], // every vaccine given, ever (Vaccines feature)
  visits: [], // every doctor visit ever (Doctor visits feature)
  medicines: [], // the medicine cabinet (Medicine cabinet feature)
  milestones: [], // every milestone ever (Milestones feature)
  solids: [], // every solid meal ever (Solid food feature)
  allergies: [], // known allergies (Allergies feature)
  illnesses: [], illnessRecs: [], // illnesses, and every temperature and medicine ever (Illness feature)
  awake: [], // when each phone was in use at night (Night shifts feature)
  features: null, // the on/off switches, see features.js
  view: 'home',
  sheet: null, // { kind, ...data } while a sheet is open
  af: null, // Activity screen filters; reset every time the screen opens
};

export const $ = sel => document.querySelector(sel);
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Run when another baby comes on screen (babies.js): a feature that keeps loaded records outside S clears them here.
export const onBaby = [];
export const buzz = () => navigator.vibrate?.(25);

// app.js fills these in, so features can redraw without importing app.js.
export const hooks = { render: () => {}, drawSheet: () => {}, openEdit: () => {}, onSheetClose: () => {},
  // ⭐ Milestone tick under notes (set by app.js and the Milestones feature)
  mileOn: () => false, mileOf: () => null, linkMile: () => null,
  // More than one baby (set by babies.js)
  babyOnLog: () => ({ both: '', actions: [], undo: () => {} }), toastBaby: () => '', switchBaby: () => {}, withBaby: (id, fn) => fn(), otherBabies: () => [],
  askHint: () => '', // 🩺 where a ticked question goes (set by Doctor visits)
  afterLog: () => {} }; // after a new record is saved (Sleep: "Is the baby awake?" when a feed or diaper comes during a sleep)
// A pop-up belongs to the page it was shown on: going to another page closes it (persona round 3: a "Question added ·
// Undo" pop-up followed the parent back to Today and covered Coming up). Not in its first moments, for an action
// that shows its pop-up and then moves to another page itself.
let toastPage = '';
const pageKey = () => `${S.view || ''}|${S.tab || ''}`;
export const render = () => {
  const el = document.getElementById('toast');
  if (el && !el.hidden && toastPage && pageKey() !== toastPage && performance.now() - toastAt > 400) hideToast();
  hooks.render();
};
export const drawSheet = () => hooks.drawSheet();
export const openEdit = (id, focusNote) => hooks.openEdit(id, focusNote);

// ---------- Formatting ----------
export const pad = n => String(n).padStart(2, '0');
export function dur(ms) {
  const m = Math.max(0, Math.round(ms / L.MIN));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${pad(r)}` : `${h} h`;
}
export function ago(t) {
  const ms = Date.now() - t;
  if (ms < L.MIN) return 'just now';
  if (ms < L.DAY) return dur(ms);
  return `${Math.floor(ms / L.DAY)} d`;
}
export const agoLong = t => { const a = ago(t); return a === 'just now' ? a : `${a} ago`; };
export function clockTimer(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${pad(m)}:${pad(s % 60)}`;
}
// 12 or 24 hour clock, per phone (Settings → General). Until it's picked, it follows the phone's language.
export const phoneClock = () => /h2[34]/.test(new Intl.DateTimeFormat([], { hour: 'numeric' }).resolvedOptions().hourCycle || '') ? '24' : '12';
export const clockPick = () => store.get('clock') || phoneClock();
export const h24 = () => clockPick() === '24';
// "2:40 PM" or "14:40"; two = "02:40 PM" (lists, where times line up).
export const hm = (t, two = false) => new Date(t).toLocaleTimeString([], { hour: two || h24() ? '2-digit' : 'numeric', minute: '2-digit', hourCycle: h24() ? 'h23' : 'h12' });
// The Feed button's last-feed time: "2:40 PM", "Yest. 11:50 PM", then "3 d ago".
export function feedClock(t, now = Date.now()) {
  const s = hm(t);
  if (L.startOfDay(t) === L.startOfDay(now)) return s;
  if (L.startOfDay(t) === L.startOfDay(L.startOfDay(now) - 1)) return `Yest. ${s}`;
  return agoLong(t);
}
export const clock = t => hm(t, true);
export function toInput(t) { const d = new Date(t); return new Date(t - d.getTimezoneOffset() * L.MIN).toISOString().slice(0, 16); }
export function fromInput(v) { return v ? new Date(v).getTime() : null; }
export function dayLabel(t) {
  const d0 = L.startOfDay(t), today = L.startOfDay();
  if (d0 === today) return 'Today';
  if (d0 === L.startOfDay(today - 1)) return 'Yesterday';
  return new Date(t).toLocaleDateString([], { weekday: 'long', day: 'numeric', month: 'short' });
}
export const side = k => (k === 'left' ? 'Left' : k === 'both' ? 'Left + Right' : 'Right');
export const longDate = t => `${new Date(t).toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' })}, ${hm(t)}`;
export const shortDate = t => new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
// "in 3 d", "in 5 h", "expired 2 h ago", "in 4 months"
export function untilText(t, now = Date.now()) {
  // Time left rounds down, like the bag's own page ("16 days" there, never "17 d" here: persona round 3).
  const ms = t - now, a = Math.abs(ms), r = ms > 0 ? Math.floor : Math.round;
  const s = a < L.HOUR ? `${Math.max(1, r(a / L.MIN))} min` : a < 2 * L.DAY ? `${r(a / L.HOUR)} h`
    : a < 60 * L.DAY ? `${r(a / L.DAY)} d` : `${r(a / (30.44 * L.DAY))} months`;
  return ms > 0 ? `use within ${s}` : `expired ${s} ago`;
}
// A list row that opens a page (More, Reports): icon, title, note, ›.
export const navRow = (nav, icon, title, note, extra = '') => `<button class="li" data-nav="${nav}"><span class="ic">${icon}</span>
      <span class="m"><b>${esc(title)}</b><small>${esc(note)}</small></span>${extra}<span class="chev">›</span></button>`;
// Who logged a record is always shown by initials (S / AR), never the full name (Sergio, 2026-12-16).
export const initials = by => (by === 'Sergio' ? 'S' : by === 'Ana Rita' ? 'AR' : String(by || '').split(/\s+/).filter(Boolean).map(w => w[0].toUpperCase()).join(''));
export const whoTag = by => by ? `<span class="who ${by === 'Sergio' ? 's' : 'a'}">${initials(by)}</span>` : '';

// ---------- Milk labels (shared by Pumping, Bottle and Milk Stock) ----------
export const PLACE = { room: 'Room temp', fridge: 'Fridge', freezer: 'Freezer', thawed: 'Defrosted' };
export const PLACE_EMOJI = { room: '🏠', fridge: '❄️', freezer: '🧊', thawed: '💧' };
export const PLACE_KEEP = { room: `use within ${L.MILK_RULES.roomHours} hours`, fridge: `use within ${L.MILK_RULES.fridgeDays} days`,
  freezer: `use within ${L.MILK_RULES.freezerMonths} months`, thawed: `use within ${L.MILK_RULES.thawedHours} h of fully thawed` };
export const CONTAINER = { bag: 'Bag', bottle: 'Bottle' };
// 'defrosting' (grey, not ready for 12 h), 'defrosted' (light blue, ready) or '' for other bags.
export const defrostClass = p => (p.place !== 'thawed' ? '' : L.isDefrosting(p) ? 'defrosting' : 'defrosted');

// ---------- Records ----------
// Every record this phone knows about (the last week plus any older days loaded), newest first.
export function all() { return L.visible([...S.entries, ...S.older.filter(o => !S.entries.some(e => e.id === o.id))]); }

export function syncBadge() {
  const n = S.pending.size + S.contactsPending.size + S.milkPending.size;
  const offline = !navigator.onLine;
  const text = n ? `${n} waiting to sync${offline ? ' (offline)' : ''}` : offline ? 'Offline · saved on phone' : 'Synced';
  return `<span class="sync ${n || offline ? 'waiting' : ''}"><span class="dot"></span>${text}</span>`;
}

export function logEntry(fields, { toastText, undo = true, extra = [], alsoUndo = null, tail = null } = {}) {
  const id = fields.id || db.newId();
  const now = Date.now();
  const e = { id, type: fields.type, kind: fields.kind ?? null, start: fields.start ?? now, end: fields.end ?? null,
    ml: fields.ml ?? null, color: fields.color ?? null, note: fields.note ?? '', by: S.me, createdAt: now, deleted: false };
  if (e.type === 'diaper' || (e.type === 'feed' && !['left', 'right', 'bottle'].includes(e.kind))) e.end = e.start;
  if (e.type === 'sleep') for (const k of L.SLEEP_FIELDS) e[k] = fields[k] ?? null;
  if (e.type === 'pump') { e.end = fields.end ?? e.start; Object.assign(e, { code: fields.code ?? null, seq: fields.seq ?? null, bags: fields.bags ?? [], portions: fields.portions ?? [], sessionId: fields.sessionId ?? null }); }
  if (e.kind === 'bottle') for (const k of ['source', 'targetMl', 'preparedMl', 'leftoverMl', 'window']) e[k] = fields[k] ?? null;
  if (e.kind === 'bottle') e.uses = fields.uses ?? [];
  if (e.type === 'supplement') { e.end = e.start; Object.assign(e, { supId: fields.supId ?? null, name: fields.name ?? '', dose: fields.dose ?? '' }); }
  if (e.type === 'vaccine') { e.end = e.start; Object.assign(e, { vacId: fields.vacId ?? null, name: fields.name ?? '', place: fields.place ?? null }); }
  if (e.type === 'growth') { e.end = e.start; Object.assign(e, { weightG: fields.weightG ?? null, lengthCm: fields.lengthCm ?? null, headCm: fields.headCm ?? null, place: fields.place ?? null }); }
  if (fields.askDoc) e.askDoc = true; // 🩺 Ask the doctor (a note is optional)
  if (fields.manual || S.sheet?.past || S.pastTick) e.manual = true; // ✍️ Manual input: logged afterwards, from a past-record card
  if (fields.more) Object.assign(e, fields.more); // a feature's own fields (Doctor visits, Illness, Milestones…)
  db.saveEntry(id, e);
  if (fields.mile?.on && hooks.linkMile(e, fields.mile)) toastText += ' · ⭐ milestone added'; // ⭐ Milestone tick
  if (e.uses?.length) for (const u of e.uses) db.adjustMilk(u.id, -u.ml);
  buzz();
  setTimeout(() => hooks.afterLog(e), 0); // after the pop-up below
  // With several babies: whose record it is goes first in the pop-up, and "Both babies" saves a copy for each.
  const more = hooks.babyOnLog(e, !!(S.sheet?.both || S.bothTick));
  if (more.both) toastText = `${more.both} · ${toastText}`;
  const actions = [];
  if (undo) actions.push({ label: 'Undo', fn: () => { db.saveEntry(id, { deleted: true }); more.undo(); if (e.mileId) db.saveEntry(e.mileId, { deleted: true }); returnMilk(e); alsoUndo?.(); } });
  actions.push(...extra(id), ...more.actions);
  if (tail) toastText += tail() || '';
  if (e.type !== 'pump' && e.type !== 'pumpsession' && e.type !== 'colostrum') actions.push({ label: 'Note', fn: () => openEdit(id, true) });
  toast(toastText, actions);
  return id;
}

// Undo/delete: a bottle puts its milk back; a pump removes its bags.
// Colostrum: its new containers go, and what it added to an open syringe comes off again.
export function returnMilk(e) {
  if (e.type === 'pump' || e.type === 'colostrum') for (const id of e.portions || []) db.saveMilk(id, { deleted: true });
  for (const t of e.topUps || []) db.topUpMilk(t.id, -t.ml);
  for (const u of e.uses || []) db.adjustMilk(u.id, u.ml);
}
// A timer started by mistake (Feed, Sleep, Pump): the red "Cancel this …" link at the bottom of its card.
export const cancelLink = (act, what) => `<button class="dellink cancel-run" data-act="${act}">Cancel this ${what}</button>`;
// Asks first, then deletes the records (and their ⭐ milestones), puts any bottle milk back, closes the card.
// The Pop-up has Undo, in case Yes was the wrong tap too.
export function cancelRecords(what, list, sub = 'Nothing will be saved. It won\u2019t show in Last 24 hours, the handoff or Notion.') {
  const entries = [...new Map(list.map(e => [e.id, e])).values()]; // each record once (its milk goes back once)
  if (!entries.length) return closeSheet();
  confirmBox(`Cancel this ${what}?`, 'Yes, cancel', () => {
    for (const e of entries) { db.saveEntry(e.id, { deleted: true }); if (e.mileId) db.saveEntry(e.mileId, { deleted: true }); returnMilk(e); }
    closeSheet(); buzz();
    toast(`${what[0].toUpperCase() + what.slice(1)} cancelled · nothing saved`, [{ label: 'Undo', fn: () => {
      for (const e of entries) { db.saveEntry(e.id, { deleted: false }); if (e.mileId) db.saveEntry(e.mileId, { deleted: false }); retakeMilk(e); } } }]);
  }, { sub, no: 'Keep it', danger: true });
}
export function retakeMilk(e) {
  if (e.type === 'pump' || e.type === 'colostrum') for (const id of e.portions || []) db.saveMilk(id, { deleted: false });
  for (const t of e.topUps || []) db.topUpMilk(t.id, t.ml);
  for (const u of e.uses || []) db.adjustMilk(u.id, -u.ml);
}

// ---------- Toast ----------
let toastTimer;
export let toastActions = [];
// When the pop-up appeared: its buttons ignore taps in the first 0.45 s, which belong to the button that was under the
// finger a moment ago (persona round 2: a double tap on a diaper button landed on Undo and removed the diaper).
let toastAt = 0;
export const toastFresh = () => (!navigator.webdriver || !!window.__tapGuard) && performance.now() - toastAt < 450;
export function toast(text, actions = []) {
  const who = hooks.toastBaby(text); if (who) text = `${who} · ${text}`; // with several babies every pop-up about a record says whose
  const el = $('#toast');
  toastActions = actions;
  el.innerHTML = `<span class="msg">${esc(text)}</span>${actions.map((a, i) => `<button data-toast="${i}">${esc(a.label)}</button>`).join('')}`;
  el.style.transform = ''; el.style.opacity = ''; el.classList.remove('leaving');
  el.hidden = false; document.body.classList.add('toast-on'); toastAt = performance.now(); toastPage = pageKey();
  toastAutoHide(actions.length ? 7000 : 2500);
}
export function toastAutoHide(ms) { clearTimeout(toastTimer); toastTimer = setTimeout(hideToast, ms); }
export function hideToast() {
  clearTimeout(toastTimer);
  $('#toast').hidden = true; document.body.classList.remove('toast-on');
}
export const stopToastTimer = () => clearTimeout(toastTimer);

// A small in-app popup with Cancel and one action button.
// Options: sub = a smaller line under the question, no = the label of the button that backs out, danger = red action button.
export function confirmBox(text, okLabel, onOk, { sub = '', no = 'Cancel', danger = false, onNo = null } = {}) {
  const el = document.createElement('div');
  el.className = 'confirm';
  el.innerHTML = `<div class="confirm-box" role="dialog"><p>${esc(text)}</p>${sub ? `<p class="confirm-sub">${esc(sub)}</p>` : ''}
    <div class="btn-row"><button class="btn" data-cf="no">${esc(no)}</button><button class="btn ${danger ? 'danger-fill' : 'primary'}" data-cf="yes">${esc(okLabel)}</button></div></div>`;
  el.addEventListener('click', ev => {
    const b = ev.target.closest('[data-cf]');
    ev.stopPropagation();
    if (!b) return;
    el.remove();
    if (b.dataset.cf === 'yes') onOk(); else onNo?.();
  });
  document.body.appendChild(el);
}
export function alertBox(text, sub) {
  const el = document.createElement('div');
  el.className = 'confirm';
  el.innerHTML = `<div class="confirm-box" role="alertdialog"><p>${esc(text)}</p>${sub ? `<p class="fine" style="margin:0 0 14px;font-weight:400;font-size:16px">${esc(sub)}</p>` : ''}
    <div class="btn-row"><button class="btn primary" data-cf="ok">OK</button></div></div>`;
  el.addEventListener('click', ev => { ev.stopPropagation(); if (ev.target.closest('[data-cf]')) el.remove(); });
  document.body.appendChild(el);
}

// ---------- Sheets (the cards that open over the screen) ----------
export function openSheet(kind, data = {}) {
  const fresh = !S.sheet;
  if (S.pastNext) { data = { ...data, past: true }; S.pastNext = false; } // opened from "Add a past record"
  if (fresh) history.pushState({ sheet: true }, '');
  S.sheet = { kind, start: null, color: null, note: '', showNote: false, askDoc: false, ...data };
  if (kind === 'edit' && data.draft && !data.orig) S.sheet.orig = { ...data.draft }; // what "Leave without saving?" compares with
  drawSheet();
  $('#sheet').hidden = false; document.documentElement.classList.add('sheet-open');
  if (fresh) $('#sheet').scrollTop = 0;
}
export function closeSheet(fromBack = false) {
  if (!S.sheet) return;
  hooks.onSheetClose(S.sheet); // lets the feature save anything still typed
  if (S.sheet.past) { S.pastTick = true; queueMicrotask(() => { S.pastTick = false; }); } // a card that saves as it closes still marks its record
  if (S.sheet.both) { S.bothTick = true; queueMicrotask(() => { S.bothTick = false; }); }
  S.sheet = null;
  $('#sheet').hidden = true; document.documentElement.classList.remove('sheet-open');
  if (!fromBack) { S.ignorePop = true; history.back(); }
  render();
}

// When it happened: 5 · 10 · 15 min ago · Pick a time (the app's picker; a time later than now = yesterday).
// No chip picked = the moment you tap Start or Save. Tapping a picked chip again un-picks it. Always one line.
// On a past-record card the chips go further back: 15 · 30 min · 1 h ago · Pick a time.
export const PAST_CHIPS = [[15, '15 min'], [30, '30 min'], [60, '1 h ago']];
export function timeChips() {
  const opts = S.sheet.past ? PAST_CHIPS : [[5, '5 min'], [10, '10 min'], [15, '15 min']];
  const sel = S.sheet.startOffset ?? null, custom = sel === 'custom' && S.sheet.customTime;
  const t = new Date(custom ? S.sheet.customTime : Date.now()).toTimeString().slice(0, 5);
  return `<div class="timeline-chips fit">${opts.map(([v, l]) => `<button class="chip ${sel === v ? 'on' : ''}" data-offset="${v}">${l}</button>`).join('')}<button class="chip ${custom ? 'on' : ''}" data-offset="${custom ? 'unpick' : 'pick'}">${custom ? `${clock(S.sheet.customTime)}${S.sheet.customTime < startOfToday() ? ' yesterday' : ''}` : 'Pick a time'}</button><input type="time" id="tc-pick" hidden value="${t}"></div>`;
}
const startOfToday = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); };
// "HH:MM" picked today, or yesterday if that's later than now.
export function pickedTime(hhmm, now = Date.now()) {
  const [h, m] = hhmm.split(':').map(Number), d = new Date(now); d.setHours(h, m, 0, 0);
  return d.getTime() > now ? d.getTime() - 864e5 : d.getTime();
}
export function sheetStart() {
  const o = S.sheet.startOffset;
  if (o === 'custom') return S.sheet.customTime || Date.now();
  return o ? Date.now() - o * L.MIN : Date.now();
}
// ---------- Past records ("+ Past record") ----------
// The round "+" with its "Past record" label, bottom right. On the Feed, Sleep and Pump cards it opens the
// form for a record logged afterwards (no timers); on Last 24 hours it opens "Add a past record".
// Pages with records (Activity, Last 24 h): one round + bottom right. Cards (a running feed, sleep or pump) get a
// plain link in the card instead, so nothing floats over their buttons (persona pilot, Dec 23 2026).
export const pastFab = act => `<button class="pastfab" data-act="${act}" aria-label="Add a past record"><span class="rd">+</span></button>`;
export const pastLink = (act, what) => `<button class="notebtn pastlink" data-act="${act}">＋ Add a past ${what}</button>`;
// The line on top of a past-record card.
export const pastBanner = (more = '') => `<div class="pastbanner"><span class="e">✍️</span><span>Fill in what you remember. It's saved as <span class="mi">✍️ Manual input</span>${more}</span></div>`;
export const manualTag = e => (e?.manual ? ' <span class="mi">✍️ Manual input</span>' : '');

export function noteBlock({ mile = true } = {}) {
  return S.sheet.showNote
    ? `<label class="field"><span>Note (optional)</span><textarea id="note" placeholder="e.g. spit up a bit">${esc(S.sheet.note)}</textarea></label>${askDocBox(S.sheet.askDoc, { mile })}`
    : `<button class="notebtn" data-act="shownote">+ Add a note</button>`;
}
// A note box (with its ticks) folded behind "+ Add a note" on record cards. Both are drawn, the box hidden, so
// nothing typed elsewhere is lost: tapping the link (data-opennote, app.js) just shows the box. It starts open
// when the record already has a note or a tick, and stays open through redraws once opened (S.sheet.noteOpen).
export function noteFold(inner, open = false, label = '+ Add a note') {
  return open || S.sheet?.noteOpen ? `<div class="notefold">${inner}</div>`
    : `<button class="notebtn" data-opennote>${esc(label)}</button><div class="notefold" hidden>${inner}</div>`;
}
// The tick boxes under a note, side by side on one slim row:
// 🩺 Ask the doctor (the note joins the list on the next doctor visit) and ⭐ Milestone (only when Milestones is on;
// saving adds a milestone on the record's day, named in the "Milestone name" field that shows while it's ticked).
export function askDocBox(on, { noteId = 'note', mile = true } = {}) {
  const sh = S.sheet || {}, showMile = mile && hooks.mileOn();
  const hint = hooks.askHint();
  return `<div class="noteticks"><label class="check askdoc"><input type="checkbox" id="askdoc" ${on ? 'checked' : ''}><span>🩺 Ask the doctor</span></label>${showMile
    ? `<label class="check askdoc"><input type="checkbox" id="mile" data-note="${noteId}" ${sh.mile ? 'checked' : ''}><span>⭐ Milestone</span></label>` : ''}</div>${hint ? `<div class="ask-hint">🩺 ${hint}</div>` : ''}${showMile
    ? `<label class="field milename"><span>Milestone name</span><input id="mile-name" value="${esc(sh.mileName || '')}" placeholder="e.g. First smile" autocomplete="off"></label>` : ''}`;
}
// A milestone name from a note: its first sentence, at most 6 words.
export function mileTitle(note = '') {
  const first = String(note).trim().split(/[\n.!?]/)[0].trim().split(/\s+/).filter(Boolean);
  const t = first.slice(0, 6).join(' ').replace(/[,;:\-–]+$/, '');
  return t ? t[0].toUpperCase() + t.slice(1) : '';
}
// The ⭐ Milestone tick and name, read before the card closes.
export const readMile = () => ({ on: !!($('#mile')?.checked ?? S.sheet?.mile), name: ($('#mile-name')?.value ?? S.sheet?.mileName ?? '').trim() });
// For a card that opens an existing record: is it linked to a milestone, and its name.
export const mileState = rec => { const m = rec?.mileId ? hooks.mileOf(rec.mileId) : null; return { mile: !!m, mileName: m?.title || '' }; };
export const readAsk = () => !!($('#askdoc')?.checked ?? S.sheet?.askDoc);
export const readNote = () => ($('#note')?.value ?? S.sheet.note ?? '').trim();
