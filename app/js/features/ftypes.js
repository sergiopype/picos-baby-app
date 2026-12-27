// Formula used: which formula the baby drinks (brand, name, stage, powder or ready to feed), the same way as
// Diaper used (dtypes.js). Sergio, Dec 20 2026.
//
// The parents save a formula once. When a bottle is Formula, one slim line on the Feed card shows the formula in use;
// it is saved on every formula bottle from then on, on both phones, until another is picked. Tapping the line opens
// the "Formula used" card: pick another, + Add a new formula, or mark one Stopped (hidden, records kept). Editing and
// deleting happen in the Supplies list (Feeding fold), like diaper types.
//
// Data: the "formulatypes" collection { brand, name, stage ('1'|'2'|'3'|'special'|''), form ('powder'|'rtf'),
//   scoopMl (water per scoop, powder only), kind (standard, comfort…, optional), openedAt (tin opened, 0 = not set),
//   hidden, pickedAt, createdAt, deleted }.
// Each formula bottle keeps a copy: ftype (the formula's id), fname (its label), fkind, so Notion and the Pediatrician
// report still read right after a formula is put away.
//
// Formula sources: CDC (use within 2 h of making, 1 h once the baby starts; an opened tin within 1 month) and the
// NHS types of formula (first infant milk is all a baby needs in the first year).

import * as db from '../db.js';
import * as L from '../logic.js';
import { S, $, esc, toast, render, drawSheet, openSheet, closeSheet, confirmBox, all, readNote, readAsk, shortDate, hooks } from '../core.js';
import { opt } from '../opts.js';

export const STAGES = [['1', '1 · First infant milk'], ['2', '2 · Follow-on'], ['3', '3 · Growing up'], ['special', 'Special']];
export const FORMS = [['powder', 'Powder'], ['rtf', 'Ready to feed']];
export const KINDS = [['standard', 'Standard'], ['comfort', 'Comfort'], ['reflux', 'Anti-reflux'], ['lactosefree', 'Lactose-free'],
  ['hypo', 'Hypoallergenic'], ['goat', 'Goat milk'], ['other', 'Other']];
export const TIN_DAYS = 30; // CDC: use an opened container of powder within 1 month
const SCOOP = { def: 30, min: 10, max: 90, step: 5 };
const tidy = s => { const t = (s || '').trim().replace(/\s+/g, ' '); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
const norm = s => (s || '').trim().toLowerCase();
const nameOf = (list, v) => list.find(x => x[0] === v)?.[1] || '';

// "Aptamil · First Infant Milk · Stage 1"; short: "Aptamil First Infant Milk 1".
const stageText = s => (s === 'special' ? 'Special' : s ? `Stage ${s}` : '');
export const typeLabel = t => t ? [t.brand, t.name, stageText(t.stage)].filter(Boolean).join(' · ') : '';
export const shortLabel = t => t ? [t.brand, t.name, t.stage && t.stage !== 'special' ? t.stage : ''].filter(Boolean).join(' ') : '';
export const kindName = k => nameOf(KINDS, k);

// The list is the household's; which one is in use, and which are put away, is each baby's own (fields pickedAt_<baby id>
// and hidden_<baby id>; the first baby has the plain ones). With several babies one is only "in use" once it's picked.
const mineKey = f => (S.baby?.id ? `${f}_${S.baby.id}` : f);
export const picked = t => t[mineKey('pickedAt')] || 0;
export const isHidden = t => !!t[mineKey('hidden')];
// The other babies using it now, for the lists: " · Mia's now".
const alsoOf = t => hooks.otherBabies().map(id => hooks.withBaby(id, () => (current()?.id === t.id ? S.baby?.name || 'Baby' : ''))).filter(Boolean).map(n => ` · ${esc(n)}'s now`).join('');
export const types = (list = S.ftypes || []) => list.filter(t => !t.deleted);
export const shownTypes = (list = S.ftypes || []) => types(list).filter(t => !isHidden(t)).sort((a, b) => picked(b) - picked(a));
export const stopped = (list = S.ftypes || []) => types(list).filter(isHidden).sort((a, b) => picked(b) - picked(a));
export const current = (list = S.ftypes || []) => shownTypes(list).find(t => S.babies.length < 2 || picked(t)) || null;
export function brands(list = S.ftypes || []) {
  const seen = new Set(), out = [];
  for (const t of [...types(list)].sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0))) if (!seen.has(norm(t.brand))) { seen.add(norm(t.brand)); out.push(t.brand); }
  return out;
}
// Bottle settings → Formula → "Formula used" line (both phones, on at first).
export const lineOn = () => opt('bottle', 'fline') !== false;
// The fields a new formula bottle gets from the formula in use.
export function stamp(t = current()) {
  return t && lineOn() ? { ftype: t.id, fname: typeLabel(t), fkind: t.kind || '' } : {};
}
export const usedThisWeek = (id, list = S.entries || []) => list.filter(e => e.type === 'feed' && e.kind === 'bottle' && !e.deleted && e.ftype === id).length;

