// Writes firestore.move.rules: the same locks plus a temporary door for a family that started before accounts.
// Used only while the existing two phones move over, then replaced by firestore.rules.
import fs from 'node:fs';
const here = new URL('.', import.meta.url);
let r = fs.readFileSync(new URL('firestore.rules', here), 'utf8');
const swap = (a, b) => { if (!r.includes(a)) throw new Error('firestore.rules changed, update make-move-rules.mjs: ' + a); r = r.replace(a, b); };
swap("rules_version = '2';", "// MADE BY make-move-rules.mjs. Temporary: only while the existing family moves onto accounts.\nrules_version = '2';");
// The first phone puts its account on the old family; "old: true" keeps the old way in open for the second phone.
swap("hasOnly(['members', 'admins', 'createdAt'])", "hasOnly(['members', 'admins', 'createdAt', 'old'])");
swap('(joins(fid) || ', '(joins(fid) || joinsOld() || ');
swap('      // Rename: only your own name.', `      // Second phone of an old family: it knows the old secret ID. Closes by itself once two accounts are in.
      function joinsOld() {
        return resource.data.get('old', false) == true && resource.data.members.size() < 2 && samePast()
          && after().admins == before().admins.concat([me()])
          && !(me() in resource.data.members) && change().affectedKeys().hasOnly([me()]) && change().addedKeys().hasOnly([me()])
          && goodName(request.resource.data.members[me()].name);
      }
      // Rename: only your own name.`);
swap('    function goodName(n)', `    // The old way in: no account needed, only the secret ID. Open while no phone, or only one, has moved.
    function oldDoor(fid) {
      return fid.size() >= 20 && (!exists(/databases/$(database)/documents/families/$(fid))
        || (family(fid).get('old', false) == true && family(fid).members.size() < 2));
    }
    function goodName(n)`);
swap("if part != 'meta' && inside(fid);", "if part != 'meta' && (oldDoor(fid) || inside(fid));");
swap('allow read: if inside(fid);', 'allow read: if oldDoor(fid) || inside(fid);');
swap("allow write: if name == 'baby' ? runs(fid) : inside(fid);", "allow write: if oldDoor(fid) || (name == 'baby' ? runs(fid) : inside(fid));");
fs.writeFileSync(new URL('firestore.move.rules', here), r);
