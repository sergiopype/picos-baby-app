// Diaper: wet, dirty or both, with an optional colour and extras (leak, blowout, rash, red marks, accident).
// Records: type 'diaper'. The "Diaper used" line (brand and size, to compare brands) lives in dtypes.js.

import * as L from '../logic.js';
import * as DT from './dtypes.js';
import * as db from '../db.js';
import { defineOptions, opt, setOpt } from '../opts.js';
import { hoWhen } from '../blocks.js';
import { hrow } from './kit.js';
import { saveCurrentBaby } from '../babies.js';
import { S, esc, ago, agoLong, whoTag, logEntry, closeSheet, drawSheet, openSheet, timeChips, noteBlock, readNote, readAsk, readMile, sheetStart, all, toast, render } from '../core.js';

export const COLORS = { Yellow: '#e8c547', Green: '#6b8e3a', Brown: '#8a5a2b', Black: '#222', Red: '#c0392b', White: '#f4f4f4' };
const KIND = { wet: 'Wet', dirty: 'Dirty', both: 'Wet + dirty' };
// Optional extras, folded away so one tap still saves a change.
// Blowout = poop out of the sides or back; Red marks = too tight at the legs or waist (fit).
const FLAGS = [['leak', '💦 Leak'], ['blowout', '💩 Blowout'], ['rash', '🔴 Rash'], ['marks', '〰️ Red marks'], ['accident', '🌬️ Accident']];
export const FLAG_NAMES = { leak: 'Leak', blowout: 'Blowout', rash: 'Rash', marks: 'Red marks', accident: 'Accident' };
const flagLabel = f => FLAG_NAMES[f] || f;
// Diaper settings → Rash cream chip (an Extra) adds 🧴 to the extras.
const flagList = () => (opt('diaper', 'cream') ? [...FLAGS, ['cream', '🧴 Rash cream']] : FLAGS);
FLAG_NAMES.cream = 'Rash cream';
const flagChips = (on, attr) => `<div class="seg dflags">${flagList().map(([k, l]) => `<button class="chip ${on.includes(k) ? 'on' : ''}" ${attr}="${k}">${l}</button>`).join('')}</div>`;

function describe(e) {
  const k = KIND[e.kind] || 'Diaper';
  const fl = (e.flags || []).map(flagLabel);
  return { ic: '🧷', what: `${k}${e.color && e.kind !== 'wet' ? ` · ${e.color}` : ''}${fl.length ? ` · ${fl.join(', ')}` : ''}` };
}

// Pale or white stool is a reason to call the doctor (it can mean a liver problem): picking it ticks 🩺 Ask the
// doctor by itself. A rule, not a setting.
export const PALE = 'White';
// Poo colours to tell the doctor about the same day (NHS, AAP). Black only after the first 4 days (before that it is meconium).
const POO = { White: 'Pale or white poo', Red: 'Red in the poo', Black: 'Black poo' };
// One line on why (persona round 3: "call your pediatrician today" alone scared without saying why).
export const POO_WHY = { White: 'Pale poo can be a sign of a liver problem that is best checked early.', Red: 'It is often small and harmless (a tiny tear, swallowed blood from a sore nipple), but a doctor should look.', Black: 'After the first days, black poo can mean blood from higher up.' };
// The first 4 days: black, sticky poo is meconium, the normal first poo (persona round 3: it sat under "Tell your doctor").
export const meconiumDays = (birth = S.baby?.birth, at = Date.now()) => !!birth && at - new Date(`${birth}T00:00`).getTime() < 4 * L.DAY && at >= new Date(`${birth}T00:00`).getTime();
export const pooFlag = (e, birth = S.baby?.birth) => e.type === 'diaper' && !e.deleted && e.kind !== 'wet' && POO[e.color]
  && !(e.color === 'Black' && birth && e.start - new Date(`${birth}T00:00`).getTime() < 4 * L.DAY);
