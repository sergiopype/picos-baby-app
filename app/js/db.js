// Everything that talks to the Firebase database lives here.
//
// How "never lose an entry" works:
// - Every write goes to a database on the phone first (IndexedDB), then to the cloud when there's signal.
// - Writes are never awaited, so the app never hangs offline. Pending writes survive closing the app.
// - Each entry has its own random ID made on the phone, so a retry can't create a duplicate.
// - Edits only send the fields that changed, so two phones editing different fields both win.
// - Deleting only marks an entry as deleted, so the other phone and Notion hear about it.

import {
  initializeApp, initializeFirestore, persistentLocalCache, persistentMultipleTabManager,
  connectFirestoreEmulator, doc, collection, setDoc, onSnapshot, query, where, getDocs, serverTimestamp,
  runTransaction, increment, writeBatch, getDoc,
} from '../vendor/firebase.js';
import { firebaseConfig } from '../config.js';

let db = null;
let fid = null;

// ---------- More than one baby ----------
// A family holds its babies. The first baby has no id (''): its records look exactly like they did when there was
// only one, so nothing old changes. Every other baby has an id, and its records carry it in the field `baby`.
// What belongs to the household (milk, pumping, supplies, medicines, contacts) has no baby: everybody sees it.
//
// The filter sits here, so no feature has to know about it: a feature asks for its records as before and gets the
// ones of the baby on screen. Switching hands every open list out again, filtered for the other baby.
const BABY_COLS = ['entries', 'supplements', 'vaccines', 'allergies', 'illnesses'];
export const HOUSE_TYPES = ['pump', 'pumpsession', 'pumpwash', 'colostrum']; // records in "entries" that belong to the household
let baby = '';
const babyOfId = new Map(); // record id → its baby, for every record seen, so a later change never moves it
const mine = (d, b = baby) => HOUSE_TYPES.includes(d.type) || (d.baby || '') === b;
const house = new Set(); // records of the household seen in the same lists
const learn = (name, list) => { for (const d of list) { const k = `${name}/${d.id}`; babyOfId.set(k, d.baby || ''); if (HOUSE_TYPES.includes(d.type)) house.add(k); } };
const feeds = new Map(); // open lists: key ('entries', 'type:care', 'supplements'…) → { raw, cb }
function babyFeed(key, name, q, cb) {
  const f = { raw: null, cb }; feeds.set(key, f);
  const stop = onSnapshot(q, { includeMetadataChanges: true }, snap => { f.raw = toList(snap); learn(name, f.raw.list); hand(f); });
  return () => { stop(); if (feeds.get(key) === f) feeds.delete(key); };
}
const hand = f => { if (f.raw) f.cb({ ...f.raw, list: f.raw.list.filter(d => mine(d)) }); };
export function setBaby(id) { if ((id || '') === baby) return; baby = id || ''; for (const f of [...feeds.values()]) hand(f); }
// One open list as another baby sees it (what the drop-down says about the baby that isn't on screen).
export const listFor = (key, id) => (feeds.get(key)?.raw?.list || []).filter(d => mine(d, id));
// The live week of the whole household, whoever the baby.
export const everyBaby = () => (feeds.get('entries')?.raw?.list || []).filter(d => !d.deleted);
// The other babies: families/<id>/babies/<baby id> { name, birth, char, deleted }.
export const newBabyId = () => doc(col('babies')).id;
export const saveOtherBaby = (id, fields) => write('babies', id, fields);

export function usingEmulator() {
  return new URLSearchParams(location.search).has('emu') || firebaseConfig.projectId.startsWith('REPLACE');
}

export function connect(familyId) {
  fid = familyId;
  if (db) return;
  const emu = usingEmulator();
  const app = initializeApp(emu ? { projectId: 'demo-picos', apiKey: 'demo' } : firebaseConfig);
  db = initializeFirestore(app, {
    localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
  });
  if (emu) connectFirestoreEmulator(db, '127.0.0.1', 8080);
  // Ask Android to never clear this app's storage when the phone runs low on space, so entries
  // still waiting for signal can't be wiped. Installed apps are usually granted this silently.
  navigator.storage?.persist?.().catch(() => {});
}

const col = name => collection(db, 'families', fid, name);

export function newId() {
  return doc(col('entries')).id;
}

export function newFamilyId() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(bytes, b => chars[b % chars.length]).join('');
}

