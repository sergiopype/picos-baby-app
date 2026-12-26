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
import { S, esc, clockTimer, dur, toast, logEntry, render, hooks, openSheet, closeSheet } from '../core.js';
import { qbtn, listRow } from './kit.js';
import { goalOf, setGoal } from '../features.js';
import { defineOptions, opt } from '../opts.js';

export const GOAL_OPTIONS = [5, 10, 15, 20, 30, 45, 60];

// Suggested minutes a day for the baby's age in days (null birth = 30).
export function ageGoal(birth, now = Date.now()) {
  if (!birth) return 30;
  const days = Math.floor((L.startOfDay(now) - new Date(`${birth}T00:00`).getTime()) / L.DAY);
  return days < 30 ? 10 : days < 61 ? 20 : 30;
}
const goalKey = () => (S.baby?.id ? `tummy_${S.baby.id}` : 'tummy'); // each baby its own
export const goalNow = (now = Date.now()) => goalOf(goalKey(), ageGoal(S.baby?.birth, now));

export const running = list => list.find(e => e.type === 'tummy' && e.end == null) || null;

// Minutes today (a running session counts up to now; a session that started before midnight counts from midnight).
// Tummy time settings → Floor play counts too (an Extra): each Play activity logged "on the tummy" adds 5 minutes.
export const FLOOR_MIN = 5;
export function minutesToday(list, now = Date.now()) {
  const from = L.startOfDay(now);
  const ms = list.filter(e => e.type === 'tummy').reduce((a, e) => a + Math.max(0, Math.min(e.end ?? now, now) - Math.max(e.start, from)), 0);
  const floor = opt('tummy', 'floor') ? list.filter(e => e.type === 'play' && e.onTummy && !e.deleted && e.start >= from && e.start <= now).length * FLOOR_MIN : 0;
  return Math.floor(ms / L.MIN) + floor;
}

function card({ list, now }) {
  const run = running(list), mins = minutesToday(list, now), goal = goalNow(now), left = Math.max(0, goal - mins), look = opt('tummy', 'look');
  if (look === 'until' && !run && !left) return ''; // Tummy time settings → On Today: Only until done
  const ring = look === 'ring' ? `<span class="tt-ring" style="--p:${Math.min(100, Math.round(mins / goal * 100))}%" aria-hidden="true"></span>` : '';
  const pill = run ? `<span class="dc-st tt-run">Stop</span>`
    : left ? `<span class="dc-st tt-left">${left} min left</span>` : '<span class="dc-st tt-done">✓ Done</span>';
  // Tapping the minutes ("4 of 10 min") opens today's last finished session in the edit card (minutes, start, delete);
  // the rest of the card starts or stops tummy time. No ✏️ (Dec 14): the minutes sit on a see-through layer on top of the card.
  const last = !run && list.filter(e => e.type === 'tummy' && e.end != null && e.end >= L.startOfDay(now)).sort((a, b) => b.end - a.end)[0];
  const sub = run ? `<span class="dc-s">On tummy <b data-timer="${run.start}">${clockTimer(now - run.start)}</b></span>` : `<span class="dc-s ${last ? 'tt-hide' : ''}">${mins} of ${goal} min</span>`;
  return { order: 27, html: `<div class="dc-wrap"><button class="dc tummycard ${run ? 'running' : ''} ${!run && !left ? 'done' : ''}" data-act="tummy" aria-label="${run ? 'Stop tummy time' : 'Start tummy time'}">
    <span class="dc-e">🧸</span>${ring}<span class="dc-t">Tummy time</span>${sub}${pill}</button>
    ${last ? `<div class="dc tummycard tt-ovl"><span class="dc-e">🧸</span><span class="dc-t">Tummy time</span><button class="dc-s tt-mins" data-edit="${last.id}" aria-label="Edit the last tummy time">${mins} of ${goal} min</button></div>` : ''}</div>` };
}

// Tummy time settings → Log: Quick minutes. The card asks how long, after the fact (no timer).
const QUICK = [3, 5, 10, 15];
function quickBody() {
  return `<div class="sheet-title"><h2>🧸 Tummy time</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <div class="section-label">How long, just now?</div>
    <div class="gap-opts">${QUICK.map(m => `<button class="chip" data-tquick="${m}">${m} min</button>`).join('')}</div>
    <p class="fine">Saved as ending now. To use the timer again: Tummy time settings → Log → Timer.</p>`;
}
function toggle(list) {
  const run = running(list);
  if (!run && opt('tummy', 'log') === 'quick') return openSheet('tummyq');
  if (run) {
    const end = Date.now();
    db.saveEntry(run.id, { end });
    toast(`Tummy time ${dur(end - run.start)}`, [{ label: 'Undo', fn: () => db.saveEntry(run.id, { end: null }) }, { label: 'Edit', fn: () => hooks.openEdit(run.id) }]);
    return;
  }
  logEntry({ type: 'tummy', start: Date.now(), end: null }, { toastText: 'Tummy time started', extra: () => [] });
}

// Settings (shared pattern, opts.js): the daily goal, stored where it always was (features doc, goal.tummy).
const options = defineOptions('tummy', [
  { id: 'strip', part: 'show', kind: 'tick', label: 'Show the running timer on every page', def: false,
    note: 'Off Today: one slim strip above the tab bar (or at the bottom of a page) while tummy time runs, so it is not forgotten. Tap it to go back to Today.' },
  { id: 'look', part: 'show', kind: 'chips', label: 'Card style', def: 'line', choices: [['line', 'Progress line'], ['ring', 'Ring'], ['until', 'Only until done']],
    note: 'How the Tummy time card looks. Only until done: the card goes once the goal is reached.' },
  { id: 'goal', part: 'rule', kind: 'chips', label: 'Daily goal', get: () => S.features?.goal?.[goalKey()] || 0, set: v => setGoal(goalKey(), v),
    choices: () => [[0, `By age (${ageGoal(S.baby?.birth)} min now)`], ...GOAL_OPTIONS.map(n => [n, `${n} min`])],
    note: `The Tummy time card on Today counts the minutes and says how many are left. By age: 10 min a day in the first month
      (2–3 short sessions of 3–5 minutes, AAP), 20 min at 1–2 months, then 30 min (WHO: at least 30 minutes a day before crawling).
      Always awake and watched.` },
  { id: 'log', part: 'rule', kind: 'chips', label: 'Log', def: 'timer', choices: [['timer', 'Timer'], ['quick', 'Quick minutes']],
    note: 'Quick minutes: tap 3, 5, 10 or 15 min after the fact. Easier when the baby is on your chest.' },
  { id: 'floor', part: 'extra', kind: 'switch', label: 'Floor play counts too', def: false,
    note: 'On the Play page, tick "On the tummy" before logging: each one adds 5 minutes to the goal.' },
]);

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
  options,
  actions: { tummy: list => toggle(list) },
  sheets: { tummyq: { body: quickBody } },
  tap(ds) {
    if (!ds.tquick) return false;
    const now = Date.now(), m = +ds.tquick; closeSheet();
    logEntry({ type: 'tummy', start: now - m * L.MIN, end: now }, { toastText: `Tummy time ${m} min saved`, extra: () => [] });
    return true;
  },
};
