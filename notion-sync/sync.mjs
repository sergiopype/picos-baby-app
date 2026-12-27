// Copies new and changed entries from the app's database into Notion.
// Runs every hour on GitHub (see .github/workflows/notion-sync.yml). No packages needed.
//
// How it stays correct:
// - Every app write stamps "syncedAt" with the server's clock. This job remembers the last
//   syncedAt it copied (families/<id>/meta/notion) and only asks for newer changes.
// - When it creates a Notion page it writes the page ID back onto the entry, so later edits
//   update that same page and deletes move it to Notion's trash. Running it twice is harmless.
// - Feeds (breast or bottle) and sleeps that are still running are skipped; they're copied once stopped.

// A prescribed medicine's instructions (visit rx[].how), same words as the app: "2.5 ml · every 6 h · 5 days".
const TIMES = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', night: 'Night' };
function howLine(h) {
  if (!h) return '';
  return [h.dose, h.everyH ? `every ${h.everyH} h` : (h.times || []).map(t => TIMES[t]).filter(Boolean).join(', '), h.other,
    h.whenNeeded ? 'only when needed' : h.untilBetter ? 'until better' : h.days ? `${h.days} day${h.days === 1 ? '' : 's'}` : '',
    h.maxDay ? `max ${h.maxDay} a day` : '', h.food === 'with' ? 'with food' : h.food === 'before' ? 'before food' : '']
    .map(x => String(x || '').trim()).filter(Boolean).join(' · ');
}
const env = k => { const v = process.env[k]; if (!v) throw new Error(`Missing setting ${k}`); return v; };
const PROJECT = env('FIREBASE_PROJECT_ID');
const API_KEY = process.env.FIREBASE_API_KEY || '';
const FAMILY = env('FAMILY_ID');
const NOTION_TOKEN = env('NOTION_TOKEN');
const FS = (process.env.FIRESTORE_BASE || 'https://firestore.googleapis.com') + `/v1/projects/${PROJECT}/databases/(default)/documents`;
const NOTION = process.env.NOTION_BASE || 'https://api.notion.com';

// Notion data sources inside the "Picos Baby App" page.
const DS = {
  feed: '420f1d38-5f63-8105-9508-000ba7459a77',
  diaper: '420f1d38-5f63-8145-a838-000b54a1d810',
  sleep: '420f1d38-5f63-814a-ab7b-000b67b7af62',
  contact: '420f1d38-5f63-81c8-acd7-000b249f81a9',
  pump: '422f1d38-5f63-8111-bcef-000b1d389622',
  milk: '422f1d38-5f63-81a2-95af-000b2ddeb25b',
  supplement: '42af1d38-5f63-817d-b194-000b27cc41c7',
  growth: '42af1d38-5f63-819e-b20d-000be82bc619',
  care: '42cf1d38-5f63-81ea-b8c4-000b8838807d', // 🛁 Baby care: bath, massage, nails
  vaccine: '42cf1d38-5f63-8117-a704-000bd1e4463e', // 💉 Vaccines: each vaccine given
  tummy: '42cf1d38-5f63-810d-b9d2-000b5246208a', // 🧸 Tummy Time: each session
  visit: '42cf1d38-5f63-813d-af39-000babd354b9', // 🩺 Doctor Visits
  illness: '42cf1d38-5f63-8130-907a-000b5c2d6097', // 🤒 Illness
  milestone: '42cf1d38-5f63-812d-98cc-000b4ee38cad', // ⭐ Milestones
  solid: '42df1d38-5f63-819c-9e6d-000bad951514', // 🥣 Solids: each meal
};

const sleep = ms => new Promise(r => setTimeout(r, ms));
const key = API_KEY ? `key=${API_KEY}` : '';
const base = `${FS}/families/${FAMILY}`;

// ---------- Firestore REST helpers ----------
function fromValue(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return Object.fromEntries(Object.entries(v.mapValue.fields || {}).map(([k, x]) => [k, fromValue(x)]));
  return null;
}
const fromDoc = d => Object.fromEntries(Object.entries(d.fields || {}).map(([k, v]) => [k, fromValue(v)]));

