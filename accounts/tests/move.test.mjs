// Rehearsal: a family from before accounts (made with the app's own test-baby records) moves onto accounts.
// Run it alone: it swaps the emulator's rules and puts the normal ones back. node accounts/tests/move.test.mjs
import fs from 'node:fs'; import { chromium } from 'playwright';
import { initializeApp } from 'firebase/app';
import { getFirestore, connectFirestoreEmulator, doc, collection, setDoc, getDocs, writeBatch, setLogLevel } from 'firebase/firestore';
import { makeTestData } from '../../app/js/testdata.js'; import { newFamilyId } from '../js/shared.js';
setLogLevel('silent');
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const rules = async f => { const r = await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-picos-accounts:securityRules', { method: 'PUT', body: JSON.stringify({ rules: { files: [{ name: f, content: fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8') }] } }) }); if (!r.ok) throw new Error(await r.text()); };
const denied = p => p.then(() => false, e => e.code === 'permission-denied');
const browser = await chromium.launch(), run = Math.random().toString(36).slice(2, 8);
try {
  await rules('firestore.move.rules');
  // The app as it is today: no account, only the secret family ID.
  const app = initializeApp({ projectId: 'demo-picos-accounts', apiKey: 'demo' }, 'old'), db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const F = newFamilyId(), { out } = makeTestData(Date.now(), 63), all = Object.entries(out).flatMap(([c, l]) => l.map(d => [c, d]));
  for (let i = 0; i < all.length; i += 400) { const b = writeBatch(db); for (const [c, { id, ...f }] of all.slice(i, i + 400)) b.set(doc(db, 'families', F, c, id), JSON.parse(JSON.stringify(f))); await b.commit(); }
  await setDoc(doc(db, 'families', F, 'meta', 'baby'), { name: 'Test Baby', birth: '2026-10-20' });
  const read = async () => { const o = {}; for (const c of Object.keys(out)) for (const d of (await getDocs(collection(db, 'families', F, c))).docs) o[`${c}/${d.id}`] = JSON.stringify(d.data()); return o; };
  const before = await read(); check(Object.keys(before).length === all.length, `old family ready: ${all.length} records, no accounts`);

  const phone = async (name, email) => { const p = await (await browser.newContext({ viewport: { width: 360, height: 700 } })).newPage(); p.setDefaultTimeout(12000); p.on('pageerror', e => check(false, e.message)); await p.goto('http://localhost:5190/?emu=1');
    await p.evaluate(([n, e]) => window.lab.api.pretendGoogle(n, e).then(() => {}), [name, email]); await p.locator('[data-screen=choose]').waitFor(); return p; };
  const [a, b] = await Promise.all([phone('Parent One', `one-${run}@gmail.com`), phone('Parent Two', `two-${run}@gmail.com`)]);
  await a.evaluate(f => window.lab.api.moveOld(f, 'Sergio'), F); await a.locator('[data-screen=home]').waitFor();
  check(true, 'first phone adds its account and sees the log');
  const mid = await read(); check(Object.keys(before).every(k => mid[k] === before[k]), 'the second phone, still without an account, reads everything as before');
  await setDoc(doc(db, 'families', F, 'entries', 'between'), { type: 'diaper', start: Date.now(), by: 'Ana Rita', deleted: false }); check(true, 'and can still log');
  await b.evaluate(f => window.lab.api.moveOld(f, 'Ana Rita'), F); await b.locator('[data-screen=home]').waitFor(); check(true, 'second phone adds its account');
  check(await b.evaluate(() => window.lab.ui.state.fam.admins.length) === 2, 'both parents are admins');
  check(await denied(getDocs(collection(db, 'families', F, 'entries'))), 'now the old secret link opens nothing');
  await a.locator('.ac-recs em[title="Ana Rita"]').first().waitFor(); check(true, 'old records still show who logged them');
  await b.click('[data-go=family]'); await b.click('[data-go=myname]'); await b.fill('#newname', 'Mama'); await b.click('[data-form=rename] .btn.primary'); await a.locator('.ac-recs em[title="Mama"]').first().waitFor(); check(true, 'a new name also shows on the old records');
  const c = await phone('Stranger', `x-${run}@gmail.com`); check(await c.evaluate(f => window.lab.api.moveOld(f, 'X').then(() => false, () => true), F), 'a stranger who finds the old link can\'t get in');
  await rules('firestore.rules'); await a.reload(); await a.locator('.ac-recs').waitFor(); check(true, 'both stay in when the final locks replace the temporary ones');
  // Count everything with the emulator's owner access.
  const H = { headers: { Authorization: 'Bearer owner' } }; let n = 0;
  for (const c0 of Object.keys(out)) { let tok = ''; do { const j = await (await fetch(`http://127.0.0.1:8080/v1/projects/demo-picos-accounts/databases/(default)/documents/families/${F}/${c0}?pageSize=300${tok && '&pageToken=' + tok}`, H)).json(); n += (j.documents || []).length; tok = j.nextPageToken || ''; } while (tok); }
  check(n === all.length + 1, `all ${all.length} records are still there after the move, plus the one logged in between`);
} finally { await rules('firestore.rules'); await browser.close(); }
console.log(fails ? `${fails} FAILED` : 'All passed'); process.exit(fails ? 1 : 0);
