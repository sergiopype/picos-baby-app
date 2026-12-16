// What Breast Feeding and Bottle Feeding share: the Feed tile, the Feed button, the feeds line in Today
// and the Feed card. Not a feature of its own (it has no switch): it shows when either of them is on,
// and only shows the parts of the one(s) that are on.

import { vol } from '../units.js';
import * as L from '../logic.js';
import { S, esc, dur, clock, side, ago, agoLong, clockTimer, feedClock, timeChips, noteBlock, all, whoTag, pastFab, cancelLink } from '../core.js';
import { isOn } from '../features.js';
import { bottleClock, bottlePanel, startBottleButton, runningBottleBody } from './bottle.js';
import { coloFeedButton, coloFeedPanel, coloFeedSave } from './colostrum.js';

export function feedTile({ list, now }) {
  const breastOn = isOn('breast'), bottleOn = isOn('bottle');
  const sess = L.lastFeedSession(list);
  const feedRun = breastOn ? L.runningFeed(list) : null, bottleRun = bottleOn ? L.runningBottle(list) : null;
  const next = L.nextSide(list);
  const nextTxt = breastOn ? `next: <b>${side(next)}</b>` : '';
  // One line in the handoff card: dot · "Last feed 1h 50m ago · Right · next: Left" · who logged it.
  const row = (tag, attrs, cls, text, who) => `<${tag} class="tile feed hrow ${cls}" ${attrs}><span class="hdot"></span>
      <span class="htext">${text}</span>${whoTag(who)}</${tag}>`;
  let html, of;
  if (feedRun) html = row('button', 'data-act="feed"', 'running',
    `Feeding now <b data-timer="${feedRun.start}">${clockTimer(now - feedRun.start)}</b> <span class="m">· ${side(feedRun.kind)} breast</span>`, feedRun.by);
  else if (bottleRun) html = row('button', 'data-act="feed"', 'running',
    `${bottleRun.stoppedAt ? 'Bottle stopped' : 'Bottle feeding'} <b>${bottleClock(bottleRun)}</b> <span class="m">· ${bottleRun.stoppedAt ? 'tap to enter left over' : `${vol(bottleRun.preparedMl ?? bottleRun.ml ?? 0)} prepared`}</span>`, bottleRun.by);
  else if (breastOn && (of = L.openFeed(list, now)) && !of.running) { const k = of.parts.filter(L.isBreast).pop()?.kind ?? 'left';
    html = row('button', 'data-act="feed"', 'running', `Feed paused <b>${side(k)} ${dur(of[k])}</b> <span class="m">· tap to carry on or stop</span>`, of.parts[of.parts.length - 1].by); }
  else if (sess) {
    const sides = sess.parts.map(p => L.isBreast(p) ? side(p.kind) : p.kind === 'bottle' ? vol(p.ml) : L.isColoFeed(p) ? 'Colostrum' : '').filter((x, i, a) => x && x !== a[i - 1]).join(' + '); // a paused side carried on shows once
    const mins = sess.parts.filter(L.isBreast).reduce((n, p) => n + ((p.end ?? p.start) - p.start), 0);
    html = row('div', '', '', `Last feed <b>${agoLong(sess.start)}</b> <span class="m">· ${esc(sides)}${mins >= L.MIN ? `, ${Math.round(mins / L.MIN)} min` : ''}${nextTxt ? ` · ${nextTxt}` : ''}</span>`, sess.parts[sess.parts.length - 1].by);
  } else html = row('div', '', '', `Last feed <b>–</b> <span class="m">· ${breastOn ? `next: ${side(next)}` : 'none yet'}</span>`);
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
  else html = `<button class="act feed" data-act="feed"><span class="emoji">🍼</span>Feed<span class="hint" ${sess ? `data-ago="${sess.start}"` : ''}>${sess ? agoLong(sess.start) : 'none yet'}</span></button>`;
  return { slot: 'feed', order: 10, html };
}

// "6 feeds · 40 min breast" in Today.
export function feedsToday({ totals: t }) {
  const breast = isOn('breast') && t.breastMin ? ` · ${t.breastMin} min breast` : '';
  return { slot: 'feeds', order: 10, html: `<b>${t.feeds}</b><span>feeds${breast}</span>` };
}

