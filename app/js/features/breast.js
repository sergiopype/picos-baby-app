// Breast Feeding: Left / Right timers. Records: type 'feed', kind 'left' or 'right'.
// Shares the Feed tile, button and card with Bottle Feeding (see feeding.js).

import * as db from '../db.js';
import * as L from '../logic.js';
import { side, dur, buzz, toast, logEntry, closeSheet, sheetStart, readNote, readAsk, readMile, clock } from '../core.js';
import { feedTile, feedButton, feedsToday } from './feeding.js';
import { feedEdit, feedSheet } from './bottle.js';

function stopFeed(e) {
  const end = Date.now();
  db.saveEntry(e.id, { end });
  buzz();
  const other = e.kind === 'left' ? 'right' : 'left';
  toast(`${side(e.kind)} · ${dur(end - e.start)} saved`, [
    { label: 'Undo', fn: () => db.saveEntry(e.id, { end: null }) },
    { label: `Start ${side(other)}`, fn: () => logEntry({ type: 'feed', kind: other }, { toastText: `${side(other)} breast started`, extra: () => [] }) },
  ]);
}

export default {
  id: 'breast', name: 'Breast feeding', emoji: '🤱', group: 'Activities', defaultOn: true,
  about: 'Left and right timers, and which side is next.',
  owns: e => L.isBreast(e),
  filter: ['feed', '🍼 Feed', 10], // one Feed chip for breast and bottle, as in V1
  describe: e => ({ ic: '🤱', what: `${side(e.kind)} breast · ${e.end == null ? 'feeding…' : dur(e.end - e.start)}` }),
  edit: feedEdit,
  tile: ctx => feedTile(ctx),
  button: ctx => feedButton(ctx),
  today: ctx => feedsToday(ctx),
  sheets: { feed: feedSheet },
  actions: {
    stopfeed: list => { const r = L.runningFeed(list); return r && stopFeed(r); },
  },
  tap(ds) {
    if (!ds.feed) return false;
    const startAt = sheetStart(), note = readNote(), askDoc = readAsk(), mile = readMile(), k = ds.feed;
    const backdated = Date.now() - startAt > L.MIN;
    closeSheet();
    logEntry({ type: 'feed', kind: k, start: startAt, note, askDoc, mile }, { toastText: `${side(k)} breast started${backdated ? ` at ${clock(startAt)}` : ''}`, extra: () => [] });
    return true;
  },
};
