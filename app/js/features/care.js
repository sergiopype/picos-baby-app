// Baby care: Bath, Massage and Nails. Three features (each with its own switch) made from one recipe.
//
// Each time is an ordinary record in "entries": type 'care', kind 'bath' | 'massage' | 'nails', end = start.
// Today: one row "Baby care" with a cell per switched-on feature: emoji, name, and when it was last done
// ("today ✓", "yesterday", "3 days ago"). One tap logs it now (Undo and Note in the popup; Note opens the
// edit card, where the time can be changed too). The cell turns amber with "due" once the gap has passed.
//
// The gap (every how many days) is shared by both phones: families/<id>/meta/features, field gap.<id>.
// Defaults follow AAP guidance: bath about 3 times a week (every 2 days), fingernails about twice a week
// (every 3 days), massage daily when the baby enjoys it. Change it on the feature's settings page
// (Settings → tap the feature's name).
//
// Baths are days apart and older than the live week, so Bath also listens to every care record ever
// (one small query, db.watchType), shared by all three.

import * as L from '../logic.js';
import * as db from '../db.js';
import { S, esc, logEntry, render, openSheet, closeSheet, drawSheet, toast, hm } from '../core.js';
import { gapOf, setGap } from '../features.js';
import { defineOptions, opt, setOpt } from '../opts.js';
import { delBtn } from './kit.js';

// Every care record ever (from the all-time listener), plus the live week (newest first).
export function careRecords(list = [], kind) {
  const byId = new Map((S.care || []).map(e => [e.id, e]));
  for (const e of list) if (e.type === 'care' && !byId.has(e.id)) byId.set(e.id, e);
  return L.visible([...byId.values()].filter(e => e.type === 'care' && (!kind || e.kind === kind))).sort((a, b) => b.start - a.start);
}

// Whole calendar days between two times (0 = same day).
export const daysBetween = (t, now = Date.now()) => Math.round((L.startOfDay(now) - L.startOfDay(t)) / L.DAY);

// What a cell says, and whether it's due: never done → "not yet"; done today → "today ✓";
// otherwise "yesterday" / "3 days ago", with due = true once the gap has passed.
export function careStatus(last, gap, now = Date.now()) {
  if (!last) return { text: 'not yet', due: false };
  const d = daysBetween(last.start, now);
  if (d <= 0) return { text: 'today ✓', due: false, done: true };
  return { text: d === 1 ? 'yesterday' : `${d} days ago`, due: d >= gap };
}

// Time of day tag (Baby care settings → Extras, off): "due this evening" instead of just "due".
const TOD = { morning: 'this morning', evening: 'this evening' };
export const dueWord = tod => (opt('care', 'tod') && TOD[tod] ? TOD[tod] : 'due');
// In the night look nothing in Baby care reads as due: it waits for the morning (persona pilot, Dec 23 2026).
const nightLook = () => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark';
const tile = (id, emoji, name, st0, tod) => { const st = nightLook() ? { ...st0, due: false } : st0; return `<button class="wk care-${esc(id)} ${st.due ? 'due' : ''} ${st.done ? 'done' : ''}" data-care="${esc(id)}" aria-label="Log ${esc(name.toLowerCase())} now">
      <span class="wk-e">${esc(emoji)}</span><b>${esc(name)}</b><small>${esc(st.text)}${st.due ? ` · ${dueWord(tod)}` : ''}</small></button>`; };