// Today (above what is due): one calm line for a pale, red or black poo logged in the last 24 h, until either parent taps
// "Done". Done is saved on the diaper record, so it clears on both phones.
export function pooLine(list = S.entries || [], now = Date.now()) {
  // Done clears every flagged diaper of the last 24 h at once (persona round 2: it cleared only the newest, and the
  // banner came straight back for the older one).
  const all = list.filter(x => pooFlag(x) && !x.colourSeen && x.start > now - L.DAY && x.start <= now).sort((a, b) => b.start - a.start), e = all[0];
  if (!e) return '';
  const more = all.length > 1 ? ` (${all.length} diapers)` : '';
  return `<div class="ill-warn poo-warn"><span>🩺 ${POO[e.color]} ${agoLong(e.start)}${more}: call your pediatrician today. <small>${POO_WHY[e.color] || ''}</small></span>
    <span class="poo-btns"><button class="btn" data-nav="contacts">📇 Contacts</button><button class="btn" data-poodone="${esc(all.map(x => x.id).join(','))}">✓ Done</button></span></div>`;
}
// Yellow skin (jaundice) check, the first 2 weeks (persona round 3: nothing for it). Once a day, by daylight only (yellow
// can't be seen under lamps): "Looks fine" clears it for the day on both phones; "Looks yellow" turns it into a calm red
// line to call the pediatrician (NHS: jaundice in the first 24 h, or yellow that spreads or lasts, needs a doctor).
const ymd = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export function yellowLine(now = Date.now(), baby = S.baby) {
  if (!baby?.birth) return '';
  const age = (now - new Date(`${baby.birth}T00:00`).getTime()) / L.DAY;
  if (age < 0 || age >= 14) return '';
  const seen = baby.yellow?.day === ymd(now) ? baby.yellow.seen : '';
  if (seen === 'ok' || seen === 'done') return '';
  if (seen === 'yellow') return `<div class="ill-warn poo-warn"><span>🩺 Yellow skin today: call your pediatrician today. <small>Most newborn jaundice is mild, but the doctor decides if it needs a check.</small></span>
    <span class="poo-btns"><button class="btn" data-nav="contacts">📇 Contacts</button><button class="btn" data-yellow="done">✓ Done</button></span></div>`;
  if (L.isNightHour(new Date(now).getHours())) return '';
  return `<div class="remind watch yellow-check"><span class="ic">🌕</span><span class="m"><b>Yellow skin check</b><small>In daylight, press a fingertip on the nose or chest for a second. Does the skin, or the white of the eyes, look yellow?</small></span>
    <span class="yc-btns"><button class="chip" data-yellow="ok">✓ Looks fine</button><button class="chip" data-yellow="yellow">Looks yellow</button></span></div>`;
}

// Wet diaper check (an Extra, on): wet diapers to expect a day by day of life (NHS): 1 on day 1 rising to 6+ from day 5.
// Shown for the first 8 weeks.
export function wetGoal(birth, now = Date.now()) {
  if (!birth) return null;
  const day = Math.floor((L.startOfDay(now) - L.startOfDay(new Date(birth).getTime())) / L.DAY) + 1;
  return day < 1 || day > 56 ? null : Math.min(6, day <= 4 ? day : 6);
}
// The colours in two rows: the usual ones (yellow, green, brown), then the ones a doctor wants to hear about (black,
// red, pale) under their own small label. Never folded or off-screen: hiding them is how they get missed.
const WARN_C = new Set(['Black', 'Red', PALE]);
const colourChip = (sh, n, c, attr, mec) => `<button class="chip ${sh.color === n ? 'on' : ''}" ${attr}="${n}"><span class="swatch" style="background:${c}"></span>${n === PALE ? 'White / pale' : n === 'Black' && mec ? 'Black (meconium)' : n}</button>`;
// In the first 4 days Black sits with the usual colours as "Black (meconium)".
export const colourRows = (sh, attr = 'data-color', pre = '', at = sh.start || Date.now()) => { const all = Object.entries(COLORS), mec = meconiumDays(S.baby?.birth, at);
  const warn = n => WARN_C.has(n) && !(mec && n === 'Black');
  return `<div class="timeline-chips wrap">${pre}${all.filter(([n]) => !warn(n)).map(([n, c]) => colourChip(sh, n, c, attr, mec)).join('')}</div>
    <div class="colour-warn-lab">Tell your doctor about these</div><div class="timeline-chips wrap">${all.filter(([n]) => warn(n)).map(([n, c]) => colourChip(sh, n, c, attr, mec)).join('')}</div>
    ${mec ? '<p class="fine">Black, sticky poo in the first days is meconium, the normal first poo. It turns green, then yellow, by about day 5.</p>' : ''}`; };
