// What Breast Feeding and Bottle Feeding share: the Feed tile, the Feed button, the feeds line in Today
// and the Feed card. Not a feature of its own (it has no switch): it shows when either of them is on,
// and only shows the parts of the one(s) that are on.

import * as L from '../logic.js';
import { S, esc, side, ago, clockTimer, timeChips, noteBlock, all } from '../core.js';
import { isOn } from '../features.js';
import { bottleClock, bottlePanel, startBottleButton, runningBottleBody } from './bottle.js';

export function feedTile({ list, now }) {
  const breastOn = isOn('breast'), bottleOn = isOn('bottle');
  const sess = L.lastFeedSession(list);
  const feedRun = breastOn ? L.runningFeed(list) : null, bottleRun = bottleOn ? L.runningBottle(list) : null;
  const next = L.nextSide(list);
  const nextTxt = breastOn ? `next: <b>${side(next)}</b>` : '';
  let html;
  if (feedRun) html = `<button class="tile feed running" data-edit="${feedRun.id}"><div class="label">Feeding now</div>
      <div class="big" data-timer="${feedRun.start}">${clockTimer(now - feedRun.start)}</div><div class="small">${side(feedRun.kind)} breast</div></button>`;
  else if (bottleRun) html = `<button class="tile feed running" data-act="feed"><div class="label">${bottleRun.stoppedAt ? 'Bottle stopped' : 'Bottle feeding'}</div>
      <div class="big">${bottleClock(bottleRun)}</div><div class="small">${bottleRun.stoppedAt ? 'tap to enter left over' : `${bottleRun.preparedMl ?? bottleRun.ml ?? 0} ml prepared`}</div></button>`;
  else if (sess) {
    const sides = sess.parts.map(p => L.isBreast(p) ? side(p.kind) : p.kind === 'bottle' ? `${p.ml} ml` : '').filter(Boolean).join(' + ');
    html = `<div class="tile feed"><div class="label">Last feed</div><div class="big" data-ago="${sess.start}">${ago(sess.start)}</div>
      <div class="small">${esc(sides)}${nextTxt ? ` · ${nextTxt}` : ''}</div></div>`;
  } else html = `<div class="tile feed"><div class="label">Last feed</div><div class="big">–</div><div class="small">${breastOn ? `next: ${side(next)}` : 'none yet'}</div></div>`;
  return { slot: 'feed', order: 10, html };
}

export function feedButton({ list, now }) {
  const breastOn = isOn('breast'), bottleOn = isOn('bottle');
  const feedRun = breastOn ? L.runningFeed(list) : null, bottleRun = bottleOn ? L.runningBottle(list) : null;
  const next = L.nextSide(list);
  const html = feedRun
    ? `<button class="act feed running" data-act="stopfeed"><span class="emoji">⏹️</span>Stop feed<span class="hint" data-timer="${feedRun.start}">${side(feedRun.kind)} ${clockTimer(now - feedRun.start)}</span></button>`
    : bottleRun ? `<button class="act feed running" data-act="feed"><span class="emoji">🍼</span>${bottleRun.stoppedAt ? 'Finish bottle' : 'Stop bottle'}<span class="hint">${bottleClock(bottleRun)}</span></button>`
    : `<button class="act feed" data-act="feed"><span class="emoji">🍼</span>Feed<span class="hint">${breastOn ? `next: ${side(next)}` : 'bottle'}</span></button>`;
  return { slot: 'feed', order: 10, html };
}

// "6 feeds · 40 min breast" in Today.
export function feedsToday({ totals: t }) {
  const breast = isOn('breast') && t.breastMin ? ` · ${t.breastMin} min breast` : '';
  return { slot: 'feeds', order: 10, html: `<b>${t.feeds}</b><span>feeds${breast}</span>` };
}

// ---------- Feed card ----------
// Top to bottom: time chips, Left / Right (each starts a breast timer), a full-width Bottle button
// that opens the bottle panel, + Add a note, then "Start bottle feeding".
// With Breast switched off the card is the bottle panel only; with Bottle off, Left / Right only.
export function feedBody() {
  const sh = S.sheet, list = all();
  const running = L.runningBottle(list);
  const head = `<div class="sheet-title"><h2>Feed</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>`;
  if (running) return head + runningBottleBody(running);
  const breastOn = isOn('breast'), bottleOn = isOn('bottle') || !breastOn;
  if (!breastOn) sh.bottleOpen = true;
  const next = L.nextSide(list);
  sh.target ??= L.lastTarget(list, 60);
  return `${head}${timeChips()}
    ${breastOn ? `<div class="choices">
      ${['left', 'right'].map(k => `<button class="big-choice ${k === next ? 'suggested' : ''}" data-feed="${k}">
        <span class="emoji">🤱</span>${side(k)}<small>${k === next ? 'next side · starts timer' : 'starts timer'}</small></button>`).join('')}
    </div>` : ''}
    ${bottleOn && breastOn ? `<button class="bottle-btn ${sh.bottleOpen ? 'on' : ''}" data-act="bottle"><span class="emoji">🍼</span>Bottle<small>${sh.bottleOpen ? 'tap to hide' : 'pick milk · starts timer'}</small></button>` : ''}
    ${bottleOn && sh.bottleOpen ? bottlePanel() : ''}
    ${noteBlock()}
    ${bottleOn && sh.bottleOpen ? startBottleButton() : ''}`;
}