function make({ id, name, emoji, gap, about, order, past, ends }) {
  const cell = ({ list, now }) => {
    if (ends && careRecords(list, ends.kind)[0]) return ''; // e.g. the cord fell off: the cell is gone for good
    const last = careRecords(list, id)[0], st = careStatus(last, gapOf(id, gap), now);
    return { order, html: tile(id, emoji, name, st, opt(id, 'tod')) };
  };
  return {
    id, name, emoji, group: 'Baby care', defaultOn: true, about,
    owns: e => e.type === 'care' && (e.kind === id || e.kind === ends?.kind),
    describe: e => e.kind === ends?.kind ? { ic: '🎉', what: ends.past } : { ic: emoji, what: past },
    filter: ['care', '🛁 Baby care', 70],
    edit: () => ({ title: `Edit ${name.toLowerCase()}`, hasEnd: false, beforeSave(x) { x.end = x.start; } }),
    care: cell,
    // Its settings (Settings → tap the name, or its fold on the Baby care settings page): how often.
    options: defineOptions(id, [
      { id: 'gap', part: 'rule', kind: 'chips', label: 'How often', get: () => gapOf(id, gap), set: v => setGap(id, v),
        choices: [1, 2, 3, 4, 5, 7, 10, 14].map(n => [n, n === 1 ? 'Daily' : `${n} days`]),
        note: `The ${name} cell on Today turns amber and says "due" once it's been this long. Suggested: every ${gap === 1 ? 'day' : `${gap} days`}. ${about}` },
      { id: 'tod', part: 'rule', kind: 'chips', label: 'Time of day', def: 'any', when: () => !!opt('care', 'tod'),
        choices: [['any', 'Any'], ['morning', 'Morning'], ['evening', 'Evening']], note: 'When due, the tile says "this morning" or "this evening".' },
    ]),
    tap(ds) {
      if (ds.care === id) {
        logEntry({ type: 'care', kind: id, start: Date.now(), end: Date.now() }, { toastText: `${name} logged`,
          extra: () => ends ? [{ label: ends.label, fn: () => logEntry({ type: 'care', kind: ends.kind, start: Date.now(), end: Date.now() }, { toastText: ends.toast, extra: () => [] }) }] : [] });
        return true;
      }
      return false;
    },
  };
}

export const bath = {
  ...make({ id: 'bath', name: 'Bath', emoji: '🛁', gap: 2, order: 10, past: 'Bath',
    about: 'About 3 times a week is enough in the first year; more often can dry the skin (AAP).' }),
  watch: () => db.watchType('care', ({ list }) => { S.care = list; render(); }), // for all three
};
export const massage = make({ id: 'massage', name: 'Massage', emoji: '💆', gap: 1, order: 20, past: 'Massage',
  about: 'No medical schedule: daily is common when the baby is calm and enjoys it.' });
export const nails = make({ id: 'nails', name: 'Nails', emoji: '✂️', gap: 3, order: 30, past: 'Nails trimmed',
  about: 'Fingernails grow fast: about twice a week stops scratches. Toenails need it less (AAP).' });
export const face = make({ id: 'face', name: 'Face', emoji: '🧼', gap: 1, order: 40, past: 'Face cleaned',
  about: 'Wipe eyes (inner to outer corner), face and neck folds with warm water and cotton, daily.' });
export const earnose = make({ id: 'earnose', name: 'Ear & nose', emoji: '👂', gap: 3, order: 50, past: 'Ear and nose care',
  about: 'Clean only the outer ear and the nose opening; nothing inside (no cotton buds).' });
// Cord care: daily until the cord falls off. "Cord fell off" in the popup after logging ends it: the cell
// goes away and Activity keeps the day (type 'care', kind 'cordoff').
export const cord = make({ id: 'cord', name: 'Cord', emoji: '🩹', gap: 1, order: 60, past: 'Cord care',
  about: 'Keep it clean and dry; it usually falls off in 1 to 3 weeks.',
  ends: { kind: 'cordoff', label: 'Cord fell off', toast: 'Cord fell off 🎉', past: 'Cord fell off' } });

