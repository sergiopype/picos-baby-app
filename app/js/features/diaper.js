// Diaper: wet, dirty or both, with an optional colour. Records: type 'diaper'.

import * as L from '../logic.js';
import { S, esc, ago, agoLong, whoTag, logEntry, closeSheet, drawSheet, openSheet, timeChips, noteBlock, readNote, readAsk, sheetStart } from '../core.js';

export const COLORS = { Yellow: '#e8c547', Green: '#6b8e3a', Brown: '#8a5a2b', Black: '#222', Red: '#c0392b', White: '#f4f4f4' };
const KIND = { wet: 'Wet', dirty: 'Dirty', both: 'Wet + dirty' };
// Optional extras, folded away so one tap still saves a change.
const FLAGS = [['accident', '🌬️ Accident'], ['leak', '💦 Leak'], ['rash', '🔴 Rash']];
const flagLabel = f => ({ accident: 'Accident', leak: 'Leak', rash: 'Rash' }[f] || f);
const flagChips = (on, attr) => `<div class="seg">${FLAGS.map(([k, l]) => `<button class="chip ${on.includes(k) ? 'on' : ''}" ${attr}="${k}">${l}</button>`).join('')}</div>`;

function describe(e) {
  const k = KIND[e.kind] || 'Diaper';
  const fl = (e.flags || []).map(flagLabel);
  return { ic: '🧷', what: `${k}${e.color ? ` · ${e.color}` : ''}${fl.length ? ` · ${fl.join(', ')}` : ''}` };
}

function diaperBody() {
  const sh = S.sheet;
  return `<div class="sheet-title"><h2>Diaper</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
      ${timeChips()}
      <div class="section-label">Colour (optional, pick before tapping)</div>
      <div class="timeline-chips">${Object.entries(COLORS).map(([n, c]) => `<button class="chip ${sh.color === n ? 'on' : ''}" data-color="${n}"><span class="swatch" style="background:${c}"></span>${n}</button>`).join('')}</div>
      ${sh.moreOpen ? `<div class="section-label">Anything else? (optional)</div>${flagChips(sh.flags ||= [], 'data-dflag')}`
        : `<button class="notebtn" data-dmore="1">+ Accident, leak or rash</button>`}
      ${noteBlock()}
      <div class="choices three diaper-go" style="--c:var(--diaper)">
        <button class="big-choice primary" data-diaper="wet"><span class="emoji">💧</span>Wet</button>
        <button class="big-choice primary" data-diaper="dirty"><span class="emoji">💩</span>Dirty</button>
        <button class="big-choice primary" data-diaper="both"><span class="emoji">💧💩</span>Both</button>
      </div>`;
}

function diaperTile({ list }) {
  const diaper = L.lastDiaper(list);
  // One line in the handoff card: "Last diaper 40m ago · Wet" · who changed it.
  return { order: 20, html: `<div class="tile diaper hrow"><span class="hdot"></span>
    <span class="htext">Last diaper <b>${diaper ? agoLong(diaper.start) : '–'}</b> <span class="m">· ${diaper ? esc(describe(diaper).what) : 'none yet'}</span></span>${whoTag(diaper?.by)}</div>` };
}

function diaperButton({ list }) {
  const diaper = L.lastDiaper(list);
  return { order: 20, html: `<button class="act diaper" data-act="diaper"><span class="emoji">🧷</span>Diaper<span class="hint" ${diaper ? `data-ago="${diaper.start}"` : ''}>${diaper ? agoLong(diaper.start) : ''}</span></button>` };
}

export default {
  id: 'diaper', name: 'Diaper', emoji: '🧷', group: 'Activities', defaultOn: true,
  about: 'Wet and dirty diapers, with colour.',
  owns: e => e.type === 'diaper',
  filter: ['diaper', '🧷 Diaper', 20],
  describe,
  edit: d => ({
    title: 'Edit diaper',
    kinds: [['wet', 'Wet'], ['dirty', 'Dirty'], ['both', 'Both']],
    hasEnd: false,
    after: `<div class="section-label">Colour</div><div class="timeline-chips">
      <button class="chip ${!d.color ? 'on' : ''}" data-dcolor="">None</button>
      ${Object.entries(COLORS).map(([n, c]) => `<button class="chip ${d.color === n ? 'on' : ''}" data-dcolor="${n}"><span class="swatch" style="background:${c}"></span>${n}</button>`).join('')}</div>
      <div class="section-label">Anything else?</div>${flagChips(d.flags || [], 'data-deflag')}`,
    keys: ['flags'],
    beforeSave(x) { x.end = x.start; },
  }),
  tile: diaperTile,
  button: diaperButton,
  today: ({ totals: t }) => ({ order: 40, html: `<b>${t.wet}/${t.dirty}</b><span>wet / dirty</span>` }),
  sheets: { diaper: { body: diaperBody } },
  actions: { diaper: () => openSheet('diaper') },
  tap(ds, list, { readEditInputs }) {
    if (ds.color) { S.sheet.color = S.sheet.color === ds.color ? null : ds.color; if (S.sheet.showNote) S.sheet.note = readNote(); drawSheet(); return true; }
    if (ds.dmore) { if (S.sheet.showNote) S.sheet.note = readNote(); S.sheet.moreOpen = true; drawSheet(); return true; }
    if (ds.dflag) { const f = S.sheet.flags ||= []; S.sheet.flags = f.includes(ds.dflag) ? f.filter(x => x !== ds.dflag) : [...f, ds.dflag]; if (S.sheet.showNote) S.sheet.note = readNote(); drawSheet(); return true; }
    if (ds.deflag) { readEditInputs(); const f = S.sheet.draft.flags || []; S.sheet.draft.flags = f.includes(ds.deflag) ? f.filter(x => x !== ds.deflag) : [...f, ds.deflag]; drawSheet(); return true; }
    if (ds.dcolor != null) { readEditInputs(); S.sheet.draft.color = ds.dcolor || null; drawSheet(); return true; }
    if (ds.diaper) {
      const startAt = sheetStart(), note = readNote(), askDoc = readAsk(), color = S.sheet.color, flags = S.sheet.flags || [];
      closeSheet();
      logEntry({ type: 'diaper', kind: ds.diaper, start: startAt, color: ds.diaper === 'wet' ? null : color, note, askDoc, ...(flags.length ? { more: { flags } } : {}) }, { toastText: `${KIND[ds.diaper]} diaper saved`, extra: () => [] });
      return true;
    }
    return false;
  },
};
