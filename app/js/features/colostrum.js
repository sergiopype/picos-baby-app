// 🍯 Colostrum: the first milk, collected by hand from about 36 weeks of pregnancy and in the first days after
// birth (Sergio, Dec 13 2026). A Big button in Pump's place until the mother taps "Colostrum is gone"; then Pump
// takes the place back, on both phones, with a notice.
//
// The card (no timer: hand expressing takes its time): when (time chips), Left and Right ml in 0.1 ml steps,
// then the storage like Pump: Add storage details (each side) or Combine all. Each storage goes into today's
// open syringe ("Into today's syringe CL-007-B", one syringe a day as the hospitals ask) or a new container
// ("Start a new syringe instead"): Syringe, Collector or Other (its name typed once, remembered on this phone),
// at Room temp, in the Fridge or the Freezer. Note, 🩺 Ask the doctor and ⭐ Milestone as everywhere.
// After saving, the codes to write on the new containers show (CL-008-B = Left, fridge).
//
// Records (entries): type 'colostrum', kind 'left' | 'right' (one per side, like Pump), start = end, ml with one
// decimal, code, portions (new containers), topUps ([{ id, code, ml }] added to an open container), and
// kind 'done' = "Colostrum is gone" (delete it to bring the button back). Giving colostrum to the baby is a
// Feed (type 'feed', kind 'colostrum', uses = the containers given), picked in the Feed card.
// Containers: the "milk" collection with colostrum: true (see logic.js, COLO_RULES).
//
// Settings (⋮ → Colostrum settings): Keep in the fridge for (24 h / 48 h / 3 days / 5 days, shared by both
// phones, stored as goal.colostrum), Usually collected in (this phone), Good to know, Colostrum is gone.

import * as L from '../logic.js';
import * as db from '../db.js';
import {
  S, $, esc, clock, shortDate, buzz, toast, closeSheet, drawSheet, openSheet, render, store, confirmBox, logEntry,
  timeChips, sheetStart, noteBlock, readNote, readAsk, readMile, hooks, all, side, PLACE, returnMilk, alertBox,
} from '../core.js';
import { isOn, goalOf, setGoal } from '../features.js';
import { defineOptions, opt, setOpt } from '../opts.js';
import { addToBuy } from './supplies.js';
import { stockRow, stockBand } from '../stockrows.js';

export const COLO_CONT = { syringe: ['💉', 'Syringe'], collector: ['🫙', 'Collector'], other: ['✏️', 'Other'] };
export const cml = n => `${L.r1(n)} ml`;
export const contName = p => (p.container === 'other' && p.otherName ? p.otherName : COLO_CONT[p.container || 'syringe']?.[1] || 'Syringe');
export const contIcon = p => COLO_CONT[p.container || 'syringe']?.[0] || '💉';
const LETTER = { left: 'cleft', right: 'cright', both: 'cboth' };

// Every colostrum record ever (all-time listener), plus the live week.
export function coloRecords() {
  const byId = new Map((S.colo || []).map(e => [e.id, e]));
  for (const e of all()) if ((e.type === 'colostrum' || L.isColoFeed(e)) && !byId.has(e.id)) byId.set(e.id, e);
  return L.visible([...byId.values()]).sort((a, b) => b.start - a.start);
}
export const doneRecord = () => coloRecords().find(e => e.type === 'colostrum' && e.kind === 'done') || null;
// Colostrum is on and not gone yet: its button sits in Pump's place.
export const coloActive = () => isOn('colostrum') && !doneRecord();
export const fridgeHours = () => goalOf('colostrum', L.COLO_RULES.fridgeHours);
const hoursText = h => (h % 24 ? `${h} h` : h === 24 ? '24 h' : h === 48 ? '48 h' : `${h / 24} days`);
export const coloInStock = () => (S.milk || []).filter(p => p.colostrum && L.inStock(p));
const babyDays = () => { const b = S.baby?.birth; return b ? Math.floor((L.startOfDay() - new Date(b + 'T00:00').getTime()) / L.DAY) : null; };

// ---------- The Big button (in Pump's place) ----------
function button({ now }) {
  showNotice();
  if (!coloActive()) return '';
  const today = coloRecords().filter(e => e.type === 'colostrum' && e.kind !== 'done' && e.start >= L.startOfDay(now)).reduce((a, e) => a + (e.ml || 0), 0);
  // Colostrum settings → Sessions a day hint (an Extra): "2 of 3 today".
  const n = opt('colostrum', 'sessions') ? new Set(coloRecords().filter(e => e.type === 'colostrum' && e.kind !== 'done' && !e.deleted && e.start >= L.startOfDay(now)).map(e => e.sessionId || e.start)).size : null;
  return { slot: 'pumping', order: 40, html: `<button class="act colo" data-act="colo"><span class="emoji">🍯</span>Colostrum<span class="hint">${today ? `today ${cml(today)}` : 'tap to log'}</span>${n != null ? `<span class="feed-hint">${n} of ${opt('colostrum', 'sessionsN')} today</span>` : ''}</button>` };
}

