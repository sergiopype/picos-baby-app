// The anniversary card on Today (Sergio, Dec 23 2026): a congratulation and a kind note for whoever reads it, on the day
// only: weeks 1 to 3, every month up to 11, then birthdays. Each date has its own words, the same on both phones.
//
// - Night hours (Sleep settings → Night is from … to …): one quiet line, so the last feed stays near the top. Tap opens it.
// - Baby ill (or a "call your pediatrician" line showing, fever or poo colour): under the illness card, no confetti, a gentler note.
// - Close puts it away on this phone only. "Add a memory" opens Add milestone with the title and the day filled in.
// - The confetti falls once per phone and date (about 3 seconds), then rests in the corner. It never moves at night, while
//   the baby is ill, or when the phone's animations are off.
// - The words speak to one person, not to a couple (Sergio, Dec 26: some mothers lose their partner along the way): no
//   "together", "each other" or "the two of you". They never compare the parents, never say what a baby "should" do, and never give a task.
// Its switch is on Arrange Today, like every other block (layout.js).
import * as L from './logic.js';
import { S, esc, store, render } from './core.js';
import { isOn } from './features.js';
import { openNew } from './features/milestones.js';

// key: [congratulation, note for the parent]
export const WORDS = {
  w1: ['One week in the world!', 'The first week is the steepest, and you got through it.'],
  w2: ['Two weeks of getting to know each other!', 'Nobody feels ready for this. You showed up anyway.'],
  w3: ['Three weeks of cuddles!', "Being tired doesn't mean you're doing it wrong."],
  m1: ['One whole month!', 'A month of nights, feeds and firsts. Be proud of every one.'],
  m2: ['Two months today!', 'You know this baby better than anyone. Trust that.'],
  m3: ['Three months today!', 'Three months ago this was all new. Look how much you do now without thinking.'],
  m4: ['Four months of firsts!', 'Good enough, on a hard day, is more than enough.'],
  m5: ['Five months today!', 'The small things you do every day are the big things.'],
  m6: ['Half a year!', 'Six months of showing up, day and night. That is what love looks like.'],
  m7: ['Seven months today!', 'Leaning on other people is part of looking after your family.'],
  m8: ['Eight months today!', 'Some days are just about getting to bedtime. Those days count too.'],
  m9: ['Nine months in the world!', 'A baby has grown, and so have you.'],
  m10: ['Ten months today!', "There are no perfect parents. To this baby, you're home."],
  m11: ['Eleven months today!', 'Almost a year. Think back to the first night, and how far you have come.'],
  y1: ['Happy first birthday!', 'One whole year. Celebrate yourself today as well.'],
  y2: ['Happy second birthday!', 'Two years of love in a thousand ordinary days.'],
  y3: ['Happy third birthday!', 'Three years of small moments. They all add up.'],
  more: ['Happy birthday!', 'Another year of small moments. They all add up.'], // 4 years and up
};
// While the baby is ill: one of these, by date.
export const GENTLE = ['Not the day you planned, and that is all right. You are taking good care of your baby.',
  'The party can wait. Looking after your baby, and yourself, is plenty.'];
const NUM = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven'];
const UNIT = { w: 'week', m: 'month', y: 'year' };

// The anniversary card shows for 2 days (persona round 3, Sergio: yes): on the day, and the day after as "yesterday",
// so a parent who opens the app a day late still sees it. Closing it on either day closes it (same stamp).
export function anniversary(birth = S.baby?.birth, now = Date.now()) {
  const a = onDay(birth, now); if (a) return a;
  const y = onDay(birth, L.startOfDay(now) - 12 * L.HOUR); if (!y) return null;
  const late = t => (/today/.test(t) ? t.replace('today', 'yesterday') : /birthday/.test(t) ? t.replace(/!?$/, ' for yesterday!') : t.replace('!', ', as of yesterday!'));
  return { ...y, late: true, title: late(y.title), note: y.note.replace(' today as well', ' as well'), plain: late(y.plain).replace('!', '') };
}
// That day's anniversary, or null: { key, n, unit: 'months', title, note, plain }. plain = the quiet title ("Three months today").
function onDay(birth = S.baby?.birth, now = Date.now()) {
  if (!birth) return null;
  const days = Math.round((L.startOfDay(now) - new Date(`${birth}T00:00`).getTime()) / L.DAY);
  if (!(days > 0)) return null;
  let k, n;
  if (days === 7 || days === 14 || days === 21) { k = 'w'; n = days / 7; } else {
    const m = L.monthsOld(birth, now);
    if (m < 1 || m === L.monthsOld(birth, L.startOfDay(now) - 2 * L.HOUR)) return null; // the month didn't turn today
    if (m < 12) { k = 'm'; n = m; } else if (m % 12 === 0) { k = 'y'; n = m / 12; } else return null;
  }
  const [title, note] = WORDS[k + n] || WORDS.more;
  return { key: k + n, n, unit: UNIT[k] + (n === 1 ? '' : 's'), title, note, plain: k === 'y' ? title.replace('!', '') : `${NUM[n]} ${UNIT[k]}${n === 1 ? '' : 's'} today` };
}
// Settings has one field for the birth date or the due date. In the first weeks the baby may not be here yet, so the
// weekly cards wait for a first feed, diaper or sleep.
const born = a => a.key[0] !== 'w' || (S.entries || []).some(e => !e.deleted && ['feed', 'diaper', 'sleep'].includes(e.type));
const stamp = a => `${S.baby.id ? `${S.baby.id}:` : ''}${S.baby.birth}:${a.key}`; // a corrected birth date starts afresh

