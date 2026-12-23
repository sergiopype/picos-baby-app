// Small rules used by both the real accounts (accounts.js) and the pretend ones (fake.js).
const CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L: they get mixed up when read aloud
const random = (n, set) => Array.from(crypto.getRandomValues(new Uint8Array(n * 4))).filter(b => b < 256 - (256 % set.length)).slice(0, n).map(b => set[b % set.length]).join('');
export const newCode = () => random(8, CHARS);
export const newFamilyId = () => random(24, 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789');
export const cleanCode = s => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
export const showCode = c => `${c.slice(0, 4)} ${c.slice(4)}`;
export const INVITE_HOURS = 48;
// An error with words a parent can act on.
export class Say extends Error {}
// The family's members as a list, oldest first.
export const people = fam => Object.entries(fam?.members || {}).map(([uid, m]) => ({ uid, ...m, admin: !!fam.admins?.includes(uid) })).sort((a, b) => (a.joinedAt || 0) - (b.joinedAt || 0));
// Who logged a record. New records hold the person's account ID, so a changed name shows everywhere.
// People who left are kept in "past", so their records still show a name.
// Records from before accounts hold a name; the member with that old name ("was") owns them.
export const whoIs = (by, fam) => { const p = [...people(fam), ...people({ members: fam?.past })].find(m => m.uid === by || (m.was && m.was === by)); return p ? p.name : String(by || ''); };
export const initials = n => String(n || '').trim().split(/\s+/).map(w => w[0]?.toUpperCase() || '').slice(0, 2).join('');
