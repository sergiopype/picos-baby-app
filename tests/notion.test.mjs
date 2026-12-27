// Tests the Notion copy job against the local database and a fake Notion server.
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc, serverTimestamp } from 'firebase/firestore';

const SCHEMA = { // property names and options from Sergio's Notion databases
  '420f1d38-5f63-8105-9508-000ba7459a77': { Entry: 0, Time: 0, Type: ['Breast L', 'Breast R', 'Bottle', 'Pump', 'Colostrum' /* Notion adds it on first use */], 'Duration (min)': 0, 'Amount (ml)': 0, 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0,
    Source: ['Breast milk', 'Other', 'Formula'], 'Milk used': 0, 'Target (ml)': 0, 'Prepared (ml)': 0, 'Left over (ml)': 0, 'Time of day': ['Morning', 'Afternoon', 'Evening'], End: 0 },
  '422f1d38-5f63-8111-bcef-000b1d389622': { Code: 0, Time: 0, Side: ['Left', 'Right'], 'Duration (min)': 0, 'Amount (ml)': 0, 'Room temp (ml)': 0, 'Fridge (ml)': 0, 'Freezer (ml)': 0, Bags: 0, 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0 },
  '422f1d38-5f63-81a2-95af-000b2ddeb25b': { Code: 0, Side: ['Left', 'Right', 'Both'], Place: ['Room temp', 'Fridge', 'Freezer', 'Thawed'], Container: ['Bag', 'Bottle', 'Syringe', 'Collector', 'Other' /* colostrum: Notion adds them on first use */], Status: ['In stock', 'Used', 'Discarded'],
    Pumped: 0, Expires: 0, 'Amount (ml)': 0, 'Left (ml)': 0, 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0 },
  '420f1d38-5f63-8145-a838-000b54a1d810': { Entry: 0, Time: 0, Kind: ['Wet', 'Dirty', 'Both'], Color: ['Yellow', 'Green', 'Brown', 'Black', 'Red', 'White'], 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0, 'Diaper used': 0 /* text, added Dec 13 */ },
  '420f1d38-5f63-814a-ab7b-000b67b7af62': { Entry: 0, Start: 0, End: 0, 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0,
    'Day/Night': ['Day', 'Night'], Cover: ['Swaddle', 'Sleeping bag', 'Blanket'], Location: ['Bedside bassinet', 'Crib', 'Cot', 'Other'],
    Sound: ['Silence', 'White noise', 'Music'], 'Night light': 0, 'Room temp (°C)': 0 },
  '42af1d38-5f63-817d-b194-000b27cc41c7': { Entry: 0, Time: 0, Supplement: 0, Dose: 0, 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0 },
  '42cf1d38-5f63-81ea-b8c4-000b8838807d': { Entry: 0, Time: 0, Care: ['Bath', 'Massage', 'Nails', 'Face', 'Ear and nose', 'Cord care', 'Cord fell off', 'Play'] /* the last five: Notion adds them on first use */, 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0 },
  '42cf1d38-5f63-812d-98cc-000b4ee38cad': { Entry: 0, Date: 0, Age: 0, 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0 },
  '42df1d38-5f63-819c-9e6d-000bad951514': { Entry: 0, Time: 0, Foods: 0, 'New foods': 0, Amount: ['Taste', 'Few spoons', 'Half', 'Most', 'All'], Liked: ['Loved', 'OK', 'Refused'], Reaction: 0, 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0 },
  '42cf1d38-5f63-8130-907a-000b5c2d6097': { Entry: 0, Time: 0, Type: ['Temperature', 'Medicine'], Illness: 0, 'Temperature (°C)': 0, Measured: ['Armpit', 'Ear', 'Forehead', 'Rectal'], Medicine: 0, Dose: 0, 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0 },
  '42cf1d38-5f63-813d-af39-000babd354b9': { Entry: 0, Date: 0, Type: ['Check-up', 'Sick visit', 'Vaccines', 'Other'], Doctor: 0, 'Next appointment': 0, 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0 },
  '42cf1d38-5f63-810d-b9d2-000b5246208a': { Entry: 0, Start: 0, End: 0, Minutes: 0, 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0 },
  '42cf1d38-5f63-8117-a704-000bd1e4463e': { Entry: 0, Date: 0, Vaccine: 0, Place: ['Clinic', 'Home'], 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0 },
  '42af1d38-5f63-819e-b20d-000be82bc619': { Entry: 0, Date: 0, 'Weight (kg)': 0, 'Length (cm)': 0, 'Head (cm)': 0, Place: ['Clinic', 'Home'], 'Logged by': ['Sergio', 'Ana Rita'], Notes: 0 },
  '420f1d38-5f63-81c8-acd7-000b249f81a9': { Name: 0, Role: ['Pediatrician', 'Hospital', 'Emergency', 'Nurse line', 'Pharmacy', 'Family', 'Babysitter', 'Other'], Phone: 0, Email: 0, 'When to call': 0, Notes: 0 },
};
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const REFUSES = '42cf1d38-5f63-812d-98cc-000b4ee38cad', schemaEdits = []; // Milestones: this Notion says no to a new column
const pages = {}; let n = 0; const problems = [];
function validate(ds, props) {
  const sch = SCHEMA[ds];
  for (const [k, v] of Object.entries(props)) {
    if (!(k in sch)) problems.push(`unknown property ${k}`);
    else if (Array.isArray(sch[k]) && v.select && !sch[k].includes(v.select.name)) problems.push(`bad option ${k}=${v.select.name}`);
  }
}
const server = http.createServer((req, res) => {
  let body = ''; req.on('data', c => body += c); req.on('end', () => {
    const b = JSON.parse(body || '{}');
    if (req.headers['notion-version'] !== '2025-09-03' || !req.headers.authorization) problems.push('bad headers');
    if (req.method === 'POST' && req.url === '/v1/pages') {
      validate(b.parent.data_source_id, b.properties);
      const id = 'page' + (++n); pages[id] = { ds: b.parent.data_source_id, props: b.properties, trash: false };
      res.end(JSON.stringify({ id }));
    } else if (req.url.startsWith('/v1/data_sources/')) {
      const ds = req.url.split('/').pop();
      if (req.method === 'PATCH' && ds === REFUSES) { res.statusCode = 403; return res.end('{}'); }
      if (req.method === 'PATCH') { schemaEdits.push(ds); for (const k in b.properties) SCHEMA[ds][k] = 0; }
      res.end(JSON.stringify({ id: ds, properties: Object.fromEntries(Object.keys(SCHEMA[ds]).map(k => [k, { type: k === 'Baby' ? 'select' : 'other' }])) }));
    } else if (req.method === 'PATCH') {
      const id = req.url.split('/').pop(); const p = pages[id];
      if (b.properties) { validate(p.ds, b.properties); p.props = b.properties; }
      if ('in_trash' in b) p.trash = b.in_trash;
      res.end(JSON.stringify({ id }));
    } else { res.statusCode = 404; res.end('{}'); }
  });
}).listen(5999);