// ---------- The card ----------
const newStore = () => ({ place: store.get('coloPlace') || 'fridge', container: store.get('coloContainer') || 'syringe', other: store.get('coloOther') || '', fresh: false });
function openCard() {
  openSheet('colo', { sides: { left: { ml: 0, open: false, ...newStore() }, right: { ml: 0, open: false, ...newStore() } },
    combo: { open: false, ...newStore() }, startOffset: null });
}
const total = sh => L.r1(sh.sides.left.ml + sh.sides.right.ml);
const both = sh => sh.sides.left.ml > 0 && sh.sides.right.ml > 0;
const mode = sh => (sh.combo.open ? 'combined' : sh.sides.left.open || sh.sides.right.open ? 'separate' : null);

// One storage: today's open container (top up) or a new one (place, container, Other's name).
function storeBlock(st, key, ml, attr) {
  const open = L.coloOpenFor(S.milk || [], key);
  if (open && !st.fresh) {
    return `<div class="bag colo-topup"><div class="topup-line">➕ <span>Into today's ${esc(contName(open).toLowerCase())} <b>${esc(open.code)}</b>
      <small>${cml(open.left)} → ${cml(open.left + ml)} · first drop ${clock(open.pumpedAt)} · ${PLACE[open.place]}</small></span></div>
      <button class="linkbtn" ${attr('fresh', 1)}>Start a new syringe instead</button></div>`;
  }
  return `<div class="bag"><div class="bag-top"><b>${key === 'both' ? 'New container' : 'Storage'}</b></div>
    <div class="seg">${['room', 'fridge', 'freezer'].map(v => `<button class="chip ${st.place === v ? 'on' : ''}" ${attr('place', v)}>${PLACE[v]}</button>`).join('')}</div>
    <div class="seg" style="margin-top:6px">${Object.entries(COLO_CONT).map(([v, [e, l]]) => `<button class="chip ${st.container === v ? 'on' : ''}" ${attr('cont', v)}>${e} ${l}</button>`).join('')}</div>
    ${st.container === 'other' ? `<label class="field" style="margin:8px 0 0"><span>What did you use?</span><input class="colo-other" data-cother="${key}" value="${esc(st.other)}" placeholder="e.g. small sterile pot" autocomplete="off"></label>` : ''}
    ${open ? `<button class="linkbtn" ${attr('fresh', 0)}>Add to today's ${esc(open.code)} instead</button>` : ''}</div>`;
}
function sideBlock(k) {
  const sh = S.sheet, sd = sh.sides[k];
  if (sh.combo.open && !sd.peek) {
    return `<button class="pside-slim" data-cpeek="${k}"><span class="label">${side(k)}</span><span>${sd.ml > 0 ? `<b>${cml(sd.ml)}</b>` : 'none'}</span><span class="edit">✎</span></button>`;
  }
  return `<div class="amount pside ${sd.ml > 0 ? 'on' : ''}"><div class="top"><span class="label">${side(k)}</span>
      <span class="num-in big"><button data-costep="${k}:-1">−</button><input type="number" inputmode="decimal" min="0" step="0.1" data-coin="${k}" value="${L.r1(sd.ml)}"><span>ml</span><button data-costep="${k}:1">+</button></span></div>
    ${sd.ml > 0 ? `<button class="storebtn ${sd.open ? 'on' : ''}" data-costore="${k}" aria-expanded="${sd.open}">Add storage details<span>${sd.open ? '▴' : '▾'}</span></button>
      ${sd.open ? storeBlock(sd, k, sd.ml, (w, v) => `data-co${w}="${k}:${v}"`) : ''}` : '<p class="fine" style="margin:6px 0 0">0 ml = none from this side</p>'}
  </div>`;
}
function comboBlock() {
  const sh = S.sheet, c = sh.combo;
  if (!both(sh)) return '';
  return `<button class="btn wide storebtn-all ${c.open ? 'on' : ''}" data-act="cocombine" aria-expanded="${c.open}">Combine all${c.open ? ` · ${cml(total(sh))} ▴` : ' ▾'}</button>
    ${c.open ? `<div class="amount pside on combo"><div class="top"><span class="label">Left + Right</span><span class="label">${cml(total(sh))}</span></div>
      ${storeBlock(c, 'both', total(sh), (w, v) => `data-co${w}="both:${v}"`)}</div>` : ''}`;
}
function coloBody() {
  const sh = S.sheet;
  if (!both(sh)) sh.combo.open = false;
  const t = total(sh), m = mode(sh), d = babyDays();
  const hint = !t ? 'Add the ml for at least one side.' : !m ? (both(sh) ? 'Choose Add storage details or Combine all.' : 'Choose Add storage details.') : 'The codes to write on new containers show after saving.';
  return `<div class="colo-card"><div class="sheet-title"><h2>🍯 Colostrum</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    ${d != null && d >= 5 ? `<div class="colo-hint"><span class="e">🥛</span><span><b>Milk coming in?</b><small>Day ${d} · colostrum usually turns into milk between day 2 and 5. When it's all milk, tap Colostrum is gone below.</small></span></div>` : ''}
    <div class="section-label">Collected earlier?</div>${timeChips()}
    ${sideBlock('left')}${sideBlock('right')}
    ${comboBlock()}
    ${noteBlock()}
    <p class="fine" id="colo-hintline">${hint}</p>
    <div class="btn-row"><button class="btn" data-act="close">Cancel</button>
      <button class="btn primary colosave" data-act="savecolo" ${sh.saving || !t ? 'disabled' : ''}>${sh.saving ? 'Saving…' : `Save · ${cml(t)}`}</button></div>
    <button class="btn wide cologone" data-act="cologone">✅ Colostrum is gone</button>
    <p class="fine center">Tap it once there's only breast milk: the Colostrum button becomes Pump on both phones.</p></div>`;
}
function keepOther() {
  for (const el of document.querySelectorAll('#sheet [data-cother]')) {
    const k = el.dataset.cother, st = k === 'both' ? S.sheet.combo : S.sheet.sides[k]; st.other = el.value;
  }
  if (S.sheet?.showNote) S.sheet.note = readNote();
}
// Saving with no storage chosen: open Add storage details on each side that has colostrum, and say so.
function needStorage(sh) {
  const missing = ['left', 'right'].filter(k => sh.sides[k].ml > 0 && !sh.sides[k].open);
  if (mode(sh) === 'combined' || !missing.length) return false;
  for (const k of ['left', 'right']) if (sh.sides[k].ml > 0) sh.sides[k].open = true;
  drawSheet();
  alertBox('Choose where the colostrum goes', both(sh) ? 'Pick the storage for Left and Right under Add storage details, or use Combine all.' : 'Pick the storage under Add storage details.');
  return true;
}
async function saveColo() {
  const sh = S.sheet;
  if (sh.saving || !total(sh)) return;
  keepOther();
  sh.note = readNote(); sh.askDoc = readAsk(); const mile = readMile();
  if (needStorage(sh)) return;
  const at = sheetStart();
  sh.saving = true; drawSheet();
  const labels = [], made = [], known = L.coloMaxSeq(coloRecords());
  let offline = false;
  // One storage → { code, portions, topUps }.
  const put = async (st, key, ml) => {
    const open = L.coloOpenFor(S.milk || [], key, at);
    if (open && !st.fresh) {
      db.topUpMilk(open.id, ml);
      labels.push({ code: open.code, side: key, topped: true, ml: L.r1(open.left + ml), p: open });
      return { code: open.code, seq: null, portions: [], topUps: [{ id: open.id, code: open.code, ml }] };
    }
    const r = await db.nextPumpSeq(LETTER[key], known[key]); offline ||= r.offline;
    const code = L.coloCode(key, r.seq), bag = L.bagCodes(code, [{ place: st.place }])[0], id = db.newMilkId();
    const other = st.container === 'other' ? (st.other || '').trim() : '';
    const p = { colostrum: true, code: bag, pumpCode: code, side: key, place: st.place, container: st.container, otherName: other, ml, left: ml, pumpedAt: at,
      fridgeHours: fridgeHours(), thawedAt: null, by: S.me, note: '', deleted: false, discarded: false, createdAt: Date.now() };
    db.saveMilk(id, p);
    store.set('coloPlace', st.place); store.set('coloContainer', st.container); if (other) store.set('coloOther', other);
    labels.push({ code: bag, side: key, topped: false, ml, p });
    return { code: bag, seq: r.seq, portions: [id], topUps: [] };
  };
  const entry = (k, ml, f, first, ownTopUps) => {
    const id = db.newId();
    const e = { id, type: 'colostrum', kind: k, start: at, end: at, ml, code: f.code, seq: f.seq, lrSeq: f.lrSeq ?? null, combined: !!f.combined, combinedMl: f.combinedMl ?? null,
      portions: f.portions, topUps: ownTopUps ? f.topUps : [], note: first ? sh.note : '', ...(first && sh.askDoc ? { askDoc: true } : {}),
      by: S.me, createdAt: Date.now(), deleted: false, color: null };
    db.saveEntry(id, e); made.push(e);
    if (first && mile.on) hooks.linkMile(e, mile, sh.note);
  };
  const sides = ['left', 'right'].filter(k => sh.sides[k].ml > 0);
  if (mode(sh) === 'combined') {
    const f = await put(sh.combo, 'both', total(sh));
    sides.forEach((k, i) => entry(k, L.r1(sh.sides[k].ml), { ...f, seq: null, lrSeq: f.seq, combined: true, combinedMl: total(sh) }, i === 0, i === 0));
  } else {
    for (const [i, k] of sides.entries()) entry(k, L.r1(sh.sides[k].ml), await put(sh.sides[k], k, L.r1(sh.sides[k].ml)), i === 0, true);
  }
  buzz();
  toast(`Colostrum saved · ${labels.map(l => l.code).join(', ')}`, [{ label: 'Undo', fn: () => { for (const e of made) { db.saveEntry(e.id, { deleted: true }); returnMilk(e); } } }]);
  if (!S.sheet) return;
  S.sheet = { kind: 'colosaved', labels, offline, total: total(sh) };
  drawSheet();
}
function savedBody() {
  const sh = S.sheet, fresh = sh.labels.filter(l => !l.topped), topped = sh.labels.filter(l => l.topped);
  return `<div class="colo-card pumped-page"><div class="sheet-title"><h2>Saved · ${cml(sh.total)}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    ${fresh.length ? `<div class="section-label">Write on the container${fresh.length > 1 ? 's' : ''}</div>
    ${fresh.map(l => `<div class="label-card ${l.p.place}"><span class="code">${esc(l.code)}</span><span>${side(l.side)} · ${esc(contName(l.p))} · ${PLACE[l.p.place]} · first drop ${shortDate(l.p.pumpedAt)} ${clock(l.p.pumpedAt)}</span></div>`).join('')}
    <p class="fine">Add the mother's name (and hospital number) by hand. The app doesn't keep them.</p>` : ''}
    ${topped.length ? `<div class="section-label">Added to today's container</div>
    ${topped.map(l => `<div class="label-card ${l.p.place} topped"><span class="code">${esc(l.code)}</span><span>Already labelled · now ${cml(l.ml)}</span></div>`).join('')}` : ''}
    ${sh.offline ? '<p class="fine">No signal, so the numbers were given on this phone.</p>' : ''}
    <div class="btn-row sheet-foot"><button class="btn primary" data-act="close">Done</button></div></div>`;
}

