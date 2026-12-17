// Play: short development activities from the parents' notes, as one feature with activity types.
// Off until switched on (Settings → Activities → Play).
//
// Each play is an ordinary record in "entries": type 'play', kind = one of TYPES below, end = start.
// Today: a card in Daily checks ("2 today · last Mirror play"); tap it for the Play page, where one tap on
// an activity logs it now (Undo and Note in the popup, like Baby care). Arrange Today → Play ▾ picks which
// activities show there on this phone.

import * as L from '../logic.js';
import { S, esc, clock, logEntry, whoTag, store, render } from '../core.js';
import { qbtn, listRow } from './kit.js';
import { defineOptions, opt } from '../opts.js';
import { listOption, shownItems, itemsOf } from '../ownlist.js';
import { isOn } from '../features.js';

export const TYPES = [
  { k: 'gas', e: '🚲', n: 'Gas relief legs', hint: 'Bicycle legs, knees to tummy' },
  { k: 'contrast', e: '🔳', n: 'Contrast cards', hint: 'Black and white, 20–30 cm away' },
  { k: 'rattle', e: '🪇', n: 'Rattle', hint: 'Follow the sound' },
  { k: 'ribbons', e: '🎀', n: 'Ribbons', hint: 'Grab and pull' },
  { k: 'mobile', e: '🎠', n: 'Crib mobile', hint: 'Watch and reach' },
  { k: 'mirror', e: '🪞', n: 'Mirror play', hint: 'Faces and smiles' },
];
// All activities: the built-in ones plus your own (Play settings → Activities, both phones; an own one's value is
// its name, so records keep it). Shape { k, e, n, hint }.
export const allTypes = () => itemsOf('play', 'acts').map(x => ({ k: x.v, e: x.e || '🎲', n: x.l, hint: x.hint || (x.own ? 'Your own' : ''), h: x.h }));
// The activities ticked on this phone (Arrange Today → Play ▾; saved by layout.js as 'playHide'). Unticked = not on
// the Play page. Hidden in Play settings = hidden on both phones.
export const shownTypes = () => { let off = []; try { off = JSON.parse(store.get('playHide') || '[]') || []; } catch { off = []; }
  const all = allTypes().filter(x => !x.h), t = all.filter(x => !off.includes(x.k)); return t.length ? t : all; };
const T = k => allTypes().find(t => t.k === k) || (k ? { e: '🎲', n: String(k) } : { e: '🎲', n: 'Play' });

// Ideas for this age (Play settings → Extras, off by default): three ideas for the baby's month (0 = first month).
// Gentle, common suggestions (AAP / CDC "Learn the signs" activity tips), not a checklist.
export const IDEAS = [
  [0, ['Black and white cards 20–30 cm from the face', 'Talk and sing during feeds and changes', 'Short tummy time on your chest']],
  [1, ['Slowly move a rattle side to side to follow', 'Copy the baby\'s sounds back', 'Gentle bicycle legs after feeds']],
  [2, ['Hold a toy for the baby to swipe at', 'Smile and wait for a smile back', 'Tummy time with a mirror in front']],
  [3, ['A soft toy to grab and bring to the mouth', 'Read a short board book out loud', 'Play gym time on the back']],
  [4, ['Help roll from tummy to back', 'Name the things the baby looks at', 'Toys just out of reach on the tummy']],
  [5, ['Peekaboo', 'Pass a toy from one hand to the other', 'Supported sitting with cushions around']],
  [6, ['Bang two blocks together', 'Look at photos of family and name them', 'Bubbles to watch and reach for']],
  [8, ['Put toys in a box and take them out', 'Wave bye-bye and clap', 'Crawl through a tunnel of cushions']],
  [10, ['Stack two cups', 'Point and name pictures in a book', 'Push a toy along the floor together']],
];
export const ageMonths = (birth, now = Date.now()) => {
  if (!birth) return null; const b = new Date(`${birth}T00:00`), n = new Date(now);
  let m = (n.getFullYear() - b.getFullYear()) * 12 + n.getMonth() - b.getMonth(); if (n.getDate() < b.getDate()) m--; return Math.max(0, m);
};
export const ideasFor = m => { if (m == null) return null; let out = IDEAS[0]; for (const r of IDEAS) if (r[0] <= m) out = r; return out[1]; };

let onTummy = false; // the "On the tummy" tick on the Play page (this visit)
const floorOn = () => isOn('tummy') && !!opt('tummy', 'floor');

const options = defineOptions('play', [
  listOption('play', 'acts', { title: 'Activities', emoji: '🎲', what: 'both phones', part: 'extra',
    builtins: TYPES.map(x => ({ v: x.k, l: x.n, e: x.e, hint: x.hint })), extra: { addWord: 'an activity' } }),
  { id: 'ideas', part: 'extra', kind: 'switch', label: 'Ideas for this age', def: false,
    note: 'Three ideas for the baby\'s month at the top of the Play page (from the birth date). New ones each month.' },
]);
const todayList = (list, now = Date.now()) => L.visible(list).filter(e => e.type === 'play' && e.start >= L.startOfDay(now)).sort((a, b) => b.start - a.start);

function card({ list, now }) {
  const t = todayList(list, now), last = t[0];
  return { order: 28, html: `<button class="dc playcard" data-nav="play" aria-label="Open play">
    <span class="dc-e">🎲</span><span class="dc-t">Play</span>
    <span class="dc-s">${last ? `Last: ${esc(T(last.kind).n)}` : 'Nothing yet today'}</span>
    <span class="dc-st pl-st">${t.length ? `${t.length} today` : 'Log play'}</span></button>` };
}

function page(app) {
  const t = todayList(S.entries), m = ageMonths(S.baby?.birth), ideas = opt('play', 'ideas') ? ideasFor(m) : null;
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>🎲 Play</h1></div></div>
    ${ideas ? `<div class="panel play-ideas"><h3>💡 Ideas for ${m === 0 ? 'the first month' : `${m} month${m === 1 ? '' : 's'}`}</h3>
      <ul>${ideas.map(i => `<li>${esc(i)}</li>`).join('')}</ul></div>` : ''}
    <div class="section-label">Tap to log now</div>
    ${floorOn() ? `<div class="chips" style="margin:0 0 8px"><button class="chip ${onTummy ? 'on' : ''}" data-ptummy="1" aria-pressed="${onTummy}">🧸 On the tummy</button>
      <small class="fine" style="margin:0 0 0 6px">${onTummy ? 'Adds 5 min to Tummy time' : 'Tick before tapping'}</small></div>` : ''}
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
  edit: () => ({ title: 'Edit play', hasEnd: false, kinds: allTypes().map(x => [x.k, `${x.e} ${x.n}`]), beforeSave(x) { x.end = x.start; } }),
  options,
  card,
  // Arrange views: the List-view row on Today.
  cardRow: ({ list, now }) => { const t = todayList(list, now), last = t[0];
    return { order: 28, html: listRow('play', '🎲', 'Play', last ? `Last: ${T(last.kind).n} · ${t.length} today` : 'Nothing yet today', qbtn('Log play', 'data-nav="play"')) }; },
  views: { play: page },
  tap(ds) {
    if (ds.ptummy) { onTummy = !onTummy; render(); return true; }
    if (ds.play) { const t = floorOn() && onTummy;
      logEntry({ type: 'play', kind: ds.play, start: Date.now(), end: Date.now(), ...(t ? { more: { onTummy: true } } : {}) }, { toastText: `${T(ds.play).n} logged${t ? ' · +5 min tummy' : ''}`, extra: () => [] }); return true; }
    return false;
  },
};
