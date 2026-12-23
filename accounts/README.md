# Picos accounts (standalone)

Sign-in and families for Picos, built on its own. **Nothing here is part of the live app**: the site only publishes the
`app/` folder. It plugs into the app later, when everything is ready.

## How it works

Think of a building with one room per baby.

- **Your account is your ID card.** Google, or an email and password, proves who you are. Firebase checks it, and Picos never sees a password.
- **A family is a room with a list on the door.** The list holds the family's accounts. Being on it is the only way in.
- **Admins look after the list.** Whoever starts the log is an admin. Admins can add people, make someone else an admin, and remove members. Members see and log everything.
- **An invite is a key that works once.** It lasts 48 hours. Joining puts your name on the door list and uses up the key in one step.
- **The locks are on Google's side** (`firestore.rules`). Every read and every write is checked against the door list, so changing the app on a phone doesn't open anything.

| What happens | What is saved | Who can open it |
|---|---|---|
| You sign in | Your account, kept by Firebase | You |
| You create a baby | `families/<id>` with you on the door list, and the baby's name and date inside | You |
| An admin makes an invite | `invites/<code>`: baby's name, your name, the role, end time | Anyone holding the code |
| Someone joins | Their name on the door list (and the admin list, if invited as a parent), the invite marked as used | The whole family |
| Someone logs a feed | A record inside the family, with the account of who logged it | The whole family |
| Someone changes their name | Only the door list. Old records follow, because they hold the account, not the name | The whole family |
| Someone leaves or is removed | Their name comes off the door list and is kept in a "past" list, so their records still show it. No record is deleted | Those still in the family |

Rules worth knowing:

- An admin can't remove or demote another admin. In a chat group being removed is annoying; here a parent would lose their own baby's records.
- The last admin can't leave or step down, because nobody could add people any more.
- Only admins can edit the baby's name and birth date.
- A family can hold up to eight accounts. A parent who loses their account can be invited again with a new one.
- When someone is removed, the database closes to them at once. Their phone wipes its own copy the next time the app is open with signal.

## Moving a family that started before accounts

No record is changed or copied. The family only gets a door list, with both parents as admins.

1. The temporary locks (`firestore.move.rules`) go up. Everything works as before.
2. The first phone signs in. The second phone still works without an account.
3. The second phone signs in. From that moment the old secret link opens nothing.
4. The final locks (`firestore.rules`) replace the temporary ones.

`tests/move.test.mjs` rehearses this with the app's own test-baby records. Still to do when this plugs into the app: the hourly Notion copy needs its own key,
because it reads the database through the old secret link today.

## The files

- `js/accounts.js`: everything that talks to Firebase. No screens. This is the part that moves into the app.
- `js/screens.js`: the screens. `js/shared.js`: small rules both use.
- `js/fake.js` and `demo/`: the demo with three pretend phones, no Firebase.
- `js/config.js`: the address of the **test** Firebase project. Until it's filled in, the page uses a local test database.
- `firestore.move.rules` is made from `firestore.rules` by `make-move-rules.mjs`. Don't edit it by hand.

## Run and test

```
node accounts/build.mjs && node accounts/serve.mjs          # http://localhost:5190/?emu=1 and /demo.html
cd accounts && npx firebase emulators:start --only auth,firestore --project demo-picos-accounts
node accounts/tests/locks.test.mjs     # tries to break in
node accounts/tests/phones.test.mjs    # four phones, tapping the real screens
node accounts/tests/move.test.mjs      # moving an old family (run it alone, it swaps the locks)
```

Google's own sign-in window can't open in these tests. It needs a check on a real phone.
