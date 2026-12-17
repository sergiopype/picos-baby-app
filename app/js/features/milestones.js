// Milestones: the baby's firsts (first smile, rolls over, first tooth…) with the date and the age, plus the Milestone
// report on Reports to share or print.
//
// Each milestone is a record (type 'milestone') in "entries": key (one of SUGGESTIONS, or '' for their own), title,
// start (the day, 12:00 for another day), age ("6 weeks", worked out from the birth date when saved, for Notion), note.
//
// Health tab: "Milestones · First smile · 2 days ago". Its page: the firsts, newest first, then "Coming up next":
// the suggestions for around the baby's age not done yet (tap one to add it).
//
// ⭐ Milestone tick under any note (Feed, Diaper, Sleep, edit card, Illness, Allergies): saving makes a milestone
// on the record's day with the note, plus fromId/fromType (shown as "from Feed"). The record keeps mileId.
// Unticking later deletes that milestone; changing the note doesn't touch it.

import * as db from '../db.js';
import * as L from '../logic.js';
import { S, $, esc, toast, closeSheet, drawSheet, openSheet, render, logEntry, navRow, store, hooks, mileTitle, noteFold } from '../core.js';
import { today, startFor, dayOf, dateText, agoText, allOf, healthRow, pageTop, delBtn } from './kit.js';
import { defineOptions, opt } from '../opts.js';

