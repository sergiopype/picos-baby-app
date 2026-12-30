// Solid food: each meal the baby eats from about 6 months, and the list of every food tried.
//
// Ships switched OFF (defaultOn: false): turn it on in Settings → Features when the baby starts solids.
// It has no big button: 🥣 Solids sits inside the Feed card (under Bottle), and the Daily checks card opens its page.
//
// Each meal is a record (type 'solid') in "entries":
//   foods [{ name, isNew }]  what the baby ate (isNew: the first time this food was logged, set when saved)
//   amount   'taste' | 'spoons' | 'half' | 'most' | 'all' | null
//   liked    'loved' | 'ok' | 'refused' | null
//   reactions ['rash', 'vomit', 'swelling', 'diarrhoea', 'other'], reactionNote (text)
//   start = end (the time of the meal), note, by
//
// The meal card: type a food or tap a recent one (several per meal), how much, liked it, and an optional reaction.
// A new food shows "NEW". If another new food was started in the last 3 days it shows a gentle note: pediatricians
// usually suggest 2–3 days between new foods, so a reaction can be traced back to one food. A reaction offers to add
// the food to Allergies, and a food that matches a known allergy shows a warning.
//
// Its page (Foods tried): every food with the day it was first tried, the baby's age then, how many times, how the
// baby liked it last time and any reaction. Also: a Daily checks card on Today, a "meals" count in the Today box,
// an Activity chip, and a section in the Pediatrician report.

import * as db from '../db.js';
import * as L from '../logic.js';
import { S, $, esc, toast, closeSheet, drawSheet, openSheet, render, logEntry, agoLong, timeChips, sheetStart, toInput, fromInput, askDocBox, readMile, mileState, hooks, whoTag } from '../core.js';
import { chips, pageTop, delBtn, dateText, allOf, qbtn, listRow } from './kit.js';
import { isOn } from '../features.js';
import { matchMedicine } from './allergies.js';
import { ageAt } from './milestones.js';
import { defineOptions, opt } from '../opts.js';
import { hoWhen } from '../blocks.js';

export const AMOUNTS = [['taste', 'Taste'], ['spoons', 'Few spoons'], ['half', 'Half'], ['most', 'Most'], ['all', 'All']];
// Solid food settings → Style: purée = spoons, baby-led = how much of what was offered, both = all of them.
export const AMOUNT_BY_STYLE = { puree: [['taste', 'Taste'], ['spoons', 'Few spoons'], ['half', 'Half'], ['all', 'All']], blw: [['some', 'Ate some'], ['most', 'Most'], ['all', 'All']] };
const amountChoices = () => AMOUNT_BY_STYLE[opt('solid', 'style')] || [...AMOUNTS.slice(0, 2), ['some', 'Some'], ...AMOUNTS.slice(2)];
const ALL_AMOUNTS = [...AMOUNTS, ['some', 'Some']];
// The 9 common allergens (AAP, FDA list): once started, keep them in the diet regularly. Matched by food name.
export const ALLERGENS = [['Peanut', '🥜', /peanut/i], ['Egg', '🥚', /\begg/i], ['Milk', '🥛', /milk|yog(h)?urt|cheese|dairy|butter/i], ['Wheat', '🌾', /wheat|bread|pasta|toast|cereal/i],
  ['Soy', '🫘', /\bsoy|tofu|edamame/i], ['Fish', '🐟', /fish|salmon|tuna|cod|sardine/i], ['Shellfish', '🦐', /shrimp|prawn|crab|lobster|shellfish/i],
  ['Tree nuts', '🌰', /almond|cashew|walnut|hazelnut|pistachio|pecan|tree nut/i], ['Sesame', '⚪', /sesame|tahini|hummus/i]];
