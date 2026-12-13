// Help text: tools and reports. Shape and rules: see ../help.js. Element names = the app map Legend.
const checked = 'version 69 · Dec 13';
export default {
  stock: { title: 'How Milk stock works', checked,
    what: 'Every bag of pumped milk at room temperature, in the fridge and in the freezer, oldest first, with its use-by time.',
    parts: [
      ['Top bar', 'How many ml in how many bags.'],
      ['Bag rows', 'Each bag: its code, ml, where it is, when it was pumped and "use within". Expired bags turn red. Tap one to open it.'],
      ['Bag Card', 'Where it is and its limit, 🌡️ Hot room or outside (over 25 °C), Milk left, + Add note, and the move button (❄️ Move to fridge, 💧 Defrost · move to fridge, Use now).'],
      ['Discard and Delete', 'Discard = the milk was thrown away (it stays in the history). Delete · logged by mistake = the bag never existed.'],
      ['Guidance line', 'The storage limits: room 4 hours (1 hour if hot), fridge 4 days, freezer 6 months, defrosted 24 hours and never back in the freezer.'],
    ],
    how: [
      ['Move a bag to the fridge', ['Tap the bag.', 'Tap ❄️ Move to fridge.']],
      ['Defrost a frozen bag', ['Tap the bag.', 'Tap 💧 Defrost · move to fridge. Its 24 hours start then.']],
      ['Use a bag in a bottle', ['On the Feed card, tap Bottle → Breast milk and tick the bag.', 'The ml come off here by themselves.']],
    ],
    know: ['Bags are made when you save a pump session.', 'The app never picks an expired bag for you: check before using.'],
  },
  contacts: { title: 'How Contacts works', checked,
    what: 'Important numbers in one place: pediatrician, hospital, nurse line, family.',
    parts: [
      ['Contact rows', 'Name, role and location. Tap a Row for the details with Call and 📍 Map.'],
      ['New contact Card', 'Name, Role, Phone, Email, 📍 Location and a note. 📇 From phone contacts fills it in where the phone allows.'],
    ],
    how: [
      ['Add the pediatrician', ['Tap ＋.', 'Type the name or pick from phone contacts, set Role to Pediatrician, Save.']],
    ],
    know: ['Both phones share the same list.', 'Doctors here can be picked on Doctor visits.'],
  },
  supplies: { title: 'How Supplies list works', checked,
    what: 'A shared shopping list for baby things, so whoever is at the shop knows what to buy.',
    parts: [
      ['Add', 'Type a thing and tap Add, or tap a quick Chip (+ Diapers, + Cloths…).'],
      ['Diapers', 'Shows the brand and size used lately, so the right pack gets bought.'],
      ['To buy', 'What still needs buying. Tap one when you have it; ✕ removes it.'],
      ['Got it', 'What was bought. Tap one to add it again. Clear the Got it list empties it.'],
    ],
    how: [
      ['Add wipes to the list', ['Type Wipes and tap Add.']],
    ],
    know: ['Changes show on the other phone straight away.'],
  },
  rhythm: { title: 'How Daily rhythm works', checked,
    what: 'When the baby sleeps and feeds across each day, so you can see the routine forming and adjust it.',
    parts: [
      ['Last 7 days and Last 30 days', 'The period to show.'],
      ['Day strips', 'One 24-hour strip per day: sleep and feeds in colour. Tap a day to see its records.'],
      ['Per day', 'Averages over the full days: longest sleep, night and day sleep, time between feeds. Arrows compare with the period before.'],
    ],
    how: [
      ['Check last night', ['Tap Today\'s strip or the day before.']],
    ],
    know: ['Today is left out of the numbers.', 'The longest sleep counts on the day it ends, so a night counts for the morning after.'],
  },
  nights: { title: 'How Night shifts works', checked,
    what: 'How often the night was interrupted, counted as a team, so you can share the load.',
    parts: [
      ['Period', '10 PM to 6 AM, over the last 7 nights.'],
      ['Team line', 'How many times you were up this week, together.'],
      ['Each night', 'Wake-ups per night for each parent, times you were up together, and each parent\'s longest sleep.'],
    ],
    how: [],
    know: ['Counted from when the app is used between 10 PM and 6 AM, around a feed, diaper or sleep. Getting up without touching the phone can\'t be seen.'],
  },
  pedreport: { title: 'How the Pediatrician report works', checked,
    what: 'A summary to bring to a check-up: feeds, sleep, diapers, growth, health records and questions.',
    parts: [
      ['Period', 'Last 7 days, Last 30 days or Since last visit.'],
      ['Report', 'The baby\'s age and every switched-on feature with records: averages per day, latest growth, allergies, illnesses, medicines, vaccines and questions to ask.'],
      ['Share as text', 'Sends it as a message (WhatsApp, email…).'],
      ['Print or PDF', 'Opens the phone\'s print screen, where you can also save a PDF.'],
    ],
    how: [
      ['Before a check-up', ['Pick Since last visit.', 'Tap Share as text and send it to yourself or the clinic.']],
    ],
    know: ['Averages use full days and leave today out.'],
  },
};