// [key, title, usual age in months, what to look for]. Based on the CDC "Learn the signs. Act early." milestones
// (2022, the age by which most babies, 75%, do it), plus a few family firsts. Every baby has their own pace.
export const SUGGESTIONS = [
  ['smile', 'First smile', 2, 'Smiles back when you talk to them or smile at them'],
  ['head', 'Holds head up', 2, 'Lifts the head for a moment during tummy time'],
  ['coos', 'Coos and makes sounds', 2, 'Makes soft sounds other than crying'],
  ['looks', 'Watches you move', 2, 'Follows you with their eyes as you move around'],
  ['calms', 'Calms when picked up', 2, 'Settles when you pick them up or talk to them'],
  ['hands', 'Brings hands to mouth', 4, 'Sucks on their hands or fingers'],
  ['laugh', 'First laugh', 4, 'Chuckles or laughs when you play'],
  ['reach', 'Reaches for a toy', 4, 'Swings or reaches for a toy held in front of them'],
  ['headsteady', 'Holds head steady', 4, 'Keeps the head steady without support while held'],
  ['pushup', 'Pushes up on elbows', 4, 'Pushes up onto elbows or forearms on the tummy'],
  ['turnsound', 'Turns to your voice', 4, 'Turns the head towards the sound of your voice'],
  ['roll', 'Rolls over', 6, 'Rolls from tummy to back'],
  ['babble', 'Babbles', 6, 'Takes turns making sounds with you, blows raspberries'],
  ['knows', 'Knows familiar people', 6, 'Recognises the people they see every day'],
  ['mirror', 'Likes the mirror', 6, 'Looks at and smiles at themselves in a mirror'],
  ['solid', 'First solid food', 6, 'First taste of food other than milk, when your pediatrician says it\'s time'],
  ['tooth', 'First tooth', 6, 'Usually a bottom front tooth, anywhere from 4 to 12 months'],
  ['sitlean', 'Sits with a little help', 6, 'Leans on their hands to stay sitting'],
  ['sit', 'Sits without support', 9, 'Sits up alone without leaning on anything'],
  ['crawl', 'Crawls', 9, 'Moves on hands and knees (some babies scoot or skip it)'],
  ['name', 'Knows own name', 9, 'Looks at you when you say their name'],
  ['peekaboo', 'Plays peekaboo', 9, 'Laughs and looks for you when you hide'],
  ['mama', 'Says "mama" or "dada"', 9, 'Makes sounds like "mamamama" and "babababa"'],
  ['pass', 'Passes things hand to hand', 9, 'Moves a toy from one hand to the other'],
  ['stranger', 'Shy with strangers', 9, 'Clingy, fussy or shy with people they don\'t know'],
  ['stand', 'Pulls up to stand', 12, 'Pulls up holding on to furniture'],
  ['cruise', 'Walks holding on', 12, 'Cruises along furniture'],
  ['wave', 'Waves bye-bye', 12, 'Waves "bye-bye"'],
  ['word', 'First word', 12, 'Calls a parent "mama" or "dada" or another special name'],
  ['pincer', 'Picks up with two fingers', 12, 'Picks up small bits of food between thumb and finger'],
  ['cup', 'Drinks from a cup', 12, 'Drinks from a cup without a lid while you hold it'],
  ['understand', 'Understands "no"', 12, 'Pauses briefly when you say "no"'],
  ['steps', 'First steps', 15, 'Takes a few steps on their own'],
  ['point', 'Points to ask', 15, 'Points to something they want or to show you'],
  ['words2', 'Says a few words', 15, 'One or two words besides "mama" or "dada"'],
  ['spoon', 'Feeds with fingers', 15, 'Feeds themselves finger food'],
  ['hug', 'Hugs a doll or toy', 15, 'Hugs a stuffed toy or doll'],
  ['walk', 'Walks alone', 18, 'Walks without holding on to anyone or anything'],
  ['scribble', 'Scribbles', 18, 'Scribbles with a crayon'],
  ['words3', 'Says three words or more', 18, 'Tries to say three or more words besides "mama" or "dada"'],
  ['spoonuse', 'Uses a spoon', 18, 'Tries to use a spoon'],
  ['kick', 'Kicks a ball', 24, 'Kicks a ball'],
  ['run', 'Runs', 24, 'Runs'],
  ['twowords', 'Puts two words together', 24, 'Says two words together, like "more milk"'],
  ['bodyparts', 'Points to body parts', 24, 'Points to at least two body parts when you ask'],
  ['jump', 'Jumps', 30, 'Jumps off the ground with both feet'],
  ['pretend', 'Plays pretend', 30, 'Uses things to pretend, like feeding a block to a doll'],
  ['fiftywords', 'Says about 50 words', 30, 'Says about 50 words'],
  ['potty', 'Uses the potty', 30, 'Starts using the potty (anywhere from 2 to 3 years)'],
  ['dresses', 'Takes off clothes', 36, 'Puts on some clothes by themselves, like loose trousers or a jacket'],
  ['name2', 'Says own first name', 36, 'Says their first name when asked'],
  ['conversation', 'Has a little conversation', 36, 'Talks with you in at least two back-and-forth exchanges'],
  ['circle', 'Draws a circle', 36, 'Draws a circle when you show them how'],
];
const NEXT_MONTHS = 3; // "Coming up next": suggestions up to this many months past the baby's age

export const milestones = (list = S.entries) => allOf('milestone', list, S.milestones || []);

// Where a milestone made from a note came from: "from Feed".
const FROM = { feed: 'Feed', diaper: 'Diaper', sleep: 'Sleep', illness: 'Illness', allergy: 'Allergies / Reactions', tummy: 'Tummy time', solids: 'Solid food' };
export const fromText = m => (m.fromType ? `from ${FROM[m.fromType] || m.fromType[0].toUpperCase() + m.fromType.slice(1)}` : '');
const keyOf = title => SUGGESTIONS.find(s => s[1].toLowerCase() === title.toLowerCase())?.[0] || '';

