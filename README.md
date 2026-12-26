# Picos Baby

A shared baby app for two phones: feeds, pumping and milk stock, diapers, sleep, baby care, health records and reports.
Built for one-handed use at 3 AM. Works offline. Copies everything to Notion every hour.

## How it fits together

```
 Sergio's phone ──┐                       ┌── Ana Rita's phone
 (app + its own   │   Firebase database   │   (app + its own
  offline copy)   ├──►  (free plan)  ◄────┤    offline copy)
                  │          │            │
                  │          ▼            │
                  │   GitHub job, hourly  │
                  │          │            │
                  │          ▼            │
                  │    Notion (a copy)    │
```

- **The app** is a web page installed to the home screen (a PWA). It lives in `app/`.
- **Each phone saves to itself first**, then sends to the shared database when there is signal.
  Closing the app or losing signal never loses an entry. 🔄 marks what is still waiting to sync.
- **The database** is Google Firebase (Firestore), free plan. Both phones share one "family ID",
  a long random code that works like a key. There are no accounts or passwords.
- **Notion is a copy, not the source.** An hourly job on GitHub (`notion-sync/sync.mjs`) copies new
  and changed entries. Edit in the app, and the Notion page updates. Delete in the app, and the Notion page goes to the trash.
  Edits made directly in Notion are not copied back. It covers feeds, pumps, milk stock, diapers, sleep, contacts, supplements,
  growth, baby care and play, vaccines given, tummy time, doctor visits, illness, milestones and solids. Settings, allergies, the medicine
  cabinet and the supplies list stay in the app.

## Features

The app is built from features. Each one is a file in `app/js/features/` that holds everything about it: its button or card,
its page, its settings, and how its records look in Activity. `app/js/features.js` lists them all and explains every part a feature can have.

| Group | Features |
|---|---|
| Activities | Breast feeding, Bottle feeding, Pumping, Colostrum (off), Sleep, Diaper, Tummy Time, Play (off), Solid food (off) |
| Baby care | Bath, Massage, Nails, Face, Ear & nose, Cord, and your own care items |
| Health | Supplements, Growth, Doctor visits, Vaccines, Illness, Medicine cabinet, Milestones, Allergies / Reactions, Contacts |
| Reports | Stats & Trends, Daily rhythm, Night shifts, Pediatrician report, Growth graphs, Milestone report, Diaper brands |
| Tools | Milk stock, Supplies list, Reminders (on screen only, see below), Past records, Test baby |

"Off" = switched off until you turn it on in **Settings → Features**.

- **A switch only hides.** The switches are shared by both phones. Records of a switched-off feature stay in the database, keep
  going to Notion, and come back when it is switched on again.
- **Five tabs**: Today, Health, Milestones, Milk stock and More (Activity, Reports, Reminders, Contacts, Supplies, Settings).
  Each phone picks its own order in **Settings → ✨ Personalize**.
- **Today**: what is due now, Happened today (the shift handoff), Baby care, Daily checks, Coming up, and up to 4 big buttons.
  Each phone arranges its own with **⋮ → Arrange Today**.
- **⋮ in the top right** of every page and card opens its settings, and the ⓘ there explains how that page works.
- **Adding a feature**: write `app/js/features/<name>.js` (copy a small one like `tummy.js`), add it to the list in `features.js`,
  add the file to `app/sw.js` and raise its `VERSION`, and write its help text in `app/js/help/`.

## Pump and milk stock

- **Pump**: tap once to start the timer, tap again to stop. Fill in the ml for Left and Right, then store the milk per side
  (**Add storage details**) or together (**Combine all**).
- **Bag codes**: side, number, place letter: `L-004-B`. A = room temp, B = fridge, C = freezer. They can be changed or hidden in Milk stock settings.
- Numbers come from a counter in the database (`meta/milk`) taken inside a transaction, so both phones can save
  at once without clashing. With no signal the phone uses the highest number it knows + 1.
- **Use-by times**: room temp 4 hours (1 hour if over 25 °C), fridge 4 days, freezer 6 months, defrosted 24 hours.
  Colostrum: fridge 48 hours unless changed. Expired bags are red and never picked for you.
- Bags are stored in the `milk` collection. A breast milk bottle takes its milk from there.

## Files