async function fs(method, path, body) {
  const url = `${base}${path}${path.includes('?') ? '&' : '?'}${key}`;
  const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  if (!r.ok) throw new Error(`Firestore ${method} ${path}: ${r.status} ${await r.text()}`);
  return r.json();
}

// The cursor is "<syncedAt>|<document name>" (older runs saved the time alone). Many records can share one syncedAt (a
// batch write stamps them all the same), so the next page starts right after the last record copied, not after its time:
// with the time alone, records sharing the time of a page's 500th record were skipped.
async function changedSince(collectionId, cursor) {
  const [at, name] = (cursor || '').split('|');
  const q = { from: [{ collectionId }], limit: 500,
    orderBy: [{ field: { fieldPath: 'syncedAt' }, direction: 'ASCENDING' }, { field: { fieldPath: '__name__' }, direction: 'ASCENDING' }] };
  if (at && name) q.startAt = { values: [{ timestampValue: at }, { referenceValue: name }], before: false };
  else if (at) q.where = { fieldFilter: { field: { fieldPath: 'syncedAt' }, op: 'GREATER_THAN', value: { timestampValue: at } } };
  const res = await fs('POST', ':runQuery', { structuredQuery: q });
  return res.filter(x => x.document).map(x => ({ ...fromDoc(x.document), id: x.document.name.split('/').pop(), _cursor: `${fromDoc(x.document).syncedAt}|${x.document.name}` }));
}

const setField = (path, field, value) =>
  fs('PATCH', `${path}?updateMask.fieldPaths=${field}`, { fields: { [field]: { stringValue: value } } });

// ---------- Notion helpers ----------
async function notion(method, path, body, tries = 4) {
  for (let i = 0; ; i++) {
    const r = await fetch(NOTION + path, { method, ...(body && { body: JSON.stringify(body) }), headers: {
      authorization: `Bearer ${NOTION_TOKEN}`, 'notion-version': '2025-09-03', 'content-type': 'application/json' } });
    if (r.ok) { await sleep(350); return r.json(); } // Notion allows ~3 requests a second
    if ((r.status === 429 || r.status >= 500) && i < tries) { await sleep(1000 * 2 ** i); continue; }
    throw new Error(`Notion ${method} ${path}: ${r.status} ${await r.text()}`);
  }
}

const txt = s => ({ rich_text: s ? [{ text: { content: String(s).slice(0, 2000) } }] : [] });
const title = s => ({ title: [{ text: { content: s } }] });
const sel = s => ({ select: s ? { name: s } : null });
// The parents' own sleep places, covers and sounds are stored by name (Sleep settings); Notion options can't hold commas.
const own = v => (v ? String(v).replace(/,/g, ' ').slice(0, 100) : null);
const num = n => ({ number: n ?? null });
const date = ms => ({ date: ms ? { start: new Date(ms).toISOString() } : null });
const day = ymd => ({ date: ymd ? { start: ymd } : null }); // a calendar day, "2027-01-05"
const who = by => sel(by === 'Sergio' || by === 'Ana Rita' ? by : null);
const mins = e => Math.round((e.end - e.start) / 60000);
const fmtDur = m => (m >= 60 ? `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')}` : `${m} min`);

// Sleep details: app value -> Notion option (same labels as the app).
const SLEEP = {
  period: { day: 'Day', night: 'Night' },
  cover: { swaddle: 'Swaddle', sleeping_bag: 'Sleeping bag', blanket: 'Blanket' },
  location: { bassinet: 'Bedside bassinet', crib: 'Crib', cot: 'Cot', other: 'Other' },
  sound: { silence: 'Silence', white_noise: 'White noise', music: 'Music' },
};