const app = initializeApp({ projectId: 'demo-picos', apiKey: 'demo' });
const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
const FAMILY = 'notiontest' + Date.now() + 'xxxxxxxxxx';
const put = (c, id, f) => setDoc(doc(db, 'families', FAMILY, c, id), { ...f, syncedAt: serverTimestamp() }, { merge: true });
const now = Date.now();
await put('entries', 'f1', { type: 'feed', kind: 'left', start: now - 30 * 60e3, end: now - 15 * 60e3, by: 'Sergio', note: 'good latch' });
await put('entries', 'f2', { type: 'feed', kind: 'bottle', start: now - 10 * 60e3, end: now - 10 * 60e3, ml: 90, by: 'Ana Rita',
  source: 'breast', uses: [{ id: 'm1', code: 'BPL-001', ml: 50 }, { id: 'm2', code: 'BPL-001-F', ml: 40 }] });
await put('entries', 'p1', { type: 'pump', kind: 'left', start: now - 2 * 3600e3, end: now - 2 * 3600e3, ml: 100, code: 'BPL-001', seq: 1,
  fridgeMl: 50, freezerMl: 50, portions: ['m1', 'm2'], by: 'Ana Rita', note: 'evening' });
await put('entries', 'ps1', { type: 'pumpsession', start: now - 3600e3, end: now - 3000e3, by: 'Ana Rita' }); // timer only: never copied
await put('entries', 'p2', { type: 'pump', kind: 'right', start: now - 3600e3, end: now - 3600e3 + 18 * 60e3, ml: 90, code: 'R-002', seq: 2, by: 'Ana Rita',
  bags: [{ code: 'R-002-1', place: 'fridge', container: 'bag', ml: 40 }, { code: 'R-002-2', place: 'fridge', container: 'bottle', ml: 30 }, { code: 'R-002-A', place: 'room', container: 'bottle', ml: 20 }] });
