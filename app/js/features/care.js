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
import { S, esc, logEntry, render } from '../core.js';
import { gapOf, setGap } from '../features.js';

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

function make({ id, name, emoji, gap, about, order, past, ends }) {
  const cell = ({ list, now }) => {
    if (ends && careRecords(list, ends.kind)[0]) return ''; // e.g. the cord fell off: the cell is gone for good
    const last = careRecords(list, id)[0], st = careStatus(last, gapOf(id, gap), now);
    return { order, html: `<button class="wk care-${id} ${st.due ? 'due' : ''} ${st.done ? 'done' : ''}" data-care="${id}" aria-label="Log ${esc(name.toLowerCase())} now">
      <span class="wk-e">${emoji}</span><b>${esc(name)}</b><small>${esc(st.text)}${st.due ? ' · due' : ''}</small></button>` };
  };
  return {
    id, name, emoji, group: 'Baby care', defaultOn: true, about,
    owns: e => e.type === 'care' && (e.kind === id || e.kind === ends?.kind),
    describe: e => e.kind === ends?.kind ? { ic: '🎉', what: ends.past } : { ic: emoji, what: past },
    filter: ['care', '🛁 Baby care', 70],
    edit: () => ({ title: `Edit ${name.toLowerCase()}`, hasEnd: false, beforeSave(x) { x.end = x.start; } }),
    care: cell,
    // Its settings page (Settings → tap the name): how often.
    settings: () => {
      const g = gapOf(id, gap), opts = [1, 2, 3, 4, 5, 7, 10, 14];
      return `<div class="panel"><h3>How often</h3>
        <p>The ${esc(name)} cell on Today turns amber and says "due" once it's been this many days.</p>
        <div class="gap-opts">${opts.map(n => `<button class="chip ${g === n ? 'on' : ''}" data-gap="${id}:${n}">${n === 1 ? 'Daily' : `${n} days`}</button>`).join('')}</div>
        <p class="fine">Suggested: every ${gap === 1 ? 'day' : `${gap} days`}. ${esc(about)}</p></div>`;
    },
    tap(ds) {
      if (ds.care === id) {
        logEntry({ type: 'care', kind: id, start: Date.now(), end: Date.now() }, { toastText: `${name} logged`,
          extra: () => ends ? [{ label: ends.label, fn: () => logEntry({ type: 'care', kind: ends.kind, start: Date.now(), end: Date.now() }, { toastText: ends.toast, extra: () => [] }) }] : [] });
        return true;
      }
      if (ds.gap?.startsWith(`${id}:`)) { setGap(id, +ds.gap.split(':')[1]); render(); return true; }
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