const SIDE = { left: 'Left', right: 'Right', both: 'Both' }; // both = Left + Right combined in shared bags
const PLACE = { room: 'Room temp', fridge: 'Fridge', freezer: 'Freezer', thawed: 'Thawed' };
const CONTAINER = { bag: 'Bag', bottle: 'Bottle', syringe: 'Syringe', collector: 'Collector', other: 'Other' }; // last three: colostrum
const SOURCE = { breast: 'Breast milk', other: 'Formula', formula: 'Formula' }; // shown as Formula again since Dec 2026 (Other in Nov 2026)
const WINDOW = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' };

// Same rules as the app (app/js/logic.js): room 4 h, fridge 4 days, freezer 6 months, thawed 24 h.
function milkExpiry(p) {
  if (p.place === 'room') return p.pumpedAt + 4 * 3600e3;
  if (p.place === 'thawed') return (p.thawedAt ?? Date.now()) + 24 * 3600e3;
  if (p.place === 'freezer') { const d = new Date(p.pumpedAt); d.setMonth(d.getMonth() + 6); return d.getTime(); }
  if (p.colostrum) return p.pumpedAt + (p.fridgeHours || 48) * 3600e3; // colostrum: 48 h unless changed in Colostrum settings
  return p.pumpedAt + 4 * 86400e3;
}