// ---------- Colostrum is gone ----------
function askGone() {
  if (S.sheet?.kind === 'colo') keepOther();
  confirmBox('Colostrum is gone? From now on it\'s breast milk: the Colostrum button becomes Pump on both phones. The colostrum left stays in Milk stock › Colostrum until it\'s used.', 'Yes, switch to Pump', () => {
    if (S.sheet) closeSheet();
    logEntry({ type: 'colostrum', kind: 'done' }, { toastText: 'Colostrum is done 🎉 Pump is in its place', extra: () => [] });
  });
}
// The notice, once on each phone (within 2 weeks of the tap): Colostrum is done, Pump in its place.
function showNotice() {
  const done = doneRecord();
  if (!done || store.get('coloNotice') === done.id || Date.now() - done.start > 14 * L.DAY || document.querySelector('.colo-notice')) return;
  store.set('coloNotice', done.id);
  setTimeout(() => {
    const el = document.createElement('div');
    el.className = 'confirm colo-notice';
    el.innerHTML = `<div class="confirm-box" role="alertdialog"><div class="cn-big">🎉</div><p>Colostrum is done</p>
      <div class="cn-swap"><span class="cn-c">🍯 Colostrum</span><span>→</span><span class="cn-p">🫙 Pump</span></div>
      <p class="fine" style="margin:0 0 14px;font-weight:400">From now on it's breast milk, so the Colostrum button is now Pump${isOn('pumping') ? '' : ' (switch Pumping on in Settings → Features)'}. The colostrum left is still in Milk stock › Colostrum.</p>
      <div class="btn-row"><button class="btn primary" data-cf="ok">Got it</button></div></div>`;
    el.addEventListener('click', ev => { ev.stopPropagation(); if (ev.target.closest('[data-cf]')) el.remove(); });
    document.body.appendChild(el);
  }, 50);
}

