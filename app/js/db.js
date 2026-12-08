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
  runTransaction, increment,
} from '../vendor/firebase.js';
import { firebaseConfig } from '../config.js';

let db = null;
let fid = null;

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

function write(name, id, fields) {
  const data = { ...fields, updatedAt: Date.now(), syncedAt: serverTimestamp() };
  // Not awaited on purpose: the promise only settles once the cloud confirms.
  setDoc(doc(col(name), id), data, { merge: true }).catch(err => console.error('write failed', err));
}

export const saveEntry = (id, fields) => write('entries', id, fields);
export const saveContact = (id, fields) => write('contacts', id, fields);
export const saveBaby = fields => write('meta', 'baby', fields);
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
  return onSnapshot(col(name), { includeMetadataChanges: true }, snap => cb(toList(snap)));
}

// Take ml out of (negative) or put ml back into (positive) a milk portion.
// "increment" adds on the server, so two phones using the same portion never overwrite each other.
export function adjustMilk(id, deltaMl) {
  write('milk', id, { left: increment(deltaMl) });
}

// Next number for a pump code (BPL-001, BPL-002, … per side).
// Online: a transaction on families/<id>/meta/milk, so two phones logging at once can't get the same number.
// Offline (or no answer within 4 s): the highest number this phone knows + 1, which can only clash if
// both phones log the same breast while one of them has no signal.
export async function nextPumpSeq(side, known = 0) {
  const ref = doc(col('meta'), 'milk');
  const field = side === 'left' ? 'L' : side === 'both' ? 'LR' : 'R';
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
  return onSnapshot(query(col('entries'), where('start', '>=', sinceMs)),
    { includeMetadataChanges: true }, snap => cb(toList(snap)));
}

// Older days (beyond the live week) come from the cloud. With no signal Firestore quietly answers from
// the phone's copy, which may be missing days, so that counts as "couldn't load": the page says it's
// offline and loads them properly once signal is back, instead of showing those days as empty.
let loadFailedAt = 0;
addEventListener('online', () => { loadFailedAt = 0; });
export const loadPaused = () => Date.now() - loadFailedAt < 30000; // after a failure, wait before retrying
export async function loadEntries(fromMs, toMs) {
  const snap = await getDocs(query(col('entries'), where('start', '>=', fromMs), where('start', '<', toMs)));
  if (snap.metadata.fromCache) { loadFailedAt = Date.now(); throw new Error('offline'); }
  return toList(snap).list;
}

export function watchContacts(cb) {
  return onSnapshot(col('contacts'), { includeMetadataChanges: true }, snap => cb(toList(snap)));
}

export function watchVaccines(cb) {
  return onSnapshot(col('vaccines'), { includeMetadataChanges: true }, snap => cb(toList(snap)));
}

export function watchSupplements(cb) {
  return onSnapshot(col('supplements'), { includeMetadataChanges: true }, snap => cb(toList(snap)));
}

// Every growth measurement ever (check-ups are weeks apart, older than the live week). Growth feature.
export function watchGrowth(cb) {
  return onSnapshot(query(col('entries'), where('type', '==', 'growth')), { includeMetadataChanges: true }, snap => cb(toList(snap)));
}

// Every record of one type ever (e.g. 'care': baths are days apart, older than the live week). Baby care.
export function watchType(type, cb) {
  return onSnapshot(query(col('entries'), where('type', '==', type)), { includeMetadataChanges: true }, snap => cb(toList(snap)));
}

// Notes ticked "Ask the doctor", from any day (Doctor visits page and Pediatrician report).
export function watchAsk(cb) {
  return onSnapshot(query(col('entries'), where('askDoc', '==', true)), snap => cb(toList(snap)));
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