const colourChips = sh => colourRows(sh);
function diaperBody() {
  const sh = S.sheet, ask = opt('diaper', 'colour'), extras = opt('diaper', 'extras') || sh.moreOpen || (sh.flags || []).length;
  const colour = ask === 'never' ? '' : ask === 'fold' && !sh.colourOpen && !sh.color
    ? '<button class="notebtn" data-act="dcolour">+ Colour</button>'
    : `<div class="section-label">Colour (optional, pick before tapping)</div>${colourChips(sh)}${sh.color === PALE ? `<p class="fine pale">🩺 Pale or white poo: it goes on Ask the doctor. Call the doctor today. ${POO_WHY.White}</p>` : ''}`;
  return `<div class="sheet-title"><h2>Diaper</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
      ${opt('diaper', 'cloth') ? '<div class="dt-line cloth"><span class="e">🧺</span><span class="t"><small>Diaper used</small><b>Cloth</b></span></div>' : DT.lineHtml(DT.current())}
      <div class="section-label">Changed diaper earlier?</div>
      ${timeChips()}
      ${colour}
      ${extras ? `<div class="section-label">Anything else? (optional)</div>${flagChips(sh.flags ||= [], 'data-dflag')}` : `<div class="section-label">Anything else? (optional)</div><button class="fold-row" data-dmore="1" aria-expanded="false"><span>Leak, blowout, rash, cream…</span><span class="chev">▸</span></button>`}
      ${DT.rashNudge(sh)}
      ${noteBlock()}
      <div class="choices three diaper-go" style="--c:var(--diaper)">
        <button class="big-choice suggested" data-diaper="wet"><span class="emoji">💧</span>Wet<small>saves now</small></button>
        <button class="big-choice suggested" data-diaper="dirty"><span class="emoji">💩</span>Dirty<small>saves now</small></button>
        <button class="big-choice suggested" data-diaper="both"><span class="emoji">💧💩</span>${S.babies.length > 1 ? 'Wet + dirty' : 'Both'}<small>saves now</small></button>
      </div>`;
}

function diaperTile({ list }) {
  const diaper = L.lastDiaper(list);
  // One line in the handoff card: "Last diaper 40m ago · Wet" · who changed it.
  return { order: 20, html: `<div class="tile diaper hrow"><span class="hdot"></span>
    <span class="htext">Last diaper <b>${diaper ? hoWhen(diaper.start) : '–'}</b> <span class="m">· ${diaper ? esc(describe(diaper).what) : 'none yet'}</span></span>${whoTag(diaper?.by)}</div>` };
}

function diaperButton({ list }) {
  const diaper = L.lastDiaper(list);
  return { order: 20, html: `<button class="act diaper" data-act="diaper"><span class="emoji">🧷</span>Diaper<span class="hint" ${diaper ? `data-ago="${diaper.start}"` : ''}>${diaper ? agoLong(diaper.start) : ''}</span></button>` };
}

// Diaper settings → Cloth diapers (an Extra): changes since the last wash, and Washed (both phones).
function clothCard({ list, now }) {
  if (!opt('diaper', 'cloth')) return '';
  const since = opt('diaper', 'washedAt') || 0, n = all().filter(e => e.type === 'diaper' && !e.deleted && e.start > since).length;
  return { order: 31, html: `<button class="dc clothcard" data-act="clothwash" aria-label="Cloth diapers washed">
    <span class="dc-e">🧺</span><span class="dc-t">Cloth diapers</span><span class="dc-s">${n} used since the last wash</span>
    <span class="dc-st ${n >= 12 ? 'tt-left' : 'tt-done'}">Washed</span></button>` };
}

