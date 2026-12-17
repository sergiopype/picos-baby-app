// 🧪 Test baby: nine weeks of made-up records (birth to today) so every screen and report can be tried
// before the real baby arrives. Settings → 🧪 Test baby loads it with one tap and removes it with one tap.
//
// How it stays separate from real records:
// - Every document made here has demo: true and an id that starts with "demo-". Remove deletes only those.
// - The Notion copy skips anything with demo: true, so none of it reaches Notion.
// - Loading saves the baby's name, birth date, feature switches and pump-code counters first
//   (families/<id>/meta/testdata), and Remove puts them back.
//
// The story is the same every time (a fixed random seed): the baby is born 63 days before the day you load it
// (9 weeks old today) and the records run up to the moment you tap Load. STORY below lists the moments to look for.
//
// No Firebase or screen code here (pure), so it also runs in Node for the tests and the checklist numbers.

import * as L from './logic.js';

export const DAYS = 63; // the baby is 9 weeks old on the day the data is loaded
export const BABY_NAME = 'Test Baby';
const AR = 'Ana Rita', SG = 'Sergio';
const MIN = L.MIN, HOUR = L.HOUR;

// What happens on which day (day 0 = birth). Shown on the 🧪 Test baby page with real dates.
export const STORY = [
  [-18, '🍯 Colostrum collecting starts (37 weeks): a syringe a day per side, into the freezer the next morning'],
  [0, '👶 Born 04:12 · 3.35 kg · birth vaccines (BCG, Hep B, RSV)'],
  [1, '🍯 Colostrum from the freezer given by syringe (days 0–2)'],
  [2, '🩺 Discharge check: weight down 6 %, mild jaundice'],
  [4, '🍯 Colostrum is gone · Pump takes its place (a few syringes stay in stock)'],
  [5, '🩺 Jaundice and weight check · weight going up'],
  [10, '🎉 Cord fell off · pumping starts'],
  [11, '🛁 First proper bath'],
  [14, '🩺 2-week check: back above birth weight · Sergio takes the late bottle from here'],
  [17, '📈 Growth spurt (days 17–21): cluster feeding, rough nights 19 and 20'],
  [22, '🍼 Formula top-ups in the evenings (days 22–25)'],
  [24, '🔴 Rash, fussy, green poop with mucus (cow\'s milk reaction)'],
  [27, '🩺 Sick visit: cow\'s milk protein allergy · formula stops'],
  [30, '🧷 Tries Huggies 1 for 4 days (more blowouts), back to Pampers 1'],
  [31, '📉 Pumping dip (days 31–36), then power pumping'],
  [38, '⭐ First smile'],
  [40, '📈 Second growth spurt (days 40–44) · evening crying peaks around 6 weeks'],
  [42, '🩺 6-week check · more leaks in Pampers 1 the week before → Pampers 2 from today'],
  [46, '⭐ Holds head up in tummy time'],
  [52, '⭐ Coos · fewer dirty diapers is normal now'],
  [58, '🧊 A fridge bag gets forgotten (expired by today)'],
  [61, '💉 2-month vaccines, fever that evening, paracetamol'],
  [62, '🤧 Blocked nose starts (still going) · saline drops'],
  [70, '🩺 Next check-up, booked, 3 questions waiting'],
];

// ---------- Random numbers that are the same every time ----------
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