| Path | What it is |
|---|---|
| `app/index.html`, `app/styles.css` | The page and its look |
| `app/js/app.js` | The shell: the tabs, Activity, the edit card, Settings, and routing taps to features |
| `app/js/features.js` | The feature registry: the list of features and their on/off switches |
| `app/js/features/*.js` | The features, one file each |
| `app/js/opts.js`, `pagesettings.js`, `ownlist.js` | The shared pattern behind every settings page |
| `app/js/layout.js`, `corner.js`, `nav.js` | Arrange pages, the ⋮ button, and the one way to go back |
| `app/js/help.js`, `app/js/help/` | The help text for every page |
| `app/js/anniversary.js` | The anniversary card on Today: dates, words, confetti |
| `app/js/alertrules.js` | What is due, and when (used by Reminders) |
| `app/js/testdata.js`, `testbaby.js` | 🧪 Test baby: made-up records to try the app with |
| `app/js/core.js` | Shared helpers every feature uses (formatting, logging a record, cards, the pop-up) |
| `app/js/logic.js` | The maths: time since last feed, next side, today's totals |
| `app/js/db.js` | Saving and syncing |
| `app/config.js` | Your Firebase settings (the one file you edit) |
| `app/sw.js` | Makes the app open with no signal |
| `firestore.rules` | Who can read and write the database |
| `notion-sync/sync.mjs` | The hourly Notion copy |
| `.github/workflows/pages.yml` | Publishes the app to GitHub Pages |
| `.github/workflows/notion-sync.yml` | Runs the Notion copy every hour |
| `tests/` | Automatic checks (see below) |

## One-time setup (about 15 minutes)

### 1. Firebase (the shared database)
1. Go to https://console.firebase.google.com and click **Create a project**. Name it `picos-baby`. Turn Google Analytics off.
2. In the left menu: **Build → Firestore Database → Create database**. Pick the location closest to you, then **Start in production mode**.
3. Open the **Rules** tab, replace everything with the contents of `firestore.rules`, and click **Publish**.
4. Go to **Project settings** (gear icon) → **Your apps** → the **</>** (Web) button. Name it `picos`, skip Hosting, and click **Register app**.
5. Copy the `firebaseConfig` block it shows you and send it to Claude, or paste it into `app/config.js`. These values are not secret.

### 2. GitHub (hosting and the hourly job)
1. Create a new **public** repository called `picos-baby-app` with nothing in it, and tell Claude. Claude pushes the code.
2. In the repository: **Settings → Pages → Source: GitHub Actions**.
3. The app appears at `https://<your-username>.github.io/picos-baby-app/`.

**What being public shows, and what it doesn't.** Anyone can read the code, the Firebase settings in `app/config.js`
(these are public by design, since every visitor's browser downloads them anyway), and the first names Sergio and Ana Rita.
No entries, contacts, baby name, family ID or Notion secret are ever in the repository. Those live only on the phones,
in Firebase, and in GitHub's encrypted secrets.

### 3. Phones
1. On Sergio's phone, open the app link in **Chrome**. Enter the baby's name and birth (or due) date, and tap **Sergio**.
2. Chrome menu **⋮ → Add to home screen → Install**.
3. In the app: **More → Settings → Family & sharing → Share link**, and send it to Ana Rita.
4. Ana Rita opens it in Chrome, taps **Ana Rita**, and installs it the same way.
5. **Shortcuts:** long-press the Picos icon for **Feed**, **Diaper** and **Sleep / Woke up**. Each does what that quick button does, once the log has loaded. Drag one onto the home screen for its own icon. If they don't show, remove the app from the home screen and install it again from Chrome (the log is kept; it's in the shared database).

### 4. Notion copy
1. Go to https://www.notion.so/profile/integrations → **New integration**. Name it `Picos Baby`, type Internal. Copy the **secret**.
2. Open the **Picos Baby App** page in Notion → **⋯ → Connections → Picos Baby**.
3. In GitHub: **Settings → Secrets and variables → Actions → Secrets tab → New repository secret**, twice:
   - `NOTION_TOKEN`: the Notion secret
   - `FAMILY_ID`: from the app's **Settings → Data & privacy**
   Use the **Secrets** tab, not Variables: this repository is public and variables can show up in public logs.
4. **Actions → Copy to Notion → Run workflow** to try it straight away. After that it runs every hour.

## Using it

Every page explains itself: tap **⋮**, then **ⓘ**. The full list is in **Settings → Help & resources**. The basics:

- **Feed**: tap Feed, then Left or Right. The timer starts; the suggested side is the opposite of the last one used.
  **Bottle** takes milk from the stock or logs formula, and asks what was left over.
- **Diaper**: tap Diaper, then Wet, Dirty or Both.
- **Sleep**: tap Sleep to start. Tap it again for the details, or **Baby woke up** to stop.
- **Forgot to log?** Use the time chips (5, 10, 15 min or Pick a time), or **+ Past record** for something already finished.
- **Mistake?** Every save shows **Undo**. A timer started by mistake has a red **Cancel this feed / sleep / pump** at the bottom.
- **Fix a record**: tap Happened today, or More → Activity, then tap the record.
- **Offline**: the app opens and logs with no signal. Entries send when signal returns. Older days on Reports need signal.
- **Day and night**: light by day, a dim warm look in the night hours (8 PM to 7 AM unless changed in Sleep settings).
- **Reminders**: the page and the Due now line on Today show what is due while the app is open. **The phones do not ring yet.**
- **Download CSV** (Settings → Data & privacy): the last 7 days plus anything loaded on screen. It is not a full backup of every record.
- **Try it safely**: Settings → 🧪 Test baby loads made-up records and removes them again. They never go to Notion.

Health advice in the app (AAP, CDC, WHO, NHS) is general guidance, not a diagnosis.

## Costs and limits

Free. Firebase's free plan allows 50,000 reads and 20,000 writes a day. This app uses a few hundred to a few thousand.
GitHub Pages and GitHub Actions are free for public repositories. Nothing here needs a credit card.

## For developers: running the tests

```
npm install
npx firebase emulators:start --only firestore --project demo-picos   # needs Java
npm run serve                                                          # in a second terminal
npm test
```

Each file in `tests/` covers one feature or one batch of changes and says what it checks in its first lines. Run one with
`node tests/<name>.test.mjs`. The ones to know:

- `tests/sync.test.mjs`: two phones, offline writes, edits from both phones, deletes, no duplicates.
- `tests/offline.test.mjs`: the app opened from scratch with no signal, then everything reaches the other phone.
- `tests/app.test.mjs`: the main screens on two simulated Android phones, end to end.
- `tests/help.test.mjs`: every page has help, and the help mentions every title, field and button (update it with the page).
- `tests/notion.test.mjs`: the Notion copy against a fake Notion.

While `projectId` in `app/config.js` is `REPLACE_ME` (or the URL has `?emu=1`), the app uses the local test database.

## Versions

| Version | Tag | What it is |
|---|---|---|
| **Baby App V1** | `v1.0` | December 2, 2026. Feed, diaper, sleep, pump, milk stock and contacts, before the app was split into features |
| **Baby App V2** | `v2.0` | December 23, 2026. Everything described in this README |
| V3 | | The work after V2 |

Each saved version has a tag and a [Release](https://github.com/sergiopype/picos-baby-app/releases) with its notes.

### Going back to V2

Ask Claude to "roll back to V2", or do it by hand. It is one pull request that puts back the `app/` folder only:

```
git switch -c back-to-v2 origin/main
git rm -rq app
git checkout v2.0 -- app
git commit -m "Go back to Baby App V2"
```

Merge it, wait for **Publish app** to finish under Actions, then open the app on both phones. They update by themselves.

- **It changes the app, not the records.** Records stay in Firebase, including the ones made after V2. It does not undo an edit or bring back a deleted record.
- **Later kinds of records** show in V2 as a plain line with a dot (•) and an internal name. V2 has no page for them. They return in full when you go forward again.
- **Leave `notion-sync/` as it is.** V2's copy job does not know later kinds of records and would file them under Sleep in Notion.
- **Check the database first.** V2 needs the `firestore.rules` and the Firebase project it was saved with. If accounts have been
  added, the rules locked, or the records moved since then, V2 can't read them until that is dealt with, so plan that step before merging.

### Going back to V1

The same steps with `v1.0`. V1 knows far fewer kinds of records, so everything added in V2 (growth, vaccines, visits and so on)
would show in its Activity as "Slept 0 min". The records themselves stay in Firebase.

## Rule for this public repository

Nothing sensitive is ever committed here: no entries, contacts, baby name or birth date, family ID or invite link, tokens or keys, real email addresses or phone numbers, or screenshots with real data.
Those belong on the phones, in Firebase, or in GitHub's encrypted secrets. Any change that would break this rule is flagged to Sergio before it is committed.
