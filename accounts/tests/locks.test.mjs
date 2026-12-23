// Tries to break in. Talks straight to the database, as an attacker would, without the app's screens.
// Needs the emulators (see accounts/README.md): node accounts/tests/locks.test.mjs
import { initializeApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, collection, setDoc, getDoc, getDocs, updateDoc, deleteDoc, writeBatch, deleteField, arrayUnion, arrayRemove, Timestamp, setLogLevel } from 'firebase/firestore';
import { newCode, newFamilyId } from '../js/shared.js';
setLogLevel('silent');
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const yes = async (p, m) => check(await p.then(() => true, e => (console.log('   ', e.code, e.message.slice(0, 200)), false)), m);
const no = async (p, m) => check(await p.then(() => false, e => e.code === 'permission-denied'), m);
const run = Math.random().toString(36).slice(2);
async function person(n, account = true) {
  const app = initializeApp({ projectId: 'demo-picos-accounts', apiKey: 'demo' }, n + run), auth = getAuth(app), db = getFirestore(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const uid = account ? (await createUserWithEmailAndPassword(auth, `${n}-${run}@example.com`, 'password1')).user.uid : null;
  return { db, uid, at: (...p) => doc(db, ...p) };
}
const [mom, dad, gran, bad, anon] = await Promise.all([person('mom'), person('dad'), person('gran'), person('bad'), person('anon', false)]);
const F = newFamilyId(), now = Date.now(), m = (name, x = {}) => ({ name, joinedAt: now, ...x });
const inviteDoc = (p, o = {}) => ({ fid: F, babyName: 'Bean', fromName: 'Sara', by: p.uid, role: 'admin', expiresAt: Timestamp.fromMillis(Date.now() + 48 * 36e5), usedBy: null, ...o });
const joinWith = (p, code, fid = F, admin = true) => { const b = writeBatch(p.db); b.update(p.at('families', fid), { [`members.${p.uid}`]: m('X', { code }), ...(admin && { admins: arrayUnion(p.uid) }) }); b.update(p.at('invites', code), { usedBy: p.uid }); return b.commit(); };

await no(setDoc(anon.at('families', newFamilyId()), { members: {}, admins: [], createdAt: now }), 'without an account nobody can start a family');
await no(setDoc(bad.at('families', newFamilyId()), { members: { [mom.uid]: m('Sara') }, admins: [mom.uid], createdAt: now }), 'nobody can start a family in someone else\'s name');
await yes(setDoc(mom.at('families', F), { members: { [mom.uid]: m('Sara') }, admins: [mom.uid], createdAt: now }), 'mom starts a family');
await yes(setDoc(mom.at('families', F, 'entries', 'e1'), { type: 'feed', start: now, by: mom.uid }), 'mom adds a record');
await yes(setDoc(mom.at('families', F, 'meta', 'baby'), { name: 'Bean', birth: '2027-01-12' }), 'mom saves the baby');

for (const [who, p] of [['a stranger with an account', bad], ['someone without an account', anon]]) {
  await no(getDoc(p.at('families', F)), `${who} can't see the family, even knowing its ID`);
  await no(getDocs(collection(p.db, 'families', F, 'entries')), `${who} can't read the records`);
  await no(setDoc(p.at('families', F, 'entries', 'x'), { type: 'feed' }), `${who} can't add a record`);
  await no(deleteDoc(p.at('families', F, 'entries', 'e1')), `${who} can't delete a record`);
  await no(getDocs(collection(p.db, 'families')), `${who} can't list families`);
  await no(getDocs(collection(p.db, 'invites')), `${who} can't list invites`);
}
await no(updateDoc(bad.at('families', F), { [`members.${bad.uid}`]: m('Bad') }), 'a stranger can\'t add themselves without an invite');
await no(setDoc(bad.at('invites', newCode()), inviteDoc(bad)), 'a stranger can\'t make an invite to this family');
await no(getDoc(bad.at('users', mom.uid)), 'nobody can read another person\'s account card');

const code = newCode();
await yes(setDoc(mom.at('invites', code), inviteDoc(mom)), 'mom makes an invite');
await no(setDoc(mom.at('invites', newCode()), inviteDoc(mom, { expiresAt: Timestamp.fromMillis(now + 90 * 864e5) })), 'an invite can\'t last longer than 2 days');
await yes(getDoc(anon.at('invites', code)), 'the invite page opens before signing in');
await no(updateDoc(bad.at('invites', code), { usedBy: bad.uid }), 'nobody can burn an invite without joining');
await no(updateDoc(dad.at('families', F), { [`members.${dad.uid}`]: m('Omar', { code }) }), 'joining without marking the invite as used is refused');
await no((() => { const b = writeBatch(dad.db); b.update(dad.at('families', F), { [`members.${dad.uid}`]: m('Omar', { code }), [`members.${mom.uid}`]: deleteField() }); b.update(dad.at('invites', code), { usedBy: dad.uid }); return b.commit(); })(), 'joining can\'t push the other parent out');
await yes(joinWith(dad, code), 'dad joins with the invite');
await yes(getDocs(collection(dad.db, 'families', F, 'entries')), 'dad sees the records');
await yes(updateDoc(dad.at('families', F, 'entries', 'e1'), { note: 'hi' }), 'dad can edit a record mom logged');
await no(joinWith(bad, code), 'the same invite doesn\'t work twice');

const F2 = newFamilyId(); await setDoc(bad.at('families', F2), { members: { [bad.uid]: m('Bad') }, admins: [bad.uid], createdAt: now });
const code2 = newCode(); await setDoc(bad.at('invites', code2), inviteDoc(bad, { fid: F2 }));
await no(joinWith(bad, code2, F), 'an invite to one family doesn\'t open another');
const old = newCode(); await setDoc(mom.at('invites', old), inviteDoc(mom, { expiresAt: Timestamp.fromMillis(Date.now() - 1000) }));
await no(joinWith(bad, old), 'an expired invite doesn\'t work');

await no(updateDoc(dad.at('families', F), { [`members.${mom.uid}`]: deleteField() }), 'a parent can\'t remove the other parent');
await no(updateDoc(dad.at('families', F), { [`members.${mom.uid}.name`]: 'Nope' }), 'a parent can\'t rename the other parent');
await no(deleteDoc(dad.at('families', F)), 'nobody can delete the family');
await yes(updateDoc(dad.at('families', F), { [`members.${dad.uid}.name`]: 'Omar B' }), 'a parent can change their own name');

const code3 = newCode(); await yes(setDoc(dad.at('invites', code3), inviteDoc(dad, { role: 'member' })), 'dad, also an admin, invites grandma as a member');
await no(joinWith(gran, code3, F, true), 'a member invite can\'t be used to join as an admin');
await yes(joinWith(gran, code3, F, false), 'grandma joins as a member');
await yes(setDoc(gran.at('families', F, 'entries', 'g1'), { type: 'feed', start: now, by: gran.uid }), 'a member can log');
await yes(setDoc(gran.at('families', F, 'meta', 'features'), { x: 1 }), 'a member can use the shared settings');
await no(setDoc(gran.at('families', F, 'meta', 'baby'), { name: 'Nope' }), 'a member can\'t change the baby\'s details');
await yes(setDoc(dad.at('families', F, 'meta', 'baby'), { name: 'Bean', birth: '2027-01-13' }), 'an admin can');
const fam = p => p.at('families', F), out = (p, x = {}) => ({ [`members.${p.uid}`]: deleteField(), [`past.${p.uid}`]: m('Gone'), ...x });
for (const role of ['member', 'admin']) await no(setDoc(gran.at('invites', newCode()), inviteDoc(gran, { role })), `a member can't invite (${role})`);
await no(updateDoc(fam(gran), { admins: arrayUnion(gran.uid) }), 'a member can\'t make themselves an admin');
await no(updateDoc(fam(gran), { admins: arrayRemove(dad.uid) }), 'a member can\'t take admin away');
await no(updateDoc(fam(gran), out(dad, { admins: arrayRemove(dad.uid) })), 'a member can\'t remove a parent');
await no(updateDoc(fam(gran), { [`past.${mom.uid}`]: m('Nope') }), 'a member can\'t touch the names of people who left');
await no(updateDoc(fam(dad), out(mom, { admins: arrayRemove(mom.uid) })), 'an admin can\'t remove another admin');
await no(updateDoc(fam(dad), out(mom)), 'nor take them off the list while leaving them as admin');
await no(updateDoc(fam(dad), { admins: arrayRemove(mom.uid) }), 'an admin can\'t take admin away from another admin');
await no(updateDoc(fam(dad), { admins: arrayUnion(bad.uid) }), 'a stranger can\'t be made admin');
await no(updateDoc(fam(dad), out(gran, { admins: arrayUnion(bad.uid) })), 'removing someone can\'t hide another change');
await yes(updateDoc(fam(dad), out(gran)), 'an admin removes grandma');
await no(getDocs(collection(gran.db, 'families', F, 'entries')), 'once removed, the records are closed to them');
await no(setDoc(gran.at('families', F, 'entries', 'g2'), { type: 'feed' }), 'and they can\'t log');
await no(joinWith(gran, code3, F, false), 'and their old invite doesn\'t let them back in');
await yes(getDoc(mom.at('families', F, 'entries', 'g1')), 'what they logged is still there');
const code4 = newCode(); await setDoc(mom.at('invites', code4), inviteDoc(mom, { role: 'member' })); await yes(joinWith(gran, code4, F, false), 'a new invite lets them back in');
await yes(updateDoc(fam(mom), { admins: arrayUnion(gran.uid) }), 'an admin makes grandma an admin');
await yes(updateDoc(fam(gran), { admins: arrayRemove(gran.uid) }), 'grandma stops being admin');
await yes(updateDoc(fam(gran), out(gran)), 'a member can leave');
await no(updateDoc(fam(dad), { [`members.${dad.uid}`]: deleteField() }), 'an admin can\'t leave and stay on the admin list');
await yes(updateDoc(fam(dad), out(dad, { admins: arrayRemove(dad.uid) })), 'a parent can leave');
await no(getDocs(collection(dad.db, 'families', F, 'entries')), 'after leaving, the records are closed to them');
await no(updateDoc(fam(mom), out(mom, { admins: arrayRemove(mom.uid) })), 'the last admin can\'t leave (records would be stuck)');
await no(updateDoc(fam(mom), { admins: arrayRemove(mom.uid) }), 'nor stop being admin');
console.log(fails ? `${fails} FAILED` : 'All locks hold'); process.exit(fails ? 1 : 0);