// ---------- Milk stock › Colostrum ----------
function untilWord(p) {
  const left = L.milkExpiry(p) - Date.now(), h = Math.round(left / L.HOUR);
  const filling = p.place === 'fridge' && Date.now() - p.pumpedAt < L.COLO_RULES.topUpHours * L.HOUR ? 'filling today · ' : '';
  return filling + ( left < 2 * L.DAY ? `use within ${Math.max(1, h)} h` : left < 60 * L.DAY ? `use within ${Math.round(left / L.DAY)} d` : `use within ${Math.round(left / (30.44 * L.DAY))} months`);
}
// Same bands and rows as the Milk tab (stockrows.js): one decimal, the container, "Collected <date, time>".
export function coloStockHtml() {
  const stock = coloInStock();
  const by = place => stock.filter(p => (place === 'fridge' ? p.place === 'fridge' || p.place === 'thawed' : p.place === place)).sort((a, b) => a.pumpedAt - b.pumpedAt);
  const row = p => stockRow(p, `${S.milkPending.has(p.id) ? '<span class="waiting-mark" title="Not synced yet">🔄</span>' : ''}<span class="chev">›</span>`);
  const band = (key, list, keep) => stockBand(key, list, cml(list.reduce((a, p) => a + p.left, 0)), { noun: ['container', 'containers'], empty: `Nothing in the ${key}.`, extraLine: `keeps ${keep}`, row });
  const room = by('room');
  return `${room.length ? band('room', room, `${L.MILK_RULES.roomHours} h`) : ''}
    ${band('fridge', by('fridge'), hoursText(fridgeHours()))}
    ${band('freezer', by('freezer'), `${L.MILK_RULES.freezerMonths} months`)}
    <p class="fine" style="margin-top:18px">Oldest first. Tap Fridge or Freezer to fold or open it. Room temperature: ${L.MILK_RULES.roomHours} hours from the first drop (${L.MILK_RULES.hotHours} hour if hot). Fridge: ${hoursText(fridgeHours())} from the first drop (Colostrum settings; use what your hospital says). Freezer: ${L.MILK_RULES.freezerMonths} months. Defrosted: ready at once, use within ${L.MILK_RULES.thawedHours} hours, and it can't go back in the freezer. Give it in the Feed card (🍯 Colostrum).</p>`;
}