await put('milk', 'm3', { code: 'R-002-A', side: 'right', place: 'room', container: 'bottle', ml: 20, left: 20, pumpedAt: now - 3600e3 + 18 * 60e3, by: 'Ana Rita', deleted: false, discarded: false });
await put('milk', 'm1', { code: 'BPL-001', side: 'left', place: 'fridge', ml: 50, left: 50, pumpedAt: now - 2 * 3600e3, by: 'Ana Rita', deleted: false, discarded: false });
await put('milk', 'm2', { code: 'BPL-001-F', side: 'left', place: 'freezer', ml: 50, left: 50, pumpedAt: now - 2 * 3600e3, by: 'Ana Rita', deleted: false, discarded: false });
await put('entries', 'p3', { type: 'pump', kind: 'left', start: now - 4 * 3600e3, end: now - 4 * 3600e3 + 10 * 60e3, ml: 30, code: 'LR-001', seq: null, lrSeq: 1, combined: true, combinedMl: 50, by: 'Sergio',
  bags: [{ code: 'LR-001-B', place: 'fridge', container: 'bag', ml: 40 }, { code: 'LR-001-C', place: 'freezer', container: 'bag', ml: 10 }] });
await put('milk', 'm4', { code: 'LR-001-B', side: 'both', place: 'fridge', container: 'bag', ml: 40, left: 40, pumpedAt: now - 4 * 3600e3 + 10 * 60e3, by: 'Sergio', deleted: false, discarded: false });
await put('entries', 'f3', { type: 'feed', kind: 'right', start: now - 60e3, end: null, by: 'Sergio' }); // running
await put('entries', 'b1', { type: 'feed', kind: 'bottle', start: now - 20 * 60e3, end: now - 8 * 60e3, ml: 50, by: 'Sergio', source: 'breast', targetMl: 60,
  preparedMl: 60, leftoverMl: 10, window: 'evening', uses: [{ id: 'm1', code: 'L-004-B', ml: 60, place: 'fridge', pumpedAt: now - 3600e3, window: 'evening' }] });
await put('entries', 'b2', { type: 'feed', kind: 'bottle', start: now - 60e3, end: null, ml: 70, by: 'Sergio', source: 'other', targetMl: 70, preparedMl: 70, window: 'morning' }); // running bottle
await put('entries', 'd1', { type: 'diaper', kind: 'both', color: 'Yellow', start: now, end: now, by: 'Ana Rita' });
await put('entries', 's1', { type: 'sleep', start: now - 3 * 3600e3, end: now - 3600e3, by: 'Sergio' }); // old style, no details
await put('entries', 's2', { type: 'sleep', start: now - 5 * 3600e3, end: now - 4 * 3600e3, by: 'Ana Rita',
  period: 'night', cover: 'sleeping_bag', location: 'bassinet', sound: 'white_noise', nightLight: true, tempC: 22.5 });
await put('contacts', 'c1', { name: 'Dr. Silva', role: 'Pediatrician', phone: '+1 555 0100', email: 'dr@example.com', when: 'Fever over 38' });

const run = async () => (await promisify(execFile)('node', ['notion-sync/sync.mjs'], { env: { ...process.env, FIREBASE_PROJECT_ID: 'demo-picos', FAMILY_ID: FAMILY,
  NOTION_TOKEN: 'secret_test', FIRESTORE_BASE: 'http://127.0.0.1:8080', NOTION_BASE: 'http://127.0.0.1:5999' } })).stdout;

console.log((await run()).trim().replace(/^/gm, '     '));
check(!Object.values(pages).some(p => JSON.stringify(p.props).includes('Sleep · ') && p.props.Code), 'Pump timer sessions are not copied');
const p2 = Object.values(pages).find(p => p.props.Code?.title[0].text.content === 'R-002')?.props;
check(p2?.['Duration (min)'].number === 18 && p2['Fridge (ml)'].number === 70 && p2['Room temp (ml)'].number === 20 && p2.Bags.rich_text[0].text.content.startsWith('R-002-1 Fridge Bag 40 ml'), 'New-style pump: minutes, ml per place and bag list');
const m3 = Object.values(pages).find(p => p.props.Code?.title[0].text.content === 'R-002-A')?.props;
check(m3?.Place.select.name === 'Room temp' && m3.Container.select.name === 'Bottle' && Math.abs(new Date(m3.Expires.date.start) - (now - 3600e3 + 18 * 60e3) - 4 * 3600e3) < 1000, 'Room temp bottle expires 4 h after pumping');
const b1 = Object.values(pages).find(p => p.props['Prepared (ml)']?.number === 60)?.props;
check(b1 && b1['Amount (ml)'].number === 50 && b1['Left over (ml)'].number === 10 && b1['Target (ml)'].number === 60 && b1['Duration (min)'].number === 12
  && b1['Time of day'].select.name === 'Evening' && b1.End.date && b1['Milk used'].rich_text[0].text.content === 'L-004-B (60 ml)', 'Timed bottle: eaten, left over, target, prepared, minutes, time of day, end');