// ---------- Your own care items (Sergio, Dec 17: special treatments) ----------
// Baby care settings → Extras → Your own care items: name, emoji, How often (Twice a day, Daily, every N days, or
// When needed = never amber) and an optional how-to line. Shown or hidden on Today from Arrange Today → Baby care ▾
// (per phone; `show` is the tick this card had until Dec 21, read once by layout.js). Stored once for both phones in the
// features doc (opt.care.own = [{ id, n, e, often, how, show }]). Each time is a record type 'care',
// kind 'own:<id>', with its name saved on it (name), so Activity and Notion keep the name even if it's renamed or removed.
export const OFTEN = [['twice', 'Twice a day'], [1, 'Daily'], [2, '2 days'], [3, '3 days'], [7, 'Weekly'], ['need', 'When needed']];
export const ownItems = () => (Array.isArray(opt('care', 'own')) ? opt('care', 'own') : []);
const saveOwn = items => setOpt('care', 'own', items);
const ownById = id => ownItems().find(x => x.id === id);
const kindOf = x => `own:${x.id}`;
// Skip one time of an item (both phones, the last 2 weeks kept): not a record, so it never counts as done.
export function setOwnSkip(id, d, t, on) {
  const x = ownById(id); if (!x) return '';
  const from = L.dayKey(Date.now() - 14 * L.DAY), rest = (x.skips || []).filter(s => s.d >= from && !(s.d === d && s.t === t));
  saveOwn(ownItems().map(y => (y.id === id ? { ...y, skips: on ? [...rest, { d, t, by: S.me }] : rest } : y)));
  return x.n;
}

// What an own tile says. Twice a day: "1 of 2 today", due once the morning has gone (none yet) or the evening has
// come (only one). When needed: never due.
export function ownStatus(x, list, now = Date.now()) {
  const recs = careRecords(list, kindOf(x)), last = recs[0];
  // Skipped from Due now: not due again until its next day.
  const lastSkip = x.often === 'twice' ? '' : (x.skips || []).map(s => s.d).sort().pop(), ago = lastSkip ? daysBetween(new Date(`${lastSkip}T12:00`).getTime(), now) : Infinity;
  if (x.often === 'twice') {
    const n = recs.filter(e => e.start >= L.startOfDay(now)).length, h = new Date(now).getHours();
    if (n >= 2) return { text: 'today ✓✓', due: false, done: true };
    if (x.times?.every(Boolean) && x.times.length > 1) { // with its own times: only the latest one asks
      const slots = L.careSlots(x.times, recs, now, x.skips), closed = slots.every(L.supClosed);
      return { text: n ? '1 of 2 today' : closed ? 'skipped today' : last ? 'not yet today' : 'not yet', due: slots.some(s => !L.supClosed(s) && s.at <= now), done: closed && !!n };
    }
    return { text: n ? '1 of 2 today' : last ? 'not yet today' : 'not yet', due: n === 0 ? h >= 12 : h >= 18 };
  }
  const st = careStatus(last, x.often === 'need' ? Infinity : +x.often || 1, now);
  if (!st.done && ago < (+x.often || 1)) return { ...st, due: false, text: ago === 0 ? 'skipped today' : st.text };
  return x.often === 'need' ? { ...st, due: false } : st;
}

function ownCells({ list, now }) {
  const items = ownItems().map((x, i) => ({ slot: kindOf(x), order: 100 + i, html: tile(kindOf(x), x.e || '✨', x.n, ownStatus(x, list, now), x.tod) }));
  const t = teethTile(list); if (t) items.push(t);
  return items.length ? { items } : '';
}

// The list on the Baby care settings page, with "＋ Add a care item" below.
function ownListHtml() {
  const items = ownItems();
  const oftenText = o => (OFTEN.find(([v]) => String(v) === String(o)) || [, ''])[1];
  return `<div class="opt-row opt-own"><span class="opt-l"><b>Your own care items</b><small>For special treatments: same tile on Today, same How often. Hide one from Arrange Today → Baby care ▾.</small></span></div>
    ${items.map(x => `<button class="li own-care" data-ownedit="${esc(x.id)}"><span class="ic">${esc(x.e || '✨')}</span><span class="m"><b>${esc(x.n)}</b>
      <small>${esc(oftenText(x.often))}${x.times?.some(Boolean) ? ` · 🔔 ${x.times.filter(Boolean).map(t => hm(new Date(`2000-01-01T${t}`))).join(', ')}` : ''}${x.how ? ` · ${esc(x.how)}` : ''}</small></span><span class="chev">›</span></button>`).join('')}
    <button class="ol-add" data-act="ownadd">＋ Add a care item</button>`;
}