// Adds, renames or removes the milestone linked to a record (src: { id, type, start, mileId }).
// saveSrc writes mileId back on the record (entries by default; items such as allergies pass their own).
// Returns the milestone's id, or null when there is none.
export function linkMile(src, { on, name } = {}, note = src.note || '', saveSrc = f => db.saveEntry(src.id, f)) {
  const cur = src.mileId ? milestones().find(m => m.id === src.mileId) : null;
  const title = (name || '').trim() || mileTitle(note);
  if (on && title) {
    if (cur) { if (cur.title !== title) db.saveEntry(cur.id, { title, key: keyOf(title) }); return cur.id; }
    const id = db.newId(), start = src.start ?? Date.now();
    db.saveEntry(id, { id, type: 'milestone', kind: null, start, end: start, ml: null, color: null, note: String(note || '').trim(),
      by: S.me, createdAt: Date.now(), deleted: false, key: keyOf(title), title, age: ageAt(start), fromId: src.id, fromType: src.type || '' });
    saveSrc({ mileId: id }); src.mileId = id;
    return id;
  }
  if (!on && cur) { db.saveEntry(cur.id, { deleted: true }); saveSrc({ mileId: null }); src.mileId = null; }
  return null;
}
hooks.linkMile = linkMile;
hooks.mileOf = id => milestones().find(m => m.id === id) || null;

// The baby's age on a day: "3 days", "6 weeks", "4 months", "1 year 2 months", "before birth". '' without a birth date.
export function ageAt(t, birth = S.baby?.birth) {
  if (!birth) return '';
  const b = new Date(`${birth}T00:00`), d = new Date(L.startOfDay(t));
  const days = Math.round((d - b) / L.DAY);
  if (days < 0) return 'before birth';
  if (days < 14) return days === 1 ? '1 day' : `${days} days`;
  if (days < 91) return `${Math.floor(days / 7)} weeks`;
  let m = (d.getFullYear() - b.getFullYear()) * 12 + d.getMonth() - b.getMonth() - (d.getDate() < b.getDate() ? 1 : 0);
  if (m < 24) return m === 12 ? '1 year' : m > 12 ? `1 year ${m - 12} month${m === 13 ? '' : 's'}` : `${m} months`;
  const y = Math.floor(m / 12); m %= 12;
  return `${y} years${m ? ` ${m} month${m === 1 ? '' : 's'}` : ''}`;
}
// "at 6 weeks", or "before birth".
export const ageLabel = (t, birth) => { const a = ageAt(t, birth); return a === 'before birth' || !a ? a : `at ${a}`; };
// Born early (Milestones settings → How it works, both phones): with the due date, "what to look for" and growth use
// the corrected age (age from the due date) until 2 years, as pediatricians do for babies born before 37 weeks.
export function devBirth(now = Date.now(), birth = S.baby?.birth) {
  const due = opt('milestones', 'early') === 'yes' ? opt('milestones', 'due') : '';
  if (!birth || !due || due <= birth) return birth;
  const two = new Date(`${birth}T00:00`); two.setFullYear(two.getFullYear() + 2);
  return now < two.getTime() ? due : birth;
}
// "corrected 4 weeks" for a day, or '' when not born early.
export const correctedAt = (t, birth = S.baby?.birth) => { const d = devBirth(t, birth); return d && d !== birth ? ageAt(t, d) : ''; };
const ageMonths = (now = Date.now(), birth = S.baby?.birth) => { const b = devBirth(now, birth); return b ? (now - new Date(`${b}T00:00`)) / (30.44 * L.DAY) : 0; };
const STAGES = [[2, '2 months'], [4, '4 months'], [6, '6 months'], [9, '9 months'], [12, '1 year'], [15, '15 months'], [18, '18 months'], [24, '2 years'], [30, '30 months'], [36, '3 years']];
// What to look for: every suggestion by age, to read ahead. Done ones show ⭐ with the age it happened.
function renderGuide(app) {
  const ms = milestones(), byKey = new Map(ms.filter(m => m.key).map(m => [m.key, m])), now = ageMonths();
  app.innerHTML = `<div class="screen mguide" style="padding-bottom:40px"><div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button>
      <div class="grow"><h1>What to look for</h1><div class="sub">Birth to 3 years · ${byKey.size} of ${SUGGESTIONS.length} done</div></div></div>
    <p class="fine" style="margin-top:0">By each age, most babies (3 in 4) do these. Some do them earlier, some later: every baby has their own pace. Tap one to add it when it happens.</p>
    ${STAGES.map(([mo, label]) => { const rows = SUGGESTIONS.filter(x => x[2] === mo); return `<div class="section-label">${label}${S.baby?.birth && mo === STAGES.find(x => x[0] >= now)?.[0] ? ' <span class="sl-hint">· next up</span>' : ''}</div>
      <div class="list">${rows.map(([k, t, , d]) => { const m = byKey.get(k);
        return `<button class="li ${m ? 'done' : ''}" ${m ? `data-mile="${m.id}"` : `data-milesug="${k}"`}><span class="ic">${m ? '⭐' : '☆'}</span><span class="m"><b>${esc(t)}</b>
          <small>${esc(m ? `${dateText(m.start)}${ageAt(m.start) ? ` · ${ageLabel(m.start)}` : ''}` : d || '')}</small></span><span class="chev">${m ? '' : '+'}</span></button>`; }).join('')}</div>`; }).join('')}
    <p class="fine">Based on the CDC "Learn the signs. Act early." milestones. If something worries you, or your baby loses skills they had, talk to your pediatrician.</p>
  </div>`;
}
const usual = m => (m < 12 ? `around ${m} months` : m === 12 ? 'around 1 year' : `around ${m} months`);