// ---------- Feed card ----------
// Top to bottom: time chips, Left / Right (each starts a breast timer), a full-width Bottle button
// that opens the bottle panel, 🍯 Colostrum (when there's colostrum in stock: pick containers to give, no timer),
// + Add a note, then "Start bottle feeding" (or "Save feed" for colostrum).
// With Breast switched off the card is the bottle panel only; with Bottle off, Left / Right only.
export function feedBody() {
  const sh = S.sheet, list = all(), now = Date.now();
  const running = L.runningBottle(list), of = L.openFeed(list, now);
  const head = `<div class="sheet-title"><h2>Feed</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>`;
  const status = of ? `<p class="feed-status">Feeding since ${feedClock(of.start, now)} · <span data-timer="${of.start}">${clockTimer(now - of.start)}</span></p>` : '';
  const sidesDone = of && (of.left || of.right) ? `<p class="feed-status">🤱 ${[of.left && `Left ${dur(of.left)}`, of.right && `Right ${dur(of.right)}`].filter(Boolean).join(' + ')}</p>` : '';
  if (running) return head + status + sidesDone + runningBottleBody(running) + cancelLink('cancelfeed', 'feed') + pastFab('pastfeed');
  const breastOn = isOn('breast'), bottleOn = isOn('bottle') || !breastOn;
  if (!breastOn && !sh.coloOpen) sh.bottleOpen = true;
  const next = L.nextSide(list);
  sh.target ??= L.lastTarget(list, 60);
  // A side's button: not started, running (pulsing, its timer, tap to pause) or paused (its minutes, tap to carry on).
  const sideBtn = k => {
    const ms = of ? of[k] : 0, run = of?.running?.kind === k;
    if (run) {
      const long = now - of.running.start > L.LONG_SIDE;
      return `<button class="big-choice side-run ${long ? 'long' : ''}" data-feed="${k}"><span class="emoji">🤱</span>${side(k)}
        <span class="side-clock" data-timer="${now - ms}">${clockTimer(ms)}</span><small>${long ? '<b>Still feeding?</b> · tap to pause' : 'tap to pause'}</small></button>`;
    }
    if (ms) return `<button class="big-choice side-done" data-feed="${k}"><span class="emoji">🤱</span>${side(k)}
        <span class="side-clock">${clockTimer(ms)}</span><small>${of.running ? 'tap to switch back' : 'paused · tap to carry on'}</small></button>`;
    return `<button class="big-choice ${k === next && !of ? (sh.bottleOpen ? 'next-quiet' : 'suggested') : ''}" data-feed="${k}">
        <span class="emoji">🤱</span>${side(k)}<small>${k === next ? `<b>next side</b> · ${of?.running ? 'tap to switch' : 'starts timer'}` : 'starts timer'}</small></button>`;
  };
  return `${head}${of ? status : timeChips()}
    ${breastOn ? `<div class="choices">${sideBtn('left')}${sideBtn('right')}</div>` : ''}
    ${bottleOn && breastOn ? `<button class="bottle-btn ${sh.bottleOpen ? 'on' : ''}" data-act="bottle"><span class="emoji">🍼</span>Bottle<small>${sh.bottleOpen ? 'tap to hide' : of ? 'instead of breast · pick milk' : 'pick milk · starts timer'}</small></button>` : ''}
    ${bottleOn && sh.bottleOpen ? bottlePanel() : ''}
    ${coloFeedButton()}
    ${sh.coloOpen ? coloFeedPanel() : ''}
    ${noteBlock()}
    ${bottleOn && sh.bottleOpen ? startBottleButton() : ''}
    ${sh.coloOpen ? coloFeedSave() : ''}
    ${of ? `<button class="save stop-feeding" data-act="stopfeeding">⏹ Stop feeding</button><p class="fine center">✕ keeps the feed running. Stop it here when you're done.</p>${cancelLink('cancelfeed', 'feed')}` : ''}
    ${pastFab('pastfeed')}`;
}

// Changes when the open feed changes (a side starts, pauses or switches), so the Feed card redraws.
export const feedSig = list => { const of = L.openFeed(list); return of ? of.parts.map(e => `${e.id}:${e.start}:${e.end ?? ''}`).join() : ''; };
