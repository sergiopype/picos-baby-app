// What Breast Feeding and Bottle Feeding share: the Feed tile, the Feed button, the feeds line in Today
// and the Feed card. Not a feature of its own (it has no switch): it shows when either of them is on,
// and only shows the parts of the one(s) that are on.

import { vol } from '../units.js';
import * as L from '../logic.js';
import { S, esc, side, ago, agoLong, clockTimer, timeChips, noteBlock, all, whoTag } from '../core.js';
import { isOn } from '../features.js';
import { bottleClock, bottlePanel, startBottleButton, runningBottleBody } from './bottle.js';

export function feedTile({ list, now }) {
  const breastOn = isOn('breast'), bottleOn = isOn('bottle');
  const sess = L.lastFeedSession(list);
  const feedRun = breastOn ? L.runningFeed(list) : null, bottleRun = bottleOn ? L.runningBottle(list) : null;
  const next = L.nextSide(list);
  const nextTxt = breastOn ? `next: <b>${side(next)}</b>` : '';
  // One line in the handoff card: dot · "Last feed 1h 50m ago · Right · next: Left" · who logged it.
  const row = (tag, attrs, cls, text, who) => `<${tag} class="tile feed hrow ${cls}" ${attrs}><span class="hdot"></span>
      <span class="htext">${text}</span>${whoTag(who)}</${tag}>`;
  let html;
  if (feedRun) html = row('button', `data-edit="${feedRun.id}"`, 'running',
    `Feeding now <b data-timer="${feedRun.start}">${clockTimer(now - feedRun.start)}</b> <span class="m">· ${side(feedRun.kind)} breast</span>`, feedRun.by);
  else if (bottleRun) html = row('button', 'data-act="feed"', 'running',
    `${bottleRun.stoppedAt ? 'Bottle stopped' : 'Bottle feeding'} <b>${bottleClock(bottleRun)}</b> <span class="m">· ${bottleRun.stoppedAt ? 'tap to enter left over' : `${vol(bottleRun.preparedMl ?? bottleRun.ml ?? 0)} prepared`}</span>`, bottleRun.by);
  else if (sess) {
    const sides = sess.parts.map(p => L.isBreast(p) ? side(p.kind) : p.kind === 'bottle' ? vol(p.ml) : '').filter(Boolean).join(' + ');
    const mins = sess.parts.filter(L.isBreast).reduce((n, p) => n + ((p.end ?? p.start) - p.start), 0);
    html = row('div', '', '', `Last feed <b>${agoLong(sess.start)}</b> <span class="m">· ${esc(sides)}${mins >= L.MIN ? `, ${Math.round(mins / L.MIN)} min` : ''}${nextTxt ? ` · ${nextTxt}` : ''}</span>`, sess.parts[sess.parts.length - 1].by);
  } else html = row('div', '', '', `Last feed <b>–</b> <span class="m">· ${breastOn ? `next: ${side(next)}` : 'none yet'}</span>`);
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
      ${['left', 'right'].map(k => `<button class="big-choice ${k === next ? (sh.bottleOpen ? 'next-quiet' : 'suggested') : ''}" data-feed="${k}">
        <span class="emoji">🤱</span>${side(k)}<small>${k === next ? 'next side · starts timer' : 'starts timer'}</small></button>`).join('')}
    </div>` : ''}
    ${bottleOn && breastOn ? `<button class="bottle-btn ${sh.bottleOpen ? 'on' : ''}" data-act="bottle"><span class="emoji">🍼</span>Bottle<small>${sh.bottleOpen ? 'tap to hide' : 'pick milk · starts timer'}</small></button>` : ''}
    ${bottleOn && sh.bottleOpen ? bottlePanel() : ''}
    ${noteBlock()}
    ${bottleOn && sh.bottleOpen ? startBottleButton() : ''}`;
}