function ownBody() {
  const d = S.sheet.draft, chip = (v, l) => `<button class="chip ${String(d.often) === String(v) ? 'on' : ''}" data-ownoften="${v}">${l}</button>`;
  return `<div class="sheet-title"><h2>${d.isNew ? 'Add a care item' : 'Edit care item'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <div class="own-name"><label class="field own-e"><span>Emoji</span><input id="oc-e" maxlength="4" value="${esc(d.e || '')}" placeholder="✨"></label>
      <label class="field"><span>Name</span><input id="oc-n" value="${esc(d.n || '')}" placeholder="e.g. Oil hair, Clean gums" autocomplete="off"></label></div>
    <div class="section-label">How often</div><div class="gap-opts">${OFTEN.map(([v, l]) => chip(v, l)).join('')}</div>
    <p class="fine">${d.often === 'need' ? 'When needed: never turns amber, just says when it was last done.' : 'The tile turns amber with "due" once it\'s time.'}</p>
    ${d.often === 'need' ? '' : `<div class="own-times">${Array.from({ length: d.often === 'twice' ? 2 : 1 }, (_, i) => `<label class="field"><span>${d.often === 'twice' ? (i ? 'Second time (optional)' : 'First time (optional)') : 'Time (optional)'}</span>
        <input type="time" id="oc-t${i}" value="${esc(d.times?.[i] || '')}"></label>`).join('')}</div>
      <p class="fine">With a time, it shows on 🔔 Reminders on days it's due and not logged yet.</p>`}
    <label class="field"><span>How to (optional)</span><input id="oc-how" value="${esc(d.how || '')}" placeholder="e.g. A few drops, massage in gently"></label>
    <button class="btn primary wide" data-act="ownsave">Save</button>
    ${d.isNew ? '' : `<div style="text-align:center;margin-top:8px">${delBtn('owndel', S.sheet.confirmDelete, 'Remove')}</div>
      <p class="fine" style="text-align:center">Removing keeps the times already logged.</p>`}`;
}
const keepOwn = () => { const d = S.sheet?.draft; if (!d) return; for (const [k, id] of [['e', 'oc-e'], ['n', 'oc-n'], ['how', 'oc-how']]) { const el = document.getElementById(id); if (el) d[k] = el.value; }
  [0, 1].forEach(i => { const el = document.getElementById(`oc-t${i}`); if (el) { d.times = [d.times?.[0] || '', d.times?.[1] || '']; d.times[i] = el.value; } }); };

export const careown = {
  id: 'careown', name: 'Your own care', emoji: '✨', group: 'Baby care', toggle: false,
  about: 'Your own care items (Baby care settings → Extras).',
  owns: e => e.type === 'care' && String(e.kind || '').startsWith('own:'),
  describe: e => { const x = ownById(String(e.kind).slice(4)); return { ic: x?.e || '✨', what: x?.n || e.name || 'Care' }; },
  filter: ['care', '🛁 Baby care', 70],
  edit: () => ({ title: 'Edit care', hasEnd: false, beforeSave(x) { x.end = x.start; } }),
  care: ownCells,
  sheets: { careown: { body: ownBody, keep: keepOwn } },
  actions: {
    ownadd: () => openSheet('careown', { draft: { id: db.newId().slice(0, 8), isNew: true, often: 1, show: true }, confirmDelete: false }),
    ownsave: () => {
      keepOwn(); const d = S.sheet.draft, n = String(d.n || '').trim().replace(/\s+/g, ' ');
      if (!n) { toast('Type a name first', []); return; }
      const x = { id: d.id, n, e: String(d.e || '').trim(), often: d.often, how: String(d.how || '').trim(), show: d.show !== false, times: d.often === 'need' ? [] : (d.times || []).slice(0, d.often === 'twice' ? 2 : 1), ...(d.tod ? { tod: d.tod } : {}), ...(ownById(d.id)?.skips ? { skips: ownById(d.id).skips } : {}) };
      const items = ownItems().filter(y => y.id !== x.id), i = ownItems().findIndex(y => y.id === x.id);
      i >= 0 ? items.splice(i, 0, x) : items.push(x);
      saveOwn(items); closeSheet(); toast(`${x.e ? `${x.e} ` : ''}${n} saved`, []); render();
    },
    owndel: () => {
      if (!S.sheet.confirmDelete) { keepOwn(); S.sheet.confirmDelete = true; drawSheet(); return; }
      const id = S.sheet.draft.id, was = ownItems(); saveOwn(was.filter(y => y.id !== id)); closeSheet();
      toast('Removed · its times are kept', [{ label: 'Undo', fn: () => saveOwn(was) }]); render();
    },
    teethadd: () => { addTeeth(); toast('🦷 Brush teeth added · twice a day', []); render(); },
  },
  tap(ds) {
    if (ds.ownedit) { const x = ownById(ds.ownedit); if (x) openSheet('careown', { draft: { ...x }, confirmDelete: false }); return true; }
    if (ds.ownoften) { keepOwn(); const v = ds.ownoften; S.sheet.draft.often = /^\d+$/.test(v) ? +v : v; drawSheet(); return true; }
    if (ds.care?.startsWith('own:')) {
      const x = ownById(ds.care.slice(4)); if (!x) return true;
      logEntry({ type: 'care', kind: ds.care, start: Date.now(), end: Date.now(), more: { name: x.n, ...(ds.slot ? { slot: ds.slot } : {}) } }, { toastText: `${x.n} logged`, extra: () => [] });
      return true;
    }
    return false;
  },
};

// Brush teeth suggestion (Extras, on): once ⭐ First tooth is saved, a Daily check card offers a Teeth item
// (twice a day, a smear of fluoride toothpaste: AAP). Shown until added or "No thanks".
const hasTooth = list => (list || []).concat(S.milestones || []).some(e => e.type === 'milestone' && !e.deleted && (e.key === 'tooth' || /tooth|teeth/i.test(e.title || '')));
function addTeeth() {
  if (!ownItems().some(x => /teeth|tooth/i.test(x.n))) saveOwn([...ownItems(), { id: db.newId().slice(0, 8), n: 'Brush teeth', e: '🪥', often: 'twice', how: 'A rice-grain smear of fluoride toothpaste', show: true }]);
  setOpt('care', 'teethDone', true);
}
function teethTile(list) {
  if (!opt('care', 'teeth') || opt('care', 'teethDone') || !hasTooth(list) || ownItems().some(x => /teeth|tooth/i.test(x.n))) return null;
  return { slot: 'teeth', order: 200, html: `<button class="wk due teeth-sug" data-act="teethadd" aria-label="Add Brush teeth to Baby care">
    <span class="wk-e">🦷</span><b>First tooth!</b><small>Tap to add Brush teeth</small></button>` };
}

// The Baby care settings page (Arrange → Baby care): Show, then Extras with your own items.
defineOptions('care', [
  { id: 'when', part: 'show', kind: 'chips', label: 'Show tiles', def: 'always', choices: [['always', 'Always'], ['due', 'Only when due']],
    note: 'Only when due keeps the Baby care block empty until something needs doing.' },
  { id: 'own', part: 'extra', kind: 'html', def: [], html: ownListHtml },
  { id: 'teeth', part: 'extra', kind: 'switch', label: 'Suggest teeth care', def: true, note: 'When ⭐ First tooth is saved, a 🦷 tile in Baby care offers a Brush teeth item (twice a day). Switch off for no thanks.' },
  { id: 'teethDone', baby: true, part: 'extra', kind: 'html', def: false, html: () => '' },
  { id: 'tod', part: 'extra', kind: 'switch', label: 'Time of day tag', def: false, note: 'Each item gets Any · Morning · Evening; a due tile says "this evening".' },
]);