// "About 2 scoops" for an amount (half scoops), from the formula's own scoop size. null: not powder / switched off.
export function scoops(ml, t = current()) {
  if (!opt('bottle', 'fscoops') || !t || t.form === 'rtf') return null;
  return Math.round((ml / (t.scoopMl || SCOOP.def)) * 2) / 2;
}
// Opened tin: use by one month after opening. 'ok' | 'soon' (3 days or less) | 'over'.
export const tinUseBy = t => (t?.openedAt ? t.openedAt + TIN_DAYS * L.DAY : null);
export function tinState(t, now = Date.now()) {
  const u = tinUseBy(t);
  if (!u) return null;
  return now > u ? 'over' : u - now <= 3 * L.DAY ? 'soon' : 'ok';
}
const tinOn = () => !!opt('bottle', 'tin');
const tinText = t => `Tin opened ${shortDate(t.openedAt)} · use by ${shortDate(tinUseBy(t))}`;

// ---------- The line on the Feed card (Bottle → Formula) and its extra lines ----------
export function lineHtml(t, attr = 'data-act="ftopen"') {
  if (!lineOn()) return '';
  if (!t) return `<button class="dt-line ft-line empty" ${attr}><span class="e">🥫</span><span class="t"><b>Which formula?</b><small>Set once: it's saved on every formula bottle</small></span><span class="ch">Set ›</span></button>`;
  return `<button class="dt-line ft-line" ${attr}><span class="e">🥫</span><span class="t"><small>Formula used</small><b>${esc(typeLabel(t))}</b></span><span class="ch">Change ›</span></button>`;
}
// Under the amount: "🥄 About 2 scoops · 1 scoop per 30 ml" and the opened tin's use-by (amber soon, red past it).
export function panelLines(ml, t = current()) {
  const sc = scoops(ml, t);
  const s = sc != null ? `<p class="fine formula-det">🥄 About <b>${sc}</b> scoop${sc === 1 ? '' : 's'} · 1 scoop per ${t.scoopMl || SCOOP.def} ml on this tin</p>` : '';
  const st = tinOn() && t ? tinState(t) : null;
  const tin = st && st !== 'ok' ? `<p class="fine ft-tin ${st}">${st === 'over' ? `⚠️ This tin was opened over a month ago (${shortDate(t.openedAt)}): check it, or open a new one.` : `🥫 ${tinText(t)}`}</p>` : '';
  return s + tin;
}

// ---------- "Formula used" card ----------
export function openPicker() {
  const sh = S.sheet;
  if (sh.showNote) { sh.note = readNote(); sh.askDoc = readAsk(); }
  openSheet('ftypes', { back: sh });
}
const isEdit = sh => sh?.back?.kind === 'edit';
const goBack = back => openSheet(back.kind, back);