// Records logged afterwards (✍️ Manual input, the app's "+ Past record") say so at the start of their Notes.
function entryToNotion(e) {
  const r = entryProps(e);
  if (e.manual && r?.props && 'Notes' in r.props) r.props.Notes = txt(['✍️ Manual input', e.note].filter(Boolean).join(' · '));
  return r;
}
function entryProps(e) {
  // 🍯 Colostrum goes to the Pump table (Notes say Colostrum; codes start with C).
  if (e.type === 'colostrum') {
    const put = [...(e.topUps || []).map(t => `added ${t.ml} ml to ${t.code}`), ...(e.code && !(e.topUps || []).length ? [e.code] : [])].join(', ');
    return { ds: DS.pump, props: { Code: title(e.code || `${SIDE[e.kind]} · colostrum`), Time: date(e.start), Side: sel(SIDE[e.kind]),
      'Amount (ml)': num(Math.round((e.ml || 0) * 10) / 10), Bags: txt((e.combined ? `Combined Left + Right ${e.combinedMl} ml: ` : '') + put),
      'Logged by': who(e.by), Notes: txt(['🍯 Colostrum', e.note].filter(Boolean).join(' · ')) } };
  }
  if (e.type === 'pump') {
    const bags = e.bags || [];
    // Combined bags hold both sides' milk: each side's row counts its share, so the rows still add up.
    const share = e.combined && e.combinedMl > 0 ? (e.ml || 0) / e.combinedMl : 1;
    const sum = place => bags.length ? Math.round(share * bags.filter(b => b.place === place).reduce((a, b) => a + (b.ml || 0), 0)) : (place === 'fridge' ? e.fridgeMl : place === 'freezer' ? e.freezerMl : 0) || 0;
    return { ds: DS.pump, props: { Code: title(e.code || `${SIDE[e.kind]} · not stored`), Time: date(e.start), Side: sel(SIDE[e.kind]),
      'Duration (min)': num(e.end > e.start ? mins(e) : null),
      'Amount (ml)': num(e.ml), 'Room temp (ml)': num(sum('room')), 'Fridge (ml)': num(sum('fridge')), 'Freezer (ml)': num(sum('freezer')),
      Bags: txt((e.combined ? `Combined Left + Right ${e.combinedMl} ml: ` : '') + bags.map(b => `${b.code} ${PLACE[b.place]} ${CONTAINER[b.container] || ''} ${b.ml} ml`.replace('  ', ' ')).join(', ')),
      'Logged by': who(e.by), Notes: txt(e.note) } };
  }
  if (e.type === 'feed') {
    const breast = e.kind === 'left' || e.kind === 'right';
    const timedBottle = e.kind === 'bottle' && e.preparedMl != null; // bottles with a timer (Nov 2026 on)
    const type = { left: 'Breast L', right: 'Breast R', bottle: 'Bottle', pump: 'Pump', colostrum: 'Colostrum' }[e.kind];
    const name = breast ? `${e.kind === 'left' ? 'Left' : 'Right'} breast · ${fmtDur(mins(e))}` : `${{ bottle: 'Bottle', colostrum: 'Colostrum' }[e.kind] || 'Pumped'} · ${Math.round((e.ml || 0) * 10) / 10} ml`;
    return { ds: DS.feed, props: { Entry: title(name), Time: date(e.start), Type: sel(type),
      'Duration (min)': num(breast || timedBottle ? mins(e) : null), 'Amount (ml)': num(breast ? null : e.kind === 'colostrum' ? Math.round((e.ml || 0) * 10) / 10 : e.ml), 'Logged by': who(e.by), Notes: txt(e.note),
      ...(e.kind === 'bottle' && { Source: sel(SOURCE[e.source]), 'Milk used': txt((e.uses || []).map(u => `${u.code} (${u.ml} ml)`).join(', ')) }),
      // "Formula used" (Dec 2026): only when the bottle has one, so the column is only needed once it's used; a formula
      // deleted in the app leaves fname '' and the column is emptied.
      ...(e.kind === 'bottle' && typeof e.fname === 'string' && { Formula: txt(e.fname) }),
      ...(e.kind === 'colostrum' && { 'Milk used': txt((e.uses || []).map(u => `${u.code} (${Math.round(u.ml * 10) / 10} ml)`).join(', ') + (e.givenWith ? ` · by ${e.givenWith}` : '')) }),
      ...(timedBottle && { 'Target (ml)': num(e.targetMl), 'Prepared (ml)': num(e.preparedMl), 'Left over (ml)': num(e.leftoverMl ?? 0),
        'Time of day': sel(WINDOW[e.window]), End: date(e.end) }) } };
  }
  if (e.type === 'supplement') {
    return { ds: DS.supplement, props: { Entry: title(`${e.name || 'Supplement'}${e.dose ? ` · ${e.dose}` : ''}`), Time: date(e.start),
      Supplement: txt(e.name), Dose: txt(e.dose), 'Logged by': who(e.by), Notes: txt(e.note) } };
  }
  if (e.type === 'growth') {
    const parts = [e.weightG != null && `${(e.weightG / 1000).toFixed(2)} kg`, e.lengthCm != null && `${e.lengthCm} cm`, e.headCm != null && `head ${e.headCm} cm`].filter(Boolean);
    return { ds: DS.growth, props: { Entry: title(parts.join(' · ') || 'Growth'), Date: date(e.start),
      'Weight (kg)': num(e.weightG != null ? e.weightG / 1000 : null), 'Length (cm)': num(e.lengthCm), 'Head (cm)': num(e.headCm),
      Place: sel({ clinic: 'Clinic', home: 'Home' }[e.place]), 'Logged by': who(e.by), Notes: txt(e.note) } };
  }
  if (e.type === 'visit') {
    const kind = { checkup: 'Check-up', sick: 'Sick visit', vaccines: 'Vaccines', other: 'Other' }[e.kind];
    return { ds: DS.visit, props: { Entry: title(e.title || kind || 'Visit'), Date: date(e.start), Type: sel(kind), Doctor: txt(e.doctor),
      'Next appointment': day(e.nextDate), 'Logged by': who(e.by),
      Notes: txt([e.location && `At ${e.location}`, e.start > Date.now() && (e.confirmed ? 'Confirmed' : 'Planned'), e.note,
        (e.rx || []).filter(r => r && r.name).length && `Prescribed: ${e.rx.filter(r => r && r.name).map(r => r.name + (howLine(r.how) ? ` (${howLine(r.how)})` : '')).join(', ')}`].filter(Boolean).join(' · ')) } };
  }
  if (e.type === 'illness') {
    const temp = e.kind === 'temp', SITE = { armpit: 'Armpit', ear: 'Ear', forehead: 'Forehead', rectal: 'Rectal' };
    return { ds: DS.illness, props: { Entry: title(temp ? `${Number(e.tempC).toFixed(1)} °C` : `${e.medName || 'Medicine'}${e.dose ? ` · ${e.dose}` : ''}`),
      Time: date(e.start), Type: sel(temp ? 'Temperature' : 'Medicine'), Illness: txt(e.illnessName),
      'Temperature (°C)': num(temp ? e.tempC : null), Measured: sel(temp ? SITE[e.site] : null),
      Medicine: txt(temp ? '' : e.medName), Dose: txt(temp ? '' : e.dose), 'Logged by': who(e.by), Notes: txt(e.note) } };
  }
  if (e.type === 'milestone') {
    return { ds: DS.milestone, props: { Entry: title(e.title || 'Milestone'), Date: date(e.start), Age: txt(e.age), 'Logged by': who(e.by), Notes: txt(e.note) } };
  }
  if (e.type === 'solid') {
    const foods = (e.foods || []).map(f => f.name), fresh = (e.foods || []).filter(f => f.isNew).map(f => f.name);
    const AMOUNT = { taste: 'Taste', spoons: 'Few spoons', half: 'Half', most: 'Most', all: 'All' }, LIKED = { loved: 'Loved', ok: 'OK', refused: 'Refused' };
    const REACTION = { rash: 'Rash', vomit: 'Vomiting', swelling: 'Swelling', diarrhoea: 'Diarrhoea', other: 'Other' };
    return { ds: DS.solid, props: { Entry: title(foods.join(', ') || 'Solid food'), Time: date(e.start), Foods: txt(foods.join(', ')), 'New foods': txt(fresh.join(', ')),
      Amount: sel(AMOUNT[e.amount]), Liked: sel(LIKED[e.liked]), Reaction: txt([...(e.reactions || []).map(r => REACTION[r] || r), e.reactionNote].filter(Boolean).join(', ')),
      'Logged by': who(e.by), Notes: txt(e.note) } };
  }
  if (e.type === 'tummy') {
    return { ds: DS.tummy, props: { Entry: title(`Tummy time · ${fmtDur(mins(e))}`), Start: date(e.start), End: date(e.end), Minutes: num(mins(e)),
      'Logged by': who(e.by), Notes: txt(e.note) } };
  }
  if (e.type === 'vaccine') {
    return { ds: DS.vaccine, props: { Entry: title(`${e.name || 'Vaccine'} given`), Date: date(e.start), Vaccine: txt(e.name),
      Place: sel({ clinic: 'Clinic', home: 'Home' }[e.place]), 'Logged by': who(e.by), Notes: txt(e.note) } };
  }
  if (e.type === 'care') {
    const care = { bath: 'Bath', massage: 'Massage', nails: 'Nails', face: 'Face', earnose: 'Ear and nose', cord: 'Cord care', cordoff: 'Cord fell off' }[e.kind] || (String(e.kind || '').startsWith('own:') ? own(e.name || 'Own care') : undefined); // your own care items keep their name
    return { ds: DS.care, props: { Entry: title(care === 'Nails' ? 'Nails trimmed' : care === 'Face' ? 'Face cleaned' : care || 'Baby care'), Time: date(e.start), Care: sel(care),
      'Logged by': who(e.by), Notes: txt(e.note) } };
  }
  // Play (gas relief legs, contrast cards, rattle…) goes to the Baby care table too, Care = "Play".
  if (e.type === 'play') {
    const PLAY = { gas: 'Gas relief legs', contrast: 'Contrast cards', rattle: 'Rattle', ribbons: 'Ribbons', mobile: 'Crib mobile', mirror: 'Mirror play' };
    return { ds: DS.care, props: { Entry: title(PLAY[e.kind] || (e.kind ? String(e.kind) : 'Play')), Time: date(e.start), Care: sel('Play'), 'Logged by': who(e.by), Notes: txt(e.note) } };
  }
  if (e.type === 'diaper') {
    const kind = { wet: 'Wet', dirty: 'Dirty', both: 'Both' }[e.kind];
    const flags = (e.flags || []).map(f => ({ accident: 'Accident', leak: 'Leak', rash: 'Rash', blowout: 'Blowout', marks: 'Red marks' }[f] || f));
    // "Diaper used" (brand and size) only when the record has one, so the column is only needed once it's used.
    // A type deleted in the app leaves dbrand '' on its records: the column is emptied.
    const used = typeof e.dbrand === 'string' ? { 'Diaper used': txt(e.dbrand ? `${e.dbrand}${e.dline ? ` ${e.dline}` : ''} · Size ${e.dsize}` : '') } : {};
    return { ds: DS.diaper, props: { Entry: title(`${kind}${e.color ? ` · ${e.color}` : ''}${flags.length ? ` · ${flags.join(', ')}` : ''}`), Time: date(e.start), Kind: sel(kind),
      Color: sel(e.color), 'Logged by': who(e.by), Notes: txt(e.note), ...used } };
  }
  return { ds: DS.sleep, props: { Entry: title(`Sleep · ${fmtDur(mins(e))}`), Start: date(e.start), End: date(e.end),
    'Logged by': who(e.by), Notes: txt(e.note),
    'Day/Night': sel(SLEEP.period[e.period]), Cover: sel(SLEEP.cover[e.cover] || own(e.cover)), Location: sel(SLEEP.location[e.location] || own(e.location)),
    Sound: sel(SLEEP.sound[e.sound] || own(e.sound)), 'Night light': { checkbox: !!e.nightLight },
    'Room temp (°C)': num(typeof e.tempC === 'number' ? e.tempC : null) } };
}