export function allergenLast(ms = meals()) {
  return ALLERGENS.map(([name, e, re]) => ({ name, e, last: ms.find(m => (m.foods || []).some(f => re.test(f.name)))?.start || null }));
}
export const options = defineOptions('solid', [
  { id: 'amount', part: 'show', kind: 'tick', label: 'How much', def: 'd', note: 'Off: just what the baby ate and how it went.' },
  { id: 'liked', part: 'show', kind: 'tick', label: 'Liked it?', def: 'd', note: '😋 🙂 😖 on the meal card.' },
  { id: 'style', part: 'rule', kind: 'chips', label: 'Style', def: 'both', choices: [['puree', 'Purée'], ['blw', 'Baby-led'], ['both', 'Both']],
    note: 'Changes the How much chips: spoons for purée, "ate some · most · all" for baby-led.' },
  { id: 'wait', part: 'rule', kind: 'chips', label: 'Wait between new foods', def: 3, choices: [[2, '2 days'], [3, '3 days'], [5, '5 days'], [0, 'Off']],
    note: 'A gentle note when another new food started less than this long ago, so a reaction can be traced to one food.' },
  { id: 'allergens', part: 'extra', kind: 'switch', label: 'Allergen tracker', def: false,
    note: 'The 9 common allergens on the Foods tried page with "last given 4 days ago", so they stay in the diet once started (current guidance).' },
]);
export const LIKED = [['loved', '😋 Loved'], ['ok', '🙂 OK'], ['refused', '😖 Refused']];
export const REACTIONS = [['rash', 'Rash'], ['vomit', 'Vomiting'], ['swelling', 'Swelling'], ['diarrhoea', 'Diarrhoea'], ['other', 'Other']];
export const WAIT_DAYS = 3; // a gentle note when another new food started less than this many days ago
const label = (opts, k) => opts.find(o => o[0] === k)?.[1] || '';
const norm = s => (s || '').trim().toLowerCase();
const tidy = s => { const t = (s || '').trim().replace(/\s+/g, ' '); return t ? t[0].toUpperCase() + t.slice(1) : ''; };

export const meals = (list = S.entries) => allOf('solid', list, S.solids || []);

// Every food ever logged: [{ name, first, times, lastLiked, reactions: [{ at, what }] }], newest first-tried on top.
// Happened today row (Happened today settings → Solids, on in Detailed): "Last solids 3h ago · banana, rice" · who.
function solidTile({ list }) {
  const m = meals(list).find(x => x.start <= Date.now());
  if (!m) return '';
  return { order: 45, html: `<div class="tile solid hrow"><span class="hdot"></span>
    <span class="htext">Last solids <b>${hoWhen(m.start)}</b> <span class="m">· ${esc((m.foods || []).map(f => f.name).join(', ') || 'a meal')}</span></span>${whoTag(m.by)}</div>` };
}

export function foods(ms = meals()) {
  const by = new Map();
  for (const m of [...ms].sort((a, b) => a.start - b.start)) {
    for (const f of m.foods || []) {
      const k = norm(f.name);
      if (!k) continue;
      const x = by.get(k) || { name: f.name, first: m.start, times: 0, lastLiked: null, reactions: [] };
      x.times++;
      if (m.liked) x.lastLiked = m.liked;
      if (m.reactions?.length || m.reactionNote) x.reactions.push({ at: m.start, what: reactionText(m) });
      by.set(k, x);
    }
  }
  return [...by.values()].sort((a, b) => b.first - a.first);
}
// The 🩺 question for a meal with a reaction: "Rash after Carrot · red cheeks an hour later · <note>".
export function reactionAsk(m) {
  const r = (m.reactions || []).map(x => label(REACTIONS, x).toLowerCase()).join(', ') || 'reaction', foods = (m.foods || []).map(f => f.name).join(', ');
  return [`${r[0].toUpperCase()}${r.slice(1)}${foods ? ` after ${foods}` : ''}`, m.reactionNote, m.note].filter(Boolean).join(' · ');
}
export const reactionText = m => [...(m.reactions || []).map(r => label(REACTIONS, r).toLowerCase()), m.reactionNote].filter(Boolean).join(', ');