// The suggestions not done yet, up to NEXT_MONTHS past the baby's age (the first 4 if no birth date).
export function upNext(list = S.entries, now = Date.now(), birth = S.baby?.birth) {
  const done = new Set(milestones(list).map(m => m.key).filter(Boolean));
  const left = SUGGESTIONS.filter(s => !done.has(s[0]));
  const near = birth ? left.filter(s => s[2] <= ageMonths(now, birth) + NEXT_MONTHS) : left.filter(s => s[2] <= left[0]?.[2] + 2);
  const per = {}; // at most 3 per age, so the next stage shows too (the full list is on "What to look for")
  return near.filter(s => (per[s[2]] = (per[s[2]] || 0) + 1) <= 3).slice(0, 6);
}

// ---------- Health tab ----------
function card({ list, now }) {
  if (store.get('mileTab') !== 'health') return ''; // it's its own tab
  const last = milestones(list)[0];
  return { order: 60, html: healthRow('milestones', '⭐', 'Milestones', last ? `${last.title} · ${ageAt(last.start) ? ageLabel(last.start) : agoText(last.start, now)}` : 'Add the firsts as they happen') };
}

// ---------- Page ----------
function renderPage(app) {
  const ms = milestones(), next = upNext();
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">${pageTop('Milestones', ms.length ? `${ms.length} first${ms.length === 1 ? '' : 's'}` : '', 'addmile')}
    ${ms.length && !S.baby?.birth ? '<p class="fine mile-nobirth">Add the birth date in <button class="inlink" data-nav="set-baby">Settings</button> to see the baby\'s age at each milestone.</p>' : ''}
    ${ms.map(m => `<button class="contact rec-row" data-mile="${m.id}"><div class="head"><span class="name">⭐ ${esc(m.title)}</span>
        <span class="role">${esc(dateText(m.start))}</span></div>
        ${ageAt(m.start) || m.fromType ? `<div class="when">${[ageAt(m.start) ? esc(ageLabel(m.start)) : '', fromText(m)].filter(Boolean).join(' · ')}</div>` : ''}${m.note ? `<div class="note">${esc(m.note)}</div>` : ''}</button>`).join('')
      || '<div class="empty">No milestones yet. When the baby does something for the first time, add it here.</div>'}
    ${correctedAt(Date.now()) ? `<p class="fine mile-corr">Corrected age ${esc(correctedAt(Date.now()))} (born early): what to look for follows it until 2 years.</p>` : ''}
    ${next.length && opt('milestones', 'next') ? `<div class="section-label">Coming up next</div><div class="list">${next.map(([k, t, mo]) =>
      `<button class="li" data-milesug="${k}"><span class="ic">☆</span><span class="m"><b>${esc(t)}</b><small>Usually ${usual(mo)}</small></span><span class="chev">+</span></button>`).join('')}</div>` : ''}
    <div class="list" style="margin-top:10px">${navRow('mileguide', '📖', 'What to look for', `All ${SUGGESTIONS.length} milestones, birth to 3 years, to read ahead`)}</div>
    <p class="fine">Ages are when most babies do it (CDC); every baby has their own pace. If something worries you, ask your pediatrician. The Milestone report on Reports lists them all with the age, to share or print.</p>
  </div>`;
}

// ---------- Milestone report (Reports) ----------
export function reportText(ms = milestones(), name = S.baby?.name || 'Baby') {
  const lines = [...ms].reverse().map(m => `${dateText(m.start)}${ageAt(m.start) ? ` (${ageAt(m.start)})` : ''}: ${m.title}${m.note ? `. ${m.note}` : ''}`);
  return `${name}'s milestones\n\n${lines.join('\n') || 'None yet.'}`;
}
function renderReport(app) {
  const ms = [...milestones()].reverse(), name = S.baby?.name || 'Baby';
  app.innerHTML = `<div class="screen report-screen" style="padding-bottom:40px">${pageTop('Milestone report', ms.length ? `${ms.length} milestone${ms.length === 1 ? '' : 's'}` : '')}
    <div class="panel report-doc"><h2>${esc(name)}'s milestones</h2>${S.baby?.birth ? `<p>Born ${esc(dateText(new Date(`${S.baby.birth}T12:00`).getTime()))}</p>` : ''}
      ${ms.length ? `<ol class="mile-timeline">${ms.map(m => `<li><span class="age">${esc(ageAt(m.start) || '')}</span><b>${esc(m.title)}</b><small>${esc(dateText(m.start))}${m.note ? ` · ${esc(m.note)}` : ''}</small></li>`).join('')}</ol>`
        : `<div class="empty">No milestones yet. Add them on ${store.get('mileTab') === 'health' ? 'Health → Milestones' : 'the Milestones tab'}.</div>`}</div>
    <div class="btn-row noprint"><button class="btn" data-act="mileshare">Share as text</button><button class="btn" data-act="mileprint">Print or PDF</button></div>
  </div>`;
}
function reportRow({ list }) {
  const n = milestones(list).length;
  return { order: 20, html: navRow('milereport', '⭐', 'Milestone report', n ? `${n} milestone${n === 1 ? '' : 's'}, with the age · share or print` : 'Every first, with the age · share or print') };
}

