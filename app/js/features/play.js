// Play: short development activities from the parents' notes, as one feature with activity types.
// Off until switched on (Settings → Activities → Play).
//
// Each play is an ordinary record in "entries": type 'play', kind = one of TYPES below, end = start.
// Today: a card in Daily checks ("2 today · last Mirror play"); tap it for the Play page, where one tap on
// an activity logs it now (Undo and Note in the popup, like Baby care). Arrange Today → Play ▾ picks which
// activities show there on this phone.

import * as L from '../logic.js';
import { S, esc, clock, logEntry, whoTag, store } from '../core.js';
import { qbtn, listRow } from './kit.js';

export const TYPES = [
  { k: 'gas', e: '🚲', n: 'Gas relief legs', hint: 'Bicycle legs, knees to tummy' },
  { k: 'contrast', e: '🔳', n: 'Contrast cards', hint: 'Black and white, 20–30 cm away' },
  { k: 'rattle', e: '🪇', n: 'Rattle', hint: 'Follow the sound' },
  { k: 'ribbons', e: '🎀', n: 'Ribbons', hint: 'Grab and pull' },
  { k: 'mobile', e: '🎠', n: 'Crib mobile', hint: 'Watch and reach' },
  { k: 'mirror', e: '🪞', n: 'Mirror play', hint: 'Faces and smiles' },
];
// The activities ticked on this phone (Arrange Today → Play ▾; saved by layout.js as 'playHide'). Unticked = not on the Play page.
export const shownTypes = () => { let off = []; try { off = JSON.parse(store.get('playHide') || '[]') || []; } catch { off = []; } const t = TYPES.filter(x => !off.includes(x.k)); return t.length ? t : TYPES; };
const T = k => TYPES.find(t => t.k === k) || { e: '🎲', n: 'Play' };
const todayList = (list, now = Date.now()) => L.visible(list).filter(e => e.type === 'play' && e.start >= L.startOfDay(now)).sort((a, b) => b.start - a.start);

function card({ list, now }) {
  const t = todayList(list, now), last = t[0];
  return { order: 28, html: `<button class="dc playcard" data-nav="play" aria-label="Open play">
    <span class="dc-e">🎲</span><span class="dc-t">Play</span>
    <span class="dc-s">${last ? `Last: ${esc(T(last.kind).n)}` : 'Nothing yet today'}</span>
    <span class="dc-st pl-st">${t.length ? `${t.length} today` : 'Log play'}</span></button>` };
}

function page(app) {
  const t = todayList(S.entries);
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>🎲 Play</h1></div></div>
    <div class="section-label">Tap to log now</div>
    <div class="playgrid">${shownTypes().map(x => `<button class="playbtn" data-play="${x.k}"><span class="pe">${x.e}</span><b>${esc(x.n)}</b><small>${esc(x.hint)}</small></button>`).join('')}</div>
    <div class="section-label">Today</div>
    ${t.length ? `<div class="list">${t.map(e => `<div class="li"><span class="ic">${T(e.kind).e}</span><span class="m"><b>${esc(T(e.kind).n)}</b><small>${clock(e.start)}${e.note ? ` · ${esc(e.note)}` : ''}</small></span>${whoTag(e.by)}</div>`).join('')}</div>`
      : '<div class="empty">Nothing logged today.</div>'}
    <p class="fine">Short and calm, when the baby is awake and alert. Stop at signs of tiredness (looking away, fussing).</p>
  </div>`;
}

export default {
  id: 'play', name: 'Play', emoji: '🎲', group: 'Activities', defaultOn: false,
  about: 'Gas relief legs, contrast cards, rattle, ribbons, crib mobile and mirror play. One tap logs it.',
  owns: e => e.type === 'play',
  filter: ['play', '🎲 Play', 46],
  describe: e => ({ ic: T(e.kind).e, what: T(e.kind).n }),
  edit: () => ({ title: 'Edit play', hasEnd: false, kinds: TYPES.map(x => [x.k, `${x.e} ${x.n}`]), beforeSave(x) { x.end = x.start; } }),
  card,
  // Arrange views: the List-view row on Today.
  cardRow: ({ list, now }) => { const t = todayList(list, now), last = t[0];
    return { order: 28, html: listRow('play', '🎲', 'Play', last ? `Last: ${T(last.kind).n} · ${t.length} today` : 'Nothing yet today', qbtn('Log play', 'data-nav="play"')) }; },
  views: { play: page },
  tap(ds) {
    if (ds.play) { logEntry({ type: 'play', kind: ds.play, start: Date.now(), end: Date.now() }, { toastText: `${T(ds.play).n} logged`, extra: () => [] }); return true; }
    return false;
  },
};
