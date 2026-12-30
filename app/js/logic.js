// Pure calculations for the "Now" panel and today's totals.
// No Firebase or screen code here, so it can be tested on its own.

export const MIN = 60e3, HOUR = 60 * MIN, DAY = 24 * HOUR;

// Feeds that started within this gap of the previous feed's end count as one session
// (e.g. Left then Right straight after). Time since last feed is measured from the session's start.
const SESSION_GAP = 20 * MIN;
// Counting feeds (Today's totals, stats, rhythm, the report): Breast settings → "Feeds close together"
// Count as one (default: within 30 min of the last one ends = one feed, cluster feeding stays honest) or
// Keep separate (only sides back to back, within 5 min, are one feed). opts.js keeps it in step.
export const FEED = { gap: 30 * MIN };
// Count as one: the parents' own minutes (Breast settings → Within, 5 to 90, default 30). Keep separate: 5 min.
export const FEED_GAP_MIN = { def: 30, min: 5, max: 90 };
export const setFeedGap = (together, min = FEED_GAP_MIN.def) => {
  const m = Math.min(FEED_GAP_MIN.max, Math.max(FEED_GAP_MIN.min, Math.round(+min) || FEED_GAP_MIN.def));
  FEED.gap = together ? m * MIN : 5 * MIN;
};

export const isBreast = e => e.type === 'feed' && (e.kind === 'left' || e.kind === 'right');
const isBabyFeed = e => e.type === 'feed' && e.kind !== 'pump';

// Newest first, deleted entries removed.
export function visible(entries) {
  return entries.filter(e => !e.deleted).sort((a, b) => b.start - a.start);
}

export function runningFeed(list) {
  return list.find(e => isBreast(e) && e.end == null) || null;
}

// A bottle that was started (timer running) but not yet finished with "Stop bottle feeding".
// Bottles logged before Nov 2026's rework always have an end, so they never count as running.
export const isBottle = e => e.type === 'feed' && e.kind === 'bottle';
export function runningBottle(list) {
  return list.find(e => isBottle(e) && e.end == null) || null;
}

export function runningSleep(list) {
  const last = list.find(e => e.type === 'sleep');
  return last && last.end == null ? last : null;
}

export function nextSide(list) {
  const last = list.find(isBreast);
  return last ? (last.kind === 'left' ? 'right' : 'left') : 'left';
}

// The feed in progress on the Feed card (Dec 2026): Left / Right / bottle parts started from the card carry
// open: true until "Stop feeding". A paused side has an end but stays open. Anything still running counts too.
// Older than 6 h is ignored (a feed someone forgot to stop must not take over the card the next day).
export const LONG_SIDE = 45 * MIN; // "Still feeding?" after this long on one side
// A breast timer left running this long is forgotten: openFeed (below) no longer counts it as a feed going on, so
// Today shows it as "Feed not stopped" and its edit card asks when it ended (never guessed).
export const FORGOT = 6 * HOUR;
export function forgottenFeed(list, now = Date.now()) {
  return list.find(e => isBreast(e) && e.end == null && now - e.start >= FORGOT) || null;
}
// "next ~3:52 PM" under a big button: shown until 2 h after that time ("was due ~3:52 PM"), then hidden, so
// yesterday's time never reads as today's.
export const againHint = (at, now = Date.now()) => (!at || now - at > 2 * HOUR ? null : at <= now ? 'was due' : 'next');
export function openFeed(list, now = Date.now()) {
  const parts = list.filter(e => isBabyFeed(e) && (e.open || e.end == null) && now - e.start < FORGOT).reverse(); // oldest first
  if (!parts.length) return null;
  const running = parts.find(e => e.end == null && isBreast(e)) || null, bottle = parts.find(e => e.end == null && isBottle(e)) || null;
  const ms = k => parts.filter(e => e.kind === k).reduce((n, e) => n + ((e.end ?? now) - e.start), 0);
  return { parts, running, bottle, start: parts[0].start, left: ms('left'), right: ms('right') };
}

export function lastAmount(list, kind, fallback = 60) {
  const last = list.find(e => e.type === 'feed' && e.kind === kind && e.ml > 0);
  return last ? last.ml : fallback;
}