// ---------- Feed card: give colostrum ----------
export function coloFeedButton() {
  const sh = S.sheet, n = coloInStock().length, days = babyDays();
  if (!n) return '';
  // Persona pilot (Dec 23): colostrum is for the first days. Past 2 weeks the Feed card stops offering it (Milk stock keeps it).
  if (days != null && days > 14 && !sh.coloOpen) return '';
  return `<button class="bottle-btn colo-btn ${sh.coloOpen ? 'on' : ''}" data-act="colofeed"><span class="emoji">🍯</span>Colostrum<small>${sh.coloOpen ? 'tap to hide' : `${n} in stock · pick what to give`}</small></button>`;
}
// Feed settings → 🍯 Colostrum feeding (Sergio, Dec 20 2026): a fold of its own while there's colostrum to give, in
// line with Bottle feeding. No switch there: Colostrum goes on and off in its own settings (it is collecting too).
export const feedOptions = defineOptions('colofeed', [
  { id: 'took', part: 'show', kind: 'tick', label: '"Baby took" question', def: true, note: 'All or Some after picking. Off: everything picked counts as taken (like Left over).' },
  { id: 'given', part: 'rule', kind: 'chips', label: 'Usually given with', def: 'syringe', note: 'Picked first on the Feed card.',
    choices: [['syringe', '💉 Syringe'], ['spoon', '🥄 Spoon'], ['cup', '🥛 Cup'], ['finger', '👆 Finger']] },
  { id: 'pick', part: 'rule', kind: 'chips', label: 'Pick for me', def: 'oldest', choices: [['oldest', 'Oldest first'], ['me', 'I pick']],
    note: 'Oldest first: the oldest container is already ticked when the colostrum list opens (like the bags on Bottle).' },
  { id: 'then', part: 'rule', kind: 'chips', label: 'Then top up with', def: 'none', choices: [['none', 'Nothing'], ['breast', 'Breast'], ['bottle', 'Bottle']],
    note: 'A colostrum feed is often followed by the breast or a bottle: after Save feed, the Feed card opens again ready for it.' },
  { id: 'useby', part: 'extra', kind: 'switch', label: 'Use-by line', def: true, note: '"Use by 18:40" under what you picked: the soonest use-by of the containers (defrosted colostrum: 24 h).' },
  { id: 'colink', part: 'extra', kind: 'html', html: () => `<button class="ft-manage" data-featpage="colostrum"><span class="m"><b>🍯 Collecting settings</b><small>Fridge time, container, hospital bag · Colostrum settings</small></span><span class="go">›</span></button>` },
]);
// The fold shows while Colostrum is on and not gone, or while some is left in stock to give.
export const coloFeedShown = () => coloActive() || coloInStock().length > 0;