// Was this food eaten in any meal before `before` (other than meal `skipId`)?
// The food itself, without how it was made: "Scrambled egg" and "Egg (hard-boiled, mashed)" are both "egg", so the
// second isn't NEW (persona round 3). Only cooking words go: "Sweet potato" stays apart from "Potato".
const PREP = /\b(scrambled|boiled|hard-boiled|soft-boiled|mashed|pur[eé]e[ds]?|steamed|roasted|baked|fried|poached|grilled|cooked|raw|grated|sliced|chopped|diced|thinned|fingers?|strips?|pieces?|wedges?|soft|ripe|fresh|frozen|plain|homemade|blended|stewed|smooth|whole)\b/g;
export const foodKey = n => norm(n).replace(/\(.*?\)/g, ' ').replace(PREP, ' ').replace(/[^a-z\u00c0-\u024f\s-]/g, ' ').replace(/\s+/g, ' ').trim().replace(/(?<=\w{3})s$/, '') || norm(n);
const triedBefore = (name, before, ms, skipId) => ms.some(m => m.id !== skipId && m.start < before && (m.foods || []).some(f => foodKey(f.name) === foodKey(name)));

// The other new food started in the WAIT_DAYS before `at` (most recent), or null.
export function recentNew(at, ms = meals(), skip = []) {
  const wait = opt('solid', 'wait') ?? WAIT_DAYS;
  if (!wait) return null; // Solid food settings → Wait between new foods: Off
  const list = foods(ms.filter(m => m.start < at)).filter(f => at - f.first < wait * L.DAY && !skip.map(norm).includes(norm(f.name)));
  return list[0] || null;
}

// The foods offered as chips: the most recent first, each once.
function recentFoods(ms = meals(), n = 10) {
  const seen = new Set(), out = [];
  for (const m of ms) for (const f of m.foods || []) { const k = norm(f.name); if (k && !seen.has(k)) { seen.add(k); out.push(f.name); } }
  return out.slice(0, n);
}

const mealText = e => {
  const fs = (e.foods || []).map(f => `${f.name}${f.isNew ? ' (new)' : ''}`).join(', ') || 'Solid food';
  return [fs, e.amount && label(ALL_AMOUNTS, e.amount).toLowerCase(), e.liked && label(LIKED, e.liked).split(' ')[0], reactionText(e) && `⚠️ ${reactionText(e)}`].filter(Boolean).join(' · ');
};

// ---------- Today ----------
const todays = (list, now) => meals(list).filter(m => m.start >= L.startOfDay(now) && m.start <= now);
function card({ list, now }) {
  const t = todays(list, now), n = foods(meals(list)).length, fresh = t.flatMap(m => (m.foods || []).filter(f => f.isNew).map(f => f.name));
  const sub = t.length ? `${t.length} meal${t.length === 1 ? '' : 's'} today${fresh.length ? ` · ${fresh.join(', ')} new` : ''}` : 'No meal yet today';
  return { order: 28, html: `<button class="dc solidcard" data-nav="solids"><span class="dc-e">🥣</span><span class="dc-t">Solids</span>
    <span class="dc-s">${esc(sub)}</span><span class="dc-st so-n">${n} food${n === 1 ? '' : 's'} tried</span></button>` };
}
// 🥣 Solids inside the Feed card (no big button of its own: the 4 big-button places stay for Feed, Diaper,
// Sleep and Pump; Sergio, Dec 20 2026). Opens the meal card.
export function solidFeedButton() {
  if (!isOn('solid')) return '';
  const last = meals()[0];
  return `<button class="bottle-btn solid-btn" data-act="solid"><span class="emoji">🥣</span>Solids<small>${last ? `last: <span data-ago="${last.start}">${agoLong(last.start)}</span> · ` : ''}log a meal</small></button>`;
}