check(!Object.values(pages).some(p => p.props['Prepared (ml)']?.number === 70), 'Running bottle is not copied yet');
const p3 = Object.values(pages).find(p => p.props.Code?.title[0].text.content === 'LR-001' && p.props.Side)?.props;
check(p3?.Side.select.name === 'Left' && p3['Amount (ml)'].number === 30 && p3['Fridge (ml)'].number === 24 && p3['Freezer (ml)'].number === 6 && p3.Bags.rich_text[0].text.content.startsWith('Combined Left + Right 50 ml: LR-001-B'), 'Combined pump: side row counts its share of the shared bags');
check(Object.values(pages).find(p => p.props.Code?.title[0].text.content === 'LR-001-B')?.props.Side.select.name === 'Both', 'Combined bag goes to Milk Stock with Side Both');
check(Object.keys(pages).length === 14, `First run creates 14 Notion pages (got ${Object.keys(pages).length}); running feed and bottle skipped`);
const pp = Object.values(pages).find(p => p.ds.startsWith('422f1d38-5f63-8111'))?.props;
check(pp?.Code.title[0].text.content === 'BPL-001' && pp.Side.select.name === 'Left' && pp['Fridge (ml)'].number === 50 && pp['Freezer (ml)'].number === 50, 'Pump goes to Pumps with code, side and split');
const mk = c => Object.values(pages).find(p => p.props.Code?.title[0].text.content === c && p.props.Place);
check(mk('BPL-001')?.props.Status.select.name === 'In stock' && mk('BPL-001-F')?.props.Place.select.name === 'Freezer', 'Milk portions go to Milk Stock (fridge + freezer -F)');
const exp = new Date(mk('BPL-001').props.Expires.date.start).getTime() - (now - 2 * 3600e3);
check(Math.abs(exp - 4 * 86400e3) < 1000, 'Fridge portion expires 4 days after pumping');
const bt = Object.values(pages).find(p => p.props.Type?.select?.name === 'Bottle' && !p.props['Prepared (ml)'])?.props;
check(bt?.Source.select.name === 'Breast milk' && bt['Milk used'].rich_text[0].text.content === 'BPL-001 (50 ml), BPL-001-F (40 ml)', 'Bottle shows source and milk used');
const f1 = Object.values(pages).find(p => p.props.Entry.title[0].text.content.startsWith('Left'));
check(f1?.props['Duration (min)'].number === 15 && f1.props.Type.select.name === 'Breast L', 'Breast feed has type Breast L and 15 min');
check((await getDoc(doc(db, 'families', FAMILY, 'entries', 'f1'))).data().notionId, 'Notion page ID written back to the entry');
const s2 = Object.values(pages).find(p => p.props.Cover?.select?.name === 'Sleeping bag')?.props;
check(s2 && s2['Day/Night'].select.name === 'Night' && s2.Location.select.name === 'Bedside bassinet' && s2.Sound.select.name === 'White noise'
  && s2['Night light'].checkbox === true && s2['Room temp (°C)'].number === 22.5, 'Sleep details reach Notion (night, sleeping bag, bassinet, white noise, light on, 22.5 °C)');
const s1 = Object.values(pages).find(p => p.props.Start && !p.props.Cover?.select)?.props;
check(s1 && s1['Day/Night'].select === null && s1['Room temp (°C)'].number === null, 'Older sleeps without details still copy (empty fields)');

console.log((await run()).trim().replace(/^/gm, '     '));
check(Object.keys(pages).length === 14, 'Second run with no changes creates nothing new');