export default {
  id: 'diaper', name: 'Diaper', emoji: '🧷', group: 'Activities', defaultOn: true,
  about: 'Wet and dirty diapers, with colour, extras and the diaper used (brand and size).',
  owns: e => e.type === 'diaper',
  filter: ['diaper', '🧷 Diaper', 20],
  // Health handoff: a pale, red or black poo of the last 24 h is the day's health news (persona round 2: it was missing).
  hand: ({ list, now }) => {
    const f = list.filter(x => pooFlag(x) && x.start > now - L.DAY && x.start <= now).sort((a, b) => b.start - a.start);
    if (!f.length) return '';
    const e = f[0], n = f.length > 1 ? ` <span class="m">· ${f.length} diapers</span>` : '';
    return { order: 5, html: hrow('var(--warn)', `🩺 <b>${esc(POO[e.color])}</b> <span class="m">· ${esc(agoLong(e.start))}</span>${n}`, e.by) };
  },
  describe,
  edit: d => ({
    title: 'Edit diaper',
    kinds: [['wet', 'Wet'], ['dirty', 'Dirty'], ['both', 'Both']],
    hasEnd: false,
    after: `<div class="section-label">Colour</div>${colourRows(d, 'data-dcolor', `<button class="chip ${!d.color ? 'on' : ''}" data-dcolor="">None</button>`)}
      ${pooFlag(d) ? `<p class="fine pale">🩺 ${POO[d.color]}: call your pediatrician today. ${POO_WHY[d.color]}</p>` : ''}
      ${DT.lineHtml(DT.fromEntry(d) ? { ...DT.fromEntry(d) } : null, 'data-dtedit="1"')}
      <div class="section-label">Anything else?</div>${flagChips(d.flags || [], 'data-deflag')}`,
    keys: ['flags', 'dtype', 'dbrand', 'dline', 'dsize'],
    beforeSave(x) { x.end = x.start; },
  }),
  tile: diaperTile,
  button: diaperButton,
  // Diaper settings → Wet diaper check (an Extra, on): "4 of 6 wet" in the first weeks.
  today: ({ totals: t }) => { const g = opt('diaper', 'wetcheck') ? wetGoal(S.baby?.birth) : null;
    // Happened today settings → Today's totals: Wet and Dirty can each be unticked.
    const w = opt('handoff', 't_wet') !== false, d = opt('handoff', 't_dirty') !== false, wg = g ? ` · ${Math.min(t.wet, 99)} of ${g}+ wet` : '';
    if (!w && !d) return '';
    return { order: 40, html: w && d ? `<b>${t.wet}/${t.dirty}</b><span>wet / dirty${wg}</span>` : w ? `<b>${t.wet}</b><span>wet${wg}</span>` : `<b>${t.dirty}</b><span>dirty</span>` }; },
  card: clothCard, cardOn: () => !!opt('diaper', 'cloth'), cardInfo: { icon: '🧺', name: 'Cloth diapers', note: 'Changes since the last wash' },
  sheets: { diaper: { body: diaperBody }, ...DT.sheets },
  actions: { diaper: () => openSheet('diaper'), ...DT.actions,
    dcolour: () => { if (S.sheet.showNote) S.sheet.note = readNote(); S.sheet.colourOpen = true; drawSheet(); },
    clothwash: () => { const was = opt('diaper', 'washedAt') || 0; setOpt('diaper', 'washedAt', Date.now()); toast('Cloth diapers washed 🧺', [{ label: 'Undo', fn: () => setOpt('diaper', 'washedAt', was) }]); render(); } },
  report: () => ({ order: 300, html: DT.brandsCard() }),
  reportrow: () => ({ order: 50, html: DT.brandsRow() }),
  options: defineOptions('diaper', [
    { id: 'extras', part: 'show', kind: 'tick', label: 'Extras chips (Leak, Blowout, Rash…)', def: false, note: 'Off: they sit in one row on the Diaper card; tap it to see them.' },
    { id: 'colour', part: 'rule', kind: 'chips', label: 'Colour for dirty diapers', def: 'always', choices: [['always', 'Always'], ['fold', 'In a fold'], ['never', 'Never']],
      note: 'Never: one tap saves a dirty diaper. Pale or white poo always ticks 🩺 Ask the doctor.' },
    { id: 'wetcheck', part: 'extra', kind: 'switch', label: 'Wet diaper check', def: true,
      note: '"4 of 6+ wet" in Today\'s totals for the first 8 weeks, by day of life (1 on day 1 rising to 6 or more from day 5, NHS). One of the best signs that feeding is going well.' },
    { id: 'cloth', part: 'extra', kind: 'switch', label: 'Cloth diapers', def: false, note: '"Diaper used" becomes Cloth, and a Daily check card counts the changes since the last wash.' },
    { id: 'cream', part: 'extra', kind: 'switch', label: 'Rash cream chip', def: false, note: '🧴 Rash cream with the extras, to note when it was put on.' },
    { id: 'washedAt', part: 'extra', kind: 'html', html: () => '', def: 0 },
    { id: 'line', part: 'rule', kind: 'chips', label: 'Diaper used line', choices: [[true, 'Show'], [false, 'Hide']], get: DT.lineOn, set: DT.setLine,
      note: 'One line at the top of the Diaper card with the brand and size in use, to compare brands on Reports. Hiding it keeps the types you saved.' },
  ]),
  watch: DT.watch,
  tap(ds, list, { readEditInputs }) {
    if (ds.dtedit) { readEditInputs(); DT.openPicker(); return true; }
    if (DT.tap(ds)) return true;
    if (ds.yellow) { const was = S.baby?.yellow || null; saveCurrentBaby({ yellow: { day: ymd(Date.now()), seen: ds.yellow, by: S.me } }); if (S.baby) S.baby.yellow = { day: ymd(Date.now()), seen: ds.yellow }; render();
      if (ds.yellow === 'ok') toast('Yellow skin check · looks fine today', [{ label: 'Undo', fn: () => saveCurrentBaby({ yellow: was }) }]); return true; }
    if (ds.poodone) { const ids = ds.poodone.split(','); for (const id of ids) db.saveEntry(id, { colourSeen: true }); toast('Done · cleared on both phones', [{ label: 'Undo', fn: () => { for (const id of ids) db.saveEntry(id, { colourSeen: false }); } }]); return true; }
    if (ds.color) { S.sheet.color = S.sheet.color === ds.color ? null : ds.color; if (S.sheet.showNote) S.sheet.note = readNote(); drawSheet(); return true; }
    if (ds.dmore) { if (S.sheet.showNote) S.sheet.note = readNote(); S.sheet.moreOpen = true; drawSheet(); return true; }
    if (ds.dflag) { const f = S.sheet.flags ||= []; S.sheet.flags = f.includes(ds.dflag) ? f.filter(x => x !== ds.dflag) : [...f, ds.dflag]; if (S.sheet.showNote) S.sheet.note = readNote(); drawSheet(); return true; }
    if (ds.deflag) { readEditInputs(); const f = S.sheet.draft.flags || []; S.sheet.draft.flags = f.includes(ds.deflag) ? f.filter(x => x !== ds.deflag) : [...f, ds.deflag]; drawSheet(); return true; }
    if (ds.dcolor != null) { readEditInputs(); S.sheet.draft.color = ds.dcolor || null; drawSheet(); return true; }
    if (ds.diaper) {
      const startAt = sheetStart(), note = readNote(), askDoc = readAsk(), mile = readMile(), color = S.sheet.color, flags = S.sheet.flags || [];
      closeSheet();
      const pale = ds.diaper !== 'wet' && color === PALE, cloth = opt('diaper', 'cloth') ? { dbrand: 'Cloth', dline: '', dsize: '' } : DT.stamp();
      // One pale-poo question for the doctor, not one per diaper (persona round 2): a second pale diaper while the first
      // question is still to ask doesn't add another.
      const asked = pale && (S.asks || []).some(e => !e.deleted && e.askDoc && !e.askDone && e.type === 'diaper' && e.color === PALE);
      logEntry({ type: 'diaper', kind: ds.diaper, start: startAt, color: ds.diaper === 'wet' ? null : color, note: pale && !note ? 'Pale or white poo' : note, askDoc: askDoc || (pale && !asked), mile, more: { ...(flags.length ? { flags } : {}), ...cloth } },
        { toastText: `${KIND[ds.diaper]} diaper saved${pale ? asked ? ' · 🩺 already on Ask the doctor' : ' · 🩺 on Ask the doctor' : ''}`, extra: () => [] });
      return true;
    }
    return false;
  },
};