// ---------- Add / edit card ----------
function body() {
  const d = S.sheet.draft;
  return `<div class="sheet-title"><h2>${d.id ? 'Edit milestone' : 'Add milestone'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <label class="field"><span>What happened?</span><input id="mi-title" value="${esc(d.title)}" placeholder="e.g. First smile" autocomplete="off"></label>
    <label class="field"><span>When</span><input type="date" id="mi-date" value="${esc(d.date)}"></label>
    <div class="fine" id="mi-age">${ageAt(startFor(d.date)) ? `At ${esc(ageAt(startFor(d.date)))}` : ''}</div>
    ${noteFold(`<label class="field"><span>Note (optional)</span><textarea id="mi-note" placeholder="e.g. at Grandma's, looking at Dad">${esc(d.note)}</textarea></label>`, !!d.note)}
    <div class="btn-row">${d.id ? delBtn('delmile', S.sheet.confirmDelete) : ''}<button class="btn primary" data-act="savemile">Save</button></div>`;
}
function keep() {
  const d = S.sheet?.draft;
  if (!d || !$('#mi-title')) return;
  d.title = $('#mi-title').value; d.date = $('#mi-date').value; d.note = $('#mi-note').value;
}
function save() {
  keep();
  const d = S.sheet.draft, title = d.title.trim();
  if (!title) return toast('Say what happened first', []);
  const key = keyOf(title);
  closeSheet();
  if (d.id) {
    const start = d.date === dayOf(d.start) ? d.start : startFor(d.date);
    db.saveEntry(d.id, { key, title, note: d.note.trim(), start, end: start, age: ageAt(start) });
    return toast('Saved', []);
  }
  const start = startFor(d.date);
  logEntry({ type: 'milestone', start, end: start, note: d.note.trim(), more: { key, title, age: ageAt(start) } }, { toastText: `⭐ ${title}`, extra: () => [] });
}
const openNew = (title = '') => openSheet('mile', { draft: { title, date: today(), note: '' }, confirmDelete: false });
const openMile = m => openSheet('mile', { draft: { ...m, date: dayOf(m.start), note: m.note || '' }, confirmDelete: false });