export function coloFeedPanel() {
  const sh = S.sheet, rows = L.coloStock(S.milk || []);
  if (sh.cpicks == null && opt('colofeed', 'pick') === 'oldest') { const first = rows.find(r => !r.expired); sh.cpicks = first ? [first.p.id] : []; }
  sh.cpicks = (sh.cpicks || []).filter(id => rows.some(r => r.p.id === id));
  const picked = rows.filter(r => sh.cpicks.includes(r.p.id)).map(r => r.p), sum = L.r1(picked.reduce((a, p) => a + p.left, 0));
  sh.cgiven ||= opt('colofeed', 'given') || 'syringe'; sh.ctook ??= null;
  if (!opt('colofeed', 'took')) sh.ctook = null; // Feed settings → no "Baby took" question: all of it
  const took = sh.ctook == null ? sum : Math.min(sh.ctook, sum);
  const soonest = picked.length ? Math.min(...picked.map(p => L.milkExpiry(p))) : null;
  const useBy = soonest && opt('colofeed', 'useby') ? `<p class="fine colo-useby">⏳ Use by <b>${soonest - Date.now() < L.DAY ? clock(soonest) : `${shortDate(soonest)}, ${clock(soonest)}`}</b></p>` : '';
  return `<div class="colo-feed"><div class="section-label">Pick what to give · oldest first</div>
    <div class="list colo-picks">${rows.map(({ p, expired }) => `<button class="li cpick ${sh.cpicks.includes(p.id) ? 'on' : ''} ${expired ? 'expired' : ''}" data-cpick="${p.id}">
      <span class="cb">${sh.cpicks.includes(p.id) ? '✓' : ''}</span><span class="code">${esc(p.code)}</span>
      <span class="m"><b>${contIcon(p)} ${cml(p.left)}</b><small>${shortDate(p.pumpedAt)} · ${p.place === 'freezer' ? 'frozen' : PLACE[p.place].toLowerCase()} · ${expired ? '<b>expired · check first</b>' : untilWord(p)}</small></span></button>`).join('')}</div>
    ${useBy}
    <div class="section-label">Given with</div>
    <div class="seg">${[['syringe', '💉 Syringe'], ['spoon', '🥄 Spoon'], ['cup', '🥛 Cup'], ['finger', '👆 Finger']].map(([v, l]) => `<button class="chip ${sh.cgiven === v ? 'on' : ''}" data-cgiven="${v}">${l}</button>`).join('')}</div>
    ${opt('colofeed', 'took') ? `<div class="section-label">Baby took</div>
    <div class="seg"><button class="chip ${sh.ctook == null ? 'on' : ''}" data-ctook="all">All${sum ? ` · ${cml(sum)}` : ''}</button><button class="chip ${sh.ctook != null ? 'on' : ''}" data-ctook="some">Some</button></div>
    ${sh.ctook != null ? `<div class="amount"><div class="top"><span class="label">Took</span><div class="stepper"><button data-ctstep="-1">−</button><span class="val">${cml(took)}</span><button data-ctstep="1">+</button></div></div><p class="fine" style="margin:6px 0 0">The rest is thrown away: the containers leave the stock.</p></div>` : ''}` : ''}
    </div>`;
}
export function coloFeedSave() {
  const sh = S.sheet;
  const picked = (sh.cpicks || []).map(id => (S.milk || []).find(p => p.id === id)).filter(Boolean);
  const sum = L.r1(picked.reduce((a, p) => a + p.left, 0));
  if (!picked.length) return `<p class="fine center">Pick the colostrum you gave first.</p>`;
  return `<button class="save colofeedsave" data-act="savecolofeed">Save feed · ${picked.length} · ${cml(sh.ctook == null ? sum : Math.min(sh.ctook, sum))}</button>`;
}
function saveColoFeed() {
  const sh = S.sheet;
  const picked = (sh.cpicks || []).map(id => (S.milk || []).find(p => p.id === id)).filter(Boolean);
  if (!picked.length) return;
  const sum = L.r1(picked.reduce((a, p) => a + p.left, 0)), ml = sh.ctook == null ? sum : L.r1(Math.min(sh.ctook, sum));
  const note = readNote(), askDoc = readAsk(), mile = readMile(), start = sheetStart();
  closeSheet();
  logEntry({ type: 'feed', kind: 'colostrum', start, ml, note, askDoc, mile,
    more: { uses: picked.map(p => ({ id: p.id, code: p.code, ml: p.left })), givenWith: sh.cgiven || 'syringe', offeredMl: sum } },
  { toastText: `Colostrum given · ${cml(ml)}`, extra: () => [] });
  // Feed settings → Then top up with: the Feed card opens again, ready for the breast or a bottle.
  const then = opt('colofeed', 'then');
  if (then === 'breast' || then === 'bottle') {
    const milk = opt('bottle', 'milk');
    openSheet('feed', { source: milk === 'ask' ? null : milk, picks: [], bottleOpen: then === 'bottle' && isOn('bottle'), showNote: null });
  }
}

// ---------- Activity, edit ----------
const GIVEN = { syringe: 'syringe', spoon: 'spoon', cup: 'cup', finger: 'finger' };
function describe(e) {
  if (L.isColoFeed(e)) return { ic: '🍯', what: `Colostrum feed · ${cml(e.ml || 0)}${e.uses?.length ? ` · ${e.uses.map(u => u.code).join(' + ')}` : ''}${e.givenWith ? ` · by ${GIVEN[e.givenWith] || e.givenWith}` : ''}` };
  if (e.kind === 'done') return { ic: '🎉', what: 'Colostrum is gone · Pump from now on' };
  return { ic: '🍯', what: `Colostrum ${side(e.kind)} · ${cml(e.ml || 0)}${e.code ? ` · ${e.code}` : ''}${e.topUps?.length ? ' (added)' : ''}` };
}
function edit(d) {
  if (L.isColoFeed(d)) return { title: 'Edit colostrum feed', hasEnd: false,
    extra: `<p class="fine">${cml(d.ml || 0)} given${d.uses?.length ? ` from ${d.uses.map(u => esc(u.code)).join(' + ')}` : ''}. Deleting this puts the containers back in Milk stock.</p>` };
  if (d.kind === 'done') return { title: 'Colostrum is gone', hasEnd: false, extra: '<p class="fine">Delete this to bring the Colostrum button back in Pump\'s place.</p>' };
  return { title: `Edit colostrum${d.code ? ` · ${d.code}` : ''}`, hasEnd: false,
    extra: `<p class="fine">${side(d.kind)} · ${cml(d.ml || 0)}${d.code ? ` · ${esc(d.code)}` : ''}. To change amounts, open the container in Milk stock. Deleting this removes what it added to the stock.</p>` };
}

