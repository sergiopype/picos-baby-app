// Accounts and families, on Firebase. No screens in here: this is the part that will later plug into the app.
//
// What is stored:
//   users/<account>            { fid }                       which family this account opens
//   families/<fid>             { members: { <account>: { name, joinedAt } }, admins: [<account>], past: { people who left }, createdAt }
//   families/<fid>/meta/baby   { name, birth }               same place as in the app today
//   families/<fid>/entries/…   the records                   same place as in the app today
//   invites/<code>             { fid, babyName, fromName, by, role, expiresAt, usedBy }
// The locks (who may read or write what) are in firestore.rules, not here.
import * as fb from '../vendor/firebase.js';
import { Say, newCode, newFamilyId, INVITE_HOURS } from './shared.js';

const FRIENDLY = {
  'auth/invalid-credential': 'That email and password don\'t match. Try again or reset the password.',
  'auth/wrong-password': 'That email and password don\'t match. Try again or reset the password.',
  'auth/user-not-found': 'That email and password don\'t match. Try again or reset the password.',
  'auth/email-already-in-use': 'This email already has an account. Sign in instead.',
  'auth/account-exists-with-different-credential': 'This email already has an account. Sign in with email and password.',
  'auth/invalid-email': 'Check the email address.',
  'auth/weak-password': 'Use at least 8 characters for the password.',
  'auth/password-does-not-meet-requirements': 'Use a longer password, with letters and numbers.',
  'auth/missing-password': 'Type a password.',
  'auth/too-many-requests': 'Too many tries. Wait a few minutes and try again.',
  'auth/network-request-failed': 'No connection. Signing in needs signal.',
  unavailable: 'No connection. This step needs signal.',
};
const CLOSED = ['auth/popup-closed-by-user', 'auth/cancelled-popup-request', 'auth/user-cancelled'];