// ---------- Foods tried page ----------
function renderPage(app) {
  const fs = foods();
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">${pageTop('Foods tried', fs.length ? `${fs.length} food${fs.length === 1 ? '' : 's'}` : '', 'solid')}
    ${fs.map(f => `<div class="contact rec-row so-food ${f.reactions.length ? 'reacted' : ''}"><div class="head"><span class="name">${esc(f.name)}</span>
        <span class="role">${f.times}×${f.lastLiked ? ` · ${esc(label(LIKED, f.lastLiked))}` : ''}</span></div>
        <div class="when">First ${esc(dateText(f.first))}${ageAt(f.first) ? ` · at ${esc(ageAt(f.first))}` : ''}</div>
        ${f.reactions.length ? `<div class="note">⚠️ ${f.reactions.map(r => `${esc(r.what)} on ${esc(dateText(r.at, false))}`).join('; ')}</div>` : ''}</div>`).join('')
      || '<div class="empty">No foods yet. After each meal, tap Feed, then 🥣 Solids.</div>'}
    ${opt('solid', 'allergens') ? allergenCard() : ''}
    <p class="fine">Pediatricians usually suggest one new food at a time, 2–3 days apart, so if there's a reaction you know which food caused it. If you see swelling of the face or lips, or trouble breathing, call emergency services.</p>
  </div>`;
}

// Solid food settings → Allergen tracker (an Extra): each of the 9, last given or not yet.
function allergenCard(now = Date.now()) {
  const rows = allergenLast().map(a => { const d = a.last ? Math.round((L.startOfDay(now) - L.startOfDay(a.last)) / L.DAY) : null;
    return `<div class="al-row ${d != null && d > 7 ? 'late' : ''}"><span>${a.e}</span><b>${esc(a.name)}</b><small>${d == null ? 'not yet' : d === 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`}</small></div>`; }).join('');
  return `<div class="panel allergens"><h3>Common allergens</h3>${rows}<p class="fine">Once one is started without a reaction, giving it regularly (about weekly) helps keep the tolerance. Ask the doctor first if there's eczema or an allergy already.</p></div>`;
}