// ---------- Settings ----------
// The fridge time is shared (features doc, goal.colostrum) and also goes onto every container in the fridge now;
// the usual container is this phone's (store coloContainer).
const options = defineOptions('colostrum', [
  { id: 'fridge', part: 'rule', kind: 'chips', label: 'Keep in the fridge for', get: fridgeHours,
    set: h => { setGoal('colostrum', h); for (const p of coloInStock()) if (p.place === 'fridge' || p.place === 'room') db.saveMilk(p.id, { fridgeHours: h }); },
    choices: () => L.COLO_RULES.fridgeChoices.map(n => [n, hoursText(n)]),
    note: () => `Hospitals differ (48 h to 5 days): use what yours says. Every container in the fridge now changes too. Room: ${L.MILK_RULES.roomHours} h (${L.MILK_RULES.hotHours} h if hot). Freezer: ${L.MILK_RULES.freezerMonths} months. Once thawed: ${L.MILK_RULES.thawedHours} h.` },
  { id: 'container', part: 'rule', scope: 'P', kind: 'chips', label: 'Usually collected in', get: () => store.get('coloContainer') || 'syringe', set: v => store.set('coloContainer', v),
    choices: Object.entries(COLO_CONT).map(([v, [e, l]]) => [v, `${e} ${l}`]), note: 'What the card picks first.' },
  { id: 'bag', part: 'extra', kind: 'switch', label: 'Hospital bag reminder', def: false,
    note: 'From the date you pick, a Daily check card on Today: "Pack the colostrum (cool bag)", until you tick it packed.' },
  { id: 'bagFrom', part: 'extra', sub: true, kind: 'date', label: 'From', when: () => opt('colostrum', 'bag') },
  { id: 'packed', part: 'extra', kind: 'html', html: () => '', def: 0 }, // when it was ticked packed (0 = not yet)
  { id: 'sessions', part: 'extra', kind: 'switch', label: 'Sessions a day hint', def: false, note: '"2 of 3 today" on the Colostrum button (2 to 5 a day is usual).' },
  { id: 'sessionsN', part: 'extra', sub: true, kind: 'chips', label: 'A day', def: 3, when: () => opt('colostrum', 'sessions'), choices: [2, 3, 4, 5].map(n => [n, String(n)]) },
]);
// Colostrum settings → Hospital bag reminder (an Extra): a Daily check card from the date picked until packed.
function bagCard({ now }) {
  const from = opt('colostrum', 'bagFrom');
  if (!opt('colostrum', 'bag') || !from || opt('colostrum', 'packed') || now < new Date(`${from}T00:00`).getTime() || doneRecord()) return '';
  return { order: 26, html: `<div class="dc colobag"><span class="dc-e">🧳</span><span class="dc-t">Pack the colostrum</span><span class="dc-s">Cool bag and ice packs for the hospital</span>
    <span class="cb-acts"><button class="chip" data-act="colobagbuy">🛒 Cool bag</button><button class="chip on" data-act="colobagdone">✓ Packed</button></span></div>` };
}

function settings() {
  const done = doneRecord();
  return `<div class="panel"><h3>Good to know</h3>
      <p>🩺 Check with your midwife or doctor before you start (usually from 36 to 37 weeks).</p>
      <p>✋ Hand expressing only, 5 to 10 minutes, 2 to 5 times a day.</p>
      <p>😮‍💨 Cramps or tightening? Stop and rest.</p></div>
    ${done ? `<div class="panel"><h3>Colostrum is gone</h3><p>Since ${shortDate(done.start)}. Pump is in its place.</p>
      <button class="btn wide" data-act="coloback">Bring the Colostrum button back</button></div>`
      : '<button class="btn wide cologone" data-act="cologone">✅ Colostrum is gone</button>'}`;
}