let openAtNight = ''; // the stamp of the line that was tapped open
export function anniversaryBlock({ ill = false, now = Date.now() } = {}) {
  const a = anniversary(S.baby?.birth, now);
  if (!a || !born(a) || store.get('annivClosed') === stamp(a)) return '';
  const night = L.isNightHour(new Date(now).getHours());
  if (night && openAtNight !== stamp(a)) {
    return `<button class="anniv-line" data-act="annivopen" aria-expanded="false"><span aria-hidden="true">🎈</span><b>${esc(a.plain)}</b><small>open ▾</small></button>`;
  }
  return `<div class="anniv ${ill ? 'soft' : ''}" ${ill || night ? '' : `data-party="${esc(stamp(a))}"`}>
    <div class="an-top"><span class="an-n"><b>${a.n}</b><small>${a.unit}</small></span><h3>${esc(ill ? a.plain : a.title)}</h3></div>
    <p>${esc(ill ? GENTLE[a.n % GENTLE.length] : a.note)}</p>
    <div class="an-btns">${isOn('milestones') ? '<button class="btn" data-act="annivmem">⭐ Add a memory</button>' : ''}<button class="btn" data-act="annivclose">Close</button></div>
    ${ill ? '' : `<div class="an-conf" aria-hidden="true">${REST.map(([r, t, c, deg], i) => bit(`left:calc(100% - ${r}px);top:${t}px;transform:rotate(${deg}deg)`, c, i)).join('')}</div>`}</div>`;
}
export const annivActions = {
  annivopen: () => { const a = anniversary(); if (a) openAtNight = stamp(a); render(); },
  annivclose: () => { const a = anniversary(); if (a) store.set('annivClosed', stamp(a)); render(); },
  annivmem: () => { const a = anniversary(); openNew(a ? `${a.n} ${a.unit} old` : ''); },
};

// ---------- Confetti ----------
const COLORS = ['feed', 'diaper', 'sleep', 'pump', 'colo'];
const bit = (style, c, i) => `<i class="${i % 3 ? '' : 'dot'}" style="${style};background:var(--${COLORS[c]})"></i>`;
// Where eight pieces rest: px from the card's right edge, px from its top, colour, angle.
const REST = [[58, 12, 0, 0], [36, 8, 2, -30], [16, 18, 3, 45], [28, 32, 1, 0], [10, 44, 0, -20], [46, 26, 4, 60], [70, 6, 1, 0], [9, 6, 4, 15]];
const FALLING = 34, LONGEST = 3000;
let fall = null; // { id, at, bits }: the fall under way. Today redraws often, so each redraw picks it up where it was.
const rnd = (a, b) => a + Math.random() * (b - a);
const newBit = rest => ({ x: rnd(2, 96), to: rnd(.75, 1.02), deg: rnd(0, 360), ms: rest ? rnd(1500, 2300) : rnd(1500, 2200), wait: rest ? rnd(100, 700) : rnd(0, 800),
  sway: rnd(8, 20) * (Math.random() < .5 ? -1 : 1), turn: rnd(1, 2.5) * 360 });
// One piece's way down. rest = it slows down and stays; the others fade out near the bottom of the card.
function frames(b, y, deg, rest) {
  return Array.from({ length: 13 }, (_, k) => { const p = k / 12, q = rest ? 1 - (1 - p) ** 2 : p;
    return { transform: `translate(${Math.sin(p * Math.PI * 3) * b.sway * (1 - p)}px, ${rest ? (q - 1) * (y + 14) : q * (y + 14)}px) rotate(${deg - b.turn * (1 - q)}deg) scaleY(${p < 1 ? .35 + .65 * Math.abs(Math.cos(p * 9)) : 1})`,
      opacity: rest || p < .75 ? 1 : (1 - p) * 4 }; });
}
// After every draw of Today: starts the fall the first time the card is seen, or carries on with it.
export function annivParty() {
  const el = document.querySelector('.anniv[data-party]'), box = el?.querySelector('.an-conf');
  if (!box?.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const id = el.dataset.party, now = Date.now(), r = el.getBoundingClientRect();
  if (fall?.id !== id) {
    if (store.get('annivSeen') === id || document.hidden || S.sheet || document.querySelector('.confirm') || r.top > innerHeight - 260 || r.bottom < 60) return; // seen already, or not in view yet
    store.set('annivSeen', id);
    fall = { id, at: now, bits: Array.from({ length: REST.length + FALLING }, (_, i) => newBit(i < REST.length)) };
  }
  const gone = now - fall.at;
  if (gone > LONGEST || box.dataset.on) return; // over, or already moving in this draw
  box.dataset.on = '1';
  const go = (piece, b, f) => { const an = piece.animate(f, { duration: b.ms, delay: b.wait, fill: 'both' }); an.currentTime = gone; return an; };
  [...box.children].forEach((p, i) => go(p, fall.bits[i], frames(fall.bits[i], REST[i][1], REST[i][3], true)));
  fall.bits.slice(REST.length).forEach((b, i) => {
    box.insertAdjacentHTML('beforeend', bit(`left:${b.x}%;top:-14px`, i % COLORS.length, i));
    const p = box.lastElementChild; go(p, b, frames(b, r.height * b.to, b.deg, false)).onfinish = () => p.remove();
  });
}
// Also when the app comes back to the front, or the card is scrolled into view.
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(annivParty, 300); });
window.addEventListener('scroll', () => { if (S.view === 'home') annivParty(); }, { passive: true });