function milkToNotion(p) {
  const status = p.discarded ? 'Discarded' : (p.left ?? 0) <= 0 ? 'Used' : 'In stock';
  const r1 = n => Math.round(n * 10) / 10;
  return { ds: DS.milk, props: { Code: title(p.code || '?'), Side: sel(SIDE[p.side]), Place: sel(PLACE[p.place]), Container: sel(CONTAINER[p.container]), Status: sel(status),
    Pumped: date(p.pumpedAt), Expires: date(milkExpiry(p)), 'Amount (ml)': num(p.colostrum ? r1(p.ml) : p.ml), 'Left (ml)': num(Math.max(0, p.colostrum ? r1(p.left ?? 0) : p.left ?? 0)),
    'Logged by': who(p.by), Notes: txt(p.colostrum ? ['🍯 Colostrum', p.otherName, p.note].filter(Boolean).join(' · ') : p.note) } };
}

function contactToNotion(c) {
  return { ds: DS.contact, props: { Name: title(c.name || 'Unnamed'), Role: sel(c.role), Phone: { phone_number: c.phone || null },
    Email: { email: c.email || null }, 'When to call': txt(c.when),
    Notes: txt([c.location && `📍 ${c.location}`, c.note].filter(Boolean).join('\n')) } }; // 📍 Location (Dec 10) rides in Notes
}