await put('entries', 'f3', { end: now + 9 * 60e3 });   // feed stopped
await put('entries', 'b2', { end: now + 5 * 60e3, ml: 70, leftoverMl: 0 }); // bottle stopped
await put('entries', 'f2', { ml: 120 });              // edited
await put('entries', 'd1', { deleted: true });        // deleted
await put('milk', 'm1', { left: 0 });                 // used up
await put('milk', 'm2', { place: 'thawed', thawedAt: now }); // thawed
await put('entries', 'v1', { type: 'supplement', supId: 'sup1', name: 'Vitamin D', dose: '1 drop', start: now, end: now, by: 'Ana Rita', note: '' }); // Supplement (V2)
await put('entries', 'g1', { type: 'growth', weightG: 4120, lengthCm: 55.5, headCm: null, place: 'clinic', start: now - 86400e3, end: now - 86400e3, by: 'Sergio', note: 'Check-up' }); // Growth (V2)
await put('entries', 'c1', { type: 'care', kind: 'nails', start: now, end: now, by: 'Ana Rita', note: 'Left hand only' }); // Baby care (V2)
await put('entries', 'x1', { type: 'vaccine', vacId: 'vac1', name: 'BCG (tuberculosis)', place: 'clinic', start: now, end: now, by: 'Sergio', note: 'Left arm' }); // Vaccines (V2)
await put('entries', 't1', { type: 'tummy', start: now - 6 * 60e3, end: now, by: 'Ana Rita', note: '' }); // Tummy Time (V2)
await put('entries', 't2', { type: 'tummy', start: now, end: null, by: 'Ana Rita', note: '' }); // still running: not copied yet
await put('entries', 'dv1', { type: 'visit', kind: 'checkup', title: '1-month check-up', doctor: 'Dr. Example', nextDate: '2027-01-05', nextTime: '10:30', start: now, end: now, by: 'Sergio', note: 'All good' }); // Doctor visits (V2)
await put('entries', 'il1', { type: 'illness', kind: 'temp', tempC: 38.2, site: 'armpit', illnessId: 'i1', illnessName: 'Cold', start: now, end: now, by: 'Ana Rita', note: '' }); // Illness (V2)
await put('entries', 'ms1', { type: 'milestone', key: 'smile', title: 'First smile', age: '6 weeks', start: now, end: now, by: 'Sergio', note: 'Looking at Mum' }); // Milestones (V2)
await put('entries', 'so1', { type: 'solid', foods: [{ name: 'Carrot', isNew: true }, { name: 'Banana', isNew: false }], amount: 'spoons', liked: 'loved', reactions: ['rash'], reactionNote: '', start: now, end: now, by: 'Ana Rita', note: '' }); // Solid food (V2)
await put('entries', 'c2', { type: 'care', kind: 'cordoff', start: now, end: now, by: 'Sergio', note: '' }); // Cord fell off
await put('entries', 'pl1', { type: 'play', kind: 'mirror', start: now, end: now, by: 'Ana Rita', note: '' }); // Play
await put('entries', 'd2', { type: 'diaper', kind: 'wet', flags: ['leak'], start: now, end: now, by: 'Sergio', note: '' }); // diaper with an extra
await put('entries', 'il2', { type: 'illness', kind: 'med', medName: 'Paracetamol', dose: '2.5 ml', illnessId: 'i1', illnessName: 'Cold', start: now, end: now, by: 'Sergio', note: '' });
console.log((await run()).trim().replace(/^/gm, '     '));
check(Object.keys(pages).length === 29, 'Stopped feed and bottle get copied, the supplement dose, the growth measurement, the nail trim, the vaccine, the finished tummy time, the visit, the temperature, the medicine, the milestone and the solid meal');
const so1 = Object.values(pages).find(p => p.ds === '42df1d38-5f63-819c-9e6d-000bad951514')?.props;
check(so1?.Entry.title[0].text.content === 'Carrot, Banana' && so1['New foods'].rich_text[0].text.content === 'Carrot' && so1.Amount.select.name === 'Few spoons'
  && so1.Liked.select.name === 'Loved' && so1.Reaction.rich_text[0].text.content === 'Rash' && so1.Time.date, 'Solid meal goes to the 🥣 Solids table (foods, new foods, amount, liked, reaction)');
