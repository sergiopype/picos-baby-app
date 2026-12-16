// Breast Feeding: Left / Right timers. Records: type 'feed', kind 'left' or 'right'.
// Shares the Feed tile, button and card with Bottle Feeding (see feeding.js).

import * as db from '../db.js';
import * as L from '../logic.js';
import { S, side, dur, buzz, toast, logEntry, closeSheet, sheetStart, readNote, readAsk, readMile, clock, all, cancelRecords } from '../core.js';
import { feedTile, feedButton, feedsToday } from './feeding.js';
import { feedEdit, feedSheet } from './bottle.js';

// "Stop feeding" on the Feed card: ends the side that's running and closes the feed (every part loses open).
// The note typed on the card goes on the feed's first part.
function stopFeeding() {
  const of = L.openFeed(all());
  if (!of) return closeSheet();
  const now = Date.now(), note = S.sheet?.showNote ? readNote() : '', was = of.running;
  for (const e of of.parts) db.saveEntry(e.id, { open: false, ...(e.end == null ? { end: now } : {}) });
  if (note && !of.parts[0].note) db.saveEntry(of.parts[0].id, { note });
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
  tap(ds) {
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
    S.sheet.note = ''; S.sheet.showNote = false;
    logEntry({ type: 'feed', kind: k, start: startAt, note, askDoc, mile, more: { open: true } }, { toastText: `${side(k)} breast started${backdated ? ` at ${clock(startAt)}` : ''}`, extra: () => [] });
    return true;
  },
};