// ---------- More than one baby ----------
// With one baby nothing changes. From the second baby on, each record of a baby says whose it is in a "Baby" column,
// which this job adds to a Notion database the first time it's needed. If Notion refuses the column, the name goes in
// front of the record's title instead. Milk, pumping and contacts belong to the household: no name.
const HOUSE = new Set(['pump', 'colostrum']);
let babies = null; // baby id ('' = the first one) -> name; null = only one baby
async function loadBabies() {
  const more = await fs('GET', '/babies?pageSize=50').then(r => (r.documents || []).map(d => ({ ...fromDoc(d), id: d.name.split('/').pop() })));
  const real = more.filter(b => !b.demo);
  if (!real.length) return null;
  const first = await fs('GET', '/meta/baby').then(fromDoc).catch(() => ({}));
  return new Map([['', first.name || 'Baby'], ...real.map(b => [b.id, b.name || 'Baby'])]);
}
const hasColumn = new Map(); // data source -> true once its Baby column is there, false when Notion refused it
async function babyColumn(ds) {
  if (!hasColumn.has(ds)) hasColumn.set(ds, await (async () => {
    try {
      const { properties = {} } = await notion('GET', `/v1/data_sources/${ds}`);
      if (properties.Baby) return properties.Baby.type === 'select';
      await notion('PATCH', `/v1/data_sources/${ds}`, { properties: { Baby: { select: {} } } });
      return true;
    } catch (e) { console.log(`No Baby column (${e.message.slice(0, 80)}): the name goes in the title`); return false; }
  })());
  return hasColumn.get(ds);
}
async function addBaby(it, ds, props) {
  if (!babies || HOUSE.has(it.type)) return props;
  const name = babies.get(it.baby || '') || 'Baby';
  if (await babyColumn(ds)) return { ...props, Baby: sel(own(name)) };
  const k = Object.keys(props).find(x => props[x]?.title);
  return k ? { ...props, [k]: title(`${name} · ${props[k].title[0].text.content}`) } : props;
}