const ms1 = Object.values(pages).find(p => p.ds === '42cf1d38-5f63-812d-98cc-000b4ee38cad')?.props;
check(ms1?.Entry.title[0].text.content === 'First smile' && ms1.Age.rich_text[0].text.content === '6 weeks' && ms1.Date.date && ms1.Notes.rich_text[0].text.content === 'Looking at Mum', 'Milestone goes to the ⭐ Milestones table (title, date, age, note)');
const ilT = Object.values(pages).find(p => p.ds === '42cf1d38-5f63-8130-907a-000b5c2d6097' && p.props.Type.select.name === 'Temperature')?.props;
const ilM = Object.values(pages).find(p => p.ds === '42cf1d38-5f63-8130-907a-000b5c2d6097' && p.props.Type.select.name === 'Medicine')?.props;
check(ilT?.Entry.title[0].text.content === '38.2 °C' && ilT['Temperature (°C)'].number === 38.2 && ilT.Measured.select.name === 'Armpit' && ilT.Illness.rich_text[0].text.content === 'Cold'
  && ilM?.Entry.title[0].text.content === 'Paracetamol · 2.5 ml' && ilM.Medicine.rich_text[0].text.content === 'Paracetamol' && ilM['Temperature (°C)'].number === null, 'Illness: temperature and medicine go to the 🤒 Illness table');
const dv = Object.values(pages).find(p => p.ds === '42cf1d38-5f63-813d-af39-000babd354b9')?.props;
check(dv?.Entry.title[0].text.content === '1-month check-up' && dv.Type.select.name === 'Check-up' && dv.Doctor.rich_text[0].text.content === 'Dr. Example'
  && dv['Next appointment'].date.start === '2027-01-05' && dv.Notes.rich_text[0].text.content === 'All good', 'Doctor visit goes to its table (title, type, doctor, next appointment, note)');
const t1 = Object.values(pages).find(p => p.ds === '42cf1d38-5f63-810d-b9d2-000b5246208a')?.props;
check(t1?.Entry.title[0].text.content === 'Tummy time · 6 min' && t1.Minutes.number === 6 && t1.Start.date && t1.End.date && t1['Logged by'].select.name === 'Ana Rita',
  'Tummy time goes to its own table (minutes, start, end, who); a running one waits');
const x1 = Object.values(pages).find(p => p.ds === '42cf1d38-5f63-8117-a704-000bd1e4463e')?.props;
check(x1?.Entry.title[0].text.content === 'BCG (tuberculosis) given' && x1.Vaccine.rich_text[0].text.content === 'BCG (tuberculosis)' && x1.Place.select.name === 'Clinic'
  && x1['Logged by'].select.name === 'Sergio' && x1.Date.date && x1.Notes.rich_text[0].text.content === 'Left arm', 'Vaccine given goes to the Vaccines table (name, date, place, who, note), not to Sleep');
const c1 = Object.values(pages).find(p => p.ds === '42cf1d38-5f63-81ea-b8c4-000b8838807d')?.props;
check(c1?.Entry.title[0].text.content === 'Nails trimmed' && c1.Care.select.name === 'Nails' && c1['Logged by'].select.name === 'Ana Rita' && c1.Time.date
  && c1.Notes.rich_text[0].text.content === 'Left hand only', 'Nail trim goes to the Baby care table (Nails, time, who, note), not to Sleep');
const pl1 = Object.values(pages).find(p => p.ds === '42cf1d38-5f63-81ea-b8c4-000b8838807d' && p.props.Care.select.name === 'Play')?.props;
const c2 = Object.values(pages).find(p => p.ds === '42cf1d38-5f63-81ea-b8c4-000b8838807d' && p.props.Care.select.name === 'Cord fell off')?.props;
check(pl1?.Entry.title[0].text.content === 'Mirror play' && c2?.Entry.title[0].text.content === 'Cord fell off', 'Play and Cord fell off go to the Baby care table, not to Sleep');
check(Object.values(pages).some(p => p.props.Entry?.title[0].text.content === 'Wet · Leak' && p.props.Kind.select.name === 'Wet'), 'Diaper extras (leak) show in the diaper title');
const g1 = Object.values(pages).find(p => p.ds === '42af1d38-5f63-819e-b20d-000be82bc619')?.props;
check(g1?.Entry.title[0].text.content === '4.12 kg · 55.5 cm' && g1['Weight (kg)'].number === 4.12 && g1['Length (cm)'].number === 55.5 && g1['Head (cm)'].number === null
  && g1.Place.select.name === 'Clinic' && g1['Logged by'].select.name === 'Sergio' && g1.Date.date && g1.Notes.rich_text[0].text.content === 'Check-up',
  'Growth measurement goes to the Growth table (weight in kg, length, empty head, place, who, note)');
