// What Breast Feeding and Bottle Feeding share: the Feed tile, the Feed button, the feeds line in Today
// and the Feed card. Not a feature of its own (it has no switch): it shows when either of them is on,
// and only shows the parts of the one(s) that are on.

import { vol } from '../units.js';
import * as L from '../logic.js';
import { S, esc, dur, clock, side, ago, agoLong, clockTimer, feedClock, timeChips, noteBlock, all, whoTag, pastLink, cancelLink } from '../core.js';
import { isOn } from '../features.js';
import { opt } from '../opts.js';
import { hoWhen } from '../blocks.js';
import { bottleClock, bottlePanel, startBottleButton, runningBottleBody, sameRow } from './bottle.js';
import { coloFeedButton, coloFeedPanel, coloFeedSave } from './colostrum.js';
import { solidFeedButton } from './solids.js';
import { LATCH } from './breast.js';

export function feedTile({ list, now }) {
  const breastOn = isOn('breast'), bottleOn = isOn('bottle');
  const sess = L.lastFeedSession(list);
  // A feed going on now comes first; a timer forgotten for hours shows once nothing else is running.
  const run0 = breastOn ? L.runningFeed(list) : null, lost = breastOn ? L.forgottenFeed(list, now) : null;
  const feedRun = run0 && now - run0.start < L.FORGOT ? run0 : null, bottleRun = bottleOn ? L.runningBottle(list) : null;
  const next = L.nextSide(list);
  const nextTxt = breastOn && opt('breast', 'next') ? `next: <b>${side(next)}</b>` : ''; // Breast settings → Show
  // One line in the handoff card: dot · "Last feed 1h 50m ago · Right · next: Left" · who logged it.
  const row = (tag, attrs, cls, text, who) => `<${tag} class="tile feed hrow ${cls}" ${attrs}><span class="hdot"></span>
      <span class="htext">${text}</span>${whoTag(who)}</${tag}>`;
  let html, of;
  if (feedRun) html = row('button', 'data-act="feed"', 'running',
    `Feeding now <b data-timer="${feedRun.start}">${clockTimer(now - feedRun.start)}</b> <span class="m">· ${side(feedRun.kind)} breast</span>`, feedRun.by);
  else if (lost && !bottleRun) html = row('button', `data-edit="${lost.id}"`, 'running forgot',
    `Feed not stopped <span class="m">· ${side(lost.kind)} breast, started ${feedClock(lost.start, now)} · tap to fix</span>`, lost.by);
  else if (bottleRun) html = row('button', 'data-act="feed"', 'running',
    `${bottleRun.stoppedAt ? 'Bottle stopped' : 'Bottle feeding'} <b>${bottleClock(bottleRun)}</b> <span class="m">· ${bottleRun.stoppedAt ? 'tap to enter left over' : `${vol(bottleRun.preparedMl ?? bottleRun.ml ?? 0)} prepared`}</span>`, bottleRun.by);
  else if (breastOn && (of = L.openFeed(list, now)) && !of.running) { const k = of.parts.filter(L.isBreast).pop()?.kind ?? 'left';
    html = row('button', 'data-act="feed"', 'running', `Feed paused <b>${side(k)} ${dur(of[k])}</b> <span class="m">· tap to carry on or stop</span>`, of.parts[of.parts.length - 1].by); }
  else if (sess) {
    const sides = sess.parts.map(p => L.isBreast(p) ? side(p.kind) : p.kind === 'bottle' ? vol(p.ml) : L.isColoFeed(p) ? 'Colostrum' : '').filter((x, i, a) => x && x !== a[i - 1]).join(' + '); // a paused side carried on shows once
    // Breast settings → Minutes per side (Detailed): "Left 12 · Right 8" instead of just the sides.
    const per = k => Math.round(sess.parts.filter(p => p.kind === k).reduce((n, p) => n + ((p.end ?? p.start) - p.start), 0) / L.MIN);
    const perSide = opt('breast', 'sidemin') && ['left', 'right'].some(per)
      ? [...['left', 'right'].filter(per).map(k => `${side(k)} ${per(k)}`), ...sess.parts.filter(p => !L.isBreast(p)).map(p => p.kind === 'bottle' ? vol(p.ml) : 'Colostrum')].join(' · ') : '';
    html = row('div', '', '', `Last feed <b>${hoWhen(sess.start)}</b> <span class="m">· ${esc(perSide || sides)}${nextTxt ? ` · ${nextTxt}` : ''}</span>`, sess.parts[sess.parts.length - 1].by);
  } else html = row('div', '', '', `Last feed <b>–</b> <span class="m">· ${nextTxt ? `next: ${side(next)}` : 'none yet'}</span>`);
  return { slot: 'feed', order: 10, html };
}

