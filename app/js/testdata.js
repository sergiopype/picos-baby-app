// 🧪 Test baby: made-up records (birth to today) so every screen, report and on-screen alert can be tried before the
// real baby arrives. Settings → 🧪 Test baby loads it with one tap and removes it with one tap.
//
// How it stays separate from real records:
// - Every document made here has demo: true and an id that starts with "demo-". Remove deletes only those.
// - The Notion copy skips anything with demo: true, so none of it reaches Notion.
// - Loading saves the baby's name, birth date, feature switches, the settings it turns on and the pump-code
//   counters first (families/<id>/meta/testdata), and Remove puts them back.
//
// Four ages to pick from (AGES), because some things only happen at some ages: wet diaper checks stop at 8 weeks,
// the 39° fever rule starts at 3 months, solids and teeth come at 6 months. Each age is the same story up to that
// day, plus its own "right now" moments (NOW_LINES), timed from the minute you tap Load: a timer still running,
// a dose due, a bag about to expire, a visit today or tomorrow… So whatever the hour, the alerts are there to see.
//
// The story is the same every time (fixed random seeds). STORY lists the moments to look for; storyFor(age) adds
// the "right now" ones. No Firebase or screen code here (pure), so it also runs in Node for the tests.

import * as L from './logic.js';

export const AGES = [
  { age: 14, label: '2 weeks', about: 'Newborn days: jaundice checks, back to birth weight, wet diaper check, a feed running now, a pale poo, a visit today.' },
  { age: 63, label: '9 weeks', about: 'The 2-month vaccines yesterday and a fever after them, a sore latch, a nap running past the feed time, a pump not saved, a visit tomorrow.' },
  { age: 120, label: '4 months', about: 'The 4-month vaccines yesterday, 39° fever, drinking less, a formula bottle over 1 hour, milk out of the fridge, rashes, the opened tin.' },
  { age: 184, label: '6 months', about: 'Solids and allergens, a food reaction, the first tooth, a feed paused, old freezer milk, a bigger diaper size, time to measure.' },
];
export const DAYS = 63; // the age picked when nothing else is chosen (9 weeks)
export const BABY_NAME = 'Test Baby';
const AR = 'Ana Rita', SG = 'Sergio';
const MIN = L.MIN, HOUR = L.HOUR;

// What happens on which day (day 0 = birth). Shown on the 🧪 Test baby page with real dates, up to the age loaded.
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
  [21, '🧴 Cradle cap: oil every 3 days (your own Baby care item)'],
  [22, '🍼 Formula top-ups in the evenings (days 22–25)'],
  [24, '🔴 Rash, fussy, green poop with mucus (cow\'s milk reaction)'],
  [27, '🩺 Sick visit: cow\'s milk protein allergy · formula stops'],
  [30, '🧷 Tries Huggies 1 for 4 days (more blowouts), back to Pampers 1'],
  [31, '📉 Pumping dip (days 31–36), then power pumping'],
  [38, '⭐ First smile'],
  [40, '📈 Second growth spurt (days 40–44) · evening crying peaks around 6 weeks'],
  [42, '🩺 6-week check · more leaks in Pampers 1 the week before → Pampers 2 from today'],
  [45, '🍼 Hypoallergenic formula (Nutramigen) for some late bottles from now on'],
  [46, '⭐ Holds head up in tummy time'],
  [52, '⭐ Coos · fewer dirty diapers is normal now'],
  [61, '💉 2-month vaccines, fever that evening, paracetamol (when the baby is older than 9 weeks)'],
  [95, '⭐ First laugh'],
  [100, '🩺 3-month weight check · Pampers 3 from today'],
  [108, '😵 4-month sleep regression (days 108–116): waking every 2 hours'],
  [110, '⭐ Reaches for a toy'],
  [140, '🤧 A cold (days 140–146): saline drops every 4 h'],
  [150, '🩺 5-month check · last measured here'],
  [170, '🥑 First solid food: avocado'],
  [175, '🥚 Egg for the first time (not given again since)'],
  [178, '🥜 Peanut, kept going twice a week'],
  [180, '🦷 First tooth · two meals a day'],
  [181, '🍓 Red rash around the mouth after strawberry → Allergies'],
];

// The "right now" moments of each age, shown last on the 🧪 Test baby page.
export const NOW_LINES = {
  14: ['🤱 A breastfeed running for 50 min on the left ("Still feeding?")', '💩 A pale poo today: "Call the doctor today"', '🩺 The 2-week check is today, 2 questions on it',
    '⚖️ Not back to birth weight yet', '💧 Wet diaper check on Today'],
  63: ['💉 2-month vaccines yesterday: "Watch for fever"', '🌡️ Fever 38.2° last night: "Call your pediatrician", temperature check due, paracetamol can be given now',
    '😴 A nap running for 3 h 20, past the feed time', '🫙 A pump stopped 27 min ago and not saved', '😣 Sore latch two days in a row (on Ask the doctor)',
    '🥛 A bag at room temperature with under 1 h left', '🩺 Next check-up tomorrow, no time set', '🧊 A fridge bag forgotten (expired)', '🧴 Cradle cap oil due (amber)'],
  120: ['💉 4-month vaccines yesterday', '🌡️ Fever 39.1°: "Call your pediatrician" (3 to 6 months), checks every 2 h, drinking less than usual',
    '🍼 A formula bottle stopped, left over not entered, over 1 h since it started', '🥵 A bag pumped outside in the heat (1 h limit)', '🥫 The opened tin is close to 1 month',
    '🔴 Third diaper rash in 7 days', '🩺 Fever follow-up in 2 days', '🧊 A fridge bag forgotten (expired)', '🧴 Cradle cap oil due (amber)'],
  184: ['🤱 A breastfeed paused 26 min ago', '🥚 Egg not given for 9 days (allergens: keep them going)', '🥦 A new food yesterday: wait 2 to 3 days',
    '🧊 Freezer bags close to 6 months', '🧷 Many leaks in size 3: try a bigger size', '📏 Time to measure', '🦷 Brush teeth suggestion', '🥫 The opened tin is over 1 month', '🧊 A fridge bag forgotten (expired)', '🧴 Cradle cap oil due (amber)'],
  all: ['💊 A supplement overdue now, one paused, one course ended (and Vitamin D running out, from 9 weeks)', '💉 A vaccine overdue and one due in 5 days (from 9 weeks)', '📅 A visit to book soon',
    '👁️ Eye clean twice a day (your own Baby care item)', '🧴 A medicine expired and one expiring soon', '🛒 The expired medicine goes on Supplies by itself'],
};
export const storyFor = (age = DAYS) => [...STORY.filter(([d]) => d < age), ...[...(NOW_LINES[age] || []), ...NOW_LINES.all].map(text => [age, text])];

// Settings the test baby turns on while loaded (both phones; Remove puts the old values back): every Extra that is off
// for a new family, so its on-screen signal can be seen. [feature, setting, value]
export const TEST_OPTS = [
  ['breast', 'again', true], ['breast', 'nudge', true], ['breast', 'latch', true], ['bottle', 'tin', true], ['bottle', 'target', true],
  ['pumping', 'again', true], ['pumping', 'goal', true], ['pumping', 'trend', true], ['pumping', 'wash', true], ['sleep', 'wake', true],
  ['supplement', 'left', true], ['cabinet', 'opened', true], ['milkstock', 'stash', true], ['diaper', 'cream', true], ['illness', 'ownsym', true],
  ['growth', 'who', true], ['growth', 'sex', 'g'], ['pedreport', 'ideas', true],
  ['care', 'own', [{ id: 'demoeye', n: 'Eye clean', e: '👁️', often: 'twice', times: ['08:00', '19:00'], how: 'Cooled boiled water, inside to outside', show: true, demo: true },
    { id: 'democap', n: 'Cradle cap oil', e: '🧴', often: '3', how: 'A little olive oil, then brush off gently', show: true, demo: true }]],
];
// Your own items added to the lists on the settings pages (put before "Other"): [feature, list, item]
export const TEST_LISTS = [
  ['sleep', 'location', { v: 'Car seat', l: 'Car seat', e: '🚗', own: true }], ['sleep', 'cover', { v: 'Muslin', l: 'Muslin', e: '🧣', own: true }],
  ['sleep', 'sound', { v: 'Shush app', l: 'Shush app', e: '📱', own: true }], ['illness', 'sym', { v: 'Teething', l: 'Teething', e: '🦷', own: true }],
];

