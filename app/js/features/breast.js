// Breast Feeding: Left / Right timers. Records: type 'feed', kind 'left' or 'right'.
// Shares the Feed tile, button and card with Bottle Feeding (see feeding.js).

import * as db from '../db.js';
import * as L from '../logic.js';
import { S, side, dur, buzz, toast, logEntry, closeSheet, drawSheet, sheetStart, readNote, readAsk, readMile, clock, all, cancelRecords, confirmBox, openEdit } from '../core.js';
import { feedTile, feedButton, feedsToday } from './feeding.js';
import { feedEdit, feedSheet } from './bottle.js';
import { defineOptions, opt } from '../opts.js';

// Settings (opts.js). "Just tap the side" logs a finished feed with its side and no timer (manual: the time
// isn't noted). The cluster rule lives in logic.js (L.FEED). Latch chips sit inside "+ Add a note".
export const options = defineOptions('breast', [
  { id: 'strip', part: 'show', kind: 'tick', label: 'Show the running timer on every page', def: false,
    note: 'Off Today: one slim strip above the tab bar (or at the bottom of a page) while a breastfeed runs, so it is not forgotten. Tap it to open the Feed card.' },
  { id: 'next', part: 'show', kind: 'tick', label: 'Which side is next', def: true, note: 'On the handoff line and the Feed card.' },
  { id: 'sidemin', part: 'show', kind: 'tick', label: 'Minutes per side', def: 'd', note: '"Left 12 · Right 8" on the handoff line. Off: just the sides.' },
  { id: 'mode', part: 'rule', kind: 'chips', label: 'Breastfeeding', def: 'timer', choices: [['timer', 'Timer'], ['tap', 'Just tap the side']],
    note: 'Just tap the side: Left or Right logs the feed and the side at once, no timer. Many parents stop timing after week 2.' },
  { id: 'cluster', part: 'rule', kind: 'chips', label: 'Feeds close together', def: 'one', choices: [['one', 'Count as one'], ['separate', 'Keep separate']],
    note: 'Count as one: a feed that starts within the time below of the last one ending is the same feed in Today\'s totals and the stats (cluster feeding stays honest).' },
  { id: 'clusterMin', part: 'rule', sub: true, kind: 'stepper', label: 'Within', def: L.FEED_GAP_MIN.def, min: L.FEED_GAP_MIN.min, max: L.FEED_GAP_MIN.max, step: 5, unit: 'min',
    note: 'Type your own, or use − and +. 5 to 90 min.', when: () => opt('breast', 'cluster') === 'one' },
  { id: 'again', part: 'extra', kind: 'switch', label: '"Feed again around" hint', def: false,
    note: 'A quiet "next ~14:40" on the Feed button. A hint, never an alarm: newborns feed 8 to 12 times a day, on demand.' },
  { id: 'againGap', part: 'extra', sub: true, kind: 'chips', label: 'From', def: 0, when: () => opt('breast', 'again'),
    choices: [[0, 'Your last 3 days'], [120, '2 h'], [150, '2 h 30'], [180, '3 h']] },
  { id: 'nudge', part: 'extra', kind: 'switch', label: 'Switch-sides nudge', def: false, note: 'The running side pulses softly and says "Switch sides?" after a while.' },
  { id: 'nudgeMin', part: 'extra', sub: true, kind: 'chips', label: 'After', def: 15, when: () => opt('breast', 'nudge'),
    choices: [[10, '10 min'], [15, '15 min'], [20, '20 min']] },
  { id: 'latch', part: 'extra', kind: 'switch', label: 'Latch and comfort chips', def: false,
    note: 'Good · Shallow · Sore inside "+ Add a note" on the Feed card. Sore two days in a row ticks 🩺 Ask the doctor by itself.' },
]);

export const LATCH = [['good', '👍 Good'], ['shallow', '😕 Shallow'], ['sore', '😣 Sore']];
// Sore today after a sore feed yesterday → 🩺 Ask the doctor.
export function soreTwoDays(list, now = Date.now()) {
  const y = L.startOfDay(now) - L.DAY;
  return list.some(e => L.isBreast(e) && e.latch === 'sore' && e.start >= y && e.start < y + L.DAY);
}
const latchFields = sh => {
  if (!opt('breast', 'latch') || !sh?.latch) return {};
  return { latch: sh.latch, ...(sh.latch === 'sore' && soreTwoDays(all()) ? { askDoc: true } : {}) };
};

