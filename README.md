# Picos Baby

A shared baby log for two phones: feeds, pumping and milk stock, diapers, sleep and important contacts.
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
                  │   Notion: Feeds,      │
                  │   Pumps, Milk Stock,  │
                  │   Diapers, Sleep,     │
                  │   Contacts,           │
                  │   Supplements, Growth │
```

- **The app** is a web page installed to the home screen (a PWA). It lives in `app/`.
- **Each phone saves to itself first**, then sends to the shared database when there is signal.
  Closing the app or losing signal never loses an entry. The header says "Synced" or "N waiting to sync".
- **The database** is Google Firebase (Firestore), free plan. Both phones share one "family ID",
  a long random code that works like a key. There are no accounts or passwords.
- **Notion is a copy, not the source.** An hourly job on GitHub (`notion-sync/sync.mjs`) copies new
  and changed entries. Edit in the app, and the Notion page updates. Delete in the app, and the Notion page goes to the trash.
  Edits made directly in Notion are not copied back.

## Features (V2)

The app is built from features. Each one is a single file in `app/js/features/` that holds everything about it:
its status tile and its line in the Today box at the top of home, its big button, its card on home, its page,
its cards, and how its records look in Activity and in the edit card. `app/js/features.js` lists them all.

```
 features.js (the list + the switches)
   ├─ breast.js ─┐
   ├─ bottle.js ─┴─ share feeding.js (the Feed tile, button and card)
   ├─ pumping.js
   ├─ milk-stock.js
   ├─ sleep.js
   ├─ diaper.js
   ├─ contacts.js
   ├─ supplement.js  (first V2 feature; keeps its set-up in its own "supplements" collection)
   └─ growth.js      (weight, length, head; also listens to every growth record ever, not just the live week)
 app.js asks the switched-on ones for their pieces and puts the screens together.