// The babies whose records were just written, for the pop-up that follows in the same moment (core.js toast).
let touched = new Set();
export const justTouched = () => [...touched];
function write(name, id, fields) {
  const data = { ...fields, updatedAt: Date.now(), syncedAt: serverTimestamp() };
  // A new record gets the baby on screen. A record seen before keeps its own, even if the screen has switched since.
  const key = `${name}/${id}`;
  if (BABY_COLS.includes(name) && !('baby' in fields) && !babyOfId.has(key) && !(name === 'entries' && (!fields.type || HOUSE_TYPES.includes(fields.type)))) {
    if (baby) data.baby = baby;
    babyOfId.set(key, baby);
  } else if ('baby' in fields) babyOfId.set(key, fields.baby || '');
  if (BABY_COLS.includes(name) && babyOfId.has(key) && !house.has(key) && !HOUSE_TYPES.includes(fields.type)) {
    if (!touched.size) queueMicrotask(() => { touched = new Set(); });
    touched.add(babyOfId.get(key));
  }
  // Not awaited on purpose: the promise only settles once the cloud confirms.
  setDoc(doc(col(name), id), data, { merge: true }).catch(err => console.error('write failed', err));
}

export const saveEntry = (id, fields) => write('entries', id, fields);
export const saveContact = (id, fields) => write('contacts', id, fields);
export const saveBaby = fields => write('meta', 'baby', fields); // the first baby
// Which features are switched on, for the whole family (V2). V1 never reads this record.
export const saveFeatures = fields => write('meta', 'features', fields);
export const saveMilk = (id, fields) => write('milk', id, fields);
export const newMilkId = () => doc(col('milk')).id;
// Supplement set-up (name, dose, how often, due times). V1 never reads this collection.
export const saveSupplement = (id, fields) => write('supplements', id, fields);
export const newSupplementId = () => doc(col('supplements')).id;
// The vaccines the parents chose (name, due age or date, note). V1 never reads this collection.
export const saveVaccine = (id, fields) => write('vaccines', id, fields);
export const newVaccineId = () => doc(col('vaccines')).id;
// Generic list collections for Health features (medicines, allergies…). V1 never reads these.
export const saveItem = (name, id, fields) => write(name, id, fields);
export const newItemId = name => doc(col(name)).id;
export function watchCol(name, cb) {
  if (BABY_COLS.includes(name)) return babyFeed(name, name, col(name), cb);
  return onSnapshot(col(name), { includeMetadataChanges: true }, snap => cb(toList(snap)));
}

// Take ml out of (negative) or put ml back into (positive) a milk portion.
// "increment" adds on the server, so two phones using the same portion never overwrite each other.
export function adjustMilk(id, deltaMl) {
  write('milk', id, { left: increment(deltaMl) });
}

// Colostrum added to a syringe that's already filling today: its amount and what's left both grow.
export function topUpMilk(id, deltaMl) {
  write('milk', id, { ml: increment(deltaMl), left: increment(deltaMl) });
}

// Next number for a pump code (BPL-001, BPL-002, … per side).
// Online: a transaction on families/<id>/meta/milk, so two phones logging at once can't get the same number.
// Offline (or no answer within 4 s): the highest number this phone knows + 1, which can only clash if
// both phones log the same breast while one of them has no signal.
export async function nextPumpSeq(side, known = 0) {
  const ref = doc(col('meta'), 'milk');
  // Colostrum (cleft, cright, cboth) counts on its own: CL-001, CR-001, CLR-001. 'all' = Bag codes without the side (059).
  const field = { left: 'L', right: 'R', both: 'LR', cleft: 'CL', cright: 'CR', cboth: 'CLR', all: 'N' }[side] || 'R';
  const local = () => Math.max(known, lastCounter[field] || 0) + 1;
  if (!navigator.onLine) return { seq: local(), offline: true };
  const tx = runTransaction(db, async t => {
    const snap = await t.get(ref);
    const seq = Math.max(known, (snap.exists() && snap.data()[field]) || 0) + 1;
    t.set(ref, { [field]: seq }, { merge: true });
    return seq;
  });
  const timeout = new Promise(r => setTimeout(() => r(null), 4000));
  const seq = await Promise.race([tx.catch(() => null), timeout]);
  return seq ? { seq, offline: false } : { seq: local(), offline: true };
}
let lastCounter = {};
export function watchMilkCounter() {
  return onSnapshot(doc(col('meta'), 'milk'), snap => { lastCounter = snap.exists() ? snap.data() : {}; });
}

// Every portion that still has milk in it (used-up ones drop out; discarded ones are filtered in the app).
export function watchMilk(cb) {
  return onSnapshot(query(col('milk'), where('left', '>', 0)), { includeMetadataChanges: true }, snap => cb(toList(snap)));
}

function toList(snap) {
  const pending = new Set();
  const list = snap.docs.map(d => {
    if (d.metadata.hasPendingWrites) pending.add(d.id);
    return { ...d.data(), id: d.id };
  });
  return { list, pending, fromCache: snap.metadata.fromCache };
}

export function watchEntries(sinceMs, cb) {
  return babyFeed('entries', 'entries', query(col('entries'), where('start', '>=', sinceMs)), cb);
}