const v1 = Object.values(pages).find(p => p.ds === '42af1d38-5f63-817d-b194-000b27cc41c7')?.props;
check(v1?.Entry.title[0].text.content === 'Vitamin D · 1 drop' && v1.Supplement.rich_text[0].text.content === 'Vitamin D' && v1.Dose.rich_text[0].text.content === '1 drop'
  && v1['Logged by'].select.name === 'Ana Rita' && v1.Time.date, 'Supplement dose goes to the Supplements table (name, dose, time, who)');
check(Object.values(pages).find(p => p.props['Prepared (ml)']?.number === 70)?.props.Source.select.name === 'Formula', 'Formula bottle shows Source = Formula');
check(mk('BPL-001').props.Status.select.name === 'Used' && mk('BPL-001-F').props.Place.select.name === 'Thawed', 'Used-up and thawed portions update in Notion');
check(Object.values(pages).find(p => p.props.Type?.select?.name === 'Bottle' && !p.props['Prepared (ml)'])?.props['Amount (ml)'].number === 120, 'Edit updates the same Notion page (90 → 120 ml)');
check(Object.values(pages).find(p => p.props.Kind)?.trash === true, 'Deleted diaper moves to Notion trash');
// 🧪 Test baby records (demo: true) never reach Notion, and 600 of them don't hold up a real record behind them.
const before = Object.keys(pages).length;
await Promise.all(Array.from({ length: 600 }, (_, i) => put('entries', `demo-e${i}`, { type: 'diaper', kind: 'wet', start: now - i * 60e3, end: now - i * 60e3, by: 'Sergio', demo: true })));
await put('milk', 'demo-m1', { code: 'L-001-B', side: 'left', place: 'fridge', ml: 50, left: 50, pumpedAt: now, by: 'Ana Rita', deleted: false, discarded: false, demo: true });
await put('entries', 'real-after-demo', { type: 'diaper', kind: 'dirty', color: 'Yellow', start: now, end: now, by: 'Ana Rita' });
const out3 = await run();
console.log(out3.trim().replace(/^/gm, '     '));
check(Object.keys(pages).length === before + 1 && out3.includes('600 test records skipped'), `Test records are skipped and the real record after 600 of them is copied in the same run (${Object.keys(pages).length - before} new)`);
await put('entries', 'd3', { type: 'diaper', kind: 'dirty', flags: ['blowout', 'marks'], dtype: 't1', dbrand: 'Pampers', dline: '', dsize: '2', start: now, end: now, by: 'Sergio', note: '' }); // with Diaper used
await run();
check(Object.values(pages).some(p => p.props.Entry?.title[0].text.content === 'Dirty · Blowout, Red marks' && p.props['Diaper used']?.rich_text[0].text.content === 'Pampers · Size 2'), 'Blowout, Red marks and Diaper used (Pampers · Size 2) go to Notion');
check(Object.values(pages).filter(p => p.props.Kind && p.props.Entry?.title[0].text.content === 'Wet · Leak').every(p => !('Diaper used' in p.props)), 'No Diaper used column sent when the record has none');
// 🍯 Colostrum: sessions to Pumps (Notes say Colostrum), containers to Milk stock, feeds to Feeds, "Colostrum is gone" stays in the app.
const nb = Object.keys(pages).length;
await put('entries', 'co1', { type: 'colostrum', kind: 'left', start: now, end: now, ml: 0.30000000000000004, code: 'CL-001-B', seq: 1, portions: ['cm1'], topUps: [], by: 'Ana Rita', note: 'Left easier' });
await put('entries', 'co2', { type: 'colostrum', kind: 'right', start: now, end: now, ml: 0.2, code: 'CR-001-B', seq: null, portions: [], topUps: [{ id: 'cm9', code: 'CR-001-B', ml: 0.2 }], by: 'Ana Rita', note: '' });
await put('entries', 'co3', { type: 'colostrum', kind: 'done', start: now, end: now, by: 'Ana Rita', note: '' });
await put('milk', 'cm1', { colostrum: true, code: 'CL-001-B', side: 'left', place: 'fridge', container: 'syringe', ml: 0.3, left: 0.3, pumpedAt: now - 3600e3, fridgeHours: 48, by: 'Ana Rita', deleted: false, discarded: false });
await put('milk', 'cm2', { colostrum: true, code: 'CLR-002-C', side: 'both', place: 'freezer', container: 'other', otherName: 'Small pot', ml: 0.6, left: 0.6, pumpedAt: now, by: 'Ana Rita', deleted: false, discarded: false });
await put('entries', 'cf1', { type: 'feed', kind: 'colostrum', start: now, end: now, ml: 0.5, uses: [{ id: 'cm3', code: 'CL-000-C', ml: 0.5 }], givenWith: 'syringe', by: 'Sergio', note: '' });
await run();
const P = c => Object.values(pages).find(p => p.props.Code?.title[0].text.content === c && (p.props.Bags || p.props.Place))?.props;
const co1 = Object.values(pages).find(p => p.props.Code?.title[0].text.content === 'CL-001-B' && p.props.Bags)?.props;
check(co1?.Side.select.name === 'Left' && co1['Amount (ml)'].number === 0.3 && co1.Notes.rich_text[0].text.content === '🍯 Colostrum · Left easier', 'Colostrum session goes to Pumps: code, side, 0.3 ml (one decimal), Notes say Colostrum');
check(Object.values(pages).find(p => p.props.Code?.title[0].text.content === 'CR-001-B' && p.props.Bags)?.props.Bags.rich_text[0].text.content === 'added 0.2 ml to CR-001-B', 'Added to today\'s syringe: Bags says so');
const cm1 = Object.values(pages).find(p => p.props.Code?.title[0].text.content === 'CL-001-B' && p.props.Place)?.props;
check(cm1?.Container.select.name === 'Syringe' && Math.abs(new Date(cm1.Expires.date.start) - (now - 3600e3) - 48 * 3600e3) < 1000, 'Colostrum syringe goes to Milk stock, fridge use-by = 48 h from the first drop');
check(P('CLR-002-C')?.Container.select.name === 'Other' && P('CLR-002-C').Notes.rich_text[0].text.content === '🍯 Colostrum · Small pot', 'Other container keeps its name in Notes');
const cf1 = Object.values(pages).find(p => p.props.Type?.select?.name === 'Colostrum')?.props;
check(cf1?.['Amount (ml)'].number === 0.5 && cf1['Milk used'].rich_text[0].text.content === 'CL-000-C (0.5 ml) · by syringe' && cf1.Entry.title[0].text.content === 'Colostrum · 0.5 ml', 'Colostrum feed goes to Feeds (Type Colostrum, milk used, by syringe)');
check(Object.keys(pages).length === nb + 5, `"Colostrum is gone" is not copied (${Object.keys(pages).length - nb} new pages, want 5)`);
// ── More than one baby ──
check(!schemaEdits.length && !Object.values(pages).some(p => 'Baby' in p.props), 'One baby: no Baby column, nothing asked of Notion');
await put('meta', 'baby', { name: 'Mia' }); await put('babies', 'b2', { name: 'Leo', deleted: false });
const T = Date.now();
await put('entries', 'tw1', { type: 'diaper', kind: 'wet', color: null, start: T, end: T, by: 'Sergio', note: 'tw-mia' });
await put('entries', 'tw2', { type: 'diaper', kind: 'wet', start: T, end: T, by: 'Sergio', note: 'tw-leo', baby: 'b2' });
await put('entries', 'tw3', { type: 'milestone', title: 'Rolls over', start: T, end: T, by: 'Sergio', note: 'tw-ms', baby: 'b2' });
await put('entries', 'tw4', { type: 'pump', kind: 'left', start: T, end: T, ml: 10, code: 'TW-1', by: 'Ana Rita', note: 'tw-pump' });
await run();
const N = t => Object.values(pages).find(p => p.props.Notes?.rich_text[0]?.text.content === t)?.props;
check(N('tw-mia')?.Baby.select.name === 'Mia' && N('tw-leo')?.Baby.select.name === 'Leo', "Two babies: each record says whose it is");
check(schemaEdits.length === 1, 'The Baby column is added once, by the job itself');
check(N('tw-ms')?.Entry.title[0].text.content === 'Leo · Rolls over' && !('Baby' in N('tw-ms')), 'No column possible: the name goes in the title');
check(N('tw-pump') && !('Baby' in N('tw-pump')), 'Pumping belongs to the household: no name');
check(problems.length === 0, 'Every property and option matches the real Notion databases' + (problems.length ? ': ' + problems.join('; ') : ''));
server.close(); console.log(fails ? `\n${fails} FAILED` : '\nALL NOTION TESTS PASSED'); process.exit(fails ? 1 : 0);
