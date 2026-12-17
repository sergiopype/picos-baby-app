// Pure calculations for bottle feeding (no browser or database needed): node tests/logic.test.mjs
import * as L from '../app/js/logic.js';
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const at = (h, m = 0, dayOffset = 0) => { const d = new Date(2026, 10, 26 + dayOffset, h, m); return d.getTime(); };

// Parts of the day: Morning 5-12, Afternoon 12-20, Evening 20-5
check(L.timeWindow(at(4, 59)) === 'evening' && L.timeWindow(at(5)) === 'morning' && L.timeWindow(at(11, 59)) === 'morning', 'Morning starts at 5 AM, ends at noon');
check(L.timeWindow(at(12)) === 'afternoon' && L.timeWindow(at(19, 59)) === 'afternoon' && L.timeWindow(at(20)) === 'evening' && L.timeWindow(at(0, 30)) === 'evening', 'Afternoon 12 to 8 PM, Evening 8 PM to 5 AM');

// Bag order for a 9 AM feed
const now = at(9);
const bag = (id, pumpedAt, place = 'fridge', left = 50) => ({ id, code: id, place, pumpedAt, ml: 50, left, deleted: false, discarded: false });
const portions = [
  bag('eve-old', at(21, 0, -2)),       // evening, expires soonest of the fridge bags
  bag('morn-new', at(8, 0)),           // morning, today
  bag('morn-old', at(7, 0, -1)),       // morning, yesterday: expires before morn-new
  bag('aft', at(14, 0, -1)),
  bag('expired', at(8, 0, -5)),        // fridge > 4 days: expired
  bag('frozen', at(8, 0, -1), 'freezer'),
  bag('empty', at(8, 0), 'fridge', 0),
  bag('room', at(7, 30), 'room'),      // room temp, morning, 4 h: expires 11:30
];
const order = L.bottleStock(portions, now, now).map(x => x.p.id);
check(order.join() === 'room,morn-old,morn-new,eve-old,aft,expired', `Same part of day first, then soonest expiry; expired last; no frozen or empty bags (${order.join(' ')})`);
const rows = L.bottleStock(portions, now, now);
check(rows.find(x => x.p.id === 'expired').expired && !rows.find(x => x.p.id === 'room').expired, 'Expired bag is flagged');
check(rows.filter(x => x.same && !x.expired).map(x => x.p.id).join() === 'room,morn-old,morn-new', 'Same-window flag marks the morning bags');
check(L.bottleStock(portions, at(21), now)[0].p.id === 'eve-old', 'An evening feed puts evening milk first');

// Defrosting: grey for 12 h after Defrost, then ready; Use now makes it ready early
const thawing = { ...bag('thaw', at(8, 0, -1), 'thawed'), thawedAt: now - 3 * 3600e3 };
const ready = { ...bag('thawready', at(8, 0, -1), 'thawed'), thawedAt: now - 13 * 3600e3 };
const early = { ...thawing, id: 'early', readyAt: now - 60e3, usedEarly: true };
check(L.isDefrosting(thawing, now) && !L.isDefrosting(ready, now) && !L.isDefrosting(early, now), 'Defrosted bag is not ready until 12 h, unless Use now was pressed');
check(L.readyAt(thawing) === thawing.thawedAt + 12 * 3600e3 && L.milkExpiry(thawing) === thawing.thawedAt + 36 * 3600e3 && L.milkExpiry(early) === early.readyAt + 24 * 3600e3, 'Ready 12 h after Defrost; use-by is 24 h from fully thawed (or from Use now)');
// Milk expiry by place (Dec 8): hot room 1 h, room 4 h, room → fridge keeps counting from pumping.
const roomBag = bag('room1', now - 30 * 60e3, 'room');
check(L.milkExpiry(roomBag) === roomBag.pumpedAt + 4 * 3600e3 && L.milkExpiry({ ...roomBag, hot: true }) === roomBag.pumpedAt + 3600e3, 'Room 4 h; ticked hot room or outside 1 h');
check(L.milkExpiry({ ...roomBag, place: 'fridge' }) === roomBag.pumpedAt + 4 * 24 * 3600e3, 'Moved to the fridge: 4 days from pumping');
check(!L.autoPick([{ ...bag('old', now - 5 * 24 * 3600e3, 'fridge'), left: 60 }], 60, now).length, 'Expired bags are never picked automatically');
const bs = L.bottleStock([thawing, ready, bag('f', at(8, 0, -1))], now, now);
check(bs.at(-1).p.id === 'thaw' && bs.at(-1).defrosting && !bs[0].defrosting, 'Bottle list shows defrosting bags after the ready ones');

// Taking from bags
check(L.takeFrom(50, 60, 0) === 50 && L.takeFrom(50, 60, 50) === 10 && L.takeFrom(50, 60, 60) === 1, 'A tapped bag takes only what is still needed (at least 1 ml)');
check(!L.canStartBottle('breast', 60, [{ ml: 50 }]) && L.canStartBottle('breast', 60, [{ ml: 50 }, { ml: 10 }]) && L.canStartBottle('breast', 60, [{ ml: 70 }]), 'Start needs the picked ml to cover the target');
check(L.canStartBottle('other', 60, []) && !L.canStartBottle('other', 0, []), 'Other only needs an amount');
const r = L.bottleResult(80, 15);
check(r.ml === 65 && r.leftoverMl === 15 && L.bottleResult(80, 200).ml === 0 && L.bottleResult(80, -3).leftoverMl === 0, 'Eaten = prepared - leftover, leftover kept between 0 and prepared');