// The Feed button. While a feed is open it shows what's on ("Left 08:12", "Paused · Left 12 min", the bottle
// timer) and opens the Feed card, the only place a feed is stopped. Otherwise: how long ago the last feed started ("4 min ago"), like Diaper and Pump.
export function feedButton({ list, now }) {
  const breastOn = isOn('breast'), bottleOn = isOn('bottle');
  const of = L.openFeed(list, now), bottleRun = bottleOn ? L.runningBottle(list) : null;
  const sess = L.lastFeedSession(list);
  const btn = (cls, emoji, label, hint) => `<button class="act feed ${cls}" data-act="feed"><span class="emoji">${emoji}</span>${label}<span class="hint">${hint}</span></button>`;
  let html;
  if (bottleRun) html = btn('running', '🍼', bottleRun.stoppedAt ? 'Finish bottle' : 'Bottle', bottleClock(bottleRun));
  else if (of?.running) { const k = of.running.kind; html = `<button class="act feed running" data-act="feed"><span class="emoji">🤱</span>Feeding<span class="hint" data-timer="${now - of[k]}">${side(k)} ${clockTimer(of[k])}</span></button>`; }
  else if (of && breastOn) { const k = of.parts.filter(L.isBreast).pop()?.kind ?? 'left'; html = btn('running paused', '⏸️', 'Paused', `${side(k)} ${dur(of[k])}`); }
  else {
    // Breast settings → "Feed again around" (an Extra): a quiet line under the time since the last feed. Only while
    // Breast feeding is on: its setting lives there (persona round 3: with Breast off it showed a time from bottles alone).
    const at = breastOn && opt('breast', 'again') ? L.feedAgainAt(list, opt('breast', 'againGap'), now) : null, word = L.againHint(at, now);
    html = `<button class="act feed" data-act="feed"><span class="emoji">🍼</span>Feed<span class="hint" ${sess ? `data-ago="${sess.start}"` : ''}>${sess ? agoLong(sess.start) : 'none yet'}</span>${word ? `<span class="feed-hint">${word} ~${clock(at)}</span>` : ''}</button>`;
  }
  return { slot: 'feed', order: 10, html };
}

// "6 feeds · 40 min breast" in Today.
export function feedsToday({ totals: t }) {
  const breast = isOn('breast') && t.breastMin ? ` · ${t.breastMin} min breast` : '';
  // With the Wet diaper check on, the first 4 weeks also say "3 of 8+" (newborns feed 8 to 12 times a day; persona round 3).
  const b = S.baby?.birth ? (Date.now() - new Date(`${S.baby.birth}T00:00`).getTime()) / L.DAY : -1;
  const goal = opt('diaper', 'wetcheck') && b >= 0 && b < 28 ? ` · ${Math.min(t.feeds, 99)} of 8+` : '';
  return { slot: 'feeds', order: 10, html: `<b>${t.feeds}</b><span>feeds${goal}${breast}</span>` };
}