export default {
  id: 'colostrum', name: 'Colostrum', emoji: '🍯', group: 'Activities', defaultOn: false,
  about: 'Colostrum collected by hand before and just after birth: Left and Right ml, syringes and collectors in Milk stock, given in the Feed card. Its button sits in Pump\'s place until colostrum is gone.',
  owns: e => e.type === 'colostrum' || L.isColoFeed(e),
  filter: ['colostrum', '🍯 Colostrum', 42],
  describe,
  edit,
  button,
  options,
  settings,
  card: bagCard, cardOn: () => !!opt('colostrum', 'bag') && !opt('colostrum', 'packed') && !doneRecord(),
  cardInfo: { icon: '🧳', name: 'Hospital bag', note: 'Pack the colostrum, from its date until packed' },
  watch: () => db.watchType('colostrum', ({ list }) => { S.colo = list; render(); }),
  sheets: { colo: { body: () => coloBody(), keep: () => keepOther() }, colosaved: { body: () => savedBody() } },
  actions: {
    colo: () => openCard(),
    savecolo: () => saveColo(),
    cologone: () => askGone(),
    colobagdone: () => { setOpt('colostrum', 'packed', Date.now()); toast('Colostrum packed 🧳', [{ label: 'Undo', fn: () => setOpt('colostrum', 'packed', 0) }]); render(); },
    colobagbuy: () => { addToBuy('Cool bag and ice packs', 'Feeding'); toast('Cool bag added to the Supplies list 🛒', []); },
    coloback: () => { const d = doneRecord(); if (d) { db.saveEntry(d.id, { deleted: true }); store.set('coloNotice', ''); toast('The Colostrum button is back', [{ label: 'Undo', fn: () => db.saveEntry(d.id, { deleted: false }) }]); render(); } },
    cocombine: () => {
      keepOther(); const sh = S.sheet;
      sh.combo.open = !sh.combo.open;
      for (const k of ['left', 'right']) { sh.sides[k].peek = false; if (sh.combo.open) sh.sides[k].open = false; }
      drawSheet();
    },
    colofeed: () => { const sh = S.sheet; if (sh.showNote) sh.note = readNote(); sh.coloOpen = !sh.coloOpen; if (sh.coloOpen) sh.bottleOpen = false; drawSheet(); },
    savecolofeed: () => saveColoFeed(),
  },
  tap(ds) {
    if (ds.cpick || ds.cgiven || ds.ctook || ds.ctstep) {
      const sh = S.sheet; if (!sh) return true; if (sh.showNote) sh.note = readNote();
      if (ds.cpick) sh.cpicks = sh.cpicks?.includes(ds.cpick) ? sh.cpicks.filter(x => x !== ds.cpick) : [...(sh.cpicks || []), ds.cpick];
      if (ds.cgiven) sh.cgiven = ds.cgiven;
      if (ds.ctook) {
        const sum = L.r1((sh.cpicks || []).map(id => S.milk.find(p => p.id === id)?.left || 0).reduce((a, b) => a + b, 0));
        sh.ctook = ds.ctook === 'all' ? null : L.r1(Math.max(0, sum - 0.1));
      }
      if (ds.ctstep) sh.ctook = L.r1(Math.max(0, (sh.ctook || 0) + 0.1 * +ds.ctstep));
      drawSheet(); return true;
    }
    if (!(ds.costep || ds.costore || ds.cpeek || ds.coplace || ds.cocont || ds.cofresh)) return false;
    const sh = S.sheet; if (!sh || sh.kind !== 'colo') return true;
    keepOther();
    const target = k => (k === 'both' ? sh.combo : sh.sides[k]);
    if (ds.costep) { const [k, d] = ds.costep.split(':'); sh.sides[k].ml = L.r1(Math.max(0, sh.sides[k].ml + 0.1 * +d)); }
    if (ds.costore) { const sd = sh.sides[ds.costore]; sd.open = !sd.open; if (sd.open) sh.combo.open = false; }
    if (ds.cpeek) sh.sides[ds.cpeek].peek = true;
    if (ds.coplace) { const [k, v] = ds.coplace.split(':'); target(k).place = v; }
    if (ds.cocont) { const [k, v] = ds.cocont.split(':'); target(k).container = v; }
    if (ds.cofresh) { const [k, v] = ds.cofresh.split(':'); target(k).fresh = v === '1'; }
    drawSheet();
    return true;
  },
  // Typing an amount: no redraw (the keyboard stays up) unless the storage parts appear or go.
  input(ev) {
    const k = ev.target.dataset?.coin;
    if (!k || S.sheet?.kind !== 'colo') return false;
    const sh = S.sheet, before = sh.sides[k].ml > 0, wasBoth = both(sh);
    sh.sides[k].ml = L.r1(Math.max(0, parseFloat(String(ev.target.value).replace(',', '.')) || 0));
    if (before !== sh.sides[k].ml > 0 || wasBoth !== both(sh)) { drawSheet(); const el = $(`#sheet [data-coin="${k}"]`); if (el) { el.focus(); const v = el.value; el.value = ''; el.value = v; } }
    const save = $('#sheet .colosave'); if (save) { save.textContent = `Save · ${cml(total(sh))}`; save.disabled = !total(sh); }
    return true;
  },
};