export default {
  id: 'milestones', name: 'Milestones', emoji: '⭐', group: 'Health', defaultOn: true,
  about: 'The baby\'s firsts with the date and age, and a Milestone report to share or print.',
  owns: e => e.type === 'milestone',
  filter: ['milestone', '⭐ Milestones', 64],
  describe: e => ({ ic: '⭐', what: e.title || 'Milestone' }),
  openRecord: e => (openMile(e), true),
  health: card,
  reportrow: reportRow,
  options: defineOptions('milestones', [
    { id: 'where', part: 'show', kind: 'chips', label: 'Where it lives', choices: [['tab', 'Own tab'], ['health', 'Inside Health']],
      get: () => (store.get('mileTab') === 'health' ? 'health' : 'tab'), set: v => store.set('mileTab', v), note: 'This phone. The tab order is in ✨ Personalize.' },
    { id: 'next', part: 'show', kind: 'tick', label: 'What to look for next', def: true, note: '"Coming up next" under your timeline. Off: just your milestones.' },
    { id: 'early', part: 'rule', kind: 'chips', label: 'Born early?', def: 'no', choices: [['no', 'No'], ['yes', 'Yes, use corrected age']],
      note: 'For a baby born before 37 weeks: what to look for and the growth lines use the age from the due date, until 2 years.' },
    { id: 'due', part: 'rule', kind: 'date', label: 'Due date', sub: true, when: () => opt('milestones', 'early') === 'yes' },
    { id: 'rule', part: 'rule', kind: 'note', label: 'Never shows "early" or "late": every baby has their own pace.' },
  ]),
  watch: () => db.watchType('milestone', ({ list }) => { S.milestones = list; render(); }),
  views: { milestones: renderPage, milereport: renderReport, mileguide: renderGuide },
  sheets: { mile: { body, keep } },
  actions: {
    addmile: () => openNew(),
    savemile: () => save(),
    delmile: () => {
      if (!S.sheet.confirmDelete) { keep(); S.sheet.confirmDelete = true; return drawSheet(); }
      const { id } = S.sheet.draft;
      db.saveEntry(id, { deleted: true }); closeSheet();
      toast('Milestone deleted', [{ label: 'Undo', fn: () => db.saveEntry(id, { deleted: false }) }]);
    },
    mileshare: () => {
      const text = reportText();
      if (navigator.share) return navigator.share({ title: 'Milestones', text }).catch(() => {});
      navigator.clipboard?.writeText(text).then(() => toast('Copied: paste it in a message', []));
    },
    mileprint: () => window.print(),
  },
  tap(ds) {
    if (ds.milesug) { const s = SUGGESTIONS.find(x => x[0] === ds.milesug); if (s) openNew(s[1]); return true; }
    if (ds.mile) { const m = milestones().find(x => x.id === ds.mile); if (m) openMile(m); return true; }
    return false;
  },
};