// "Stop feeding" on the Feed card: ends the side that's running and closes the feed (every part loses open).
// The note typed on the card goes on the feed's first part.
// A side left running over 45 min (persona round 3: 58 min saved as 58 min): Stop asks first. "It ended earlier"
// saves it and opens that side's record to set the end.
export const LONG_SIDE = 45;
function stopFeeding(ask = true) {
  const of = L.openFeed(all());
  if (!of) return closeSheet();
  const now = Date.now(), was = of.running;
  if (ask && was && now - was.start > LONG_SIDE * L.MIN) {
    return confirmBox(`${was.kind === 'left' ? 'Left' : 'Right'} has run ${dur(now - was.start)}. Did the feed end earlier?`, 'It ended earlier',
      () => { stopFeeding(false); openEdit(was.id); }, { no: `No, save ${dur(now - was.start)}`, onNo: () => stopFeeding(false) });
  }
  const note = S.sheet?.showNote ? readNote() : '';
  for (const e of of.parts) db.saveEntry(e.id, { open: false, ...(e.end == null ? { end: now } : {}) });
  if (note && !of.parts[0].note) db.saveEntry(of.parts[0].id, { note });
  const lf = latchFields(S.sheet); if (lf.latch) db.saveEntry(of.parts[0].id, lf);
  closeSheet(); buzz();
  const sides = [of.left && `Left ${dur(of.left)}`, of.right && `Right ${dur(of.right)}`].filter(Boolean).join(' + ');
  toast(`${sides || 'Feed'} saved`, [{ label: 'Undo', fn: () => { for (const e of of.parts) db.saveEntry(e.id, { open: true }); if (was) db.saveEntry(was.id, { end: null }); } }]);
}

// "Cancel this feed" on the Feed card (a feed started by mistake): after Yes, cancel, every part of the open
// feed and a running bottle are deleted. A bottle's milk goes back to its bags.
function cancelFeed() {
  const list = all(), of = L.openFeed(list), bottle = L.runningBottle(list);
  const entries = [...new Map([...(of?.parts || []), ...(bottle ? [bottle] : [])].map(e => [e.id, e])).values()]; // a bottle can be a part too
  cancelRecords('feed', entries, bottle?.uses?.length
    ? 'Nothing will be saved. The milk goes back to its bag in Milk stock.'
    : undefined);
}

export default {
  id: 'breast', name: 'Breast feeding', emoji: '🤱', group: 'Activities', defaultOn: true,
  about: 'Left and right timers, and which side is next.',
  owns: e => L.isBreast(e),
  filter: ['feed', '🍼 Feed', 10], // one Feed chip for breast and bottle, as in V1
  describe: e => ({ ic: '🤱', what: `${side(e.kind)} breast · ${e.end == null ? 'feeding…' : e.manual && e.end === e.start ? 'time not noted' : dur(e.end - e.start)}` }),
  edit: feedEdit,
  tile: ctx => feedTile(ctx),
  button: ctx => feedButton(ctx),
  today: ctx => feedsToday(ctx),
  sheets: { feed: feedSheet },
  actions: {
    stopfeeding: () => stopFeeding(),
    cancelfeed: () => cancelFeed(),
  },
  // Left / Right on the Feed card. The card stays open while the baby feeds: tapping the other side
  // switches (the first one stops), tapping the side that's running pauses it, tapping it again carries on.
  options,
  tap(ds) {
    if (ds.latch) { if (S.sheet?.showNote) S.sheet.note = readNote(); S.sheet.latch = S.sheet.latch === ds.latch ? null : ds.latch; drawSheet(); return true; }
    if (!ds.feed) return false;
    const k = ds.feed, of = L.openFeed(all());
    if (S.sheet?.showNote) S.sheet.note = readNote();
    if (of) {
      const now = Date.now();
      if (of.running?.kind === k) { db.saveEntry(of.running.id, { end: now }); buzz(); toast(`${side(k)} paused · tap it to carry on`); return true; }
      if (of.running) db.saveEntry(of.running.id, { end: now });
      logEntry({ type: 'feed', kind: k, more: { open: true } }, { toastText: of.running ? `Switched to ${side(k)}` : `${side(k)} started`, extra: () => [] });
      return true;
    }
    const startAt = sheetStart(), note = readNote(), askDoc = readAsk(), mile = readMile();
    const backdated = Date.now() - startAt > L.MIN;
    if (opt('breast', 'mode') === 'tap') { // Just tap the side: a finished feed, no timer
      const lf = latchFields(S.sheet); closeSheet();
      logEntry({ type: 'feed', kind: k, start: startAt, end: startAt, manual: true, note, askDoc: askDoc || lf.askDoc, mile, more: lf.latch ? { latch: lf.latch } : undefined },
        { toastText: `${side(k)} breast logged${backdated ? ` at ${clock(startAt)}` : ''}`, extra: () => [] });
      return true;
    }
    S.sheet.note = ''; S.sheet.showNote = false;
    logEntry({ type: 'feed', kind: k, start: startAt, note, askDoc, mile, more: { open: true } }, { toastText: `${side(k)} breast started${backdated ? ` at ${clock(startAt)}` : ''}`, extra: () => [] });
    return true;
  },
};