```

- **Settings → Features** has an on/off switch per feature. The switches are shared: both phones show the same features.
- **Off only hides.** Records stay in the database, keep going to Notion and to the CSV backup, and all come back when the
  feature is switched on again. Nothing is ever deleted by a switch.
- **Four tabs at the bottom**: **Today** (the handoff card, then the daily checks), **Health** (Growth for now; the tab only
  shows when a health feature is on), **Reports** (every record, with filters) and **More** (Contacts, Settings). The big
  buttons (Feed, Diaper, Sleep, Pump) sit in one row just above the tabs, on every tab, in thumb reach.
- **The handoff card** (top of Today: last feed, last diaper, sleep, and today's totals) is always there. Each switched-on
  feature adds its own row and its own total.
- **Breast and Bottle** share the Feed button and card: with one switched off, the card shows only the other.
- **Adding a feature**: write `app/js/features/<name>.js` (copy a small one like `diaper.js`), add it to the list in
  `features.js`, and add the file to `app/sw.js`. The comment at the top of `features.js` lists every part a feature can have.
- **Per-person layout** (not built): the switches live in one shared record (`meta/features`). A second map per person can be
  added and read first in `isOn()` in `features.js`; nothing else needs to change.

## Pump and milk stock

- **Pump** has its own button. Tap once to start the session timer, tap again to stop it: the Pump page opens with
  the session length on top and a **Left** and a **Right** section, each with its ml (0 = not pumped) and its own minutes.
  Then choose how to store the milk: **Add storage details** (per side: one or more bags, each with a place, Room temp,
  Fridge or Freezer, and a container, Bag or Bottle) or **Combine all** (Left + Right go into shared bags with `LR` codes).
  With **Combine all** chosen, Left and Right fold into one slim line each ("Left 30 ml · 8 min", tap it to change
  the numbers), so only the combined storage stays open. Closing Combine all opens both sides again, numbers kept.
  Save asks for storage if none is chosen. **Cancel** discards the session. Closing the page any other way keeps it as
  "Finish pump". After saving, the codes page shows what to write on each bag; **Back** reopens the Pump page to fix it.
- **Codes**: side, number, place letter: `L-004-B`. A = room temp, B = fridge, C = freezer. When a side has
  two or more bags in the same place, those are numbered instead: `L-004-1`, `L-004-2`, `L-004-C`.
  Records made before this rework keep their old `BPL-`/`BPR-` codes; numbering carries on from them.
- Numbers come from a counter in the database (`meta/milk`) taken inside a transaction, so both phones can save
  at once without clashing. With no signal the phone uses the highest number it knows + 1.
- **Milk stock** (the box under the tiles on the home screen, with Fridge, Freezer and Room temp side by side) opens a page
  listing every bag with its use-by time: room temp 4 hours, fridge 4 days, freezer 6 months, defrosted 24 hours from
  **Defrost**. Bags close to it are flagged. A defrosting bag is grey for 12 hours ("ready in ..."), then ready;
  **Use now** marks it ready early. Tap a bag to defrost it, change what's left, add a note, or discard it.
  Bags are stored in the `milk` collection.
- **Bottle** feeds take from stock (see Feed below). Formula is now called **Other**; older bottles keep working.

## Files

| Path | What it is |
|---|---|
| `app/index.html`, `app/styles.css` | The page and its look |
| `app/js/app.js` | The shell: the tabs (Today, Health, Reports, More), Activity, the edit card, Settings, and routing taps to features |
| `app/js/features.js` | The feature registry: the list of features and their on/off switches |
| `app/js/features/*.js` | One file per feature (Breast, Bottle, Pumping, Milk stock, Sleep, Diaper, Contacts) |
| `app/js/core.js` | Shared helpers every feature uses (formatting, logging a record, cards, the toast) |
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
3. In the app: **More → Settings → Share link**, and send it to Ana Rita.
4. Ana Rita opens it in Chrome, taps **Ana Rita**, and installs it the same way.
5. **Shortcuts:** long-press the Picos icon for **Feed**, **Diaper** and **Sleep / Woke up**. Each does what that quick button does, once the log has loaded. Drag one onto the home screen for its own icon. If they don't show, remove the app from the home screen and install it again from Chrome (the log is kept; it's in the shared database).

### 4. Notion copy
1. Go to https://www.notion.so/profile/integrations → **New integration**. Name it `Picos Baby`, type Internal. Copy the **secret**.
2. Open the **Picos Baby App** page in Notion → **⋯ → Connections → Picos Baby**.
3. In GitHub: **Settings → Secrets and variables → Actions → Secrets tab → New repository secret**, twice:
   - `NOTION_TOKEN`: the Notion secret
   - `FAMILY_ID`: from the app's **Settings → Sync** section
   Use the **Secrets** tab, not Variables: this repository is public and variables can show up in public logs.
4. **Actions → Copy to Notion → Run workflow** to try it straight away. After that it runs every hour.

## Using it

- **Feed**: tap Feed, then Left or Right. The timer starts and the big button becomes **Stop feed**.
  After stopping, the message offers **Start Right** (or Left) to switch sides in one tap.
  The suggested side is the opposite of the last breast used.
  **Bottle** (under Left/Right) opens a panel: Breast milk or Other, a target in ml, and the stock bags (same part of the day
  first, then soonest to expire). Tapping a bag takes only what is still needed. **Start bottle feeding** takes that milk
  out of stock and starts a timer. **Stop** freezes the timer and asks for the leftover; eaten = prepared - leftover.
- **Diaper**: tap Diaper, then Wet, Dirty or Both. Pick a colour first if you want one.
- **Sleep**: one tap on Sleep starts the timer and opens the sleep card, so you set the details while it counts:
  Day ☀️ / Night 🌙 (preset from the clock, 7 AM to 7 PM is day), Cover (Swaddle, Sleeping bag, Blanket), Where (Bedside bassinet, Crib, Cot, Other),
  Sound (Silence, White noise, Music), Night light, and Room temperature (always starts at 23 °C). Cover, place, sound and night light repeat the last sleep.
  Fell asleep earlier? Tap "5 / 15 / 30 min earlier" in the card. Close the card any time; the sleep keeps counting.
  To stop, tap the home button (now **Woke up**): the sleep is saved straight away, with Undo and Edit in the popup.
- **Forgot to log?** Every card has "5 / 10 / 15 / 30 min ago", "1 h ago" and "Other…" at the top.
- **Mistake?** Every save shows **Undo** for 7 seconds at the bottom of the screen. Swipe it left or right to dismiss it sooner.
- **Reports**: the Reports tab shows the Last 7 days card, then **Activity detail** (also the 📋 button on Today): every record, grouped by day. Tap a record to edit it, add a note, or delete it. **Filter** narrows by type (one or more), when (Today, Last 24 h, 7 days, All), who logged it, and order. Filters reset each time you open it.
- **Closing a card**: logging cards open as full pages. Tap ✕ or use Android back. Back on a page returns to its tab, and back on a tab returns to Today.
- **Contacts**: More → Contacts. Each contact has a "When to call" line and a big Call button.
- **Supplements** (💊, Settings → Features → Health): set each one up once under **Manage**: name, dose, once / 2 / 3 times a day,
  and an optional due time per dose (kept for reminders later). Home shows one line per supplement with a **Give** button;
  one tap logs the dose with the time and who gave it, and the line turns green once today's doses are given. Tap the green ✓
  to fix or delete the last dose. **Paused** hides one from home and keeps its history. Doses show in Activity and go to the
  Notion **💊 Supplements** table.
- **Growth** (📏, Settings → Features → Health): after a check-up, tap the Growth card on the Health tab and add the date, weight (kg),
  length and head size (cm), and Clinic or Home. Fill in only what was measured. Health shows the latest measurement, how long ago,
  and the change since the one before ("+120 g since last time"). The Growth page lists every measurement with its change
  (and grams a day for weight); tap one to fix or delete it. Measurements show in Activity and go to the Notion **📏 Growth** table.
  Charts come later with Reports.
- **Baby care** (🛁 Bath, 💆 Massage, ✂️ Nails, Settings → Features → Baby care, each with its own switch): a row on Today
  shows when each was last done ("today ✓", "yesterday", "3 days ago"). One tap logs it now, with Undo and Note (the note card
  also changes the time). A cell turns amber with "due" once its gap has passed: Bath every 2 days, Massage every day,
  Nails every 3 days by default (AAP guidance), shared by both phones. Records show in Reports and go to the Notion
  **🛁 Baby care** table.
- **Tummy Time** (🧸, Settings → Features → Activities): a card in Daily checks on Today, "12 of 20 min" and "8 min left".
  Tap it to start (both phones see the timer), tap again to stop. The daily goal follows the baby's age (10 min in the first
  month, 20 min at 1–2 months, then 30 min, from AAP and WHO guidance) or your own on its page; the card turns green when it's
  reached. Sessions show in Reports and go to the Notion **🧸 Tummy Time** table.
- **Solid food** (🥣, Settings → Features → Activities, **off** until you switch it on at about 6 months): adds a 5th big
  button, **Solids**. Log each meal: type the food (a comma adds it) or tap a recent one, several per meal, then how much
  (Taste, Few spoons, Half, Most, All), liked it (Loved, OK, Refused) and any reaction (rash, vomiting, swelling,
  diarrhoea, other). A first-time food shows **NEW**; if another new food started in the last 3 days the card says so
  (pediatricians usually suggest 2–3 days between new foods). A reaction offers **Add allergy**, and a food with a known
  allergy shows a warning. The Solids card on Today opens **Foods tried** (first day, age, times, liked, reactions).
  Meals show in Activity and the Pediatrician report, and go to the Notion **🥣 Solids** table.
- **Night shifts** (🌙, Settings → Features → Reports, on): no taps. Between 10 PM and 6 AM each phone notes the minutes
  its app is open and being touched (nothing runs in the background). A **Night shifts** row in the Reports list (with last night
  in one line) opens its own page with the team view: **Last night** (times up, how many together), the 6 nights before and the 7-night total. Who was up
  and each one's longest sleep sit behind **Each of you**, closed by default, so it never reads as a scoreboard (Sergio's rule: friendly, no comparison between the parents). Today
  stays as it was.
  A wake-up counts when a feed, diaper, sleep or other record was logged or finished within 15 minutes; two phones up
  within 15 minutes of each other count as together. Getting up without touching the phone can't be seen. The notes
  stay in Firebase (`awake` collection) and are not copied to Notion.
- **Doctor visits** (🩺, Settings → Features → Health): add each check-up or doctor's visit with the date, type (Check-up,
  Sick visit, Vaccines, Other), a title, the doctor (from Contacts or typed), what the doctor said and the next appointment.
  The next appointment shows under **Coming up** on Today and on top of the Health tab from 14 days before. Visits show in
  Reports and go to the Notion **🩺 Doctor Visits** table.
  Its page (Dec 13): a "🩺 N questions waiting" bar, the **Next visit** as a big card with a day countdown, Later visits,
  then Past visits by month (folded until tapped). One card per visit holds its questions, vaccines and notes; each kind has
  its own colour. Questions ticked 🩺 Ask the doctor (or written into the question list, type `question`, not copied to
  Notion) wait on the list until picked for a visit (`askVisit`); on the visit day each gets **✓ Asked** and the doctor's
  answer (`askDone`, `askAnswer`), or "Keep for next time". Today's Coming up card lists them on the visit day.
  Later and Past fold to one row each (closed by default, remembered per phone: `visitsLater`, `visitsPast`). Tapping a
  visit opens it **locked**: a summary of the details (✏️ unlocks the form, with Delete), then questions, vaccines and notes,
  saved as you go. Vaccines are picked per visit like questions (`vacIds`, `vacSet` once the parents pick; until then a
  check-up or vaccines visit shows the ones due now); from the visit day each gets **✓ Given**, which saves the dose.
- **Medicine cabinet** (🧴, Settings → Features → Health): what you keep at home for the baby (name, strength, form,
  month of expiry, note). Its page is sorted by expiry: expired ones amber, the ones expiring in the next 2 months in
  amber text. The Health row says "4 items · 1 expires in March" (or "1 expired" with a badge). Stored in `medicines`.
- **Illness** (🤒, Settings → Features → Health): start an illness (name, symptoms, start date) when the baby is unwell,
  then add temperatures (°C, where measured) and medicines given (picked from the Medicine cabinet, with the dose). While
  it's active: a card first in Daily checks with the last temperature, amber from 38 °C; its page shows when each medicine
  was last given, and for a baby under 3 months a reading of 38 °C or more says to call the pediatrician. **Better now**
  ends it; past illnesses show days, highest temperature and medicines. Records show in Reports and go to the Notion
  **🤒 Illness** table.
  Its page (Dec 13) uses the Doctor visits card style: the active illness as one big card ("Day 2", symptoms, 🌡️ last and
  highest temperature with a small line, 💊 next dose and doses today, 🍼 feeds and wet diapers in the last 24 h against a
  normal day before it started, notes); records grouped by day; past illnesses by month, folded. **When to call**: under
  3 months 38 °C or more, 3 to 6 months 39 °C or more (NHS) shows a red part with 📞 Call (the pediatrician from Contacts),
  on the Today card and in the pop-up after saving the temperature. General guidance, not a diagnosis.
- **Milestones** (⭐, Settings → Features → Health): the baby's firsts with the date and the age (worked out from the birth
  date). Its page suggests what usually comes next for the baby's age (CDC milestones; tap one to add it) and takes your
  own too. **Reports → Milestone report** lists them oldest first with the age, to share as text or print / save as PDF.
  Milestones go to the Notion **⭐ Milestones** table.
- **Allergies** (⚠️, Settings → Features → Health): what the baby is allergic to (food, medicine, other), what happens and
  whether it's serious (red, serious ones first). Medicine allergies and serious ones show on top of the Medicine cabinet
  (with ⚠️ next to a matching medicine) and warn you as you type that medicine in Illness. Stored in `allergies`.
- **Daily rhythm** (🕒, Reports, Settings → Features → Reports): one row per day across the 24 hours (newest on top):
  sleep as purple bars, feeds as orange ticks, diapers as green dots, night hours (19:00 to 07:00) shaded. Last 7 or 30
  days (30 loads the older days once). Under it, per day over the full days: longest sleep stretch (counted on the morning
  it ends), night and day sleep, feeds and the usual gap between feeds, each with an arrow against the period before. Tap a
  day to see its records in Activity detail.
- **Pediatrician report** (🩺, Reports, Settings → Features → Reports): one page for check-ups, for the last 7 days, the
  last 30 days or since the last doctor visit: allergies, latest growth, feeds / sleep / diapers per day (full days only),
  supplements given, vaccines, illness (highest temperature, medicines), new milestones, and the last visit with the next
  appointment. Sections only show for features that are on and have records. Share it as text or print / save as PDF.
- **Vaccines** (💉, Settings → Features → Health): the list starts empty; you add the vaccines you choose. **+ Add** offers
  the recommended ones (UAE national schedule, with the usual age; check the ages with your pediatrician) to tick, or type your
  own with an age or an exact date. Due dates come from the birth date. The Vaccines page (Health tab) shows what's to give
  (overdue in amber) and what's given; **Mark given** saves the date, Clinic or Home and a note. Vaccines due in the next 14 days
  or overdue show under **Coming up** on Today. Given doses show in Reports and go to the Notion **💉 Vaccines** table.
- **Stats & Trends** (📈, Settings → Features → Reports): a "Last 7 days" card at the top of the Reports tab. One bar per day
  (today last and lighter, because it isn't over) for **Feeds** (feeding sessions), **Sleep** (hours; a night is split at
  midnight) or **Wet diapers**; the buttons above switch between them. Underneath: the average per day for each, from finished
  days only (today and days before the first record are left out), with yesterday's number and an arrow against the day before.
  Tap a bar to show only that day in the list below; tap it again, "Show all days" or Clear to undo. It reads the 7 days the
  app already keeps, so nothing new is stored.
- **Feature pages**: in Settings → Features, the switch turns a feature on or off; tapping its name opens its own page
  with its settings (Baby care: how often). Other features' pages are ready for their settings later.
- **Day and night**: Auto by default (light by day, a dim warm night look from 10 PM to 6 AM, switching by itself). Settings → Day and night also has Match phone, Always light and Always night. Per phone.
- **Offline**: the app opens and logs with no signal; entries wait on the phone and send when signal returns. Older days on Reports (beyond the live week) need signal and say so when offline.
- **Backup**: Settings → Download CSV.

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

- `tests/logic.test.mjs`: the bottle-feeding maths on its own (no browser or database).
- `tests/sync.test.mjs`: two phones, offline writes, closing the app while offline, edits from both phones, deletes, no duplicates.
- `tests/offline.test.mjs`: the real app opened from scratch with no signal, logging, Reports pages offline, closed again, then everything reaches the other phone.
- `tests/look.test.mjs`: Auto / Match phone / Always light / Always night at different hours, switching while open, the Settings picker.
- `tests/picker.test.mjs`: the date and time picker: the band stays in the middle, the wheels loop (12 → 1, 59 → 00), the calendar always has 6 rows, and the 12 / 24 hour clock (no AM/PM wheel on 24 hour).
- `tests/app.test.mjs`: the real screens on two simulated Android phones, end to end.
- `tests/features.test.mjs`: the V2 feature switches on two phones: home, Feed card and Activity follow them, records survive off and on.
- `tests/supplement.test.mjs`: Supplement on two phones: set-up, Give, green when done, Activity, edit, pause, switch off.
- `tests/growth.test.mjs`: Growth on two phones: number reading, a measurement older than the live week, change since last time, page, edit, delete, switch off.
- `tests/care.test.mjs`: Baby care on two phones: the Today row, one-tap log and Undo, due after the gap, an old bath outside the live week, the feature page and its gap (shared), Reports chip and edit, switches.
- `tests/help.test.mjs`: ❓ How this page works: every feature, page and card has help, the entry points (⋮ row, 👁 row, ? on cards), Back closes it, and every section title, field and main button on each page is mentioned in its help (update the help in the same PR as the page).
- `tests/stats.test.mjs`: Stats & Trends: the day totals and averages, the card on Reports, switching Feeds / Sleep / Wet diapers, tapping a bar, switches.
- `tests/vaccines.test.mjs`: Vaccines on two phones: due dates, empty start, add suggested and own, Coming up, mark given, an old dose, edit, remove and Undo, Reports, switch.
- `tests/tummy.test.mjs`: Tummy Time on two phones: goal by age, minutes today, start and stop across phones, the card, its page, edit, switch.
- `tests/visits.test.mjs`: Doctor visits on two phones: add with the doctor from Contacts, next appointment under Coming up, an old visit, edit, delete and Undo, Reports, switch.
- `tests/cabinet.test.mjs`: Medicine cabinet on two phones: expiry maths, add, sorted by expiry with expired ones amber, Health row and badge, edit, remove and Undo, switch.
- `tests/illness.test.mjs`: Illness on two phones: start, temperatures (amber, under-3-months warning), a medicine from the cabinet, the Today card, Reports, edit, delete and Undo, Better now, past illnesses, switch.
- `tests/milestones.test.mjs`: Milestones on two phones: age maths, suggestions by age, add from a suggestion and their own, edit, delete and Undo, Reports, the Milestone report and its share text, switch.
- `tests/allergies.test.mjs`: Allergies on two phones: add, serious first and red, the badge, the cabinet banner, the warning in Illness, edit, remove and Undo, switch.
- `tests/pedreport.test.mjs`: the Pediatrician report with 12 seeded days: every section, per-day averages, Last 30 days loading older days, Since last visit, share text, switches.
- `tests/rhythm.test.mjs`: Daily rhythm: feed sessions, night hours and longest stretch maths, 20 seeded days, the rows, the numbers and arrows, Last 30 days loading older days, tapping an old day and back, switch.
- `tests/nights.test.mjs`: Night shifts: wake-ups, together and longest sleep maths, awake marks from two phones at 2 AM, nothing saved by day or when off, the Night shifts row on Reports and its page.
- `tests/solids.test.mjs`: Solid food on two phones: off by default, the 5th button, meals (typed and recent foods, NEW, the 2–3 day note, reaction → Add allergy, allergy warning), Today card and box, Foods tried, Activity chip and edit, Pediatrician report, switch.
- `tests/notion.test.mjs`: the Notion copy against a fake Notion that checks every property name and option against the real databases.

While `projectId` in `app/config.js` is `REPLACE_ME` (or the URL has `?emu=1`), the app uses the local test database.

## Versions

- **V1 ("Baby App V1")** is tagged `v1.0`, with a Release on GitHub listing its features. It is the app as used before the
  feature-module restructure. To go back to it, see the Release notes or ask Claude to "roll back to v1.0".
- **V2** splits the app into features with on/off switches (see Features above). Records are stored exactly as in V1, so
  rolling back to V1 keeps every record; V1 just ignores the switches record.
  Features added in V2 (Supplement, Growth) are not in V1: after a rollback their set-up is ignored, and their past doses
  and measurements would show in V1's Activity as "Slept 0 min" rows. Nothing breaks and nothing is lost; going forward again brings them back.

## Rule for this public repository

Nothing sensitive is ever committed here: no entries, contacts, baby name or birth date, family ID or invite link, tokens or keys, real email addresses or phone numbers, or screenshots with real data.
Those belong on the phones, in Firebase, or in GitHub's encrypted secrets. Any change that would break this rule is flagged to Sergio before it is committed.