// ---------- Feed card ----------
// Top to bottom: time chips, Left / Right (each starts a breast timer), a full-width Bottle button
// that opens the bottle panel, 🍯 Colostrum (when there's colostrum in stock: pick containers to give, no timer),
// 🥣 Solids (while Solid food is on: opens the meal card; Solids has no big button of its own, Sergio Dec 20),
// + Add a note, then "Start bottle feeding" (or "Save feed" for colostrum).
// With Breast switched off the card is the bottle panel only; with Bottle off, Left / Right only.
export function feedBody() {
  const sh = S.sheet, list = all(), now = Date.now();
  const running = L.runningBottle(list), of = L.openFeed(list, now);
  const head = `<div class="sheet-title"><h2>Feed</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>`;
  // A bottle that is stopped (waiting for the left over) has ended: the line stops counting too.
  const stopped = running?.stoppedAt && !of?.running ? running.stoppedAt : null;
  const status = !of ? '' : stopped ? `<p class="feed-status">Fed ${feedClock(of.start, now)} – ${feedClock(stopped, now)} · ${dur(stopped - of.start)}</p>`
    : `<p class="feed-status">Feeding since ${feedClock(of.start, now)} · <span data-timer="${of.start}">${clockTimer(now - of.start)}</span></p>`;
  const sidesDone = of && (of.left || of.right) ? `<p class="feed-status">🤱 ${[of.left && `Left ${dur(of.left)}`, of.right && `Right ${dur(of.right)}`].filter(Boolean).join(' + ')}</p>` : '';
  if (running) return head + status + sidesDone + runningBottleBody(running) + pastLink('pastfeed', 'feed') + cancelLink('cancelfeed', 'feed');
  const breastOn = isOn('breast'), bottleOn = isOn('bottle') || !breastOn;
  if (!breastOn && !sh.coloOpen) sh.bottleOpen = true;
  const next = L.nextSide(list);
  sh.target ??= L.lastTarget(list, 60);
  // A side's button: not started, running (pulsing, its timer, tap to pause) or paused (its minutes, tap to carry on).
  const sideBtn = k => {
    const ms = of ? of[k] : 0, run = of?.running?.kind === k;
    if (run) {
      const long = now - of.running.start > L.LONG_SIDE;
      // Breast settings → Switch-sides nudge (an Extra): pulses after the minutes picked on one side.
      const nudge = !long && opt('breast', 'nudge') && now - of.running.start > opt('breast', 'nudgeMin') * L.MIN;
      return `<button class="big-choice side-run ${long || nudge ? 'long' : ''}" data-feed="${k}"><span class="emoji">🤱</span>${side(k)}
        <span class="side-clock" data-timer="${now - ms}">${clockTimer(ms)}</span><small>${long ? '<b>Still feeding?</b> · tap to pause' : nudge ? '<b class="opt-nudge">Switch sides?</b> · tap the other side' : 'tap to pause'}</small></button>`;
    }
    if (ms) return `<button class="big-choice side-done" data-feed="${k}"><span class="emoji">🤱</span>${side(k)}
        <span class="side-clock">${clockTimer(ms)}</span><small>${of.running ? 'tap to switch back' : 'paused · tap to carry on'}</small></button>`;
    const tapOnly = !of && opt('breast', 'mode') === 'tap', what = tapOnly ? 'logs it' : 'starts timer', isNext = k === next && opt('breast', 'next');
    return `<button class="big-choice ${isNext && !of ? (sh.bottleOpen ? 'next-quiet' : 'suggested') : ''}" data-feed="${k}">
        <span class="emoji">🤱</span>${side(k)}<small>${isNext ? `<b>next side</b> · ${of?.running ? 'tap to switch' : what}` : what}</small></button>`;
  };
  return `${head}${of ? status : `${sameRow()}<div class="section-label">Started feeding earlier?</div>${timeChips()}`}
    ${breastOn ? `<div class="choices">${sideBtn('left')}${sideBtn('right')}</div>` : ''}
    ${bottleOn && breastOn ? `<button class="bottle-btn ${sh.bottleOpen ? 'on' : ''}" data-act="bottle"><span class="emoji">🍼</span>Bottle<small>${sh.bottleOpen ? 'tap to hide' : of ? 'instead of breast · pick milk' : 'pick milk · starts timer'}</small></button>` : ''}
    ${bottleOn && sh.bottleOpen ? bottlePanel() : ''}
    ${coloFeedButton()}
    ${sh.coloOpen ? coloFeedPanel() : ''}
    ${of || sh.bottleOpen || sh.coloOpen ? '' : solidFeedButton()}
    ${noteBlock()}
    ${breastOn && sh.showNote && opt('breast', 'latch') ? `<div class="latch" role="group" aria-label="Latch">${LATCH.map(([v, l]) => `<button class="chip ${sh.latch === v ? 'on' : ''}" data-latch="${v}">${l}</button>`).join('')}</div>` : ''}
    ${bottleOn && sh.bottleOpen ? startBottleButton() : ''}
    ${sh.coloOpen ? coloFeedSave() : ''}
    ${of ? `<button class="save stop-feeding" data-act="stopfeeding">⏹ Stop feeding</button>${pastLink('pastfeed', 'feed')}${cancelLink('cancelfeed', 'feed')}` : pastLink('pastfeed', 'feed')}`;
}

// Changes when the open feed changes (a side starts, pauses or switches), so the Feed card redraws.
export const feedSig = list => { const of = L.openFeed(list); return of ? of.parts.map(e => `${e.id}:${e.start}:${e.end ?? ''}`).join() : ''; };
