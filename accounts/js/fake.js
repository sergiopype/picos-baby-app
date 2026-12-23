// A pretend backend in memory, with the same functions as accounts.js, for the demo page.
// Two phones share one `world`. Every step calls world.tell(...) so the page can explain it.
import { Say, newCode, INVITE_HOURS } from './shared.js';
export function makeWorld(onChange = () => {}) {
  const w = { accounts: {}, users: {}, families: {}, invites: {}, subs: new Set(), steps: [], n: 0,
    changed() { for (const f of [...w.subs]) f(); onChange(w); },
    tell(who, title, text) { w.steps.unshift({ who, title, text }); },
    // The same question the real locks ask.
    allowed: (uid, fid) => !!w.families[fid]?.members[uid] };
  return w;
}
export function fakePhone(w, who, google) {
  let user = null, tellUser = () => {};
  const watch = (read, cb) => { let was; const f = () => { const v = JSON.stringify(read() ?? null); if (v !== was) { was = v; cb(JSON.parse(v)); } }; w.subs.add(f); queueMicrotask(f); return () => w.subs.delete(f); };
  const wait = () => new Promise(r => setTimeout(r, 350));
  const gone = (fid, id) => { const f = w.families[fid]; f.past[id] = f.members[id]; delete f.members[id]; };
  const enter = async (email, name, isGoogle) => { await wait();
    const uid = (w.accounts[email] ||= { uid: 'account-' + ++w.n, name, email, google: isGoogle, verified: isGoogle }).uid; user = w.accounts[email];
    w.tell(who, 'Signed in', isGoogle ? 'Google confirms who this is and tells Firebase. The app never sees the Google password.' : 'Firebase keeps a scrambled form of the password, so nobody can read it back. It also emails a link to confirm the address.');
    tellUser({ ...user }); w.changed(); return uid; };
  return {
    onUser: cb => { tellUser = cb; cb(null); },
    google: () => enter(google.email, google.name, true),
    signUp: async (email, pw) => { if (pw.length < 8) throw new Say('Use at least 8 characters for the password.'); if (w.accounts[email]) throw new Say('This email already has an account. Sign in instead.'); await enter(email, '', false); w.accounts[email].pw = pw; },
    signIn: async (email, pw) => { if (w.accounts[email]?.pw !== pw) throw new Say('That email and password don\'t match. Try again or reset the password.'); await enter(email); },
    resetPassword: wait, confirmEmailAgain: wait,
    checkConfirmed: async () => { await wait(); w.accounts[user.email].verified = true; return true; }, // the demo has no inbox
    signOut: async () => { await wait(); user = null; w.tell(who, 'Signed out', 'This phone\'s copy is wiped. The records stay in the database and come back at the next sign-in.'); tellUser(null); w.changed(); },
    watchMyFamily: cb => watch(() => w.users[user?.uid], cb),
    create: async ({ me, baby, birth }) => { await wait(); const fid = 'family-' + ++w.n;
      w.families[fid] = { members: { [user.uid]: { name: me, joinedAt: Date.now() } }, admins: [user.uid], past: {}, baby: { name: baby, birth }, entries: [] }; w.users[user.uid] = fid;
      w.tell(who, 'Family created', `A new room for ${baby}, with ${me} as the only name on its door list, and its admin.`); w.changed(); return fid; },
    watchFamily: (fid, cb) => watch(() => (w.allowed(user?.uid, fid) ? { members: w.families[fid].members, admins: w.families[fid].admins, past: w.families[fid].past } : false), cb),
    watchBaby: (fid, cb) => watch(() => w.families[fid]?.baby, cb),
    watchRecords: (fid, cb) => watch(() => w.families[fid]?.entries || [], cb),
    rename: async (fid, name) => { await wait(); w.families[fid].members[user.uid].name = name; w.tell(who, 'Name changed', 'Records hold the account, not the name, so old records show the new name too.'); w.changed(); },
    leave: async fid => { await wait(); w.families[fid].admins = w.families[fid].admins.filter(u => u !== user.uid); gone(fid, user.uid); w.users[user.uid] = null; w.tell(who, 'Left the family', 'The name is off the door list, so the records are closed to this account at once. Nothing was deleted.'); w.changed(); },
    remove: async (fid, fam, id) => { await wait(); const { name } = w.families[fid].members[id]; gone(fid, id); w.tell(who, `${name} was removed`, 'The name is off the door list, so every record is closed to that account at once. What they logged stays, with their name.'); w.changed(); },
    makeAdmin: async (fid, id) => { await wait(); w.families[fid].admins.push(id); w.tell(who, 'New admin', `${w.families[fid].members[id].name} can now add and remove people. The database checks this on every try, not only the buttons on the phone.`); w.changed(); },
    stepDown: async fid => { await wait(); w.families[fid].admins = w.families[fid].admins.filter(u => u !== user.uid); w.tell(who, 'Stopped being admin', 'Still on the door list, so the records stay open. Adding and removing people is now refused.'); w.changed(); },
    removed: async () => { w.users[user.uid] = null; w.changed(); },
    invite: async (fid, { babyName, fromName, role }) => { await wait(); const code = newCode(), expiresAt = Date.now() + INVITE_HOURS * 36e5; w.invites[code] = { fid, babyName, fromName, role, expiresAt, usedBy: null };
      w.tell(who, 'Invite made', 'A key that works once and expires in 48 hours. It says whose log it is, who sent it, and whether the person joins as an admin or a member.'); w.changed(); return { code, expiresAt, role }; },
    lookup: async code => { await wait(); const i = w.invites[code]; if (!i) return { state: 'wrong' };
      if (!i.usedBy) { w.tell(who, 'Invite opened', 'The phone can see the baby\'s name and who sent the invite. The records are still closed.'); w.changed(); }
      return { ...i, state: i.usedBy || i.expiresAt < Date.now() ? 'ended' : 'ok' }; },
    join: async (code, name) => { await wait(); const i = w.invites[code]; if (!i || i.usedBy) throw new Say('This invite has ended. Ask for a new one.');
      i.usedBy = user.uid; w.families[i.fid].members[user.uid] = { name, joinedAt: Date.now() }; if (i.role === 'admin') w.families[i.fid].admins.push(user.uid); w.users[user.uid] = i.fid;
      w.tell(who, 'Joined', `${name} is now on the door list as ${i.role === 'admin' ? 'an admin' : 'a member'}, and the invite is used up, both in the same step.`); w.changed(); return i.fid; },
    add: (fid, type) => { w.families[fid].entries.unshift({ id: 'r' + ++w.n, type, start: Date.now(), by: user.uid }); w.tell(who, 'Record saved', 'It is saved on this phone first, then in the database, which passes it to the other phones.'); w.changed(); },
  };
}