// ---------- One collection ----------
async function syncCollection(collectionId, toNotion, isReady, state) {
  const cursorField = `${collectionId}Cursor`;
  let done = 0, skipped = 0, demo = 0, gone = 0;
  // Pages of 500 changes, until there are none left (at most 20 pages a run: the rest waits for the next hour).
  for (let page = 0; page < 20; page++) {
    const items = await changedSince(collectionId, state[cursorField]);
    let unsaved = false;
    for (const it of items) {
      if (it.demo) {
        // 🧪 Test baby records (Settings → Test baby) never go to Notion. Only the cursor moves (saved once below).
        demo++; state[cursorField] = it._cursor; unsaved = true;
        continue;
      }
      if (it.deleted) {
        if (it.notionId) await notion('PATCH', `/v1/pages/${it.notionId}`, { in_trash: true });
        gone++;
      } else if (!isReady(it)) {
        skipped++;
      } else {
        const { ds, props: plain } = toNotion(it), props = collectionId === 'entries' ? await addBaby(it, ds, plain) : plain;
        if (it.notionId) {
          await notion('PATCH', `/v1/pages/${it.notionId}`, { properties: props, in_trash: false });
        } else {
          const page = await notion('POST', '/v1/pages', { parent: { type: 'data_source_id', data_source_id: ds }, properties: props });
          await setField(`/${collectionId}/${it.id}`, 'notionId', page.id);
        }
        done++;
      }
      // Move the cursor after each item, so a crash halfway never skips anything.
      state[cursorField] = it._cursor;
      await setField('/meta/notion', cursorField, it._cursor);
      unsaved = false;
    }
    if (unsaved) await setField('/meta/notion', cursorField, state[cursorField]);
    if (items.length < 500) break;
  }
  console.log(`${collectionId}: ${done} copied, ${skipped} still running, ${gone} deletions${demo ? `, ${demo} test records skipped` : ''}`);
}

const state = await fs('GET', '/meta/notion').then(fromDoc).catch(() => ({}));
const hasTimer = e => e.type === 'sleep' || e.type === 'tummy' || (e.type === 'feed' && (e.kind === 'left' || e.kind === 'right' || e.kind === 'bottle'));
// Pump sessions are only the timer; the Left/Right pump records made from them are what gets copied.
// Questions written straight into the Doctor visits question list stay in the app (they're not a record of the baby).
// "Colostrum is gone" is a switch in the app, not a record of the baby: it stays in the app too.
const entryReady = e => e.type !== 'pumpsession' && e.type !== 'question' && !(e.type === 'colostrum' && e.kind === 'done') && typeof e.start === 'number' && (!hasTimer(e) || e.end != null);
babies = await loadBabies();
await syncCollection('entries', entryToNotion, entryReady, state);
await syncCollection('contacts', contactToNotion, c => !!c.name, state);
await syncCollection('milk', milkToNotion, p => typeof p.pumpedAt === 'number' && !!p.code, state);
console.log('Notion copy up to date.');