// ---------- The generator ----------
// Returns every document to write, by collection, plus the baby and the pump-code counters.
export function makeTestData(now = Date.now()) {
  const R = seeded(20261211);
  const rnd = (a, b) => a + R() * (b - a);
  const irnd = (a, b) => Math.round(rnd(a, b));
  const pick = arr => arr[Math.floor(R() * arr.length)];
  const chance = p => R() < p;

  const birthDay = L.startOfDay(now) - DAYS * L.DAY + 2 * HOUR; // +2 h, then startOfDay: safe with summer time
  const day0 = L.startOfDay(birthDay);
  const at = (d, h, m = 0) => { const x = new Date(day0); x.setDate(x.getDate() + d); x.setHours(h, m, 0, 0); return x.getTime(); };
  const dayOf = t => Math.round((L.startOfDay(t) - day0) / L.DAY);
  const birth = ymd(day0);
  const ageAt = t => { const d = dayOf(t); return d < 0 ? 'before birth' : d < 14 ? (d === 1 ? '1 day' : `${d} days`) : `${Math.floor(d / 7)} weeks`; };

  const out = { entries: [], milk: [], supplements: [], vaccines: [], medicines: [], allergies: [], illnesses: [], contacts: [], supplies: [], awake: [], diapertypes: [] };
  const n = {};
  const id = p => `demo-${p}${String((n[p] = (n[p] || 0) + 1)).padStart(4, '0')}`;
  const tag = o => ({ ...o, demo: true, deleted: false });
  // An ordinary record in "entries". createdAt = when the phone logged it (Night shifts read it).
  const entry = (type, start, f = {}) => {
    const e = tag({ id: f.id || id('e'), type, kind: null, start, end: start, ml: null, color: null, note: '', by: AR, createdAt: start, ...f });
    if (e.start <= now && (e.end == null || e.end <= now)) out.entries.push(e);
    return e;
  };

  // ----- Diaper used: brand and size by day (own random numbers, so the rest of the story stays the same) -----
  const R2 = seeded(20261213), chance2 = p => R2() < p;
  const DT = { nb: ['Pampers', 'NB', 0], p1: ['Pampers', '1', 14], h1: ['Huggies', '1', 30], p2: ['Pampers', '2', 42] };
  out.diapertypes = Object.entries(DT).map(([k, [brand, size, d]]) => tag({ id: `demo-dt-${k}`, brand, line: '', size, hidden: k === 'nb',
    pickedAt: k === 'p1' ? at(34, 8) : at(d, 8), createdAt: at(d, 8), by: k === 'h1' ? SG : AR }));
  const dtOn = d => (d < 14 ? 'nb' : d >= 30 && d <= 33 ? 'h1' : d < 42 ? 'p1' : 'p2');
  const dtFields = d => { const k = dtOn(d), [brand, size] = DT[k]; return { dtype: `demo-dt-${k}`, dbrand: brand, dline: '', dsize: size }; };

  // ----- Things set up once -----
  const supId = 'demo-sup-vitd';
  out.supplements.push(tag({ id: supId, name: 'Vitamin D', medId: 'demo-med-vitd', dose: '400 IU (1 drop)', perDay: 1, until: '', times: ['09:00'], paused: false, createdAt: at(3, 9), by: AR }));

  const VAC = [
    ['bcg', 'BCG (tuberculosis)', 0, ''], ['hepb1', 'Hepatitis B, dose 1', 0, 'Within 24 hours of birth'], ['rsv', 'RSV antibody', 0, 'For babies born September to March'],
    ['hexa1', 'Hexavalent, dose 1', 2, 'DTaP, Hib, polio (IPV), Hepatitis B'], ['pcv1', 'Pneumococcal (PCV), dose 1', 2, ''], ['rota1', 'Rotavirus, dose 1', 2, 'Drops by mouth'],
    ['hexa2', 'Hexavalent, dose 2', 4, 'DTaP, Hib, polio (IPV), Hepatitis B'], ['pcv2', 'Pneumococcal (PCV), dose 2', 4, ''], ['rota2', 'Rotavirus, dose 2', 4, 'Drops by mouth'],
  ];
  const vacId = k => `demo-vac-${k}`;
  VAC.forEach(([k, name, ageM, note], i) => out.vaccines.push(tag({ id: vacId(k), key: k, name, ageM, date: '', note, createdAt: at(0, 12) + i, by: SG })));

  // [key, name, strength, form, expiry, note, usedFor, contains]
  const MED = [
    ['para', 'Paracetamol infant syrup', '120 mg/5 ml', 'syrup', '2027-08', 'Only as the pediatrician says. Under 3 months: call first.', 'fever', 'Paracetamol'],
    ['saline', 'Saline nose drops', '0.9 %', 'drops', '2027-03', '', 'cold', 'Sodium chloride'],
    ['sime', 'Simethicone gas drops', '40 mg/ml', 'drops', '2027-01', 'For wind, before feeds', 'tummy', 'Simethicone'],
    ['zinc', 'Zinc diaper cream', '', 'cream', '2027-06', '', 'skin', 'Zinc oxide'],
    ['vitd', 'Vitamin D', '400 IU per drop', 'drops', '2027-09', '', 'vitamins', 'Cholecalciferol'],
    ['oldpara', 'Paracetamol syrup (old bottle)', '120 mg/5 ml', 'syrup', ymd(at(-40, 12)).slice(0, 7), 'From the hospital bag. Expired: take it to a pharmacy', 'fever', 'Paracetamol'],
  ];
  MED.forEach(([k, name, strength, form, expiry, note, usedFor, contains]) => out.medicines.push(tag({ id: `demo-med-${k}`, name, strength, form, expiry, note, usedFor, contains, createdAt: at(-20, 12), by: SG })));

  out.contacts.push(
    tag({ id: 'demo-con-ped', name: 'Dr. Test Pediatrician', role: 'Pediatrician', phone: '+971 50 000 0001', email: '', location: 'Test Clinic, Building 1', note: 'Test contact (made-up)', when: '' }),
    tag({ id: 'demo-con-hosp', name: 'Test Hospital', role: 'Hospital', phone: '+971 4 000 0002', email: '', location: 'Test Hospital, main entrance', note: 'Test contact (made-up)', when: '' }),
    tag({ id: 'demo-con-pharm', name: 'Test Pharmacy', role: 'Pharmacy', phone: '+971 4 000 0003', email: '', location: '', note: 'Test contact (made-up). Open 24 h', when: '' }),
  );
  [['Diapers size 2', false], ['Wipes', true], ['Nipple cream', false], ['Milk storage bags', true]].forEach(([name, bought], i) =>
    out.supplies.push(tag({ id: `demo-sp-${i}`, name, bought, boughtAt: bought ? at(60, 18) : null, addedAt: at(55 + i, 10) })));

  // ----- Doctor visits (vacIds: vaccines given there) -----
  const DOC = 'Dr. Test Pediatrician';
  const visit = (k, d, h, m, kind, title, note, more = {}) => entry('visit', at(d, h, m), { id: `demo-visit-${k}`, kind, note, title, doctor: DOC,
    location: d <= 2 ? 'Test Hospital' : 'Test Clinic', time: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
    confirmed: true, vacIds: [], by: pick([AR, SG]), createdAt: at(d, h + 1, 5), ...more });
  visit('d2', 2, 10, 0, 'checkup', 'Hospital discharge check', 'Weight 3.15 kg (down 6 %, normal). Mild jaundice: feed often and watch the colour. Vitamin D from day 3.');
  visit('d5', 5, 11, 0, 'checkup', 'Jaundice and weight check', 'Jaundice settling. Weight going up. Orange spots in the diaper were urate crystals: normal while milk comes in.');
  visit('d14', 14, 10, 30, 'checkup', '2-week check', 'Back above birth weight. Spots on the cheeks are baby acne: leave them, plain water only.');
  visit('d27', 27, 16, 0, 'sick', 'Rash and mucus in the poop', 'Likely cow\'s milk protein allergy from the formula. Stop formula, keep breastfeeding, Ana Rita can keep eating dairy for now. Check again at 6 weeks.');
  visit('d42', 42, 10, 0, 'checkup', '6-week check', 'Growing well. Rash and poop settled. Evening crying peaks around 6 weeks. Pumping: add one power-pump session a day if supply dips again.');
  visit('d61', 61, 9, 30, 'vaccines', '2-month vaccines', 'Paracetamol 2.5 ml if fever after the vaccines, every 6 h, at most 4 doses in 24 h. Call if 38 °C or more for over 48 h.',
    { vacIds: ['hexa1', 'pcv1', 'rota1'].map(vacId) });
  const next = entry('visit', at(70, 10, 0), { id: 'demo-visit-d70', kind: 'checkup', title: 'Weight check and allergy follow-up', doctor: DOC, location: 'Test Clinic',
    time: '10:00', confirmed: true, vacIds: [], note: '', by: AR, createdAt: at(61, 11) });
  out.entries.push(next); // booked in the future, so entry() leaves it out: add it anyway
  // To book: planned with no date yet (start = null), aimed at 4 months
  entry('visit', null, { id: 'demo-visit-tb4', kind: 'checkup', title: '4-month check-up and vaccines', doctor: DOC, location: 'Test Clinic', time: '',
    confirmed: false, done: false, aim: 'm4', vacIds: [], end: null, by: SG, createdAt: at(62, 20) });

  // Vaccines given (birth ones in hospital, the 2-month ones at the visit)
  for (const [k, d, h] of [['bcg', 0, 15], ['hepb1', 0, 16], ['rsv', 1, 11]]) entry('vaccine', at(d, h), { vacId: vacId(k), name: VAC.find(v => v[0] === k)[1], place: 'clinic', note: 'Test Hospital', by: SG, createdAt: at(d, h, 20) });
  for (const k of ['hexa1', 'pcv1', 'rota1']) entry('vaccine', at(61, 9, 30), { vacId: vacId(k), name: VAC.find(v => v[0] === k)[1], place: 'clinic', visitId: 'demo-visit-d61', note: 'Test Clinic', by: SG, createdAt: at(61, 10, 40) });

  // Growth: the normal birth weight dip (lowest about day 3), back above birth weight by 2 weeks, then about 30 g a day.
  for (const [d, g, len, head, place] of [[0, 3350, 50.0, 34.5, 'clinic'], [2, 3150, null, null, 'clinic'], [5, 3190, null, null, 'clinic'], [14, 3420, 51.5, 35.4, 'clinic'],
    [20, 3640, null, null, 'home'], [27, 3820, 53.0, 36.5, 'clinic'], [35, 4130, null, null, 'home'], [42, 4480, 55.0, 37.7, 'clinic'], [52, 4850, null, null, 'home'], [61, 5210, 57.5, 38.9, 'clinic']])
    entry('growth', at(d, place === 'home' ? 8 : d === 0 ? 6 : 11), { weightG: g, lengthCm: len, headCm: head, place, by: place === 'home' ? SG : AR });

  // 🩺 Questions for the doctor: ticked "Ask the doctor" on a note. askVisit + askDone = asked at that visit.
  // Still to ask: picked for the next visit (demo-visit-d70), so the Doctor visits page shows them on it.
  const asked = (k, done) => (done ? { askDoc: true, askVisit: `demo-visit-${k}`, askDone: true } : { askDoc: true, askVisit: 'demo-visit-d70' });

  // ----- The day-by-day simulation: feeds, sleep, diapers, bottles from the milk stock -----
  const spurt = d => (d >= 17 && d <= 21) || (d >= 40 && d <= 44);
  const badNight = d => [19, 20, 33, 41, 43, 61].includes(d); // the night that starts on this evening
  const formulaDay = d => d >= 22 && d <= 25;
  const cmpa = d => d >= 24 && d <= 28; // reaction to the formula
  const isNight = t => { const h = new Date(t).getHours(); return h >= 22 || h < 6; };
  const nightOf = t => { const h = new Date(t).getHours(); return h < 12 ? dayOf(t) - 1 : dayOf(t); };

  // Milk stock: bags pumped go to the fridge, or the freezer once the fridge holds 250 ml or more.
  const bags = [];
  const seq = { L: 0, R: 0, LR: 0 };
  const fridgeMl = t => bags.filter(b => b.left > 0 && !b.discarded && (b.place === 'fridge' || b.place === 'thawed') && L.milkExpiry(b) > t).reduce((a, b) => a + b.left, 0);
  const tidyFridge = t => { // expired bags are thrown away by whoever finds them (except the forgotten one)
    for (const b of bags) if (b.left > 0 && !b.discarded && !b.forgotten && b.place !== 'freezer' && L.milkExpiry(b) < t) {
      b.discarded = true; b.discardedAt = L.milkExpiry(b) + irnd(2, 10) * HOUR;
    }
  };
  // One pump session: each side in its own fridge bag, or both sides combined into one freezer bag (LR-…).
  function pump(t, total, note = '') {
    const mins = irnd(15, 20), end = t + mins * MIN;
    const left = Math.round(total * rnd(0.42, 0.5) / 5) * 5, right = Math.round(total / 5) * 5 - left;
    const forgotten = dayOf(t) === 58; // the morning bag at the back of the fridge
    const base = { sessionId: null, by: AR, createdAt: end + MIN };
    const bag = (code, side, place, ml, extra = {}) => {
      const mid = id('m'), [bagCode] = L.bagCodes(code, [{ place }]);
      bags.push({ id: mid, code: bagCode, pumpCode: code, side, place, container: 'bag', ml, left: ml, pumpedAt: end, thawedAt: null, by: AR, note: '',
        discarded: false, createdAt: end + MIN, ...extra });
      return { mid, bag: { code: bagCode, place, container: 'bag', ml } };
    };
    if (!forgotten && fridgeMl(t) >= 250) {
      const code = L.pumpCode('both', ++seq.LR), { mid, bag: b } = bag(code, 'both', 'freezer', left + right);
      for (const [k, ml] of [['left', left], ['right', right]]) entry('pump', t, { ...base, kind: k, end, ml, code, seq: null, lrSeq: seq.LR, combined: true,
        combinedMl: left + right, bags: [b], portions: [mid], note: k === 'left' ? note : '' });
      return;
    }
    for (const [k, ml] of [['left', left], ['right', right]]) {
      const s = k === 'left' ? 'L' : 'R', code = L.pumpCode(k, ++seq[s]);
      const { mid, bag: b } = bag(code, k, 'fridge', ml, { forgotten: forgotten && k === 'left' });
      entry('pump', t, { ...base, kind: k, end, ml, code, seq: seq[s], lrSeq: null, combined: false, combinedMl: null, bags: [b], portions: [mid], note: k === 'left' ? note : '' });
    }
  }
  // Pump times, made up front: morning from day 10; late evening on days 14–44 (while Sergio gives the bottle; after that the morning pump covers his bottle);
  // midday on days 14–30 and 37–41 (power pumping to get the supply back).
  const pumps = [];
  for (let d = 10; d <= DAYS; d++) for (const [ph, ok, base] of [[7, true, 1], [13, (d >= 14 && d <= 30) || (d >= 37 && d <= 41), 0.7], [23, d >= 14 && d <= 44, 0.6]]) {
    if (!ok) continue;
    const pt = at(d, ph, irnd(10, 40));
    let total = (d < 14 ? rnd(40, 60) : d < 21 ? rnd(70, 100) : d < 31 ? rnd(95, 130) : d <= 36 ? rnd(40, 65) : rnd(110, 140)) * base, note = '', ask = false;
    if (d === 31 && ph === 7) note = 'Much less than usual. Tired, bad night';
    if (d === 33 && ph === 7) { note = 'Pumping only 40 ml, much less than last week'; ask = true; }
    if (d === 37 && ph === 13) { note = 'Power pumping (20-10-10-10-10). It\'s coming back'; total *= 1.1; }
    pumps.push({ pt, total, note, ask });
  }

  // Takes ml for a bottle: fridge first (soonest expiry), then defrosts the oldest frozen bag (done the evening before).
  function takeMilk(t, want) {
    tidyFridge(t);
    const uses = [];
    const usable = () => bags.filter(b => b.left > 0 && !b.discarded && !b.forgotten && (b.place === 'fridge' || (b.place === 'thawed' && L.readyAt(b) <= t)) && L.milkExpiry(b) > t)
      .sort((a, b) => L.milkExpiry(a) - L.milkExpiry(b));
    let need = want;
    for (let guard = 0; need > 0 && guard < 6; guard++) {
      let list = usable();
      if (!list.length) {
        const frozen = bags.filter(b => b.left > 0 && b.place === 'freezer' && !b.discarded).sort((a, b) => a.pumpedAt - b.pumpedAt)[0];
        if (!frozen) break;
        Object.assign(frozen, { place: 'thawed', thawedAt: t - 13 * HOUR, readyAt: null, usedEarly: false });
        list = usable();
      }
      const b = list[0];
      if (!b) break;
      const ml = Math.min(b.left, need);
      b.left -= ml; need -= ml;
      uses.push({ id: b.id, code: b.code, ml, place: b.place, pumpedAt: b.pumpedAt, window: L.timeWindow(b.pumpedAt) });
    }
    return uses;
  }

  let t = at(0, 4, 12) + 40 * MIN; // first feed 40 minutes after birth
  let startLeft = true, lateBottleNight = -1, lastFeedNote = -1;
  const agenda = {}; // day → small jobs done in the next awake window after their hour
  const job = (d, h, fn) => (agenda[d] ||= []).push({ h, fn });
  const sleepFields = (s, d) => ({ cover: d < 42 ? 'swaddle' : 'sleeping_bag', location: isNight(s) || new Date(s).getHours() < 7 ? 'bassinet' : chance(0.25) ? 'other' : 'bassinet',
    sound: d < 7 ? 'silence' : 'white_noise', nightLight: L.dayOrNight(s) === 'night', period: L.dayOrNight(s), tempC: pick([22, 23, 23, 23, 24]) });

  // Daily jobs: vitamin D, face, cord, baths, nails, massage, ear and nose, play.
  for (let d = 0; d <= DAYS; d++) {
    if (d >= 3 && ![15, 33, 47].includes(d)) job(d, 9, w => entry('supplement', w, { supId, name: 'Vitamin D', dose: '400 IU (1 drop)', by: pick([AR, SG]),
      ...(d === 60 ? { note: 'Still the same dose after 2 months?', askDoc: true, askVisit: 'demo-visit-d70' } : {}) }));
    if (chance(0.85)) job(d, 8, w => entry('care', w, { kind: 'face', by: pick([AR, SG]) }));
    if (d <= 9) job(d, 10, w => entry('care', w, { kind: 'cord', by: pick([AR, SG]) }));
    if (d === 10) job(d, 10, w => entry('care', w, { kind: 'cordoff', by: SG, note: 'Came off during the diaper change' }));
    if (d >= 11 && (d === 11 || (d - 11) % pick([2, 2, 3]) === 0)) job(d, 18, w => {
      const e = entry('care', w, { kind: 'bath', by: d === 11 || chance(0.7) ? SG : AR, note: d === 11 ? 'First proper bath. Loved the warm water' : '' });
      if (d === 11) entry('milestone', w, { key: '', title: 'First bath', age: ageAt(w), note: e.note, fromId: e.id, fromType: 'care', by: SG, createdAt: w + 20 * MIN });
    });
    if (d >= 14 && chance(0.7)) job(d, 19, w => entry('care', w, { kind: 'massage', by: pick([AR, SG]) }));
    if (d >= 5 && d % 4 === 1) job(d, 11, w => entry('care', w, { kind: 'nails', by: pick([AR, SG]) }));
    if (d >= 7 && d % 3 === 0) job(d, 8, w => entry('care', w, { kind: 'earnose', by: pick([AR, SG]) }));
    if (d >= 21) for (let i = 0; i < (chance(0.5) ? 2 : 1); i++) job(d, pick([10, 13, 16]), w => entry('play', w, {
      kind: d >= 35 && d <= 50 && chance(0.4) ? 'gas' : pick(d >= 35 ? ['contrast', 'rattle', 'mirror', 'mobile', 'ribbons'] : ['contrast', 'rattle', 'mobile']), by: pick([AR, SG]) }));
  }
  const tummyPerDay = d => (d < 7 ? 0 : d < 21 ? 2 : 3);
  const tummyMin = d => (d < 21 ? rnd(1, 3) : d < 42 ? rnd(3, 6) : rnd(5, 10));
  const tummyCount = {};

  while (t < now) {
    const d = dayOf(t), h = new Date(t).getHours(), night = isNight(t);
    tidyFridge(t);
    // Pumping (Ana Rita), in time order with the feeds
    while (pumps.length && pumps[0].pt <= t && pumps[0].pt <= now) {
      const p = pumps.shift();
      pump(p.pt, p.total, p.note);
      if (p.ask) Object.assign(out.entries.at(-2), asked('d42', true)); // the left record carries the note
    }
    // ---- The feed ----
    const late = h >= 22 || h < 1;
    let feedEnd;
    const sergioBottle = d >= 14 && late && lateBottleNight !== nightOf(t);
    const notes = [];
    if (spurt(d) && h >= 17 && h < 23 && lastFeedNote !== d && chance(0.5)) { notes.push('Cluster feeding all evening'); lastFeedNote = d; }
    if (sergioBottle) {
      lateBottleNight = nightOf(t);
      const target = d < 21 ? 60 : d < 42 ? 90 : 120;
      let uses = takeMilk(t, target), source = 'breast', prepared = uses.reduce((a, u) => a + u.ml, 0);
      if (prepared < target / 2) { uses.forEach(u => { const b = bags.find(x => x.id === u.id); b.left += u.ml; }); uses = []; source = 'other'; prepared = target; }
      if (source === 'other' && (d > 25 || d < 22)) source = null; // no formula outside the top-up days: breastfeed instead
      if (source) {
        const dur = irnd(15, 25) * MIN, left = Math.min(prepared - 10, pick([0, 0, 5, 10, 15, 20]));
        entry('feed', t, { kind: 'bottle', end: t + dur, ml: prepared - left, source, uses, targetMl: target, preparedMl: prepared, leftoverMl: left,
          window: L.timeWindow(t), by: SG, note: source === 'other' ? 'Formula, not enough pumped milk' : '' });
        feedEnd = t + dur;
      }
    }
    if (!feedEnd) {
      const per = d < 3 ? [10, 20] : d < 14 ? [10, 18] : d < 42 ? [8, 15] : [6, 12];
      const one = d >= 14 && chance(0.3);
      let s = t;
      const sides = startLeft ? ['left', 'right'] : ['right', 'left'];
      startLeft = !startLeft;
      for (const [i, k] of (one ? sides.slice(0, 1) : sides).entries()) {
        const dur = irnd(...per) * MIN;
        let note = i === 0 ? notes.join('. ') : '';
        let extra = {};
        if (d === 38 && h >= 7 && h < 11 && !out.entries.some(e => e.mileId === 'demo-mile-smile')) { note = 'First real smile, looking right at me 😊'; extra = { mileId: 'demo-mile-smile' }; }
        if (d === 50 && h >= 12 && h < 16 && !out.entries.some(e => e.note?.startsWith('Spits up'))) { note = 'Spits up after most feeds. Reflux?'; extra = { askDoc: true, askVisit: 'demo-visit-d70' }; }
        const e = entry('feed', s, { kind: k, end: s + dur, by: AR, note, ...extra });
        if (extra.mileId) entry('milestone', s, { id: 'demo-mile-smile', key: 'smile', title: 'First smile', age: ageAt(s), note, fromId: e.id, fromType: 'feed', by: AR, createdAt: s + dur });
        s += dur + irnd(1, 3) * MIN;
      }
      feedEnd = s;
      // Formula top-up after evening breastfeeds on the top-up days (Sergio)
      if (formulaDay(d) && h >= 18 && h < 22 && chance(0.6)) {
        const dur = irnd(10, 15) * MIN;
        entry('feed', feedEnd, { kind: 'bottle', end: feedEnd + dur, ml: 60 - 10, source: 'other', uses: [], targetMl: 60, preparedMl: 60, leftoverMl: 10, window: L.timeWindow(feedEnd), by: SG,
          ...(d === 22 && !out.entries.some(e => e.note?.startsWith('Top-up')) ? { note: 'Top-up with formula, still hungry after both sides' } : {}),
          ...(d === 24 && !out.entries.some(e => e.note?.startsWith('Very fussy')) ? { note: 'Very fussy and red rash on the face after the formula', ...asked('d27', true) } : {}) });
        feedEnd += dur;
      }
    }

    // ---- Diaper after the feed ----
    const pW = ([0.12, 0.2, 0.3, 0.4, 0.55][d] ?? 0.75) * (spurt(d) ? 0.75 : 1); // more feeds in a spurt, not more wees
    const pD = d < 2 ? 0.15 : d < 4 ? 0.3 : d < 42 ? 0.38 : d === 52 ? 0 : 0.15;
    const wet = chance(pW), dirty = chance(cmpa(d) ? 0.5 : pD);
    if (wet || dirty) {
      const ds = feedEnd + irnd(1, 4) * MIN, kind = wet && dirty ? 'both' : wet ? 'wet' : 'dirty';
      const color = kind === 'wet' ? null : d < 2 ? 'Black' : d < 4 ? 'Green' : cmpa(d) ? (chance(0.7) ? 'Green' : 'Yellow') : chance(0.08) ? 'Green' : 'Yellow';
      const flags = [];
      if (cmpa(d) && chance(0.6)) flags.push('rash');
      if (dirty && chance(0.04)) flags.push('leak');
      if (chance(0.015)) flags.push('accident');
      if (!flags.includes('leak') && chance2(d >= 35 && d < 42 ? 0.16 : 0.02)) flags.push('leak'); // Pampers 1 getting small
      if (dirty && chance2(dtOn(d) === 'h1' ? 0.3 : 0.03)) flags.push('blowout');
      if (chance2(d >= 38 && d < 42 ? 0.06 : 0.005)) flags.push('marks');
      let note = '', ask = {};
      if (d === 3 && wet && !out.entries.some(e => e.note?.startsWith('Orange'))) { note = 'Orange spots in the wet diaper'; ask = asked('d5', true); }
      if (d === 25 && dirty && !out.entries.some(e => e.note?.startsWith('Green poop'))) { note = 'Green poop with mucus and a small streak of blood'; ask = asked('d27', true); }
      if (d === 57 && dirty && !out.entries.some(e => e.note?.startsWith('Grunts'))) { note = 'Grunts and strains a lot before pooping'; ask = { askDoc: true, askVisit: 'demo-visit-d70' }; }
      entry('diaper', ds, { kind, color, by: night ? (chance(0.7) ? SG : AR) : pick([AR, SG]), note, ...ask, ...(flags.length ? { flags } : {}), ...dtFields(d) });
      feedEnd = ds;
    }

    // ---- When the next feed starts (start to start) ----
    let gap;
    const firstOfNight = h >= 21 || h < 1;
    if (night || h < 6) {
      gap = firstOfNight ? (d < 7 ? rnd(2.5, 3) : d < 14 ? rnd(2.8, 3.3) : d < 28 ? rnd(3.3, 3.8) : d < 42 ? rnd(4, 4.7) : rnd(5, 6)) : rnd(2.4, 3.1);
      if (spurt(d)) gap = Math.min(gap, rnd(1.8, 2.3));
      if (badNight(nightOf(t))) gap = rnd(1.2, 1.8);
    } else {
      gap = d < 14 ? rnd(2.2, 3) : d < 42 ? rnd(2.5, 3.2) : rnd(2.8, 3.5);
      if (spurt(d)) gap = h >= 17 ? rnd(0.9, 1.3) : rnd(1.6, 2.1);
    }
    const nextFeed = Math.max(t + gap * HOUR, feedEnd + 20 * MIN);

    // ---- Awake window: small jobs, tummy time, then sleep until the next feed ----
    const awake = night ? irnd(5, 15) : d < 14 ? irnd(15, 30) : d < 35 ? irnd(30, 55) : irnd(50, 80);
    let w = feedEnd + 3 * MIN;
    const windowEnd = Math.min(feedEnd + awake * MIN, nextFeed - 15 * MIN);
    if (!night) {
      for (const j of (agenda[d] || []).filter(j => !j.done && h >= j.h)) { if (w > windowEnd) break; j.done = true; j.fn(w); w += 3 * MIN; }
      tummyCount[d] ||= 0;
      if (tummyCount[d] < tummyPerDay(d) && h >= 9 && h < 19 && chance(0.6)) {
        const len = tummyMin(d) * MIN;
        if (w + len <= windowEnd + 10 * MIN) {
          tummyCount[d]++;
          const head = d >= 46 && !out.entries.some(e => e.mileId === 'demo-mile-head');
          const e = entry('tummy', w, { end: w + len, by: pick([AR, SG]), ...(head ? { note: 'Lifted the head for a few seconds', mileId: 'demo-mile-head' } : {}) });
          if (head) entry('milestone', w, { id: 'demo-mile-head', key: 'head', title: 'Holds head up', age: ageAt(w), note: e.note, fromId: e.id, fromType: 'tummy', by: e.by, createdAt: w + len });
          w += len + 2 * MIN;
        }
      }
    }
    const sStart = Math.max(windowEnd, w);
    const sEnd = nextFeed - irnd(0, 6) * MIN;
    if (sEnd - sStart >= 10 * MIN) {
      let note = '', ask = {};
      if (badNight(nightOf(sStart)) && night && chance(0.5)) note = pick(['Very unsettled, only short stretches', 'Woke up crying every hour', 'Walked around the flat for an hour']);
      if (d === 9 && !night && !out.entries.some(e => e.note?.startsWith('Little red spots'))) { note = 'Little red spots on the cheeks'; ask = asked('d14', true); }
      if (d === 36 && h >= 17 && !out.entries.some(e => e.note?.startsWith('Evening crying'))) { note = 'Evening crying for 2 to 3 hours before this sleep. Colic?'; ask = asked('d42', true); }
      entry('sleep', sStart, { end: sEnd, ...sleepFields(sStart, d), by: night ? (chance(0.6) ? AR : SG) : pick([AR, SG]), note, ...ask });
    }
    t = nextFeed;
  }

  // ----- Allergy found at the sick visit -----
  out.allergies.push(tag({ id: 'demo-al-cmp', name: 'Cow\'s milk protein (formula)', kind: 'food', reaction: 'Rash on the face, fussy, green poop with mucus', serious: false,
    since: ymd(at(24, 12)), note: 'Seen at the sick visit on day 27. No formula with cow\'s milk.', askDoc: false, createdAt: at(27, 17), by: AR }));

  // ----- Milestones logged on their own -----
  for (const [d, h, key, title, note, by] of [[30, 11, 'calms', 'Calms when picked up', 'Settles straight away on Sergio\'s chest', SG],
    [44, 16, 'looks', 'Watches you move', 'Follows us around the room', AR], [52, 10, 'coos', 'Coos and makes sounds', 'Little "ooh" and "aah" sounds after the morning feed', AR]])
    entry('milestone', at(d, h), { key, title, age: ageAt(at(d, h)), note, by });

  // ----- Illness: fever after the 2-month vaccines, then a blocked nose that's still going -----
  out.illnesses.push(tag({ id: 'demo-ill-fever', name: 'Fever after the 2-month vaccines', symptoms: ['fever', 'fussy', 'sleepy'], tempEveryH: 4, startDay: ymd(at(61, 12)), endDay: ymd(at(62, 12)),
    note: 'Fever after the 2-month vaccines', askDoc: false, createdAt: at(61, 15, 5), by: AR }));
  const rec = (d, h, m, more, f = {}) => entry('illness', at(d, h, m), { kind: more.kind, ...more, by: f.by || pick([AR, SG]), note: f.note || '' });
  const fever = { illnessId: 'demo-ill-fever', illnessName: 'Fever after the 2-month vaccines' };
  rec(61, 15, 0, { kind: 'temp', tempC: 37.6, site: 'armpit', ...fever });
  rec(61, 19, 0, { kind: 'temp', tempC: 38.2, site: 'armpit', ...fever }, { note: 'Called the clinic: give paracetamol as the doctor said', by: SG });
  rec(61, 19, 10, { kind: 'med', medName: 'Paracetamol infant syrup', dose: '2.5 ml', medId: 'demo-med-para', everyH: 6, ...fever }, { by: SG });
  rec(61, 23, 0, { kind: 'temp', tempC: 37.9, site: 'armpit', ...fever });
  rec(62, 1, 30, { kind: 'med', medName: 'Paracetamol infant syrup', dose: '2.5 ml', medId: 'demo-med-para', everyH: 6, ...fever }, { by: AR });
  rec(62, 3, 0, { kind: 'temp', tempC: 37.6, site: 'armpit', ...fever });
  rec(62, 8, 0, { kind: 'temp', tempC: 37.2, site: 'armpit', ...fever });
  rec(62, 13, 0, { kind: 'temp', tempC: 36.9, site: 'armpit', ...fever }, { note: 'Back to normal, feeding well' });
  rec(16, 20, 0, { kind: 'temp', tempC: 37.1, site: 'forehead', illnessId: '', illnessName: '' }, { note: 'Felt warm after the bath. Fine', by: SG }); // a quick check, no illness

  out.illnesses.push(tag({ id: 'demo-ill-nose', name: 'Blocked nose', symptoms: ['nose'], plan: [{ medId: 'demo-med-saline', name: 'Saline nose drops', dose: '2 drops each side', everyH: 4 }], tempEveryH: 0, startDay: ymd(at(62, 18)), endDay: '',
    note: 'Blocked nose, noisy breathing at night', askDoc: false, createdAt: at(62, 18, 30), by: AR }));
  const nose = { illnessId: 'demo-ill-nose', illnessName: 'Blocked nose' };
  for (const [d, h, m] of [[62, 18, 40], [62, 23, 10], [63, 4, 0], [63, 9, 0], [63, 14, 0], [63, 19, 0]])
    rec(d, h, m, { kind: 'med', medName: 'Saline nose drops', dose: '2 drops each side', medId: 'demo-med-saline', everyH: 4, ...nose });

  // ----- 🍯 Colostrum (own random numbers, so the rest of the story stays the same) -----
  // Days -18 to -1: morning = a new syringe per side in the fridge, evening = added to it; the next morning it goes
  // to the freezer. Every 4th day both sides go into one collector instead. Days 0–2: given by syringe, oldest
  // first. Day 4: "Colostrum is gone".
  {
    const R3 = seeded(20261214), cr = (a, b) => Math.round((a + R3() * (b - a)) * 10) / 10, cseq = { left: 0, right: 0, both: 0 }, cont = [];
    const add = (k, t, ml, open, f = {}) => {
      const e = entry('colostrum', t, { kind: k, end: t, ml, by: AR, portions: [], topUps: [], seq: null, lrSeq: null, combined: false, combinedMl: null, ...f });
      if (open) { open.ml = L.r1(open.ml + ml); open.left = open.ml; e.code = open.code; e.topUps = [{ id: open.id, code: open.code, ml }]; return; }
      const key = f.combined ? 'both' : k, n = ++cseq[key], code = L.coloCode(key, n), c = { id: `demo-col${String(n).padStart(3, '0')}${key[0]}`, colostrum: true,
        code: `${code}-B`, pumpCode: code, side: key, place: 'fridge', container: f.combined ? 'collector' : 'syringe', otherName: '', ml, left: ml, pumpedAt: t,
        fridgeHours: L.COLO_RULES.fridgeHours, thawedAt: null, by: AR, note: '', discarded: false, createdAt: t };
      cont.push(c); Object.assign(e, { code: c.code, portions: [c.id], ...(f.combined ? { lrSeq: n } : { seq: n }) });
      return c;
    };
    for (let d = -18; d <= -1; d++) {
      for (const c of cont) if (c.place === 'fridge') c.place = 'freezer'; // yesterday's go in the freezer
      if (d % 4 === 0) { const l = cr(0.2, 0.5), r = cr(0.1, 0.4); add('left', at(d, 8, 10), l, null, { combined: true, combinedMl: L.r1(l + r) }); entry('colostrum', at(d, 8, 10), { kind: 'right', end: at(d, 8, 10), ml: r, by: AR, code: cont.at(-1).code, lrSeq: cseq.both, combined: true, combinedMl: L.r1(l + r), portions: [cont.at(-1).id], topUps: [] }); cont.at(-1).ml = cont.at(-1).left = L.r1(l + r); continue; }
        const l = add('left', at(d, 8, 10), cr(0.1, 0.4)), r = add('right', at(d, 8, 20), cr(0.1, 0.3));
        if (d % 3 !== 0) { add('left', at(d, 19, 30), cr(0.1, 0.3), l, { note: d === -10 ? 'Left side easier today' : '' }); add('right', at(d, 19, 40), cr(0.1, 0.2), r); }
    }
    for (const c of cont) if (c.place === 'fridge') c.place = 'freezer';
    const give = (d, h, n) => {
      const pickC = cont.filter(c => c.left > 0).sort((a, b) => a.pumpedAt - b.pumpedAt).slice(0, n);
      for (const c of pickC) Object.assign(c, { place: 'thawed', thawedAt: at(d, h) - 20 * MIN });
      const uses = pickC.map(c => ({ id: c.id, code: c.code, ml: c.left }));
      entry('feed', at(d, h), { kind: 'colostrum', ml: L.r1(uses.reduce((a, u) => a + u.ml, 0)), uses, givenWith: 'syringe', offeredMl: L.r1(uses.reduce((a, u) => a + u.ml, 0)), by: pick([AR, SG]) });
      for (const c of pickC) c.left = 0;
    };
    give(0, 9, 3); give(0, 15, 2); give(1, 10, 3); give(1, 21, 2); give(2, 13, 3);
    entry('colostrum', at(4, 11), { kind: 'done', by: AR });
    for (const c of cont) out.milk.push(tag(c));
  }

  // ----- Milk stock at the end: one frozen bag defrosting since 3 hours ago -----
  tidyFridge(now);
  const thaw = bags.filter(b => b.left > 0 && b.place === 'freezer').sort((a, b) => a.pumpedAt - b.pumpedAt)[0];
  if (thaw) Object.assign(thaw, { place: 'thawed', thawedAt: now - 3 * HOUR, readyAt: null, usedEarly: false });
  for (const b of bags) {
    const { forgotten, ...doc } = b;
    out.milk.push(tag({ ...doc, ...(b.discarded ? { discardedAt: b.discardedAt } : {}) }));
  }

  // ----- Night shifts: when each phone was in use at night (10 PM to 6 AM, minute of the night) -----
  const marks = {};
  const mark = (who, from, to) => {
    for (let x = from; x <= to; x += 2 * MIN) {
      if (!isNight(x)) continue;
      const ns = new Date(x); if (ns.getHours() < 12) ns.setDate(ns.getDate() - 1); ns.setHours(22, 0, 0, 0);
      const key = ymd(ns.getTime()), k = `${key}_${who.replace(/\W+/g, '')}`;
      (marks[k] ||= { id: `demo-awake-${k}`, night: key, by: who, t: {} }).t[Math.floor((x - ns.getTime()) / MIN)] = true;
    }
  };
  for (const e of out.entries) {
    if (!['feed', 'diaper', 'sleep', 'pump', 'illness'].includes(e.type)) continue;
    if (e.end && e.end > now) continue;
    if (e.type === 'feed' || e.type === 'pump') mark(e.by, e.start, Math.min(e.end ?? e.start, e.start + 15 * MIN));
    else mark(e.by, e.start - 4 * MIN, e.start + 2 * MIN);
    if (e.type === 'sleep' && e.note && isNight(e.start)) mark(e.by === AR ? SG : AR, e.start - 40 * MIN, e.start); // bad nights: both up
  }
  out.awake = Object.values(marks).map(tag);

  // Pump-code counters, so the next real pump continues after the test codes.
  return { birth, babyName: BABY_NAME, out, counter: { L: seq.L, R: seq.R, LR: seq.LR }, day0 };
}

// Collections that hold test records (Remove looks in each for demo: true).
export const COLLECTIONS = ['entries', 'milk', 'supplements', 'vaccines', 'medicines', 'allergies', 'illnesses', 'contacts', 'supplies', 'awake', 'diapertypes'];
// Feature switches turned on while the test baby is loaded (everything except Solid food: a 9-week-old has none).
export const TEST_ON = ['breast', 'bottle', 'pumping', 'colostrum', 'milkstock', 'sleep', 'diaper', 'tummy', 'play', 'contacts', 'supplies', 'supplement', 'growth', 'visits',
  'vaccines', 'illness', 'cabinet', 'milestones', 'allergies', 'bath', 'massage', 'nails', 'face', 'earnose', 'cord', 'stats', 'rhythm', 'nights', 'pedreport'];