// ---------- Random numbers that are the same every time ----------
function seeded(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

const ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const ym = t => ymd(t).slice(0, 7);
const hhmm = t => { const d = new Date(t); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const q15 = t => Math.floor(t / (15 * MIN)) * 15 * MIN; // rounded down to a quarter of an hour

// ---------- The generator ----------
// Returns every document to write, by collection, plus the baby and the pump-code counters.
export function makeTestData(now = Date.now(), AGE = DAYS, twin = 0) { // twin: other random numbers, for the second baby
  const R = seeded(20261211 + twin * 77);
  const rnd = (a, b) => a + R() * (b - a);
  const irnd = (a, b) => Math.round(rnd(a, b));
  const pick = arr => arr[Math.floor(R() * arr.length)];
  const chance = p => R() < p;

  const birthDay = L.startOfDay(now) - AGE * L.DAY + 2 * HOUR; // +2 h, then startOfDay: safe with summer time
  const day0 = L.startOfDay(birthDay);
  const at = (d, h, m = 0) => { const x = new Date(day0); x.setDate(x.getDate() + d); x.setHours(h, m, 0, 0); return x.getTime(); };
  const dayOf = t => Math.round((L.startOfDay(t) - day0) / L.DAY);
  const birth = ymd(day0);
  const ageAt = t => { const d = dayOf(t); return d < 0 ? 'before birth' : d < 14 ? (d === 1 ? '1 day' : `${d} days`) : d < 91 ? `${Math.floor(d / 7)} weeks` : `${Math.floor(d / 30.4)} months`; };
  const nowH = new Date(now).getHours();

  const out = { entries: [], milk: [], supplements: [], vaccines: [], medicines: [], allergies: [], illnesses: [], contacts: [], supplies: [], awake: [], diapertypes: [], formulatypes: [] };
  const n = {};
  const id = p => `demo-${p}${String((n[p] = (n[p] || 0) + 1)).padStart(4, '0')}`;
  const tag = o => ({ ...o, demo: true, deleted: false });
  // The day-by-day simulation stops at `cut` (a little before now) so the "right now" records fit after it.
  const CUT = { 14: 55 * MIN, 63: 210 * MIN, 120: 75 * MIN, 184: 40 * MIN }[AGE] ?? 0;
  const cut = now - CUT;
  let limit = cut;
  // An ordinary record in "entries". createdAt = when the phone logged it (Night shifts read it).
  const entry = (type, start, f = {}) => {
    const e = tag({ id: f.id || id('e'), type, kind: null, start, end: start, ml: null, color: null, note: '', by: AR, createdAt: start, ...f });
    if (e.start <= limit && (e.end == null || e.end <= limit)) out.entries.push(e);
    return e;
  };

  // ----- Diaper used: brand and size by day (own random numbers, so the rest of the story stays the same) -----
  const R2 = seeded(20261213), chance2 = p => R2() < p;
  const DT = { nb: ['Pampers', 'NB', 0], p1: ['Pampers', '1', 14], h1: ['Huggies', '1', 30], p2: ['Pampers', '2', 42], p3: ['Pampers', '3', 100] };
  out.diapertypes = Object.entries(DT).filter(([, [, , d]]) => d <= AGE).map(([k, [brand, size, d]]) => tag({ id: `demo-dt-${k}`, brand, line: '', size,
    hidden: k === 'nb' && AGE > 14, pickedAt: k === 'p1' && AGE >= 34 ? at(34, 8) : at(d, 8), createdAt: at(d, 8), by: k === 'h1' ? SG : AR }));
  const dtOn = d => (d < 14 ? 'nb' : d >= 30 && d <= 33 ? 'h1' : d < 42 ? 'p1' : d < 100 ? 'p2' : 'p3');
  const dtFields = d => { const k = dtOn(d), [brand, size] = DT[k]; return { dtype: `demo-dt-${k}`, dbrand: brand, dline: '', dsize: size }; };

  // ----- Formula used: a standard one on days 22–25 (stopped after the allergy), a hypoallergenic one from day 45 -----
  const tinAt = { 63: now - 12 * L.DAY, 120: now - 28 * L.DAY, 184: now - 33 * L.DAY }[AGE] ?? at(45, 21);
  if (AGE > 22) out.formulatypes.push(tag({ id: 'demo-ft-apt', brand: 'Aptamil', name: 'First Infant Milk', stage: '1', form: 'powder', scoopMl: 30, kind: 'standard',
    openedAt: at(22, 18), hidden: true, pickedAt: at(22, 18), createdAt: at(22, 18), by: SG }));
  if (AGE > 45) out.formulatypes.push(tag({ id: 'demo-ft-nut', brand: 'Nutramigen', name: 'LGG', stage: '1', form: 'powder', scoopMl: 30, kind: 'hypo',
    openedAt: tinAt, hidden: false, pickedAt: at(45, 21), createdAt: at(45, 21), by: SG }));
  const FT = { apt: { ftype: 'demo-ft-apt', fname: 'Aptamil First Infant Milk 1', fkind: 'standard' }, nut: { ftype: 'demo-ft-nut', fname: 'Nutramigen LGG 1', fkind: 'hypo' } };

  // ----- Things set up once -----
  // [key, name, strength, form, expiry, note, usedFor, contains]. Expiry dates are counted from today, so they don't drift.
  const MED = [
    ['para', 'Paracetamol infant syrup', '120 mg/5 ml', 'syrup', ym(now + 300 * L.DAY), 'Only as the pediatrician says. Under 3 months: call first.', 'fever', 'Paracetamol'],
    ['saline', 'Saline nose drops', '0.9 %', 'drops', ym(now + 200 * L.DAY), '', 'cold', 'Sodium chloride'],
    ['sime', 'Simethicone gas drops', '40 mg/ml', 'drops', ym(now + 35 * L.DAY), 'For wind, before feeds. Expires soon', 'tummy', 'Simethicone'],
    ['zinc', 'Zinc diaper cream', '', 'cream', ym(now + 250 * L.DAY), '', 'skin', 'Zinc oxide'],
    ['vitd', 'Vitamin D', '400 IU per drop', 'drops', ym(now + 330 * L.DAY), '', 'vitamins', 'Cholecalciferol'],
    ['probio', 'Probiotic drops', '5 drops', 'drops', ym(now + 270 * L.DAY), 'For colic, as the doctor suggested', 'tummy', 'Lactobacillus reuteri'],
    ['iron', 'Iron drops', '15 mg/ml', 'drops', ym(now + 400 * L.DAY), '', 'vitamins', 'Ferrous sulfate'],
    ['dha', 'DHA drops', '', 'drops', ym(now + 300 * L.DAY), '', 'vitamins', 'Omega-3 (DHA)'],
    ['oldpara', 'Paracetamol syrup (old bottle)', '120 mg/5 ml', 'syrup', ym(now - 40 * L.DAY), 'From the hospital bag. Expired: take it to a pharmacy', 'fever', 'Paracetamol'],
  ];
  MED.forEach(([k, name, strength, form, expiry, note, usedFor, contains]) => out.medicines.push(tag({ id: `demo-med-${k}`, name, strength, form, expiry, note, usedFor, contains, createdAt: at(-20, 12), by: SG })));

  // Supplements. Vitamin D every morning (its bottle almost empty), probiotic twice a day (the first dose of today is
  // overdue now), iron drops (a course that ended yesterday), DHA drops (paused).
  const supId = 'demo-sup-vitd', supTimes = [];
  const t1 = now - 50 * MIN, t2 = new Date(t1).getHours() < 20 ? '21:00' : '08:00';
  const probFrom = Math.max(3, AGE - 21), ironFrom = Math.max(3, AGE - 12), dhaFrom = Math.max(3, AGE - 30), dhaTo = Math.max(6, AGE - 20);
  out.supplements.push(
    tag({ id: supId, name: 'Vitamin D', medId: 'demo-med-vitd', dose: '400 IU (1 drop)', perDay: 1, until: '', times: ['09:00'], paused: false,
      bottleDoses: 48, bottleFrom: at(Math.max(3, AGE - 45), 8), createdAt: at(3, 9), by: AR }),
    tag({ id: 'demo-sup-probio', name: 'Probiotic drops', medId: 'demo-med-probio', dose: '5 drops', perDay: 2, until: '', times: [hhmm(t1), t2], paused: false, createdAt: at(probFrom, 8), by: AR }),
    tag({ id: 'demo-sup-iron', name: 'Iron drops', medId: 'demo-med-iron', dose: '0.5 ml', perDay: 1, until: ymd(at(AGE - 1, 12)), times: ['10:00'], paused: false, createdAt: at(ironFrom, 9), by: SG }),
    tag({ id: 'demo-sup-dha', name: 'DHA drops', medId: 'demo-med-dha', dose: '1 drop', perDay: 1, until: '', times: ['18:00'], paused: true, createdAt: at(dhaFrom, 9), by: AR }),
  );

  const VAC = [
    ['bcg', 'BCG (tuberculosis)', 0, ''], ['hepb1', 'Hepatitis B, dose 1', 0, 'Within 24 hours of birth'], ['rsv', 'RSV antibody', 0, 'For babies born September to March'],
    ['hexa1', 'Hexavalent, dose 1', 2, 'DTaP, Hib, polio (IPV), Hepatitis B'], ['pcv1', 'Pneumococcal (PCV), dose 1', 2, ''], ['rota1', 'Rotavirus, dose 1', 2, 'Drops by mouth'],
    ['hexa2', 'Hexavalent, dose 2', 4, 'DTaP, Hib, polio (IPV), Hepatitis B'], ['pcv2', 'Pneumococcal (PCV), dose 2', 4, ''], ['rota2', 'Rotavirus, dose 2', 4, 'Drops by mouth'],
    ['hexa3', 'Hexavalent, dose 3', 6, 'DTaP, Hib, polio (IPV), Hepatitis B'], ['pcv3', 'Pneumococcal (PCV), dose 3', 6, ''], ['mmr1', 'MMR, dose 1', 12, 'Measles, mumps, rubella'],
  ];
  const vacId = k => `demo-vac-${k}`;
  VAC.forEach(([k, name, ageM, note], i) => out.vaccines.push(tag({ id: vacId(k), key: k, name, ageM, date: '', note, createdAt: at(0, 12) + i, by: SG })));
  // Set dates (not from the age): one overdue, one due in 5 days. At 2 weeks only the second.
  if (AGE >= 63) out.vaccines.push(tag({ id: vacId('menb1'), key: '', name: 'MenB, dose 1', ageM: null, date: ymd(now - 3 * L.DAY), note: 'Private clinic, booked on our own', createdAt: at(AGE - 20, 12), by: AR }));
  out.vaccines.push(tag({ id: vacId(AGE >= 63 ? 'menb2' : 'hepb2'), key: '', name: AGE >= 63 ? 'MenB, dose 2' : 'Hepatitis B, dose 2', ageM: null, date: ymd(now + 5 * L.DAY),
    note: AGE >= 63 ? 'Private clinic' : 'At 1 month', createdAt: at(Math.max(1, AGE - 10), 12), by: AR }));

  out.contacts.push(
    tag({ id: 'demo-con-ped', name: 'Dr. Test Pediatrician', role: 'Pediatrician', phone: '+971 50 000 0001', email: '', location: 'Test Clinic, Building 1', note: 'Test contact (made-up)', when: '' }),
    tag({ id: 'demo-con-hosp', name: 'Test Hospital', role: 'Hospital', phone: '+971 4 000 0002', email: '', location: 'Test Hospital, main entrance', note: 'Test contact (made-up)', when: '' }),
    tag({ id: 'demo-con-pharm', name: 'Test Pharmacy', role: 'Pharmacy', phone: '+971 4 000 0003', email: '', location: '', note: 'Test contact (made-up). Open 24 h', when: '' }),
  );
  [['Diapers size ' + (AGE >= 100 ? 4 : AGE >= 42 ? 3 : 1), 'Diapers', false], ['Wipes', 'Diapers', true], ['Nipple cream', 'Feeding', false], ['Milk storage bags', 'Feeding', true],
    ['Baby nail file', 'Bath and care', false], ['Sleep bag 2.5 tog', 'Clothes', false]].forEach(([name, cat, bought], i) =>
    out.supplies.push(tag({ id: `demo-sp-${i}`, name, cat, bought, boughtAt: bought ? now - (i + 1) * L.DAY : null, addedAt: now - (i + 3) * L.DAY })));

  // ----- Vaccine days: 2, 4 and 6 months. The one closest to the age loaded is moved to yesterday. -----
  const VDAY = { 2: 61, 4: 122, 6: 183 };
  for (const m of [2, 4, 6]) if (VDAY[m] >= AGE - 3 && VDAY[m] <= AGE + 10) VDAY[m] = AGE - 1;
  // The time of yesterday's vaccines: late enough that the fever after them is still "last night" whenever you load.
  const vHour = Math.min(16, Math.max(8, nowH - 2));
  const vAt = m => at(VDAY[m], VDAY[m] === AGE - 1 ? vHour : 9, 30);
  const VSHOTS = { 2: ['hexa1', 'pcv1', 'rota1'], 4: ['hexa2', 'pcv2', 'rota2'], 6: ['hexa3', 'pcv3'] };

  // ----- Doctor visits (vacIds: vaccines given there). Past ones have notes; the next one depends on the age. -----
  const DOC = 'Dr. Test Pediatrician';
  const NEXT = AGE === 14 ? 'demo-visit-d14' : 'demo-visit-next';
  const PAST = []; // [visit id, day, kind] of the visits before now, for the questions
  const visit = (k, t, kind, title, note, more = {}) => {
    const h = new Date(t).getHours(), m = new Date(t).getMinutes(), d = dayOf(t);
    const e = entry('visit', t, { id: `demo-visit-${k}`, kind, note, title, doctor: DOC, location: d <= 2 ? 'Test Hospital' : 'Test Clinic',
      time: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`, confirmed: true, vacIds: [], by: pick([AR, SG]), createdAt: Math.min(t + 65 * MIN, now), ...more });
    if (t <= limit) PAST.push([e.id, d, kind]);
    return e;
  };
  visit('d2', at(2, 10), 'checkup', 'Hospital discharge check', 'Weight 3.15 kg (down 6 %, normal). Mild jaundice: feed often and watch the colour. Vitamin D from day 3.');
  visit('d5', at(5, 11), 'checkup', 'Jaundice and weight check', 'Jaundice settling. Weight going up. Orange spots in the diaper were urate crystals: normal while milk comes in.');
  if (AGE > 14) visit('d14', at(14, 10, 30), 'checkup', '2-week check', 'Back above birth weight. Spots on the cheeks are baby acne: leave them, plain water only.');
  visit('d27', at(27, 16), 'sick', 'Rash and mucus in the poop', 'Likely cow\'s milk protein allergy from the formula. Stop formula, keep breastfeeding, Ana Rita can keep eating dairy for now. Check again at 6 weeks.',
    { rx: [{ name: 'Zinc diaper cream', medId: 'demo-med-zinc', how: { dose: 'A thin layer', other: 'at every change while red', untilBetter: true } }] });
  visit('d42', at(42, 10), 'checkup', '6-week check', 'Growing well. Rash and poop settled. If formula is needed, only a hypoallergenic one (e.g. Nutramigen). Pumping: add one power-pump session a day if supply dips again.');
  for (const m of [2, 4, 6]) visit(`v${m}`, vAt(m), 'vaccines', `${m}-month vaccines`,
    m === 2 ? 'Paracetamol 2.5 ml if fever after the vaccines, every 6 h, at most 4 doses in 24 h. Call if 38 °C or more.' : m === 4 ? 'Paracetamol 3.75 ml if fever, every 6 h. Call if 39 °C or more, or not drinking.' : 'No weighing today, do it at home next week. Paracetamol 5 ml if needed.',
    { vacIds: VSHOTS[m].map(vacId), rx: [{ name: 'Paracetamol infant syrup', medId: 'demo-med-para', how: { dose: m === 2 ? '2.5 ml' : m === 4 ? '3.75 ml' : '5 ml', everyH: 6, maxDay: 4, whenNeeded: true } }] });
  visit('d100', at(100, 11), 'checkup', '3-month weight check', 'Growing well on the curve. Spitting up is reflux that babies grow out of: keep upright 20 min after feeds. Straining before a poo is normal.');
  visit('d150', at(150, 10), 'checkup', '5-month check', 'Ready for solids from about 6 months: start with single foods, peanut and egg early and keep them going. Keep the cow\'s milk allergy plan for now.');
  // The next one: today in 3 h (2 weeks), tomorrow with no time (9 weeks), in 2 days (4 months), in 10 days (6 months).
  const endToday = at(AGE, 23, 30);
  const nextAt = { 14: q15(Math.max(now + 40 * MIN, Math.min(now + 3 * HOUR, endToday))), 63: at(AGE + 1, 12), 120: at(AGE + 2, 10), 184: at(AGE + 10, 9, 30) }[AGE];
  const nextV = tag({ id: NEXT, type: 'visit', kind: AGE === 184 ? 'other' : 'checkup', start: nextAt, end: nextAt, doctor: AGE === 184 ? 'Dr. Test Allergist' : DOC, location: 'Test Clinic',
    title: { 14: '2-week check', 63: 'Weight check and allergy follow-up', 120: 'Fever follow-up', 184: 'Allergy clinic: strawberry rash' }[AGE], time: AGE === 63 ? '' : hhmm(nextAt),
    confirmed: true, vacIds: [], note: '', by: AR, ml: null, color: null, createdAt: now - 5 * L.DAY });
  // To book: planned with no date yet (start = null). One is under 3 weeks from its aim ("book soon").
  const TB = { 14: [['6-week check-up', 'w6'], ['1-month weight check', 'm1']], 63: [['4-month check-up and vaccines', 'm4'], ['Hearing re-test', 'w11']],
    120: [['6-month check-up and vaccines', 'm6'], ['Allergy follow-up (cow\'s milk)', 'w19']], 184: [['9-month check-up', 'm9'], ['Dentist: first visit', '']] }[AGE];
  const toBook = TB.map(([title, aim], i) => tag({ id: `demo-visit-tb${i}`, type: 'visit', kind: 'checkup', start: null, end: null, title, doctor: DOC, location: 'Test Clinic', time: '',
    confirmed: false, done: false, aim, vacIds: [], note: '', by: SG, ml: null, color: null, createdAt: now - (2 + i) * L.DAY }));

  // Vaccines given (birth ones in hospital, the 2, 4 and 6-month ones at their visit)
  for (const [k, d, h] of [['bcg', 0, 15], ['hepb1', 0, 16], ['rsv', 1, 11]]) entry('vaccine', at(d, h), { vacId: vacId(k), name: VAC.find(v => v[0] === k)[1], place: 'clinic', note: 'Test Hospital', by: SG, createdAt: at(d, h, 20) });
  for (const m of [2, 4, 6]) for (const k of VSHOTS[m]) entry('vaccine', vAt(m), { vacId: vacId(k), name: VAC.find(v => v[0] === k)[1], place: 'clinic', visitId: `demo-visit-v${m}`, note: 'Test Clinic', by: SG, createdAt: vAt(m) + 70 * MIN });

  // Growth: the normal birth weight dip (lowest about day 3), back above birth weight by 2 weeks, then about 30 g a day,
  // slower after 3 months. Measured at the 2 and 4-month vaccines, not at the 6-month ones (so "time to measure" shows).
  for (const [d, g, len, head, place] of [[0, 3350, 50.0, 34.5, 'clinic'], [2, 3150, null, null, 'clinic'], [5, 3190, null, null, 'clinic'], [14, 3420, 51.5, 35.4, 'clinic'],
    [20, 3640, null, null, 'home'], [27, 3820, 53.0, 36.5, 'clinic'], [35, 4130, null, null, 'home'], [42, 4480, 55.0, 37.7, 'clinic'], [52, 4850, null, null, 'home'],
    ['v2', 5210, 57.5, 38.9, 'clinic'], [78, 5750, null, null, 'home'], [100, 6230, 60.5, 40.2, 'clinic'], ['v4', 6600, 62.0, 40.9, 'clinic'], [135, 7050, null, null, 'home'], [150, 7300, 65.0, 42.1, 'clinic']]) {
    if (d === AGE) continue; // at 2 weeks the 2-week check is later today
    const t = typeof d === 'string' ? vAt(+d[1]) + 20 * MIN : at(d, place === 'home' ? 8 : d === 0 ? 6 : 11, d === 14 ? 40 : 0);
    entry('growth', t, { weightG: g, lengthCm: len, headCm: head, place, by: place === 'home' ? SG : AR });
  }

  // 🩺 Questions for the doctor: ticked "Ask the doctor" on a note. Asked at the first check-up after the note
  // (askVisit + askDone); with no check-up since, still waiting for the next visit.
  const asked = t => {
    const v = PAST.find(([, d, kind]) => d >= dayOf(t) && kind !== 'vaccines' && at(d, 23) > t);
    return v ? { askDoc: true, askVisit: v[0], askDone: true } : { askDoc: true, askVisit: NEXT };
  };

  // ----- The day-by-day simulation: feeds, sleep, diapers, bottles from the milk stock -----
  const spurt = d => (d >= 17 && d <= 21) || (d >= 40 && d <= 44);
  const badNight = d => [19, 20, 33, 41, 43, 61].includes(d) || (d >= 108 && d <= 116) || d === 178; // the night that starts on this evening
  const formulaDay = d => d >= 22 && d <= 25;
  const cmpa = d => d >= 24 && d <= 28; // reaction to the formula
  const isNight = t => { const h = new Date(t).getHours(); return h >= 22 || h < 6; };
  const nightOf = t => { const h = new Date(t).getHours(); return h < 12 ? dayOf(t) - 1 : dayOf(t); };
  // The fever after yesterday's vaccines (9 weeks and 4 months): feeds come less often and fewer wet diapers.
  const sickFrom = AGE === 63 || AGE === 120 ? vAt(AGE === 63 ? 2 : 4) + 4 * HOUR : Infinity;
  const sickNow = t => AGE === 120 && t >= sickFrom; // at 4 months the baby drinks less ("Drinking low")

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
  // place: where the bags go when it isn't the usual fridge/freezer ('room'); hot: pumped outside in the heat.
  const forgetDay = AGE - 5; // the morning bag pumped on this day is forgotten at the back of the fridge (expired by today)
  function pump(t, total, note = '', place = '', hot = false) {
    const mins = irnd(15, 20), end = t + mins * MIN;
    const left = Math.round(total * rnd(0.42, 0.5) / 5) * 5, right = Math.round(total / 5) * 5 - left;
    const forgotten = dayOf(t) === forgetDay && new Date(t).getHours() < 10 && !place;
    const base = { sessionId: null, by: AR, createdAt: end + MIN };
    const bag = (code, side, where, ml, extra = {}) => {
      const mid = id('m'), [bagCode] = L.bagCodes(code, [{ place: where }]);
      bags.push({ id: mid, code: bagCode, pumpCode: code, side, place: where, container: 'bag', ml, left: ml, pumpedAt: end, thawedAt: null, by: AR, note: '',
        discarded: false, createdAt: end + MIN, ...(hot ? { hot: true } : {}), ...extra });
      return { mid, bag: { code: bagCode, place: where, container: 'bag', ml } };
    };
    if (!forgotten && (place === 'room' ? hot : fridgeMl(t) >= 250)) { // combined: into the freezer (or one bag in the heat)
      const code = L.pumpCode('both', ++seq.LR), { mid, bag: b } = bag(code, 'both', place || 'freezer', left + right);
      for (const [k, ml] of [['left', left], ['right', right]]) entry('pump', t, { ...base, kind: k, end, ml, code, seq: null, lrSeq: seq.LR, combined: true,
        combinedMl: left + right, bags: [b], portions: [mid], note: k === 'left' ? note : '' });
      return;
    }
    for (const [k, ml] of [['left', left], ['right', right]]) {
      const s = k === 'left' ? 'L' : 'R', code = L.pumpCode(k, ++seq[s]);
      const { mid, bag: b } = bag(code, k, place && k === 'left' ? place : 'fridge', ml, { forgotten: forgotten && k === 'left' });
      entry('pump', t, { ...base, kind: k, end, ml, code, seq: seq[s], lrSeq: null, combined: false, combinedMl: null, bags: [b], portions: [mid], note: k === 'left' ? note : '' });
    }
  }
  // Pump times, made up front: morning from day 10; late evening on days 14–44 (while Sergio gives the bottle; after that the morning pump covers his bottle);
  // midday on days 14–30 and 37–41 (power pumping to get the supply back).
  const pumps = [];
  for (let d = 10; d <= AGE; d++) for (const [ph, ok, base] of [[7, true, 1], [13, (d >= 14 && d <= 30) || (d >= 37 && d <= 41), 0.7], [23, d >= 14 && d <= 44, 0.6]]) {
    if (!ok) continue;
    const pt = at(d, ph, irnd(10, 40));
    let total = (d < 14 ? rnd(40, 60) : d < 21 ? rnd(70, 100) : d < 31 ? rnd(95, 130) : d <= 36 ? rnd(40, 65) : d < 120 ? rnd(110, 140) : rnd(100, 130)) * base, note = '', ask = false;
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
  // Sleep details; your own list items (Car seat, Muslin, Shush app) now and then from 6 weeks.
  const sleepFields = (s, d) => {
    const day = !(isNight(s) || new Date(s).getHours() < 7);
    return { cover: d >= 42 && day && chance(0.15) ? 'Muslin' : d < 42 ? 'swaddle' : 'sleeping_bag',
      location: !day ? (d < 120 ? 'bassinet' : 'cot') : d >= 42 && chance(0.1) ? 'Car seat' : chance(0.25) ? 'other' : d < 120 ? 'bassinet' : 'cot',
      sound: d < 7 ? 'silence' : d >= 42 && chance(0.15) ? 'Shush app' : 'white_noise', nightLight: L.dayOrNight(s) === 'night', period: L.dayOrNight(s), tempC: pick([22, 23, 23, 23, 24]) };
  };

  // ----- Solid food (from day 170): [day, hour, foods (name, new?), amount, liked, reactions, note] -----
  const MEALS = [
    [170, 11, [['Avocado', 1]], 'taste', 'ok', [], 'First taste! Lots of funny faces'], [171, 11, [['Avocado', 0]], 'spoons', 'loved', [], ''],
    [173, 11, [['Sweet potato', 1]], 'spoons', 'loved', [], ''], [174, 11, [['Sweet potato', 0]], 'spoons', 'loved', [], ''],
    [175, 11, [['Egg (hard-boiled, mashed)', 1]], 'taste', 'ok', [], 'First allergen. No reaction'],
    [176, 11, [['Banana', 1]], 'half', 'loved', [], ''], [177, 11, [['Banana', 0], ['Avocado', 0]], 'half', 'loved', [], ''],
    [178, 11, [['Peanut butter (thinned)', 1]], 'taste', 'ok', [], 'Watched for 2 hours, all fine. How often should we keep giving it?'], [179, 11, [['Sweet potato', 0]], 'half', 'ok', [], 'Teething, chewing the spoon'],
    [180, 11, [['Toast fingers (wheat)', 1]], 'spoons', 'ok', [], ''], [180, 17, [['Banana', 0]], 'half', 'loved', [], ''],
    [181, 11, [['Strawberry', 1]], 'taste', 'refused', ['rash'], 'Red rash around the mouth 10 min after, gone in an hour'], [181, 17, [['Avocado', 0]], 'half', 'ok', [], ''],
    [182, 11, [['Peanut butter (thinned)', 0], ['Banana', 0]], 'half', 'loved', [], ''], [182, 17, [['Sweet potato', 0]], 'most', 'loved', [], ''],
    [183, 11, [['Broccoli', 1]], 'taste', 'refused', [], 'Spat it all out'], [183, 17, [['Banana', 0]], 'half', 'ok', [], 'Sleepy after the vaccines'],
    [184, 11, [['Avocado', 0], ['Toast fingers (wheat)', 0]], 'half', 'loved', [], ''],
  ];
  let strawberryMeal = null;

  // Daily jobs: supplements, face, cord, baths, nails, massage, ear and nose, play, your own care items, solids.
  for (let d = 0; d <= AGE; d++) {
    if (d >= 3 && ![15, 33, 47, 130].includes(d)) job(d, 9, w => entry('supplement', w, { supId, name: 'Vitamin D', dose: '400 IU (1 drop)', by: pick([AR, SG]),
      ...(d === 60 ? { note: 'Still the same dose after 2 months?', ...asked(w) } : {}) }));
    if (d >= probFrom) for (const hm of [hhmm(t1), t2]) { // given at its time (give or take a few minutes), except today's first dose
      const w = at(d, +hm.slice(0, 2), +hm.slice(3) + irnd(-5, 12));
      if (w < cut && !(d === AGE && hm === hhmm(t1))) entry('supplement', w, { supId: 'demo-sup-probio', name: 'Probiotic drops', dose: '5 drops', by: pick([AR, SG]) });
    }
    if (d >= ironFrom && d < AGE) job(d, 10, w => entry('supplement', w, { supId: 'demo-sup-iron', name: 'Iron drops', dose: '0.5 ml', by: SG }));
    if (d >= dhaFrom && d < dhaTo) job(d, 18, w => entry('supplement', w, { supId: 'demo-sup-dha', name: 'DHA drops', dose: '1 drop', by: AR }));
    if (chance(0.85)) job(d, 8, w => entry('care', w, { kind: 'face', by: pick([AR, SG]) }));
    job(d, 8, w => entry('care', w, { kind: 'own:demoeye', name: 'Eye clean', by: pick([AR, SG]) }));
    if (d < AGE) job(d, 19, w => entry('care', w, { kind: 'own:demoeye', name: 'Eye clean', by: pick([AR, SG]) }));
    if (d >= 21 && (d - 21) % 3 === 0 && d < AGE - 3) job(d, 11, w => entry('care', w, { kind: 'own:democap', name: 'Cradle cap oil', by: AR }));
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
    for (const [md, mh, foods, amount, liked, reactions, note] of MEALS.filter(m => m[0] === d)) job(d, mh, w => {
      const e = entry('solid', w, { foods: foods.map(([name, isNew]) => ({ name, isNew: !!isNew })), amount, liked, reactions, reactionNote: reactions.length ? note : '',
        note: reactions.length ? '' : note, by: pick([AR, SG]), ...(reactions.length || note.endsWith('?') ? asked(w) : {}), ...(md === 170 ? { mileId: 'demo-mile-solid' } : {}) });
      if (md === 170) entry('milestone', w, { id: 'demo-mile-solid', key: 'solid', title: 'First solid food', age: ageAt(w), note, fromId: e.id, fromType: 'solid', by: e.by, createdAt: w + 30 * MIN });
      if (reactions.length) strawberryMeal = e;
    });
  }
  const tummyPerDay = d => (d < 7 ? 0 : d < 21 ? 2 : d < 63 ? 3 : 4);
  const tummyMin = d => (d < 21 ? rnd(1, 3) : d < 42 ? rnd(3, 6) : d < 63 ? rnd(5, 10) : rnd(8, 15));
  const tummyCount = {};

  while (t < cut) {
    const d = dayOf(t), h = new Date(t).getHours(), night = isNight(t);
    tidyFridge(t);
    // Pumping (Ana Rita), in time order with the feeds
    while (pumps.length && pumps[0].pt <= t && pumps[0].pt <= cut) {
      const p = pumps.shift();
      pump(p.pt, p.total, p.note);
      if (p.ask) Object.assign(out.entries.at(-2), asked(p.pt)); // the left record carries the note
    }
    // ---- The feed ----
    const late = h >= 22 || h < 1;
    let feedEnd;
    const sergioBottle = d >= 14 && late && lateBottleNight !== nightOf(t);
    const notes = [];
    if (spurt(d) && h >= 17 && h < 23 && lastFeedNote !== d && chance(0.5)) { notes.push('Cluster feeding all evening'); lastFeedNote = d; }
    if (sergioBottle) {
      lateBottleNight = nightOf(t);
      const target = d < 21 ? 60 : d < 42 ? 90 : d < 120 ? 120 : 150;
      const hypo = d >= 45 && chance(0.3); // some nights: the hypoallergenic formula instead of pumped milk
      let uses = hypo ? [] : takeMilk(t, target), source = hypo ? 'other' : 'breast', prepared = hypo ? target : uses.reduce((a, u) => a + u.ml, 0);
      if (!hypo && prepared < target / 2) { uses.forEach(u => { const b = bags.find(x => x.id === u.id); b.left += u.ml; }); uses = []; source = 'other'; prepared = target; }
      if (source === 'other' && !hypo && (d > 25 || d < 22) && d < 45) source = null; // no formula outside the top-up days: breastfeed instead
      if (source) {
        const dur = irnd(15, 25) * MIN, left = Math.min(prepared - 10, pick([0, 0, 5, 10, 15, 20]));
        entry('feed', t, { kind: 'bottle', end: t + dur, ml: prepared - left, source, uses, targetMl: target, preparedMl: prepared, leftoverMl: left,
          window: L.timeWindow(t), by: SG, note: source === 'other' && !hypo && d < 45 ? 'Formula, not enough pumped milk' : '', ...(source === 'other' ? FT[d >= 45 ? 'nut' : 'apt'] : {}) });
        feedEnd = t + dur;
      }
    }
    if (!feedEnd) {
      const per = d < 3 ? [10, 20] : d < 14 ? [10, 18] : d < 42 ? [8, 15] : d < 63 ? [6, 12] : [5, 10];
      const one = d >= 14 && chance(d >= 120 ? 0.5 : 0.3);
      let s = t;
      const sides = startLeft ? ['left', 'right'] : ['right', 'left'];
      startLeft = !startLeft;
      for (const [i, k] of (one ? sides.slice(0, 1) : sides).entries()) {
        const dur = irnd(...per) * MIN;
        let note = i === 0 ? notes.join('. ') : '';
        let extra = {};
        if (d === 38 && h >= 7 && h < 11 && !out.entries.some(e => e.mileId === 'demo-mile-smile')) { note = 'First real smile, looking right at me 😊'; extra = { mileId: 'demo-mile-smile' }; }
        if (d === 50 && h >= 12 && h < 16 && !out.entries.some(e => e.note?.startsWith('Spits up'))) { note = 'Spits up after most feeds. Reflux?'; extra = asked(s); }
        if (d === 95 && h >= 9 && h < 13 && !out.entries.some(e => e.mileId === 'demo-mile-laugh')) { note = 'Laughed out loud at Sergio\'s raspberries 😂'; extra = { mileId: 'demo-mile-laugh' }; }
        const e = entry('feed', s, { kind: k, end: s + dur, by: AR, note, ...extra });
        if (extra.mileId === 'demo-mile-smile') entry('milestone', s, { id: 'demo-mile-smile', key: 'smile', title: 'First smile', age: ageAt(s), note, fromId: e.id, fromType: 'feed', by: AR, createdAt: s + dur });
        if (extra.mileId === 'demo-mile-laugh') entry('milestone', s, { id: 'demo-mile-laugh', key: 'laugh', title: 'First laugh', age: ageAt(s), note, fromId: e.id, fromType: 'feed', by: AR, createdAt: s + dur });
        s += dur + irnd(1, 3) * MIN;
      }
      feedEnd = s;
      // Formula top-up after evening breastfeeds on the top-up days (Sergio)
      if (formulaDay(d) && h >= 18 && h < 22 && chance(0.6)) {
        const dur = irnd(10, 15) * MIN;
        entry('feed', feedEnd, { kind: 'bottle', end: feedEnd + dur, ml: 60 - 10, source: 'other', uses: [], targetMl: 60, preparedMl: 60, leftoverMl: 10, window: L.timeWindow(feedEnd), by: SG, ...FT.apt,
          ...(d === 22 && !out.entries.some(e => e.note?.startsWith('Top-up')) ? { note: 'Top-up with formula, still hungry after both sides' } : {}),
          ...(d === 24 && !out.entries.some(e => e.note?.startsWith('Very fussy')) ? { note: 'Very fussy and red rash on the face after the formula', ...asked(feedEnd) } : {}) });
        feedEnd += dur;
      }
    }

    // ---- Diaper after the feed ----
    const pW = ([0.12, 0.2, 0.3, 0.4, 0.55][d] ?? 0.75) * (spurt(d) ? 0.75 : 1) * (sickNow(t) ? 0.55 : 1); // more feeds in a spurt, not more wees
    const pD = d < 2 ? 0.15 : d < 4 ? 0.3 : d < 42 ? 0.38 : d === 52 ? 0 : d < 170 ? 0.15 : 0.3;
    const wet = chance(pW), dirty = chance(cmpa(d) ? 0.5 : pD);
    if (wet || dirty) {
      const ds = feedEnd + irnd(1, 4) * MIN, kind = wet && dirty ? 'both' : wet ? 'wet' : 'dirty';
      const color = kind === 'wet' ? null : d < 2 ? 'Black' : d < 4 ? 'Green' : cmpa(d) ? (chance(0.7) ? 'Green' : 'Yellow') : d >= 170 ? (chance(0.6) ? 'Brown' : 'Yellow') : chance(0.08) ? 'Green' : 'Yellow';
      const flags = [];
      if (cmpa(d) && chance(0.6)) flags.push('rash');
      if (dirty && chance(0.04)) flags.push('leak');
      if (chance(0.015)) flags.push('accident');
      if (!flags.includes('leak') && chance2(d >= 35 && d < 42 ? 0.16 : d >= AGE - 6 && AGE === 184 ? 0.3 : 0.02)) flags.push('leak'); // a size getting small
      if (dirty && chance2(dtOn(d) === 'h1' ? 0.3 : d >= AGE - 6 && AGE === 184 ? 0.25 : 0.03)) flags.push('blowout');
      if (chance2(d >= 38 && d < 42 ? 0.06 : 0.005)) flags.push('marks');
      let note = '', ask = {};
      if (d === 3 && wet && !out.entries.some(e => e.note?.startsWith('Orange'))) { note = 'Orange spots in the wet diaper'; ask = asked(ds); }
      if (d === 25 && dirty && !out.entries.some(e => e.note?.startsWith('Green poop'))) { note = 'Green poop with mucus and a small streak of blood'; ask = asked(ds); }
      if (d === 57 && dirty && !out.entries.some(e => e.note?.startsWith('Grunts'))) { note = 'Grunts and strains a lot before pooping'; ask = asked(ds); }
      entry('diaper', ds, { kind, color, by: night ? (chance(0.7) ? SG : AR) : pick([AR, SG]), note, ...ask, ...(flags.length ? { flags } : {}), ...dtFields(d) });
      feedEnd = ds;
    }

    // ---- When the next feed starts (start to start) ----
    let gap;
    const firstOfNight = h >= 21 || h < 1;
    if (night || h < 6) {
      gap = firstOfNight ? (d < 7 ? rnd(2.5, 3) : d < 14 ? rnd(2.8, 3.3) : d < 28 ? rnd(3.3, 3.8) : d < 42 ? rnd(4, 4.7) : d < 63 ? rnd(5, 6) : d < 150 ? rnd(5.5, 7) : rnd(6.5, 8)) : d < 63 ? rnd(2.4, 3.1) : rnd(2.8, 3.6);
      if (spurt(d)) gap = Math.min(gap, rnd(1.8, 2.3));
      if (badNight(nightOf(t))) gap = rnd(1.2, 1.8);
    } else {
      gap = d < 14 ? rnd(2.2, 3) : d < 42 ? rnd(2.5, 3.2) : d < 120 ? rnd(2.8, 3.5) : rnd(3.2, 4);
      if (spurt(d)) gap = h >= 17 ? rnd(0.9, 1.3) : rnd(1.6, 2.1);
    }
    if (sickNow(t)) gap *= 1.6;
    const nextFeed = Math.max(t + gap * HOUR, feedEnd + 20 * MIN);

    // ---- Awake window: small jobs, tummy time, then sleep until the next feed ----
    const awake = night ? irnd(5, 15) : d < 14 ? irnd(15, 30) : d < 35 ? irnd(30, 55) : d < 120 ? irnd(50, 80) : irnd(80, 120);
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
    const sEnd = Math.min(nextFeed - irnd(0, 6) * MIN, Math.max(sStart + 10 * MIN, cut - 4 * MIN)); // the last sleep before the "right now" part wakes up at the cut
    if (sEnd - sStart >= 10 * MIN) {
      let note = '', ask = {};
      if (badNight(nightOf(sStart)) && night && chance(0.5)) note = pick(d >= 108 && d <= 116 ? ['Up every 2 hours again. Sleep regression?', 'Wide awake at 3 AM', 'Only settles on the chest']
        : ['Very unsettled, only short stretches', 'Woke up crying every hour', 'Walked around the flat for an hour']);
      if (d === 9 && !night && !out.entries.some(e => e.note?.startsWith('Little red spots'))) { note = 'Little red spots on the cheeks'; ask = asked(sStart); }
      if (d === 36 && h >= 17 && !out.entries.some(e => e.note?.startsWith('Evening crying'))) { note = 'Evening crying for 2 to 3 hours before this sleep. Colic?'; ask = asked(sStart); }
      if (d === 110 && night && !out.entries.some(e => e.note?.startsWith('Waking every'))) { note = 'Waking every 2 hours for a week. How long does the regression last?'; ask = asked(sStart); }
      if (d >= 176 && d <= 181 && !night && !note && chance(0.3)) note = 'Teething: chewing everything, red cheeks';
      entry('sleep', sStart, { end: sEnd, ...sleepFields(sStart, d), by: night ? (chance(0.6) ? AR : SG) : pick([AR, SG]), note, ...ask });
    }
    t = nextFeed;
  }
  limit = now;

  // ----- Allergies: found at the sick visit; strawberry from a meal at 6 months -----
  if (AGE > 27) out.allergies.push(tag({ id: 'demo-al-cmp', name: 'Cow\'s milk protein (formula)', kind: 'food', reaction: 'Rash on the face, fussy, green poop with mucus', serious: false,
    since: ymd(at(24, 12)), note: 'Seen at the sick visit on day 27. No formula with cow\'s milk.', askDoc: false, createdAt: at(27, 17), by: AR }));
  if (strawberryMeal) out.allergies.push(tag({ id: 'demo-al-straw', name: 'Strawberry', kind: 'food', reaction: 'Red rash around the mouth', serious: false, since: ymd(strawberryMeal.start),
    note: 'From a meal. Ask at the allergy clinic', askDoc: false, meals: [strawberryMeal.id], createdAt: strawberryMeal.start + 15 * MIN, by: strawberryMeal.by }));

  // ----- Milestones logged on their own -----
  for (const [d, h, key, title, note, by] of [[30, 11, 'calms', 'Calms when picked up', 'Settles straight away on Sergio\'s chest', SG],
    [44, 16, 'looks', 'Watches you move', 'Follows us around the room', AR], [52, 10, 'coos', 'Coos and makes sounds', 'Little "ooh" and "aah" sounds after the morning feed', AR],
    [105, 15, 'hands', 'Brings hands to mouth', '', AR], [110, 11, 'reach', 'Reaches for a toy', 'Grabbed the rattle on the play mat', SG], [118, 10, 'pushup', 'Pushes up on elbows', '', AR],
    [128, 16, 'roll', 'Rolls over', 'Tummy to back, looked very surprised', SG], [140, 9, 'babble', 'Babbles', '"ba-ba-ba" all morning', AR], [160, 12, 'mirror', 'Likes the mirror', '', AR],
    [176, 15, 'sitlean', 'Sits with a little help', 'Sits leaning on her hands for a few seconds', SG], [180, 8, 'tooth', 'First tooth', 'Bottom front tooth, felt it on the spoon', AR]])
    if (at(d, h) <= cut) entry('milestone', at(d, h), { key, title, age: ageAt(at(d, h)), note, by });

  // ----- Illness -----
  const rec = (t0, more, f = {}) => entry('illness', t0, { kind: more.kind, ...more, by: f.by || pick([AR, SG]), note: f.note || '' });
  // A fever after vaccines: temperatures every 4 h, paracetamol every 6.5 h. active = still going now: the last
  // temperature is over the check time ago and the last dose over 6 h ago, so both show as due.
  function fever(ill, vt, peak, dose, active, everyH = 4) {
    const s = vt + 4.5 * HOUR, f = { illnessId: ill, illnessName: 'Fever after the vaccines' };
    // Over: up to the peak, then back to normal. Still going: rising again, the last one the highest (so the
    // "Call your pediatrician" line, which reads the latest temperature, shows).
    const stop = active ? now - (everyH + 0.5) * HOUR : Infinity, times = [];
    for (let i = 0; i < 8 && s + i * 4 * HOUR <= stop; i++) times.push(s + i * 4 * HOUR);
    const k = times.length, over = [37.6, peak, L.r1(peak - 0.3), 37.9, 37.6, 37.4, 37.2, 36.9];
    const temps = active ? times.map((_, i) => (i === k - 1 ? peak : i === k - 2 ? L.r1(peak - 0.4) : i === 0 ? 37.6 : 37.9)) : over;
    const callAt = active ? k - 1 : 1;
    times.forEach((tt, i) => rec(tt, { kind: 'temp', tempC: temps[i], site: 'armpit', ...f }, i === callAt ? { note: 'Called the clinic: paracetamol as the doctor said', by: SG } : {}));
    for (let tt = s + 4 * HOUR + 10 * MIN, i = 0; i < 4 && tt <= (active ? now - 6 * HOUR : s + 24 * HOUR); tt += 6.5 * HOUR, i++)
      rec(tt, { kind: 'med', medName: 'Paracetamol infant syrup', dose, medId: 'demo-med-para', everyH: 6, ...f });
    out.illnesses.push(tag({ id: ill, name: 'Fever after the vaccines', symptoms: ['fever', 'fussy', 'sleepy'], tempEveryH: everyH,
      plan: [{ medId: 'demo-med-para', name: 'Paracetamol infant syrup', dose, everyH: 6, days: 2, remind: true, needed: true }], startDay: ymd(s), endDay: active ? '' : ymd(s + 30 * HOUR),
      note: active ? 'Fever after the vaccines yesterday' : 'Fever after the vaccines', askDoc: false, createdAt: s + 5 * MIN, by: AR }));
  }
  if (AGE === 63) fever('demo-ill-fever', vAt(2), 38.2, '2.5 ml', true);
  if (AGE > 63) fever('demo-ill-fever', vAt(2), 38.2, '2.5 ml', false);
  if (AGE === 120) fever('demo-ill-fever4', vAt(4), 39.1, '3.75 ml', true, 2);
  if (AGE >= 16) rec(at(16, 20), { kind: 'temp', tempC: 37.1, site: 'forehead', illnessId: '', illnessName: '' }, { note: 'Felt warm after the bath. Fine', by: SG }); // a quick check, no illness
  if (AGE === 184) rec(q15(vAt(6) + 6 * HOUR), { kind: 'temp', tempC: 37.5, site: 'armpit', illnessId: '', illnessName: '' }, { note: 'A bit warm after the vaccines, fine', by: AR });
  if (AGE > 146) { // a cold, with saline drops on a treatment plan, better after a week
    out.illnesses.push(tag({ id: 'demo-ill-cold', name: 'Cold', symptoms: ['nose', 'cough', 'Teething'], plan: [{ medId: 'demo-med-saline', name: 'Saline nose drops', dose: '2 drops each side', everyH: 4, days: 0, remind: false }],
      tempEveryH: 0, startDay: ymd(at(140, 9)), endDay: ymd(at(146, 18)), note: 'Runny nose and a little cough, sleeping badly', askDoc: false, createdAt: at(140, 9, 30), by: AR }));
    for (let d = 140; d <= 146; d++) for (const h of [7, 11, 15, 19]) rec(at(d, h, 5), { kind: 'med', medName: 'Saline nose drops', dose: '2 drops each side', medId: 'demo-med-saline', everyH: 4, illnessId: 'demo-ill-cold', illnessName: 'Cold' });
  }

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

  // ======================= Right now: the moments of the age loaded, timed from now =======================
  const lastOf = (type, f = () => true) => out.entries.filter(e => e.type === type && f(e)).sort((a, b) => b.start - a.start);
  if (AGE === 14) {
    entry('feed', now - 50 * MIN, { kind: 'left', end: null, open: true, by: AR }); // "Still feeding?" after 45 min
    const poo = lastOf('diaper', e => e.kind !== 'wet' && e.start >= at(AGE, 0))[0] || entry('diaper', now - 2 * HOUR, { kind: 'dirty', ...dtFields(AGE) });
    Object.assign(poo, { color: 'White', note: 'Pale or white poo', askDoc: true, askVisit: NEXT });
  }
  if (AGE === 63) {
    entry('sleep', now - 200 * MIN, { end: null, ...sleepFields(now - 200 * MIN, AGE), location: 'bassinet', by: SG }); // past the usual feed time
    pump(now - 205 * MIN, 115, '', 'room'); // the left bag stays out at room temperature: under 1 h left
    entry('pumpsession', now - 45 * MIN, { end: now - 27 * MIN, by: AR }); // stopped, never saved
    const br = lastOf('feed', e => e.kind === 'left' || e.kind === 'right');
    const y0 = at(AGE - 2, 0), y1 = at(AGE - 1, 0), t0 = at(AGE, 0); // sore the day before yesterday and yesterday: two days in a row
    const sore = [br.find(e => e.start >= y0 && e.start < y1), br.find(e => e.start >= y1 && e.start < t0)].filter(Boolean);
    sore.forEach((e, i) => Object.assign(e, { latch: 'sore', ...(i === 1 ? { askDoc: true, askVisit: NEXT, note: 'Sore again, cracked on the right' } : {}) }));
    br.filter(e => e.start >= y0 && !sore.includes(e)).slice(0, 4).forEach(e => { e.latch = pick(['good', 'shallow']); });
  }
  if (AGE === 120) {
    const b0 = now - 70 * MIN;
    entry('feed', b0, { kind: 'bottle', end: null, stoppedAt: b0 + 18 * MIN, ml: null, source: 'other', uses: [], targetMl: 150, preparedMl: 150, leftoverMl: null, window: L.timeWindow(b0), by: SG, ...FT.nut });
    pump(now - 62 * MIN, 100, 'Pumped at the park, very hot today', 'room', true); // 1 h limit in the heat
    const rash = lastOf('diaper', e => e.start >= now - 7 * L.DAY).filter((e, i) => i % 5 === 1).slice(0, 3);
    rash.forEach(e => { e.flags = [...new Set([...(e.flags || []), 'rash'])]; });
  }
  if (AGE === 184) entry('feed', now - 35 * MIN, { kind: 'left', end: now - 26 * MIN, open: true, by: AR }); // paused

  // ----- Milk stock at the end: one frozen bag defrosting since 3 hours ago, one defrosted with under 6 h left -----
  tidyFridge(now);
  const frozen = () => bags.filter(b => b.left > 0 && b.place === 'freezer').sort((a, b) => a.pumpedAt - b.pumpedAt);
  const thaw = frozen()[0];
  if (thaw) Object.assign(thaw, { place: 'thawed', thawedAt: now - 3 * HOUR, readyAt: null, usedEarly: false });
  const thawed = frozen()[0];
  if (thawed) Object.assign(thawed, { place: 'thawed', thawedAt: now - 32 * HOUR, readyAt: null, usedEarly: false });
  for (const b of bags) {
    const { forgotten, ...doc } = b;
    out.milk.push(tag({ ...doc, ...(b.discarded ? { discardedAt: b.discardedAt } : {}) }));
  }
  out.entries.push(nextV, ...toBook);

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
    if (e.end == null || e.end > now) continue;
    if (e.type === 'feed' || e.type === 'pump') mark(e.by, e.start, Math.min(e.end ?? e.start, e.start + 15 * MIN));
    else mark(e.by, e.start - 4 * MIN, e.start + 2 * MIN);
    if (e.type === 'sleep' && e.note && isNight(e.start)) mark(e.by === AR ? SG : AR, e.start - 40 * MIN, e.start); // bad nights: both up
  }
  out.awake = Object.values(marks).map(tag);

  // Pump-code counters, so the next real pump continues after the test codes.
  return { birth, babyName: BABY_NAME, out, counter: { L: seq.L, R: seq.R, LR: seq.LR }, day0, age: AGE };
}

// ---------- A second test baby ----------
// The same generator with other random numbers: a twin (same day) or a newborn next to an older one. Only what is the
// baby's own is kept (the milk, the supplies and the contacts are the first one's, shared). Ids start with demo-b2-.
export const BABY2 = { id: 'demo-baby2', name: 'Baby Two', char: '🐻' };
export const SECOND = [['', 'None'], ['twin', 'A twin'], ['new', 'A newborn (2 weeks)']];
export function makeSecond(now, age) {
  const { birth, out } = makeTestData(now, age, 1), HOUSE = ['pump', 'pumpsession', 'pumpwash', 'colostrum'];
  const own = ['entries', 'supplements', 'vaccines', 'allergies', 'illnesses'], kept = {};
  for (const c of own) kept[c] = out[c].filter(d => !HOUSE.includes(d.type));
  const ids = new Set(own.flatMap(c => kept[c].map(d => d.id)));
  const swap = v => (typeof v === 'string' ? ids.has(v) ? v.replace('demo-', 'demo-b2-') : v : Array.isArray(v) ? v.map(swap)
    : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [swap(k), swap(x)])) : v);
  for (const c of own) kept[c] = kept[c].map(d => ({ ...swap(d), ...(d.uses ? { uses: [] } : {}), baby: BABY2.id })); // its bottles took nothing from the shared bags
  for (const c of ['medicines', 'contacts', 'diapertypes', 'formulatypes']) kept[c] = out[c]; // shared: the same documents, only the missing ones are written
  return { birth, out: kept };
}

// Collections that hold test records (Remove looks in each for demo: true).
export const COLLECTIONS = ['entries', 'milk', 'supplements', 'vaccines', 'medicines', 'allergies', 'illnesses', 'contacts', 'supplies', 'awake', 'diapertypes', 'formulatypes'];
// Feature switches turned on while the test baby is loaded (everything except Solid food, which is on at 6 months).
export const TEST_ON = ['breast', 'bottle', 'pumping', 'colostrum', 'milkstock', 'sleep', 'diaper', 'tummy', 'play', 'contacts', 'supplies', 'supplement', 'growth', 'visits',
  'vaccines', 'illness', 'cabinet', 'milestones', 'allergies', 'bath', 'massage', 'nails', 'face', 'earnose', 'cord', 'stats', 'rhythm', 'nights', 'pedreport', 'solid'];
export const onFor = age => Object.fromEntries(TEST_ON.map(k => [k, k !== 'solid' || age >= 170]));