export function connect(config, { emulator = false, name = '[DEFAULT]' } = {}) {
  const app = fb.initializeApp(emulator ? { projectId: 'demo-picos-accounts', apiKey: 'demo' } : config, name);
  const auth = fb.getAuth(app);
  const db = fb.initializeFirestore(app, { localCache: fb.persistentLocalCache({ tabManager: fb.persistentMultipleTabManager() }) });
  if (emulator) { fb.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true }); fb.connectFirestoreEmulator(db, '127.0.0.1', 8080); }
  auth.useDeviceLanguage();
  const uid = () => { if (!auth.currentUser) throw new Say('Sign in first.'); return auth.currentUser.uid; };
  const at = (...p) => fb.doc(db, ...p);
  const friendly = async fn => {
    try { return await fn(); } catch (e) {
      if (e instanceof Say) throw e;
      if (CLOSED.includes(e.code)) throw new Say(''); // they closed Google's window: nothing to say
      console.error(e.code, e.message);
      throw new Say(FRIENDLY[e.code] || 'That didn\'t work. Try again in a moment.');
    }
  };
  const online = () => { if (!navigator.onLine) throw new Say('No connection. This step needs signal.'); };
  // Empties this phone's copy and starts again, so nothing stays behind for someone who is out.
  const wipe = async () => {
    await fb.terminate(db);
    await fb.clearIndexedDbPersistence(db).catch(() => {}); // another tab still open: it clears next time
    location.reload();
  };
  const goes = (fid, fam, id) => ({ [`members.${id}`]: fb.deleteField(), [`past.${id}`]: fam.members[id] });
  const asUser = u => u && { uid: u.uid, name: u.displayName || '', email: u.email || '', google: u.providerData.some(p => p.providerId === 'google.com'), verified: u.emailVerified };

  return {
    // Local test database only: stands in for Google's window, which needs the internet.
    ...(emulator && { pretendGoogle: (name, email) => fb.signInWithCredential(auth, fb.GoogleAuthProvider.credential(JSON.stringify({ sub: email, email, email_verified: true, name }))) }),
    // ---------- Sign in ----------
    onUser: cb => fb.onAuthStateChanged(auth, u => cb(asUser(u))),
    google: () => friendly(async () => {
      const p = new fb.GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
      try { await fb.signInWithPopup(auth, p); } catch (e) { if (e.code !== 'auth/popup-blocked') throw e; await fb.signInWithRedirect(auth, p); }
    }),
    signUp: (email, pw) => friendly(async () => {
      if (pw.length < 8) throw new Say(FRIENDLY['auth/weak-password']);
      const { user } = await fb.createUserWithEmailAndPassword(auth, email.trim(), pw);
      await fb.sendEmailVerification(user).catch(e => console.error('confirmation email', e.code)); // can be sent again from Family
    }),
    signIn: (email, pw) => friendly(() => fb.signInWithEmailAndPassword(auth, email.trim(), pw)),
    // Always answers the same, so nobody can use it to find out who has an account.
    resetPassword: email => friendly(() => fb.sendPasswordResetEmail(auth, email.trim()).catch(e => { if (e.code !== 'auth/user-not-found') throw e; })),
    confirmEmailAgain: () => friendly(() => fb.sendEmailVerification(auth.currentUser)),
    checkConfirmed: () => friendly(async () => { await auth.currentUser.reload(); return auth.currentUser.emailVerified; }),
    // Signing out also wipes this phone's copy. Anything still waiting for signal is sent first, or we stop.
    signOut: () => friendly(async () => {
      const sent = await Promise.race([fb.waitForPendingWrites(db).then(() => true), new Promise(r => setTimeout(r, 6000, false))]);
      if (!sent) throw new Say('Some records are still waiting for signal. Get online first, so they aren\'t lost.');
      await fb.signOut(auth);
      await wipe();
    }),

    // ---------- Family ----------
    watchMyFamily: cb => fb.onSnapshot(at('users', uid()), { includeMetadataChanges: true }, s => {
      if (s.metadata.hasPendingWrites) return; // not confirmed yet: the family's lock would still refuse us
      if (!s.exists() && s.metadata.fromCache && navigator.onLine) return; // wait for the real answer before saying "no family"
      cb(s.data()?.fid || null);
    }, () => {}),
    create: ({ me, baby, birth }) => friendly(async () => {
      online();
      const fid = newFamilyId(), b = fb.writeBatch(db);
      b.set(at('families', fid), { members: { [uid()]: { name: me.trim(), joinedAt: Date.now() } }, admins: [uid()], createdAt: Date.now() });
      await b.commit(); // first the family, then what's inside it (the lock on the inside checks the member list)
      const c = fb.writeBatch(db);
      c.set(at('families', fid, 'meta', 'baby'), { name: baby.trim(), birth, updatedAt: Date.now(), syncedAt: fb.serverTimestamp() });
      c.set(at('users', uid()), { fid });
      await c.commit();
      return fid;
    }),
    watchFamily: (fid, cb) => fb.onSnapshot(at('families', fid), s => cb(s.data() || null), () => cb(false)), // false = not a member (any more)
    watchBaby: (fid, cb) => fb.onSnapshot(at('families', fid, 'meta', 'baby'), s => cb(s.data() || null), () => {}),
    rename: (fid, name) => friendly(() => fb.updateDoc(at('families', fid), { [`members.${uid()}.name`]: name.trim() })),
    leave: (fid, fam) => friendly(async () => {
      online();
      const b = fb.writeBatch(db);
      b.update(at('families', fid), { ...goes(fid, fam, uid()), ...(fam.admins.includes(uid()) && { admins: fb.arrayRemove(uid()) }) });
      b.set(at('users', uid()), { fid: null });
      await b.commit();
      await wipe();
    }),
    // For admins. The locks check it again: the screens only hide the buttons.
    remove: (fid, fam, id) => friendly(async () => { online(); await fb.updateDoc(at('families', fid), goes(fid, fam, id)); }),
    makeAdmin: (fid, id) => friendly(async () => { online(); await fb.updateDoc(at('families', fid), { admins: fb.arrayUnion(id) }); }),
    stepDown: fid => friendly(async () => { online(); await fb.updateDoc(at('families', fid), { admins: fb.arrayRemove(uid()) }); }),
    // This account was taken off the list: forget the family and empty the phone's copy.
    removed: () => friendly(async () => {
      await fb.setDoc(at('users', uid()), { fid: null });
      sessionStorage.setItem('picos-removed', '1');
      await wipe();
    }),
    wasRemoved: () => { const r = sessionStorage.getItem('picos-removed'); sessionStorage.removeItem('picos-removed'); return !!r; },

    // ---------- Invite and join ----------
    invite: (fid, { babyName, fromName, role }) => friendly(async () => {
      online();
      const code = newCode(), expiresAt = Date.now() + INVITE_HOURS * 36e5;
      await fb.setDoc(at('invites', code), { fid, babyName, fromName, by: uid(), role, expiresAt: fb.Timestamp.fromMillis(expiresAt), usedBy: null });
      return { code, expiresAt, role };
    }),
    lookup: code => friendly(async () => {
      online();
      const s = code.length >= 8 ? await fb.getDocFromServer(at('invites', code)) : null, i = s?.data();
      if (!i) return { state: 'wrong' };
      return { state: i.usedBy || i.expiresAt.toMillis() < Date.now() ? 'ended' : 'ok', babyName: i.babyName, fromName: i.fromName, fid: i.fid, role: i.role };
    }),
    join: (code, name) => friendly(async () => {
      online();
      const i = (await fb.getDocFromServer(at('invites', code))).data();
      if (!i || i.usedBy || i.expiresAt.toMillis() < Date.now()) throw new Say('This invite has ended. Ask for a new one.');
      const b = fb.writeBatch(db); // all three or none
      b.update(at('families', i.fid), { [`members.${uid()}`]: { name: name.trim(), joinedAt: Date.now(), code }, ...(i.role === 'admin' && { admins: fb.arrayUnion(uid()) }) });
      b.update(at('invites', code), { usedBy: uid() });
      b.set(at('users', uid()), { fid: i.fid });
      await b.commit();
      return i.fid;
    }),

    // ---------- Moving a family that started before accounts (needs firestore.move.rules) ----------
    // No record is touched: the family only gets a member list. "was" = the name on this person's old records.
    moveOld: (fid, was) => friendly(async () => {
      online();
      const mine = { name: was, was, joinedAt: Date.now() };
      try { await fb.setDoc(at('families', fid), { members: { [uid()]: mine }, admins: [uid()], createdAt: Date.now(), old: true }, { merge: false }); }
      catch (e) { if (e.code !== 'permission-denied') throw e; await fb.updateDoc(at('families', fid), { [`members.${uid()}`]: mine, admins: fb.arrayUnion(uid()) }); } // the other phone went first
      await fb.setDoc(at('users', uid()), { fid });
    }),

    // ---------- Records (just enough to see two phones share a baby) ----------
    watchRecords: (fid, cb) => fb.onSnapshot(fb.query(fb.collection(db, 'families', fid, 'entries'), fb.orderBy('start', 'desc'), fb.limit(30)),
      { includeMetadataChanges: true }, s => cb(s.docs.map(d => ({ ...d.data(), id: d.id, waiting: d.metadata.hasPendingWrites }))), () => cb([])),
    add: (fid, type) => { // not awaited, as in the app: it is on the phone at once and goes out when there's signal
      const ref = fb.doc(fb.collection(db, 'families', fid, 'entries'));
      fb.setDoc(ref, { type, start: Date.now(), by: uid(), createdAt: Date.now(), updatedAt: Date.now(), syncedAt: fb.serverTimestamp(), deleted: false }).catch(e => console.error('write failed', e.code));
    },
  };
}