// Starting target for a new bottle: the last bottle's target (or, for older bottles, what it gave).
export function lastTarget(list, fallback = 60) {
  const last = list.find(e => isBottle(e) && (e.targetMl > 0 || e.ml > 0));
  return last ? (last.targetMl > 0 ? last.targetMl : last.ml) : fallback;
}

// Feed starts (oldest first), one per feed as counted in the totals (FEED.gap).
export function feedStarts(list) {
  const out = []; let lastEnd = -Infinity;
  for (const f of list.filter(isBabyFeed).sort((a, b) => a.start - b.start)) {
    if (f.start - lastEnd > FEED.gap) out.push(f.start);
    lastEnd = Math.max(lastEnd, f.end ?? f.start);
  }
  return out;
}
// "Feed again around" (Breast settings, an Extra): the usual gap between feeds over the last 3 days (the middle
// one, so one long night doesn't skew it), or the fixed gap picked (minutes). null until there are 4 feeds.
export function usualFeedGap(list, now = Date.now()) {
  const starts = feedStarts(list).filter(t => t > now - 3 * DAY);
  const gaps = starts.slice(1).map((t, i) => t - starts[i]).sort((a, b) => a - b);
  const mid = gaps.length >= 3 ? gaps[Math.floor(gaps.length / 2)] : null;
  return mid && mid <= 8 * HOUR ? mid : null; // more than 8 h apart: too few feeds logged to guess
}
export function feedAgainAt(list, gapMin = 0, now = Date.now()) {
  const starts = feedStarts(list), last = starts.at(-1);
  if (last == null) return null;
  const gap = gapMin > 0 ? gapMin * MIN : usualFeedGap(list, now);
  return gap ? last + gap : null;
}

// The most recent feeding session: its start, the entries in it, and whether it's still going.
export function lastFeedSession(list) {
  const feeds = list.filter(isBabyFeed);
  if (!feeds.length) return null;
  const parts = [feeds[0]];
  for (let i = 1; i < feeds.length; i++) {
    const prev = feeds[i];
    const prevEnd = prev.end ?? prev.start;
    if (parts[parts.length - 1].start - prevEnd <= SESSION_GAP) parts.push(prev);
    else break;
  }
  parts.reverse(); // oldest first
  return { start: parts[0].start, parts, running: parts.some(p => (isBreast(p) || isBottle(p)) && p.end == null) };
}

export function lastDiaper(list) {
  return list.find(e => e.type === 'diaper') || null;
}

// { asleep: bool, since: ms } or null when no sleep has been logged.
export function sleepState(list, now = Date.now()) {
  const last = list.find(e => e.type === 'sleep');
  if (!last) return null;
  if (last.end == null) return { asleep: true, since: last.start };
  return { asleep: false, since: Math.min(last.end, now) };
}