// ---------- The meal card ----------
function body() {
  const d = S.sheet.draft, ms = meals(), at = d.id ? whenOf(d) : Date.now();
  const recent = recentFoods(ms).filter(n => !d.foods.some(f => norm(f) === norm(n)));
  const isNew = n => !triedBefore(n, at, ms, d.id);
  const fresh = d.foods.filter(isNew), other = fresh.length ? recentNew(at, ms.filter(m => m.id !== d.id), fresh) : null;
  const allergic = d.foods.map(n => [n, matchMedicine(n)]).filter(x => x[1]), first = firstAllergen(d.foods, at, ms, d.id);
  return `<div class="sheet-title"><h2>${d.id ? 'Edit meal' : 'Solid food'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    ${d.id ? `<label class="field"><span>When</span><input type="datetime-local" id="so-when" value="${esc(d.when)}"></label>` : `<div class="section-label">Ate earlier?</div>${timeChips()}`}
    <div class="section-label">What did the baby eat?</div>
    ${d.foods.length ? `<div class="timeline-chips wrap so-picked">${d.foods.map(n => `<button class="chip on" data-sodrop="${esc(n)}">${esc(n)}${isNew(n) ? ' <em class="so-new">NEW</em>' : ''} ✕</button>`).join('')}</div>` : ''}
    <div class="so-add"><input id="so-food" value="${esc(d.typed)}" placeholder="e.g. Carrot, Banana" autocomplete="off" enterkeyhint="done"><button class="btn" data-act="soadd">Add</button></div>
    ${recent.length ? `<div class="fine">Recent</div><div class="timeline-chips wrap">${recent.map(n => `<button class="chip" data-sofood="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}
    ${allergic.map(([n, a]) => `<div class="allergy-banner"><b>⚠️ ${esc(n)}: allergy</b><span>${esc(a.name)}${a.reaction ? `: ${esc(a.reaction)}` : ''}${a.serious ? ' <em>serious</em>' : ''}</span></div>`).join('')}
    ${honeyEarly(d.foods, at) ? '<p class="so-wait so-honey">🍯 Honey isn\'t advised before 12 months (risk of infant botulism).</p>' : ''}
    ${other ? `<p class="so-wait">${esc(other.name)} was a new food ${esc(agoDays(at, other.first))}. You chose to wait ${opt('solid', 'wait')} days between new foods, so you can tell which one causes a reaction.</p>` : ''}
    ${opt('solid', 'amount') || d.amount ? `<div class="section-label">How much</div>${chips(amountChoices().concat(d.amount && !amountChoices().some(a => a[0] === d.amount) ? [[d.amount, label(ALL_AMOUNTS, d.amount)]] : []), d.amount, 'soamount')}` : ''}
    ${opt('solid', 'liked') || d.liked ? `<div class="section-label">Liked it?</div>${chips(LIKED, d.liked, 'soliked')}` : ''}
    <div class="section-label">Any reaction?</div>${first ? `<p class="so-wait">${first[1]} First time for ${esc(first[0].toLowerCase())}, a common allergen. Today will remind you to watch for 2 hours.</p>` : ''}${chips(REACTIONS, d.reactions, 'soreact')}
    ${d.reactions.length ? `<label class="field"><span>What happened</span><input id="so-rnote" value="${esc(d.reactionNote)}" placeholder="e.g. red cheeks an hour later" autocomplete="off"></label>` : ''}
    ${S.sheet.showNote ? `<label class="field"><span>Note (optional)</span><textarea id="so-note" placeholder="e.g. mashed with breast milk">${esc(d.note)}</textarea></label>${askDocBox(d.askDoc, { noteId: 'so-note' })}`
    : '<button class="notebtn" data-act="soshownote">+ Add a note</button>'}
    <div class="btn-row">${d.id ? delBtn('delsolid', S.sheet.confirmDelete) : ''}<button class="btn primary" data-act="savesolid">Save</button></div>`;
}
// The first time one of the 9 common allergens is eaten (persona round 3, Sergio: yes): [allergen, emoji] or null.
export function firstAllergen(foodNames, at = Date.now(), ms = meals(), skipId = '') {
  for (const n of foodNames) {
    const a = ALLERGENS.find(([, , re]) => re.test(n)); if (!a) continue;
    const before = ms.some(m => m.id !== skipId && m.start < at && (m.foods || []).some(f => a[2].test(f.name)));
    if (!before) return [a[0], a[1]];
  }
  return null;
}
// Today › Coming up: for 2 hours after a meal with a first allergen, "Watch for a reaction" with ✓ All fine (clears it
// on both phones) and ⚠️ Reaction (opens the meal at its reaction row). Like "Watch for fever" after a vaccine.
export const WATCH_H = 2;
function soon({ list, now }) {
  const ms = meals(list);
  return ms.filter(m => !m.watchOk && !(m.reactions || []).length && m.start <= now && now - m.start < WATCH_H * L.HOUR)
    .map(m => [m, firstAllergen((m.foods || []).map(f => f.name), m.start, ms, m.id)]).filter(([, a]) => a).slice(0, 1)
    .map(([m, [name, e]]) => { const left = m.start + WATCH_H * L.HOUR - now, h = Math.floor(left / L.HOUR), mn = Math.round((left % L.HOUR) / L.MIN);
      return { order: -2, html: `<div class="remind watch allergen-watch"><span class="ic">${e}</span><span class="m"><b>Watch for a reaction</b>
        <small>${esc((m.foods || []).map(f => f.name).join(', '))}, first ${esc(name.toLowerCase())} · ${h ? `${h} h ` : ''}${mn} min more · rash, vomiting, swelling</small></span>
        <span class="aw-btns"><button class="chip" data-sowatch="${m.id}">✓ All fine</button><button class="chip" data-soreacted="${m.id}">⚠️ Reaction</button></span></div>` }; });
}

// Honey before 12 months: a gentle line (AAP / CDC advice), only for honey and only while the baby is under 1 year.
export const honeyEarly = (foods, at = Date.now(), birth = S.baby?.birth) => !!birth && foods.some(n => /honey/i.test(n))
  && at < new Date(`${birth}T00:00`).setFullYear(new Date(`${birth}T00:00`).getFullYear() + 1);
// An edited meal's time: unchanged if the time field wasn't touched (it only shows minutes).
const whenOf = d => (d.when === toInput(d.start) ? d.start : fromInput(d.when) || d.start);
const agoDays = (at, t) => { const n = Math.round((L.startOfDay(at) - L.startOfDay(t)) / L.DAY); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };

function keep() {
  const d = S.sheet?.draft;
  if (!d || !$('#so-food')) return;
  d.typed = $('#so-food').value;
  if ($('#so-note')) { d.note = $('#so-note').value; d.askDoc = !!$('#askdoc')?.checked; }
  if ($('#so-rnote')) d.reactionNote = $('#so-rnote').value;
  if ($('#so-when')) d.when = $('#so-when').value;
}
function addTyped() {
  const d = S.sheet.draft;
  for (const part of (d.typed || '').split(',')) { const n = tidy(part); if (n && !d.foods.some(f => norm(f) === norm(n))) d.foods.push(n); }
  d.typed = '';
}
function save() {
  keep(); addTyped();
  const d = S.sheet.draft;
  if (!d.foods.length) { drawSheet(); return toast('Add what the baby ate first', []); }
  const ms = meals(), start = d.id ? whenOf(d) : sheetStart();
  const fields = { foods: d.foods.map(name => ({ name, isNew: !triedBefore(name, start, ms, d.id) })), amount: d.amount || null, liked: d.liked || null,
    reactions: d.reactions, reactionNote: d.reactions.length ? (d.reactionNote || '').trim() : '' };
  const mile = readMile(), note = (d.note || '').trim(), askDoc = !!d.askDoc;
  closeSheet();
  const reacted = d.reactions.length > 0, suspect = fields.foods.find(f => f.isNew)?.name || d.foods[0];
  if (d.id) {
    db.saveEntry(d.id, { ...fields, start, end: start, note, askDoc });
    if (mile.on || d.mileId) hooks.linkMile({ ...d, ...fields, type: 'solid', start, mileId: d.mileId }, mile, note);
    const al = reacted ? toAllergies(suspect, fields, start, d.id) : null;
    return toast(al ? `Saved · ${al.name} ${al.added ? 'added to' : 'updated in'} Allergies / Reactions` : 'Saved', al ? [{ label: 'Undo', fn: al.undo }] : []);
  }
  let al = null;
  logEntry({ type: 'solid', start, end: start, note, askDoc, mile, more: fields }, {
    toastText: `🥣 ${d.foods.join(', ')} saved`,
    extra: id => { al = reacted ? toAllergies(suspect, fields, start, id) : null; return []; },
    tail: () => (al ? ` · ${al.name} ${al.added ? 'added to' : 'updated in'} Allergies / Reactions` : ''),
    alsoUndo: () => al?.undo(),
  });
}
// A meal with a reaction puts its food on Allergies / Reactions by itself: a new food item, or the reaction and its
// date added to the one already there (once per meal). Swelling = serious. Returns { name, added, undo } or null.
export function toAllergies(name, fields, start, mealId) {
  if (!isOn('allergies') || !name) return null;
  const day = new Date(start - new Date(start).getTimezoneOffset() * L.MIN).toISOString().slice(0, 10);
  const what = reactionText(fields), serious = (fields.reactions || []).includes('swelling'), have = matchMedicine(name);
  if (have) {
    if ((have.meals || []).includes(mealId)) return null;
    const was = { reaction: have.reaction || '', serious: !!have.serious, meals: have.meals || [] };
    const add = `${what} (${dateText(start, false)})`;
    db.saveItem('allergies', have.id, { reaction: was.reaction ? `${was.reaction}; ${add}` : add, serious: was.serious || serious, meals: [...was.meals, mealId] });
    return { name: have.name, added: false, undo: () => db.saveItem('allergies', have.id, was) };
  }
  const id = db.newItemId('allergies');
  db.saveItem('allergies', id, { name, kind: 'food', reaction: what, serious, since: day, note: '', askDoc: false, meals: [mealId], createdAt: Date.now(), by: S.me, deleted: false });
  return { name, added: true, undo: () => db.saveItem('allergies', id, { deleted: true }) };
}
const blank = () => ({ foods: [], typed: '', amount: null, liked: null, reactions: [], reactionNote: '', note: '' });
const openNew = () => openSheet('solid', { draft: blank(), confirmDelete: false, showNote: false });
const openMeal = e => openSheet('solid', { draft: { ...blank(), ...e, foods: (e.foods || []).map(f => f.name), reactions: [...(e.reactions || [])],
  reactionNote: e.reactionNote || '', note: e.note || '', askDoc: !!e.askDoc, when: toInput(e.start) }, confirmDelete: false, showNote: !!(e.note || e.askDoc || e.mileId || (e.reactions || []).length), ...mileState(e) });

export default {
  id: 'solid', name: 'Solid food', emoji: '🥣', group: 'Activities', defaultOn: false,
  options,
  about: 'Meals from about 6 months: foods, new ones, how much, liked it, reactions. Log a meal from 🥣 Solids inside the Feed card.',
  owns: e => e.type === 'solid',
  filter: ['solid', '🥣 Solids', 25],
  describe: e => ({ ic: '🥣', what: mealText(e) }),
  openRecord: e => (openMeal(e), true),
  card,
  soon,
  tile: solidTile,
  // Arrange views: the List-view row on Today (＋ Meal opens the meal card).
  cardRow: ({ list, now }) => { const t = todays(list, now), n = foods(meals(list)).length;
    return { order: 28, html: listRow('solids', '🥣', 'Solids', `${t.length ? `${t.length} meal${t.length === 1 ? '' : 's'} today` : 'No meal yet today'} · ${n} food${n === 1 ? '' : 's'} tried`, qbtn('＋ Meal', 'data-act="solid"')) }; },
  today: ({ list, now }) => { const n = todays(list, now).length; return n ? { order: 45, html: `<b>${n}</b><span>solid meal${n === 1 ? '' : 's'}</span>` } : ''; },
  watch: () => db.watchType('solid', ({ list }) => { S.solids = list; render(); }),
  views: { solids: renderPage },
  sheets: { solid: { body, keep } },
  actions: {
    solid: () => openNew(),
    soadd: () => { keep(); addTyped(); drawSheet(); $('#so-food')?.focus(); },
    savesolid: () => save(),
    soshownote: () => { keep(); S.sheet.showNote = true; drawSheet(); $('#so-note')?.focus(); },
    delsolid: () => {
      if (!S.sheet.confirmDelete) { keep(); S.sheet.confirmDelete = true; return drawSheet(); }
      const { id } = S.sheet.draft;
      db.saveEntry(id, { deleted: true }); closeSheet();
      toast('Meal deleted', [{ label: 'Undo', fn: () => db.saveEntry(id, { deleted: false }) }]);
    },
  },
  input(ev) { // a comma in the food box adds what's before it (Save also adds whatever is still typed)
    if (ev.target?.id !== 'so-food' || S.sheet?.kind !== 'solid') return false;
    if (/,\s*$/.test(ev.target.value)) { keep(); addTyped(); drawSheet(); $('#so-food')?.focus(); }
    return true;
  },
  tap(ds) {
    if (ds.sowatch) { const id = ds.sowatch; db.saveEntry(id, { watchOk: true }); toast('All fine · cleared on both phones', [{ label: 'Undo', fn: () => db.saveEntry(id, { watchOk: false }) }]); return true; }
    if (ds.soreacted) { const m = meals().find(x => x.id === ds.soreacted); if (m) openMeal(m); return true; }
    const d = S.sheet?.kind === 'solid' ? S.sheet.draft : null;
    if (!d) return false;
    if (ds.sofood) { keep(); if (!d.foods.some(f => norm(f) === norm(ds.sofood))) d.foods.push(ds.sofood); drawSheet(); return true; }
    if (ds.sodrop != null) { keep(); d.foods = d.foods.filter(f => f !== ds.sodrop); drawSheet(); return true; }
    if (ds.soamount) { keep(); d.amount = d.amount === ds.soamount ? null : ds.soamount; drawSheet(); return true; }
    if (ds.soliked) { keep(); d.liked = d.liked === ds.soliked ? null : ds.soliked; drawSheet(); return true; }
    if (ds.soreact) {
      keep();
      const adding = !d.reactions.includes(ds.soreact);
      d.reactions = adding ? [...d.reactions, ds.soreact] : d.reactions.filter(r => r !== ds.soreact);
      if (adding) { d.askDoc = true; S.sheet.showNote = true; } // a reaction goes to the doctor by itself (untick if it's nothing); one meal = one question
      drawSheet(); return true;
    }
    return false;
  },
};