function pickerBody() {
  const sh = S.sheet, edit = isEdit(sh), on = edit ? sh.back.draft.ftype : current()?.id;
  const row = t => {
    const n = usedThisWeek(t.id), here = t.id === on;
    const bits = [here ? (edit ? 'on this bottle' : 'using now') : n ? `${n} bottle${n === 1 ? '' : 's'} this week` : 'not used this week', nameOf(FORMS, t.form).toLowerCase(),
      t.form !== 'rtf' && t.scoopMl ? `1 scoop per ${t.scoopMl} ml` : ''].filter(Boolean).join(' · ');
    const tin = tinOn() && t.openedAt ? `<br><span class="ft-tinrow ${tinState(t)}">${tinText(t)}</span>` : '';
    return `<div class="dt-row ${here ? 'on' : ''}"><button class="dt-pick" data-ftpick="${t.id}"><b>${esc(typeLabel(t))}</b><small>${bits}${alsoOf(t)}${tin}</small></button>
      ${here ? '<span class="dt-tick">✓</span>' : `<button class="dt-small" data-fthide="${t.id}">Stopped</button>`}</div>`;
  };
  const cur = current();
  return `<div class="sheet-title"><h2>Formula used</h2><button class="iconbtn" data-act="ftback" aria-label="Back">✕</button></div>
    <div class="dt-list">${shownTypes().map(row).join('') || '<p class="fine" style="margin:0 0 10px">Nothing saved yet. Add the formula you use: brand and stage, once.</p>'}</div>
    <button class="dt-add" data-act="ftnew">+ Add a new formula</button>
    ${!edit && tinOn() && cur ? `<button class="btn wide ft-opened" data-act="fttin">🥫 Opened a new tin${cur.form === 'rtf' ? ' or bottle' : ''}</button>` : ''}
    <p class="fine">${edit ? 'Changes this one bottle only.' : `Tap one: it's saved on every formula bottle ${S.babies.length > 1 ? `of ${esc(S.baby?.name || 'this baby')} ` : ''}from now on, on both phones, until you pick another.`}</p>
    ${edit || !types().length ? '' : `<div class="dt-manage"><button class="dt-managebtn" data-act="ftmanage"><b>Edit or delete formulas</b><span class="go">›</span></button>
      <p class="fine">Formulas are edited in the Supplies list, like diaper types. Back brings you here.</p></div>`}`;
}

// "Edit or delete formulas": the Supplies list, Feeding open. Its Back comes back to this card (supplies.js).
function manage() {
  const sh = S.sheet;
  S.supReturn = { ...sh };
  S.sheet = null; $('#sheet').hidden = true; document.documentElement.classList.remove('sheet-open');
  S.stack = S.view === S.tab ? [] : [...(S.stack || []), S.view];
  history.replaceState({ view: 'supplies' }, '');
  S.supOpenNext = 'Feeding';
  S.view = 'supplies'; window.scrollTo(0, 0); render();
}
function pick(id) {
  const sh = S.sheet, t = types().find(x => x.id === id);
  if (!t) return;
  if (isEdit(sh)) Object.assign(sh.back.draft, { ftype: t.id, fname: typeLabel(t), fkind: t.kind || '' });
  else setPicked(t);
  goBack(sh.back);
}
function setPicked(t) {
  const at = Date.now();
  t[mineKey('pickedAt')] = at; t[mineKey('hidden')] = false;
  db.saveItem('formulatypes', t.id, { [mineKey('pickedAt')]: at, [mineKey('hidden')]: false });
}
function openedTin() {
  const t = current();
  if (!t) return;
  const before = t.openedAt || 0, at = Date.now();
  t.openedAt = at; db.saveItem('formulatypes', t.id, { openedAt: at });
  drawSheet();
  toast(`New tin · use by ${shortDate(tinUseBy(t))}`, [{ label: 'Undo', fn: () => { t.openedAt = before; db.saveItem('formulatypes', t.id, { openedAt: before }); if (S.sheet?.kind === 'ftypes') drawSheet(); } }]);
}

// ---------- New formula / Edit formula (the same fields) ----------
const blank = () => ({ brand: '', name: '', stage: '1', form: 'powder', scoopMl: SCOOP.def, kind: '', hidden: false });
const chipRow = (list, v, attr) => `<div class="seg dt-chips">${list.map(([k, l]) => `<button class="chip ${v === k ? 'on' : ''}" ${attr}="${k}">${l}</button>`).join('')}</div>`;
function fields(d, isNew) {
  const bs = isNew ? brands().filter(b => norm(b) !== norm(d.brand)) : [];
  return `<label class="field"><span>Brand</span><input id="ft-brand" value="${esc(d.brand)}" placeholder="e.g. Aptamil" autocomplete="off"></label>
    ${bs.length ? `<div class="section-label">Brands you saved before</div>${chipRow(bs.map(b => [b, esc(b)]), '', 'data-ftbrand')}` : ''}
    <label class="field" style="margin-top:12px"><span>Name (optional)</span><input id="ft-name" value="${esc(d.name)}" placeholder="e.g. First Infant Milk, Comfort" autocomplete="off"></label>
    <div class="section-label">Stage</div>${chipRow(STAGES, d.stage, 'data-ftstage')}
    <div class="section-label">Form</div>${chipRow(FORMS, d.form, 'data-ftform2')}
    ${d.form === 'rtf' ? '' : `<div class="section-label">Scoops (powder, from the tin)</div>
      <div class="opt-stepper ft-scoop"><span>1 scoop per</span><button data-ftscoop="-1" aria-label="Less">−</button>
        <input type="number" inputmode="numeric" id="ft-scoop" min="${SCOOP.min}" max="${SCOOP.max}" value="${d.scoopMl}" aria-label="Water per scoop (ml)"><span>ml</span><button data-ftscoop="1" aria-label="More">+</button></div>
      <p class="fine">Most tins say 1 scoop per 30 ml of water; some say 1 per 60 ml. Always follow the tin.</p>`}
    <div class="section-label">Kind (optional, helps the doctor)</div>${chipRow(KINDS, d.kind, 'data-ftkind')}`;
}
function newBody() {
  return `<div class="sheet-title"><h2>New formula</h2><button class="iconbtn" data-act="ftnewback" aria-label="Back">✕</button></div>
    ${fields(S.sheet.draft, true)}
    <button class="btn primary wide dt-save" data-act="ftsave">Save</button>`;
}
function keepNew() {
  const d = S.sheet?.draft;
  if (!d) return;
  if ($('#ft-brand')) d.brand = $('#ft-brand').value;
  if ($('#ft-name')) d.name = $('#ft-name').value;
  if ($('#ft-scoop')) { const n = Math.round(+$('#ft-scoop').value); d.scoopMl = Number.isFinite(n) && n > 0 ? Math.min(SCOOP.max, Math.max(SCOOP.min, n)) : SCOOP.def; }
}
const same = (t, d) => norm(t.brand) === norm(d.brand) && norm(t.name) === norm(d.name) && (t.stage || '') === (d.stage || '') && (t.form || 'powder') === d.form;
function saveNew() {
  keepNew();
  const sh = S.sheet, d = { ...sh.draft, brand: tidy(sh.draft.brand), name: tidy(sh.draft.name) };
  if (!d.brand) return toast('Type the brand first', []);
  const at = Date.now(), twin = types().find(t => same(t, d));
  let t = twin;
  if (!t) {
    t = { id: db.newItemId('formulatypes'), brand: d.brand, name: d.name, stage: d.stage || '', form: d.form, scoopMl: d.form === 'rtf' ? null : d.scoopMl,
      kind: d.kind || '', openedAt: 0, hidden: false, pickedAt: S.baby?.id ? 0 : at, createdAt: at, deleted: false, by: S.me };
    S.ftypes = [...(S.ftypes || []), t];
    const { id, ...rest } = t; db.saveItem('formulatypes', id, rest);
  }
  const root = sh.root, edit = root.kind === 'edit';
  if (edit) Object.assign(root.draft, { ftype: t.id, fname: typeLabel(t), fkind: t.kind || '' });
  else setPicked(t);
  goBack(root);
  toast(twin ? `${shortLabel(t)} is already saved${edit ? '' : ': using it now'}` : `${shortLabel(t)} saved`, twin ? [] : [{ label: 'Undo', fn: () => db.saveItem('formulatypes', t.id, { deleted: true }) }]);
}

// Edit formula (opened from the Supplies list). Save fixes it everywhere: the bottles already logged with it (Notion,
// the Pediatrician report) and its Supplies item. Delete keeps the bottles but takes the formula's name off them.
export function openForm(id) {
  const t = types().find(x => x.id === id);
  if (t) openSheet('ftedit', { id, draft: { brand: t.brand, name: t.name || '', stage: t.stage || '', form: t.form || 'powder', scoopMl: t.scoopMl || SCOOP.def, kind: t.kind || '', hidden: isHidden(t) } });
}
function formBody() {
  const d = S.sheet.draft;
  return `<div class="sheet-title"><h2>Edit formula</h2><button class="iconbtn" data-act="ftformback" aria-label="Back">←</button></div>
    ${fields(d, false)}
    <div class="dt-swrow"><span class="m"><b>Stopped</b><small>Hidden from the Formula used card, bottles kept</small></span>
      <button class="switch ${d.hidden ? 'on' : ''}" role="switch" aria-checked="${d.hidden}" aria-label="Stopped" data-ftout="1"><span></span></button></div>
    <button class="btn primary wide dt-save" data-act="ftformsave">Save</button>
    <button class="dt-del dellink" data-act="ftformdel">Delete this formula</button>
    <p class="fine">Save fixes it everywhere: the bottles already logged with it and Notion.</p>`;
}
async function recordsOf(id) {
  const byId = new Map();
  try { for (const e of await db.loadWith('ftype', true)) byId.set(e.id, e); } catch { /* offline: the live week only */ }
  for (const e of [...db.everyBaby(), ...all()]) if (e.type === 'feed') byId.set(e.id, e);
  return [...byId.values()].filter(e => !e.deleted && e.ftype === id);
}
async function saveForm() {
  keepNew();
  const sh = S.sheet, d = { ...sh.draft, brand: tidy(sh.draft.brand), name: tidy(sh.draft.name) }, t = types().find(x => x.id === sh.id);
  if (!t) return closeSheet();
  if (!d.brand) return toast('Type the brand first', []);
  const twin = types().find(x => x.id !== t.id && same(x, d));
  if (twin) return toast(`${shortLabel(twin)} is already saved`, []);
  const was = typeLabel(t), wasKind = t.kind || '';
  const now = { brand: d.brand, name: d.name, stage: d.stage || '', form: d.form, scoopMl: d.form === 'rtf' ? null : d.scoopMl, kind: d.kind || '', [mineKey('hidden')]: !!d.hidden };
  Object.assign(t, now);
  db.saveItem('formulatypes', t.id, now);
  closeSheet();
  if (typeLabel(t) === was && (t.kind || '') === wasKind) return toast(`${shortLabel(t)} saved`, []);
  const recs = await recordsOf(t.id);
  for (const e of recs) db.saveEntry(e.id, { fname: typeLabel(t), fkind: t.kind || '' });
  for (const x of (S.supplies || []).filter(x => x.link === `ft:${t.id}`)) db.saveItem('supplies', x.id, { name: `Formula · ${shortLabel(t)}` });
  toast(`${shortLabel(t)} saved${recs.length ? ` · ${recs.length} bottle${recs.length === 1 ? '' : 's'} updated` : ''}`, []);
}
async function deleteForm() {
  keepNew();
  const sh = S.sheet, t = types().find(x => x.id === sh.id);
  if (!t) return closeSheet();
  const recs = await recordsOf(t.id), n = recs.length;
  confirmBox(`Delete ${typeLabel(t)}? ${n ? `The ${n === 1 ? 'bottle' : `${n} bottles`} logged with it ${n === 1 ? 'is' : 'are'} kept, without the formula's name.` : 'No bottles were logged with it.'}`, 'Delete', () => {
    const before = recs.map(e => ({ id: e.id, ftype: e.ftype, fname: e.fname || '', fkind: e.fkind || '' }));
    const items = (S.supplies || []).filter(x => x.link === `ft:${t.id}` && !x.deleted);
    t.deleted = true; db.saveItem('formulatypes', t.id, { deleted: true });
    for (const e of recs) db.saveEntry(e.id, { ftype: '', fname: '', fkind: '' });
    for (const x of items) db.saveItem('supplies', x.id, { deleted: true });
    if (S.sheet?.kind === 'ftedit') closeSheet();
    toast(`${shortLabel(t)} deleted`, [{ label: 'Undo', fn: () => {
      t.deleted = false; db.saveItem('formulatypes', t.id, { deleted: false });
      for (const { id, ...f } of before) db.saveEntry(id, f);
      for (const x of items) db.saveItem('supplies', x.id, { deleted: false });
    } }]);
  });
}

// Bottle settings → Formula: "🥫 Your formulas", a row to the Supplies list with Feeding open.
export function manageRow() {
  const ts = types(), cur = current();
  const sub = ts.length ? `${cur ? esc(shortLabel(cur)) : 'None in use'}${ts.length > 1 ? ` · ${ts.length - 1} more` : ''} · edit in Supplies` : 'None yet: add one from the Feed card (Bottle → Formula)';
  return `<button class="ft-manage" ${ts.length ? 'data-nav="supplies" data-supopen="Feeding"' : 'disabled'}><span class="m"><b>🥫 Your formulas</b><small>${sub}</small></span>${ts.length ? '<span class="go">›</span>' : ''}</button>`;
}
document.addEventListener('click', ev => { const b = ev.target.closest?.('[data-supopen]'); if (b) S.supOpenNext = b.dataset.supopen; }, true);

// ---------- Supplies list: what to buy ----------
export function buyHint(list = S.entries || [], now = Date.now()) {
  const n = new Map();
  for (const e of L.visible(list)) if (e.type === 'feed' && e.kind === 'bottle' && e.ftype && e.start > now - 7 * L.DAY) { const t = types().find(x => x.id === e.ftype); if (t) n.set(shortLabel(t), (n.get(shortLabel(t)) || 0) + 1); }
  const top = [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  if (top) return `Mostly ${top} lately`;
  const cur = current();
  return cur ? `Using ${shortLabel(cur)}` : '';
}

// ---------- Formula details before Dec 20 2026 (a brand text box + scoops per 30 ml) ----------
// Its brand becomes the first saved formula, once, for both phones (a fixed id, so two phones write the same one).
function migrate(list) {
  const f = S.features?.opt?.bottle || {};
  if (!f.fdetails || !tidy(f.fbrand) || list.some(t => t.id === 'ft-from-details') || types(list).length) return;
  const at = Date.now(), per = f.fscoop > 0 ? Math.round(30 / f.fscoop) : SCOOP.def;
  db.saveItem('formulatypes', 'ft-from-details', { brand: tidy(f.fbrand), name: '', stage: '', form: 'powder', scoopMl: Math.min(SCOOP.max, Math.max(SCOOP.min, per)),
    kind: '', openedAt: 0, hidden: false, pickedAt: at, createdAt: at, deleted: false, by: S.me });
}

// ---------- Wiring (used by bottle.js) ----------
export const sheets = { ftypes: { body: pickerBody }, ftnew: { body: newBody, keep: keepNew }, ftedit: { body: formBody, keep: keepNew } };
export const actions = {
  ftopen: () => openPicker(),
  ftback: () => goBack(S.sheet.back),
  ftnew: () => openSheet('ftnew', { draft: { ...blank(), ...(current() ? { brand: current().brand, stage: current().stage || '1', form: current().form || 'powder', scoopMl: current().scoopMl || SCOOP.def } : {}) }, back: S.sheet, root: S.sheet.back }),
  ftnewback: () => { keepNew(); goBack(S.sheet.back); },
  ftsave: () => saveNew(),
  fttin: () => openedTin(),
  ftmanage: () => manage(),
  ftformback: () => closeSheet(),
  ftformsave: () => saveForm(),
  ftformdel: () => deleteForm(),
};
export function tap(ds) {
  if (ds.ftpick) { pick(ds.ftpick); return true; }
  if (ds.fthide) {
    const t = types().find(x => x.id === ds.fthide);
    if (t) confirmBox(`Stopped using ${typeLabel(t)}? It leaves this list. Its bottles are kept, and you can bring it back from the Supplies list.`, 'Stopped', () => {
      const hk = mineKey('hidden'); t[hk] = true; db.saveItem('formulatypes', t.id, { [hk]: true }); if (S.sheet?.kind === 'ftypes') drawSheet();
      toast(`${shortLabel(t)} put away`, [{ label: 'Undo', fn: () => { t[hk] = false; db.saveItem('formulatypes', t.id, { [hk]: false }); if (S.sheet?.kind === 'ftypes') drawSheet(); } }]);
    });
    return true;
  }
  const d = S.sheet?.draft;
  if (!d || !['ftnew', 'ftedit'].includes(S.sheet.kind)) return false;
  if (ds.ftout) { keepNew(); d.hidden = !d.hidden; drawSheet(); return true; }
  if (ds.ftbrand) { keepNew(); d.brand = ds.ftbrand; drawSheet(); return true; }
  if (ds.ftstage) { keepNew(); d.stage = d.stage === ds.ftstage ? '' : ds.ftstage; drawSheet(); return true; }
  if (ds.ftform2) { keepNew(); d.form = ds.ftform2; drawSheet(); return true; }
  if (ds.ftkind) { keepNew(); d.kind = d.kind === ds.ftkind ? '' : ds.ftkind; drawSheet(); return true; }
  if (ds.ftscoop) { keepNew(); d.scoopMl = Math.min(SCOOP.max, Math.max(SCOOP.min, (d.scoopMl || SCOOP.def) + (+ds.ftscoop) * SCOOP.step)); drawSheet(); return true; }
  return false;
}
export const watch = () => db.watchCol('formulatypes', ({ list }) => {
  S.ftypes = list; migrate(list);
  if (['ftypes', 'feed'].includes(S.sheet?.kind)) drawSheet(); else if (!S.sheet) render();
});