// Older days (beyond the live week) come from the cloud. With no signal Firestore quietly answers from
// the phone's copy, which may be missing days, so that counts as "couldn't load": the page says it's
// offline and loads them properly once signal is back, instead of showing those days as empty.
let loadFailedAt = 0;
addEventListener('online', () => { loadFailedAt = 0; });
export const loadPaused = () => Date.now() - loadFailedAt < 30000; // after a failure, wait before retrying
export async function loadEntries(fromMs, toMs) {
  const b = baby;
  const snap = await getDocs(query(col('entries'), where('start', '>=', fromMs), where('start', '<', toMs)));
  if (snap.metadata.fromCache) { loadFailedAt = Date.now(); throw new Error('offline'); }
  if (b !== baby) throw new Error('switched'); // the other baby is on screen by now
  return ownList(snap);
}
const ownList = snap => { const { list } = toList(snap); learn('entries', list); return list.filter(d => mine(d)); };

// Every diaper that has a "Diaper used" type, from any day (the Diaper brands card on Reports).
// Settings → Data & privacy → Download everything: one whole collection, from the cloud (needs signal).
export async function readAll(name) {
  const snap = await getDocs(col(name));
  if (snap.metadata.fromCache) throw new Error('offline');
  return toList(snap).list;
}
export async function loadTyped() { return loadWith('dtype'); }
// Every record (all time) whose `field` is set, e.g. 'dtype' (diaper used) or 'ftype' (formula used).
export async function loadWith(field, every = false) { // every: of all the babies
  const b = baby, snap = await getDocs(query(col('entries'), where(field, '>', '')));
  if (snap.metadata.fromCache) throw new Error('offline');
  if (every) { const { list } = toList(snap); learn('entries', list); return list; }
  if (b !== baby) throw new Error('switched');
  return ownList(snap);
}

export function watchContacts(cb) {
  return onSnapshot(col('contacts'), { includeMetadataChanges: true }, snap => cb(toList(snap)));
}

export function watchVaccines(cb) {
  return watchCol('vaccines', cb);
}

export function watchSupplements(cb) {
  return watchCol('supplements', cb);
}

// Every growth measurement ever (check-ups are weeks apart, older than the live week). Growth feature.
export function watchGrowth(cb) {
  return watchType('growth', cb);
}

// Every record of one type ever (e.g. 'care': baths are days apart, older than the live week). Baby care.
export function watchType(type, cb) {
  return babyFeed(`type:${type}`, 'entries', query(col('entries'), where('type', '==', type)), cb);
}

// Notes ticked "Ask the doctor", from any day (Doctor visits page and Pediatrician report).
export function watchAsk(cb) {
  return babyFeed('ask', 'entries', query(col('entries'), where('askDoc', '==', true)), cb);
}

// Night shifts: the awake marks of recent nights (night = "YYYY-MM-DD" of the evening, so text order = date order).
export function watchAwake(fromKey, cb) {
  return onSnapshot(query(col('awake'), where('night', '>=', fromKey)), snap => cb(toList(snap)));
}

export function watchFeatures(cb) {
  return onSnapshot(doc(col('meta'), 'features'), snap => cb(snap.exists() ? snap.data() : null));
}

export function watchBaby(cb) {
  return onSnapshot(doc(col('meta'), 'baby'), snap => cb(snap.exists() ? snap.data() : null));
}

// ---------- 🧪 Test baby (Settings → Test baby) ----------
// Writes many documents in batches of 400 (Firestore takes at most 500 per batch). docs: [{ col, id, fields }].
// Waits for the cloud to confirm each batch (closing the app halfway would lose the rest), so it needs signal.
// progress(done, total) is called after each batch.
export async function saveMany(docs, progress = () => {}) {
  for (let i = 0; i < docs.length; i += 400) {
    const b = writeBatch(db);
    for (const { col: name, id, fields } of docs.slice(i, i + 400)) b.set(doc(col(name), id), { ...fields, updatedAt: Date.now(), syncedAt: serverTimestamp() }, { merge: true });
    await b.commit();
    progress(Math.min(i + 400, docs.length), docs.length);
  }
}
// Every test document's id in one collection, from the cloud (throws "offline" when only the phone's copy answers).
export async function demoIds(name) {
  const snap = await getDocs(query(col(name), where('demo', '==', true)));
  if (snap.metadata.fromCache) throw new Error('offline');
  return snap.docs.map(d => d.id);
}
// Deletes for good (test data only; real records are only ever marked deleted). items: [{ col, id }].
export async function deleteMany(items, progress = () => {}) {
  for (let i = 0; i < items.length; i += 400) {
    const b = writeBatch(db);
    for (const { col: name, id } of items.slice(i, i + 400)) b.delete(doc(col(name), id));
    await b.commit();
    progress(Math.min(i + 400, items.length), items.length);
  }
}
export async function readMeta(id) {
  const snap = await getDoc(doc(col('meta'), id));
  return snap.exists() ? snap.data() : null;
}
export const saveMeta = (id, fields) => write('meta', id, fields);