export function startOfDay(t = Date.now()) {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function overlap(a0, a1, b0, b1) {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

// Totals for one day: feeding sessions, bottle/pump ml, breast minutes, wet/dirty diapers and sleep.
// Records count on the day they start; sleep counts the part that falls inside the day (up to now).
export function dayTotals(list, from, to, now = Date.now()) {
  const t = { feeds: 0, bottleMl: 0, pumpMl: 0, breastMin: 0, wet: 0, dirty: 0, sleepMs: 0 };
  const inDay = e => e.start >= from && e.start < to;
  // Count feeding sessions, not individual sides.
  const feeds = list.filter(e => isBabyFeed(e) && inDay(e)).sort((a, b) => a.start - b.start);
  let lastEnd = -Infinity;
  for (const f of feeds) {
    if (f.start - lastEnd > FEED.gap) t.feeds++;
    lastEnd = Math.max(lastEnd, f.end ?? f.start);
  }
  for (const e of list) {
    if (e.type === 'feed' && inDay(e)) {
      if (e.kind === 'bottle') t.bottleMl += e.ml || 0;
      if (e.kind === 'pump') t.pumpMl += e.ml || 0; // pumps logged before Pump had its own button
      if (isBreast(e)) t.breastMin += Math.round(((e.end ?? now) - e.start) / MIN);
    }
    if (e.type === 'pump' && inDay(e)) t.pumpMl += e.ml || 0;
    if (e.type === 'diaper' && inDay(e)) {
      if (e.kind === 'wet' || e.kind === 'both') t.wet++;
      if (e.kind === 'dirty' || e.kind === 'both') t.dirty++;
    }
    if (e.type === 'sleep') t.sleepMs += overlap(e.start, e.end ?? now, from, Math.min(to, now));
  }
  return t;
}

// The start of the day after the one that starts at "from" (a day can be 23 or 25 hours with summer time).
// Whole calendar months since a birth date ('2026-09-23'). Born on the 31st: a shorter month turns on its last day.
export function monthsOld(birth, t = Date.now()) {
  const b = new Date(`${birth}T00:00`), d = new Date(t), last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return (d.getFullYear() - b.getFullYear()) * 12 + d.getMonth() - b.getMonth() - (d.getDate() < Math.min(b.getDate(), last) ? 1 : 0);
}
export const nextDay = from => startOfDay(from + DAY + 2 * HOUR);

export const todayTotals = (list, now = Date.now()) => { const from = startOfDay(now); return dayTotals(list, from, nextDay(from), now); };

// The last "n" days, oldest first, today last: [{ start, totals, today }].
export function lastDays(list, n = 7, now = Date.now()) {
  const out = [];
  let from = startOfDay(now);
  for (let i = 0; i < n; i++) {
    out.unshift({ start: from, totals: dayTotals(list, from, nextDay(from), now), today: i === 0 });
    from = startOfDay(from - 2 * HOUR);
  }
  return out;
}

// ---------- Sleep details ----------
export const SLEEP_TEMP_DEFAULT = 23; // °C, every new sleep starts here
export const SLEEP_FIELDS = ['cover', 'location', 'sound', 'nightLight', 'period', 'tempC'];

// ---------- One night for the whole app ----------
// "Night is from … to …" (Sleep settings, both phones; opts.js keeps it in step). Used by Sleep (day or night),
// Daily rhythm, Night shifts, Last 24 hours and the night look. Default 8 PM to 7 AM.
export const NIGHT_DEFAULT = { from: 20, to: 7 };
export const NIGHT = { ...NIGHT_DEFAULT };
export function setNight(from, to) { NIGHT.from = +from; NIGHT.to = +to; }
export const isNightHour = h => (NIGHT.from > NIGHT.to ? h >= NIGHT.from || h < NIGHT.to : h >= NIGHT.from && h < NIGHT.to);
export const nightHours = () => (24 - NIGHT.from + NIGHT.to) % 24 || 24;
export const hourText = h => (h % 12 || 12) + (h < 12 ? ' AM' : ' PM');
export const nightText = () => `${hourText(NIGHT.from)} – ${hourText(NIGHT.to)}`;

// Day or night by the phone's clock and the night hours above.
export function dayOrNight(t = Date.now()) {
  return isNightHour(new Date(t).getHours()) ? 'night' : 'day';
}

// Starting values for a new sleep: cover, place, sound and night light repeat the last sleep
// (most nights look the same), day/night comes from the clock, temperature is always 23 °C.
export function sleepDefaults(list, t = Date.now()) {
  const last = list.find(e => e.type === 'sleep') || {};
  return {
    cover: last.cover ?? null, location: last.location ?? null, sound: last.sound ?? null,
    nightLight: last.nightLight ?? false, period: dayOrNight(t), tempC: SLEEP_TEMP_DEFAULT,
  };
}

// ---------- Pump and milk stock ----------
// A pump session can have a Left and a Right record. Each record's milk is split into one or more
// "portions" (a bag or a bottle), each in one place: room temperature, fridge or freezer.
// Codes: side + number + place letter, e.g. L-004-B. When one place on a side holds two or more
// portions, those get numbers instead (L-004-1, L-004-2). Records made before Nov 2026's rework
// keep their old BPL-/BPR- codes.
export const MILK_RULES = { roomHours: 4, hotHours: 1, fridgeDays: 4, freezerMonths: 6, thawedHours: 24, defrostHours: 12 };

// A bag moved from the freezer ("Defrost") needs 12 h in the fridge before it's ready. Until then it's
// "defrosting" (grey). "Use now" marks it ready early (readyAt + usedEarly), e.g. after the bottle warmer.
// Its 24 h use-by still counts from when Defrost was pressed.
export function readyAt(p) {
  if (p.place !== 'thawed') return null;
  if (p.colostrum) return p.readyAt ?? p.thawedAt ?? 0; // a colostrum syringe thaws in minutes: ready at once
  return p.readyAt ?? (p.thawedAt ?? 0) + MILK_RULES.defrostHours * HOUR;
}
export const isDefrosting = (p, now = Date.now()) => p.place === 'thawed' && now < readyAt(p);
export const PLACE_LETTER = { room: 'A', fridge: 'B', freezer: 'C' };

// fmt (Milk stock settings → Bag codes, both phones): { prefix: 'SM', side: false } → "SM-059". Default = "L-059".
export function pumpCode(side, seq, fmt = {}) {
  const parts = [fmt.prefix || '', fmt.side === false ? '' : side === 'left' ? 'L' : side === 'both' ? 'LR' : 'R', String(seq).padStart(3, '0')];
  return parts.filter(Boolean).join('-');
}
export const portionCode = (code, place) => (place === 'freezer' ? `${code}-F` : code); // old style, kept for reference

// Codes for a side's bags, in order. bags: [{ place }]
// place false (Bag codes → Place letter off): one bag keeps the plain code, several get -1, -2.
export function bagCodes(code, bags, place = true) {
  const count = {};
  for (const b of bags) count[b.place] = (count[b.place] || 0) + 1;
  let n = 0;
  if (!place) return bags.length > 1 ? bags.map(() => `${code}-${++n}`) : bags.map(() => code);
  return bags.map(b => (count[b.place] > 1 ? `${code}-${++n}` : `${code}-${PLACE_LETTER[b.place]}`));
}

// Checks a side of the pump card. Returns null when fine, else a short message.
export function sideProblem(sd) {
  if (!(sd.ml > 0)) return null;
  if (sd.bags.length > 1) {
    const sum = sd.bags.reduce((a, b) => a + (b.ml || 0), 0);
    if (sum !== sd.ml) return sum < sd.ml ? `${sd.ml - sum} ml still to put in a bag` : `${sum - sd.ml} ml too many in the bags`;
    if (sd.bags.some(b => !(b.ml > 0))) return 'Every bag needs some milk';
  }
  return null;
}

// Checks the combined bags (Left + Right together). Returns null when fine, else a short message.
export function comboProblem(bags) {
  if (bags.length > 1 && bags.some(b => !(b.ml > 0))) return 'Every bag needs some milk';
  return null;
}

// The running or stopped-but-unsaved pump session, if any.
export function openPumpSession(list) {
  return list.find(e => e.type === 'pumpsession') || null;
}

// Split a pump's total into the portions to store. freezerMl is clamped to 0..total.
export function splitPortions(total, freezerMl) {
  const fz = Math.max(0, Math.min(total, freezerMl || 0));
  return [['fridge', total - fz], ['freezer', fz]].filter(([, ml]) => ml > 0);
}

// Highest sequence number seen for each side, from pump records we know about.
export function maxSeq(list) {
  const m = { left: 0, right: 0, both: 0, all: 0 };
  for (const e of list) {
    if (e.type !== 'pump') continue;
    if (e.seq > (m[e.kind] ?? 0)) m[e.kind] = e.seq;
    if (e.lrSeq > m.both) m.both = e.lrSeq; // combined Left + Right bags (LR-007)
    if (e.allSeq > m.all) m.all = e.allSeq; // Bag codes → Side off: one count for every bag (059)
  }
  return m;
}

export function lastPump(list) {
  return list.find(e => e.type === 'pump') || null;
}

// When a portion must be used or thrown away.
// Room temperature: 4 h. Fridge: 4 days from pumping. Freezer: 6 months. Thawed: 24 h from thawing.
export function milkExpiry(p) {
  if (p.place === 'room') return p.pumpedAt + (p.hot ? MILK_RULES.hotHours : MILK_RULES.roomHours) * HOUR;
  if (p.place === 'thawed') return readyAt(p) + MILK_RULES.thawedHours * HOUR;
  if (p.place === 'freezer') {
    const d = new Date(p.pumpedAt);
    d.setMonth(d.getMonth() + MILK_RULES.freezerMonths);
    return d.getTime();
  }
  if (p.colostrum) return p.pumpedAt + (p.fridgeHours || COLO_RULES.fridgeHours) * HOUR;
  return p.pumpedAt + MILK_RULES.fridgeDays * DAY;
}

// 'expired', 'soon' (room: under 1 h; fridge: under 1 day; thawed: under 6 h; freezer: under 30 days) or 'ok'.
export function milkFlag(p, now = Date.now()) {
  const left = milkExpiry(p) - now;
  if (left <= 0) return 'expired';
  const soon = { freezer: 30 * DAY, thawed: 6 * HOUR, room: p.hot ? 20 * 60e3 : HOUR }[p.place] ?? DAY;
  return left < soon ? 'soon' : 'ok';
}

export const inStock = p => !p.deleted && !p.discarded && (p.left ?? 0) > 0;
// Ready to give now: room temperature, fridge or thawed (not frozen).
export const inFridge = p => p.place === 'fridge' || p.place === 'thawed' || p.place === 'room';

// Oldest pumped first (use the oldest milk first).
export function stockList(portions) {
  return portions.filter(inStock).sort((a, b) => a.pumpedAt - b.pumpedAt || String(a.code).localeCompare(String(b.code)));
}

export function stockTotals(portions, now = Date.now()) {
  const t = { room: 0, fridge: 0, freezer: 0, soon: 0, expired: 0 };
  for (const p of portions) {
    if (!inStock(p)) continue;
    if (p.place === 'room') t.room += p.left; else if (inFridge(p)) t.fridge += p.left; else t.freezer += p.left;
    const f = milkFlag(p, now);
    if (f === 'soon') t.soon++;
    if (f === 'expired') t.expired++;
  }
  return t;
}

// Which portions a bottle uses by default: fridge and thawed milk that hasn't expired,
// whatever expires first, until the bottle's ml are covered. Frozen milk is never picked
// automatically (it needs thawing first), but can be picked by hand.
export function autoPick(portions, ml, now = Date.now()) {
  const ready = portions.filter(p => inStock(p) && !p.colostrum && inFridge(p) && milkFlag(p, now) !== 'expired')
    .sort((a, b) => milkExpiry(a) - milkExpiry(b) || a.pumpedAt - b.pumpedAt);
  const ids = [];
  let need = ml;
  for (const p of ready) {
    if (need <= 0) break;
    ids.push(p.id);
    need -= p.left;
  }
  return ids;
}

// How many ml to take from each chosen portion, in the order given. Returns
// { uses: [{ id, code, ml }], short } where short is the ml the chosen portions can't cover.
export function planUse(portions, ids, ml) {
  const uses = [];
  let need = ml;
  for (const id of ids) {
    const p = portions.find(x => x.id === id);
    if (!p || need <= 0) continue;
    const take = Math.min(p.left, need);
    if (take > 0) uses.push({ id, code: p.code, ml: take });
    need -= take;
  }
  return { uses, short: Math.max(0, need) };
}

// ---------- Bottle feeding from stock ----------
// Parts of the day, by the phone's clock (Sergio, Nov 2026): Morning 5 AM to 12 PM,
// Afternoon 12 PM to 8 PM, Night 8 PM to 5 AM (called Evening before Dec 17; the stored key stays 'evening').
// Milk pumped in a part of the day is best given in that same part of the day, so the bag list puts those bags first.
export const WINDOWS = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Night' };
export function timeWindow(t = Date.now()) {
  const h = new Date(t).getHours();
  return h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 20 ? 'afternoon' : 'evening';
}

// Bags for the bottle list, in order: room temperature, fridge and thawed milk (frozen milk needs
// thawing first, so it isn't listed here). Bags pumped in the same part of the day as the feed come
// first, then the rest; inside each group the one that expires first comes first. Expired bags go
// last, marked so the screen can grey them out.
// Bags still defrosting (under 12 h) come after the ready ones, shown but not pickable.
// Returns [{ p, same, expired, defrosting }].
export function bottleStock(portions, feedTime = Date.now(), now = Date.now()) {
  const w = timeWindow(feedTime);
  return portions.filter(p => inStock(p) && !p.colostrum && inFridge(p))
    .map(p => {
      const expired = milkFlag(p, now) === 'expired';
      return { p, same: timeWindow(p.pumpedAt) === w, expired, defrosting: !expired && isDefrosting(p, now) };
    })
    .sort((a, b) => a.expired - b.expired || a.defrosting - b.defrosting || b.same - a.same || milkExpiry(a.p) - milkExpiry(b.p) || a.p.pumpedAt - b.p.pumpedAt);
}

// Tapping a bag takes only what is still needed to reach the target (at least 1 ml), up to what's in it.
export function takeFrom(left, target, selectedMl) {
  return Math.max(1, Math.min(left, target - selectedMl));
}

export const pickedMl = picks => picks.reduce((a, x) => a + (x.ml || 0), 0);

// Can "Start bottle feeding" be pressed? Breast milk needs the picked bags to cover the target;
// "Other" only needs an amount.
export function canStartBottle(source, target, picks) {
  if (!(target > 0)) return false;
  return source === 'other' || pickedMl(picks) >= target;
}

// What a finished bottle records: prepared = what went into the bottle, eaten = prepared - leftover.
export function bottleResult(preparedMl, leftoverMl) {
  const left = Math.max(0, Math.min(preparedMl, Math.round(leftoverMl || 0)));
  return { leftoverMl: left, ml: preparedMl - left };
}

// ---------- Colostrum (collected by hand, before and just after birth) ----------
// Containers live in the same "milk" collection with colostrum: true, so Milk stock, Defrost and Discard work
// the same way. Amounts are tiny, so they keep one decimal (0.3 ml). Codes: CL-001-B (Left, fridge),
// CR-… (Right), CLR-… (Left + Right combined); the last letter is the place, as for milk.
// Storage (NHS and HSE leaflets): room 4 h (1 h if hot), fridge 24 h to 5 days as the hospital says
// (48 h unless changed in Colostrum settings), freezer 6 months, 24 h once thawed. A syringe thaws in minutes,
// so a defrosted one is ready at once.
export const COLO_RULES = { fridgeHours: 48, fridgeChoices: [24, 48, 72, 120], topUpHours: 24 };
export const r1 = n => Math.round((n || 0) * 10) / 10;
export const coloCode = (side, seq) => `C${pumpCode(side, seq)}`;
export const isColoFeed = e => e.type === 'feed' && e.kind === 'colostrum';
// Highest number used so far per side, from every colostrum record ever.
export function coloMaxSeq(list) {
  const m = { left: 0, right: 0, both: 0 };
  for (const e of list) {
    if (e.type !== 'colostrum') continue;
    if (e.seq > (m[e.kind] ?? 0)) m[e.kind] = e.seq;
    if (e.lrSeq > m.both) m.both = e.lrSeq;
  }
  return m;
}
// The container this side is filling today (one syringe a day, then the freezer): a colostrum container of
// that side (left, right or both) at room temp or in the fridge, first drop less than 24 h ago, newest first.
export function coloOpenFor(stock, sideKey, now = Date.now()) {
  return stock.filter(p => p.colostrum && inStock(p) && p.side === sideKey && (p.place === 'fridge' || p.place === 'room')
    && now - p.pumpedAt < COLO_RULES.topUpHours * HOUR && milkFlag(p, now) !== 'expired')
    .sort((a, b) => b.pumpedAt - a.pumpedAt)[0] || null;
}
// The Colostrum tab's summary: containers in stock by kind, ml in stock, ml collected ever, oldest in stock.
export function coloSummary(stock, records) {
  const inS = stock.filter(p => p.colostrum && inStock(p));
  const kinds = {};
  for (const p of inS) kinds[p.container || 'syringe'] = (kinds[p.container || 'syringe'] || 0) + 1;
  return { count: inS.length, kinds, stockMl: r1(inS.reduce((a, p) => a + (p.left || 0), 0)),
    totalMl: r1(records.filter(e => e.type === 'colostrum' && e.kind !== 'done' && !e.deleted).reduce((a, e) => a + (e.ml || 0), 0)),
    oldest: inS.length ? Math.min(...inS.map(p => p.pumpedAt)) : null };
}
// Containers to give the baby, oldest first; expired ones last.
export function coloStock(stock, now = Date.now()) {
  return stock.filter(p => p.colostrum && inStock(p))
    .map(p => ({ p, expired: milkFlag(p, now) === 'expired' }))
    .sort((a, b) => a.expired - b.expired || a.p.pumpedAt - b.p.pumpedAt || String(a.p.code).localeCompare(String(b.p.code)));
}

// Last 24 hours: the records (newest first) in groups. Running ones go in "now" on top. More than 12 records:
// by part of the day, morning until 12, afternoon 12–18, evening 18 until night ('this morning', 'yesterday evening'…)
// and the night (L.NIGHT, default 8 PM – 7 AM) as ONE group across midnight ('tonight', 'lastnight', 'nightbefore'). 12 or fewer: 'today' and
// 'yesterday' only, so a short list doesn't break into tiny cards. Returns [{ key, part, items }].
export const partOfDay = t => { const h = new Date(t).getHours(); return isNightHour(h) ? 'night' : h < 12 ? 'morning' : h < 18 ? 'afternoon' : 'evening'; };
export function l24Groups(list, now = Date.now(), isRunning = () => false) {
  const today = startOfDay(now), few = list.filter(e => !isRunning(e)).length <= 12, groups = [];
  for (const e of list) {
    let key, part = null;
    if (isRunning(e)) key = 'now';
    else {
      const d = startOfDay(e.start), yest = d < today;
      part = partOfDay(e.start);
      if (few) { key = yest ? 'yesterday' : 'today'; part = null; }
      else if (part === 'night') { const morning = new Date(e.start).getHours() < 12 ? d : nextDay(d); key = morning === today ? 'lastnight' : morning > today ? 'tonight' : 'nightbefore'; }
      else key = `${yest ? 'yesterday' : 'this'} ${part}`;
    }
    let g = groups.find(x => x.key === key);
    if (!g) groups.push(g = { key, part, items: [] });
    g.items.push(e);
  }
  return groups.sort((a, b) => (b.key === 'now') - (a.key === 'now'));
}

// ---------- Supplements by time of day (Dec 22) ----------
// The supplement day ends when the night ends (L.NIGHT, default 7 AM), not at midnight: a 9 PM dose still counts as
// given at 00:01, so nobody gives it twice. A supplement due in the early morning (from 4 AM) turns 2 hours before that.
const dueMin = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + (m || 0); };
const EARLY_FROM = 4 * 60, EARLY_DOSE = 3 * HOUR;
const isEarly = m => m >= EARLY_FROM && m < NIGHT.to * 60;
const atMin = (day0, min) => { const d = new Date(day0); d.setHours(0, min, 0, 0); return d.getTime(); };
export function supDayStart(now = Date.now(), times = []) {
  const early = times.filter(Boolean).map(dueMin).filter(isEarly), turn = early.length ? Math.min(...early) - 120 : NIGHT.to * 60;
  const today = atMin(startOfDay(now), turn);
  return now >= today ? today : atMin(startOfDay(startOfDay(now) - HOUR), turn);
}
// Morning until 12, Evening from 12 until the night, Night = the night hours; no due time = 'any'.
export const supGroup = t => { if (!t) return 'any'; const m = dueMin(t), h = Math.floor(m / 60); return isEarly(m) ? 'morning' : isNightHour(h) ? 'night' : h < 12 ? 'morning' : 'evening'; };
export const supGroupNow = (now = Date.now()) => { const h = new Date(now).getHours(); return isNightHour(h) ? 'night' : h < 12 ? 'morning' : 'evening'; };

// "2026-12-30" for a time, on this phone's calendar: the day of a skipped dose ({ d, t: 'HH:MM', by }).
export const dayKey = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const skipOf = (skips, at, t) => (skips || []).find(x => x.t === t && x.d === dayKey(at)) || null;
// An open one stops asking when the next one's time comes, or the next one is done: only the latest asks (Sergio, Dec 30).
const markOld = (slots, now) => slots.forEach(x => { x.old = !x.dose && !x.skip && x.at != null && slots.some(y => y.at != null && y.at > x.at && (y.at <= now || y.dose)); });

// One supplement's doses today, one slot each, in the order of its day: { t: 'HH:MM' | '', at, group, dose, skip, old }.
// skip = the parents won't give it (never counts as given); old = missed, a later one took its place.
// doses = its dose records, any order. A dose fills the slot it was given for (e.slot), else the nearest free one.
// The last 3 hours before the day turns also count for the new day (Vitamin D at 6:50 AM isn't due again at 7).
export function supSlots(times, doses, now = Date.now(), skips = []) {
  const from = supDayStart(now, times), day0 = startOfDay(from);
  const slots = times.map(t => {
    if (!t) return { t: '', at: null, group: 'any', dose: null };
    const same = atMin(day0, dueMin(t)), at = same >= from ? same : atMin(startOfDay(day0 + DAY + 2 * HOUR), dueMin(t));
    return { t, at, group: supGroup(t), dose: null, skip: skipOf(skips, at, t) };
  }).sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  const first = slots[0], early = e => !!first && first.group !== 'night' && e.start >= from - EARLY_DOSE && (!e.slot || e.slot === first.t);
  const today = doses.filter(e => e.start <= now + HOUR && (e.start >= from || early(e))).sort((a, b) => a.start - b.start);
  const rest = today.filter(e => { const s = e.slot && slots.find(x => !x.dose && x.t === e.slot); if (s) s.dose = e; return !s; });
  for (const e of rest) {
    const free = slots.filter(x => !x.dose && !x.skip).sort((a, b) => (a.at == null ? Infinity : Math.abs(a.at - e.start)) - (b.at == null ? Infinity : Math.abs(b.at - e.start)));
    if (free[0]) free[0].dose = e;
  }
  markOld(slots, now);
  return { slots, doses: today.reverse() };
}
// Nothing left to do for this dose: given, skipped, or missed with a later one in its place.
export const supClosed = x => !!(x.dose || x.skip || x.old);
// Which dose a Give without a row of its own is for (Today's card, "Which were given?"): the one within the hour, else
// the latest one due, else the next one. '' = no due time, or the last hours of the day, where it may be tomorrow's.
export function supTarget(times, slots, now = Date.now()) {
  if (now >= supDayStart(supDayStart(now, times) + 26 * HOUR, times) - EARLY_DOSE) return '';
  const open = slots.filter(x => !supClosed(x) && x.at != null);
  return (open.find(x => x.at > now && x.at <= now + HOUR) || open.filter(x => x.at <= now).pop() || open[0])?.t || '';
}
// The two times of a twice-a-day care item, today. done = [{ start, slot }] (or just times). A time logged from its own
// row fills that row; any other fills the latest one due by then (an hour early counts), else the first free one.
export function careSlots(times, done, now = Date.now(), skips = []) {
  const day0 = startOfDay(now), slots = [0, 1].map(i => { const t = times?.[i] || '', at = t ? atMin(day0, dueMin(t)) : null; return { t, at, dose: null, skip: t ? skipOf(skips, at, t) : null }; });
  const today = done.map(x => (typeof x === 'number' ? { start: x } : x)).filter(x => x.start >= day0).sort((a, b) => a.start - b.start);
  const rest = today.filter(e => { const s = e.slot && slots.find(x => !x.dose && x.t === e.slot); if (s) s.dose = e; return !s; });
  for (const e of rest) { const free = slots.filter(x => !x.dose && !x.skip), s = free.filter(x => x.at != null && x.at <= e.start + HOUR).pop() || free[0]; if (s) s.dose = e; }
  markOld(slots, now);
  return slots;
}
// A dose not given this long after its time reads "was due" (amber).
export const supMissed = (slot, now = Date.now()) => !supClosed(slot) && slot.at != null && now > slot.at + 30 * MIN;

// The page's groups, in the order to read them. rows = [{ slot, … }]. Returns [{ key, tag, rows, given, missed, done }]:
// the current group on top (tag 'now'); once it's done or empty the next one with something to give (tag 'next');
// then earlier groups with a dose not given, the coming ones, Any time, and the finished ones last.
export function supOrder(rows, now = Date.now()) {
  const cur = supGroupNow(now);
  const groups = ['morning', 'evening', 'night', 'any'].map(key => {
    const r = rows.filter(x => x.slot.group === key), open = r.filter(x => !x.slot.dose && !x.slot.skip), n = k => r.filter(x => !x.slot.dose && x.slot[k]).length;
    return { key, tag: '', rows: r, given: r.filter(x => x.slot.dose).length, skipped: n('skip'), old: n('old'), done: !open.length, missed: key === cur ? 0 : open.filter(x => x.slot.old || supMissed(x.slot, now)).length };
  }).filter(g => g.rows.length);
  const top = groups.find(g => g.key === cur && !g.done) || groups.find(g => g.key !== 'any' && !g.done && !g.missed);
  if (top) top.tag = top.key === cur ? 'now' : 'next';
  const rank = g => (g === top ? 0 : g.done ? 4 : g.missed ? 1 : g.key === 'any' ? 3 : 2);
  return groups.map((g, i) => [g, i]).sort((a, b) => rank(a[0]) - rank(b[0]) || a[1] - b[1]).map(([g]) => g);
}