// Running bottle and old bottles
const list = [{ type: 'feed', kind: 'bottle', start: now, end: null, preparedMl: 60, ml: 60 }, { type: 'feed', kind: 'bottle', start: now - 3600e3, end: now - 3600e3, ml: 90 }];
check(L.runningBottle(list) === list[0] && L.runningBottle(list.slice(1)) === null, 'A bottle without an end is running; old bottles never are');
check(L.lastTarget([{ type: 'feed', kind: 'bottle', targetMl: 70, ml: 55 }]) === 70 && L.lastTarget([{ type: 'feed', kind: 'bottle', ml: 90 }]) === 90 && L.lastTarget([]) === 60, 'Target starts at the last target (old bottles: their ml)');
check(L.lastFeedSession(list).running, 'A running bottle counts as feeding now');

// Combined Left + Right bags
check(L.pumpCode('both', 7) === 'LR-007' && L.bagCodes('LR-007', [{ place: 'fridge' }, { place: 'freezer' }]).join() === 'LR-007-B,LR-007-C', 'Combined bags get LR codes');
check(L.comboProblem([{ ml: 50 }]) === null && L.comboProblem([{ ml: 45 }, { ml: 5 }]) === null && !!L.comboProblem([{ ml: 50 }, { ml: 0 }]), 'Every combined bag needs some ml');
check(L.maxSeq([{ type: 'pump', kind: 'left', seq: 4 }, { type: 'pump', kind: 'left', lrSeq: 3, combined: true }]).both === 3, 'LR numbers counted on their own');

// Last 24 hours groups: parts of the day, night as one group across midnight, running on top, short lists by day
{
  L.setNight(22, 6); // written for a 10 PM – 6 AM night
  const now = at(20), rec = (h, m = 0, d = 0, x = {}) => ({ start: at(h, m, d), ...x });
  const many = [rec(19, 30), rec(18, 10), rec(15), rec(9), rec(4), rec(1), rec(23, 30, -1), rec(22, 10, -1), rec(21, 0, -1), rec(14, 0, 0), rec(13, 0, 0), rec(12, 0, 0), rec(11, 0, 0), rec(10, 0, 0, { end: null, run: true })]
    .sort((a, b) => b.start - a.start);
  const g = L.l24Groups(many, now, e => !!e.run);
  check(g[0].key === 'now' && g[0].items.length === 1, 'Running record on top in Now');
  check(g.map(x => x.key).join() === 'now,this evening,this afternoon,this morning,lastnight,yesterday evening', `Parts of the day in order (${g.map(x => x.key).join()})`);
  check(g.find(x => x.key === 'lastnight').items.length === 4, 'Last night = 10 PM yesterday to 6 AM today, one group');
  const late = L.l24Groups([rec(23, 0), ...Array.from({ length: 12 }, (_, i) => rec(21, 0 + i))], at(23, 30));
  check(late[0].key === 'tonight', 'After 10 PM: Tonight');
  const few = L.l24Groups([rec(19), rec(9), rec(23, 0, -1)], now);
  check(few.map(x => x.key).join() === 'today,yesterday', '12 or fewer: Today and Yesterday only');
  L.setNight(L.NIGHT_DEFAULT.from, L.NIGHT_DEFAULT.to);
}

// One night for the whole app (Sleep settings → Night is from … to …): default 8 PM – 7 AM
{
  const h = H => new Date(2026, 11, 5, H, 30).getTime();
  check(L.NIGHT.from === 20 && L.NIGHT.to === 7 && L.nightText() === '8 PM – 7 AM' && L.nightHours() === 11, `Default night 8 PM – 7 AM (${L.nightText()})`);
  check(L.dayOrNight(h(19)) === 'day' && L.dayOrNight(h(20)) === 'night' && L.dayOrNight(h(6)) === 'night' && L.dayOrNight(h(7)) === 'day', 'A sleep at 8:30 PM or 6:30 AM is Night, 7:30 AM and 7:30 PM Day');
  check(L.partOfDay(h(21)) === 'night' && L.partOfDay(h(19)) === 'evening' && L.partOfDay(h(7)) === 'morning', 'Last 24 hours: night from 8 PM, evening before it');
  L.setNight(22, 6);
  check(L.dayOrNight(h(21)) === 'day' && L.dayOrNight(h(22)) === 'night' && L.nightHours() === 8 && L.nightText() === '10 PM – 6 AM', 'Picking 10 PM – 6 AM moves every rule');
  L.setNight(L.NIGHT_DEFAULT.from, L.NIGHT_DEFAULT.to);
}

console.log(fails ? `\n${fails} FAILED` : '\nALL LOGIC TESTS PASSED'); process.exit(fails ? 1 : 0);
