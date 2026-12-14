// Tummy Time: a card in Daily checks on Today, "12 of 20 min" and "8 min left", like the mockup.
//
// Each session is a record (type 'tummy') with start and end; end is empty while it runs, so the other phone
// sees the timer too (like a breast feed). Tap the card to start, tap it again to stop.
//
// The daily goal follows the baby's age (from the birth date) unless the parents set their own on the
// feature's page (Settings → tap "Tummy Time"; shared in meta/features, field goal.tummy):
//   first month 10 min (start from day one with 2–3 short sessions of 3–5 min: AAP, NIH Safe to Sleep),
//   1–2 months 20 min, from 2 months 30 min (WHO: at least 30 min a day for babies not yet crawling).

import * as L from '../logic.js';
import * as db from '../db.js';
import { S, esc, clockTimer, dur, toast, logEntry, render, hooks } from '../core.js';
import { qbtn, listRow } from './kit.js';
import { goalOf, setGoal } from '../features.js';

export const GOAL_OPTIONS = [5, 10, 15, 20, 30, 45, 60];

// Suggested minutes a day for the baby's age in days (null birth = 30).
export function ageGoal(birth, now = Date.now()) {
  if (!birth) return 30;
  const days = Math.floor((L.startOfDay(now) - new Date(`${birth}T00:00`).getTime()) / L.DAY);
  return days < 30 ? 10 : days < 61 ? 20 : 30;
}
export const goalNow = (now = Date.now()) => goalOf('tummy', ageGoal(S.baby?.birth, now));

export const running = list => list.find(e => e.type === 'tummy' && e.end == null) || null;

// Minutes today (a running session counts up to now; a session that started before midnight counts from midnight).
export function minutesToday(list, now = Date.now()) {
  const from = L.startOfDay(now);
  const ms = list.filter(e => e.type === 'tummy').reduce((a, e) => a + Math.max(0, Math.min(e.end ?? now, now) - Math.max(e.start, from)), 0);
  return Math.floor(ms / L.MIN);
}

function card({ list, now }) {
  const run = running(list), mins = minutesToday(list, now), goal = goalNow(now), left = Math.max(0, goal - mins);
  const pill = run ? `<span class="dc-st tt-run">Stop</span>`
    : left ? `<span class="dc-st tt-left">${left} min left</span>` : '<span class="dc-st tt-done">✓ Done</span>';
  // Tapping the minutes ("4 of 10 min") opens today's last finished session in the edit card (minutes, start, delete);
  // the rest of the card starts or stops tummy time. No ✏️ (Dec 14): the minutes sit on a see-through layer on top of the card.
  const last = !run && list.filter(e => e.type === 'tummy' && e.end != null && e.end >= L.startOfDay(now)).sort((a, b) => b.end - a.end)[0];
  const sub = run ? `<span class="dc-s">On tummy <b data-timer="${run.start}">${clockTimer(now - run.start)}</b></span>` : `<span class="dc-s ${last ? 'tt-hide' : ''}">${mins} of ${goal} min</span>`;
  return { order: 27, html: `<div class="dc-wrap"><button class="dc tummycard ${run ? 'running' : ''} ${!run && !left ? 'done' : ''}" data-act="tummy" aria-label="${run ? 'Stop tummy time' : 'Start tummy time'}">
    <span class="dc-e">🧸</span><span class="dc-t">Tummy time</span>${sub}${pill}</button>
    ${last ? `<div class="dc tummycard tt-ovl"><span class="dc-e">🧸</span><span class="dc-t">Tummy time</span><button class="dc-s tt-mins" data-edit="${last.id}" aria-label="Edit the last tummy time">${mins} of ${goal} min</button></div>` : ''}</div>` };
}

function toggle(list) {
  const run = running(list);
  if (run) {
    const end = Date.now();
    db.saveEntry(run.id, { end });
    toast(`Tummy time ${dur(end - run.start)}`, [{ label: 'Undo', fn: () => db.saveEntry(run.id, { end: null }) }, { label: 'Edit', fn: () => hooks.openEdit(run.id) }]);
    return;
  }
  logEntry({ type: 'tummy', start: Date.now(), end: null }, { toastText: 'Tummy time started', extra: () => [] });
}

function settings() {
  const own = S.features?.goal?.tummy || 0, age = ageGoal(S.baby?.birth);
  return `<div class="panel"><h3>Daily goal</h3>
    <p>The Tummy time card on Today counts the minutes and says how many are left.</p>
    <div class="gap-opts"><button class="chip ${own ? '' : 'on'}" data-tgoal="0">By age (${age} min now)</button>
      ${GOAL_OPTIONS.map(n => `<button class="chip ${own === n ? 'on' : ''}" data-tgoal="${n}">${n} min</button>`).join('')}</div>
    <p class="fine">By age: 10 min a day in the first month (start from day one with 2–3 short sessions of 3–5 minutes, AAP),
      20 min at 1–2 months, then 30 min (WHO: at least 30 minutes a day before crawling). Many babies build up to about an hour by 3–4 months.
      Always awake and watched.</p></div>`;
}

export default {
  id: 'tummy', name: 'Tummy Time', emoji: '🧸', group: 'Activities', defaultOn: true,
  about: 'Minutes on the tummy each day against a goal for the baby\'s age. Tap the card to start and stop.',
  owns: e => e.type === 'tummy',
  filter: ['tummy', '🧸 Tummy time', 45],
  describe: e => ({ ic: '🧸', what: e.end == null ? 'Tummy time · running' : `Tummy time · ${dur(e.end - e.start)}` }),
  edit: d => ({ title: 'Edit tummy time', hasEnd: true }),
  card,
  // Arrange views: the List-view row on Today (▶ Start / ⏹ Stop acts straight away).
  cardRow: ({ list, now }) => { const run = running(list), mins = minutesToday(list, now), goal = goalNow(now), left = Math.max(0, goal - mins);
    return { order: 27, html: listRow('', '🧸', 'Tummy time', run ? 'On tummy now' : `${mins} of ${goal} min${left ? ` · ${left} min left` : ' · ✓ done'}`, qbtn(run ? '⏹ Stop' : '▶ Start', 'data-act="tummy"', run ? 'go' : '')) }; },
  settings,
  actions: { tummy: list => toggle(list) },
  tap(ds) {
    if (ds.tgoal != null) { setGoal('tummy', +ds.tgoal); render(); return true; }
    return false;
  },
};
