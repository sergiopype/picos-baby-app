// Feature settings, one shared pattern (Sergio, Dec 17: "Thread Settings").
//
// Every settings page is drawn from data, in the same order:
//   Simple · Detailed   this phone: Simple hides the extra lines on the cards (the "show" ticks marked def: 'd')
//   Show                this phone: what the cards and lines show
//   How it works        both phones: rules that change how logging works
//   Extras              both phones: optional helpers, off until switched on
//
// A feature lists its settings in `options`, made with defineOptions(featureId, [...]):
//   { id, part: 'show' | 'rule' | 'extra', label, note, kind, def, scope, choices, get, set, when, html }
//   kind    'tick' (a tick box), 'switch' (an on/off switch), 'chips' (one of choices: [[value, label], ...]),
//           'text' | 'number' | 'date' (a box, saved when it changes; placeholder, unit),
//           'view' (List or Tiles cards, as on the Arrange pages: choices [[value, label, note], ...]),
//           'stepper' (a number box with − and +: min, max, step, unit; typed values are kept inside min…max),
//           'note' (a line of text), 'html' (its own HTML: html() returns it, e.g. a list you can add to)
//   sub     true: drawn indented under the row before it (e.g. the choices of an Extra once it's on; use `when`)
//   def     the value nobody has picked yet. For a 'show' tick, 'd' = on in Detailed, off in Simple.
//   scope   'P' this phone (stored on the phone) or 'B' both phones (the family's features doc, field "opt").
//           Default: 'P' for show, 'B' for rule and extra.
//   get/set for settings that were stored somewhere else before this pattern (Baby care "How often"…).
//   baby    true: every baby has its own value (more than one baby, babies.js).
//   when    () => false hides the row (e.g. only while a feature is on).
// Read a value anywhere with opt(featureId, id).
//
// Rules for every setting (from the plan): none adds a tap when logging, none compares the parents, safety lines
// can't be hidden, and what rings lives on Reminders (features/reminders.js).
import * as db from './db.js';
import * as L from './logic.js';
import { S, store, esc, render } from './core.js';

const REG = {}, SECS = {};
// sections (optional): the page's own order, [{ key, title, scope, fold }]; each option then goes in by `sec` (or its part).
// fold: true = the section opens and closes from its title (closed until opened on this phone).
export function defineOptions(fid, list, sections) { REG[fid] = list; if (sections) SECS[fid] = sections; return list; }
export const optionsOf = fid => REG[fid] || [];
const spec = (fid, id) => optionsOf(fid).find(o => o.id === id);
const choicesOf = o => (typeof o.choices === 'function' ? o.choices() : o.choices);
const scopeOf = o => o.scope || (o.part === 'show' ? 'P' : 'B');

// Simple · Detailed, per phone and per feature. Detailed = everything shows, like before this pattern.
export const mode = fid => store.get(`optmode.${fid}`) || 'detailed';
export const simple = fid => mode(fid) === 'simple';
export function setMode(fid, m) {
  store.set(`optmode.${fid}`, m);
  for (const o of optionsOf(fid)) if (o.def === 'd') store.set(`opt.${fid}.${o.id}`, ''); // back to what the mode says
}

// baby: true = each baby has its own value (the due date, the usual bottle). The first baby uses the plain field.
const keyOf = o => (o.baby && S.baby?.id ? `${o.id}_${S.baby.id}` : o.id);

function stored(fid, o) {
  if (scopeOf(o) === 'P') {
    const raw = store.get(`opt.${fid}.${o.id}`);
    if (raw == null || raw === '') return undefined;
    try { return JSON.parse(raw); } catch { return undefined; }
  }
  return S.features?.opt?.[fid]?.[keyOf(o)];
}
const defOf = (fid, o) => (o.def === 'd' ? !simple(fid) : typeof o.def === 'function' ? o.def() : o.def);

// The value of one setting (its default until someone picks).
export function opt(fid, id) {
  const o = spec(fid, id);
  if (!o) return undefined;
  if (o.get) return o.get();
  const v = stored(fid, o);
  return v === undefined ? defOf(fid, o) : v;
}

export function setOpt(fid, id, v) {
  const o = spec(fid, id);
  if (!o) return;
  if (o.set) { o.set(v); return; }
  if (scopeOf(o) === 'P') { store.set(`opt.${fid}.${id}`, JSON.stringify(v)); return; }
  const all = S.features?.opt || {};
  S.features = { ...S.features, opt: { ...all, [fid]: { ...(all[fid] || {}), [keyOf(o)]: v } } };
  store.set('features', JSON.stringify(S.features));
  db.saveFeatures({ opt: { [fid]: { [keyOf(o)]: v } } });
  syncNight();
}

// ---------- One night for the whole app ----------
// "Night is from … to …" lives on Settings → Baby (Dec 26; stored with Sleep's settings) and is used by Sleep (day or night), Daily rhythm,
// Night shifts, Last 24 hours and the night look. logic.js keeps the hours (L.NIGHT).
// Breast settings → "Feeds close together" works the same way (L.FEED, used by every feed count).
export function syncNight() {
  const o = S.features?.opt?.sleep || {};
  L.setNight(o.nightFrom ?? L.NIGHT_DEFAULT.from, o.nightTo ?? L.NIGHT_DEFAULT.to);
  const b = S.features?.opt?.breast || {};
  L.setFeedGap((b.cluster ?? 'one') === 'one', b.clusterMin ?? L.FEED_GAP_MIN.def);
}

// ---------- Drawing ----------
const PARTS = [['show', 'Show', 'P'], ['rule', 'How it works', 'B'], ['extra', 'Extras', 'B']];
const SCOPE = { P: 'This phone', B: 'Both phones' };

function rowHtml(fid, o, partScope) {
  if (o.when && !o.when()) return '';
  const v = opt(fid, o.id), tag = scopeOf(o) !== partScope ? ` <span class="opt-sc">${SCOPE[scopeOf(o)]}</span>` : o.baby && S.babies.length > 1 ? ` <span class="opt-sc">${esc(S.baby?.name || 'Baby')}</span>` : '';
  const note = o.note ? `<small>${typeof o.note === 'function' ? o.note() : esc(o.note)}</small>` : '';
  const label = `<span class="opt-l"><b>${esc(o.label)}</b>${tag}${note}</span>`;
  if (o.kind === 'note') return `<p class="fine opt-note">${typeof o.label === 'function' ? o.label() : esc(o.label)}</p>`;
  if (o.kind === 'html') return o.html();
  if (o.kind === 'chips') {
    return `<div class="opt-row opt-ch ${o.sub ? 'opt-sub' : ''}">${label}<div class="gap-opts">${choicesOf(o).map(([cv, cl]) => {
      const on = String(cv) === String(v);
      return `<button class="chip ${on ? 'on' : ''}" aria-pressed="${on}" data-opt="${esc(`${fid}|${o.id}|${cv}`)}">${esc(cl)}</button>`;
    }).join('')}</div></div>`;
  }
  if (o.kind === 'view') {
    return `<div class="opt-row opt-ch">${label}<div class="vpicks">${choicesOf(o).map(([cv, cl, cn]) => { const on = cv === v;
      return `<button class="vpick ${on ? 'on' : ''}" aria-pressed="${on}" data-opt="${esc(`${fid}|${o.id}|${cv}`)}"><i class="vp-${cv}"></i><b>${esc(cl)}</b><small>${esc(cn)}</small></button>`; }).join('')}</div></div>`;
  }
  if (['text', 'number', 'date'].includes(o.kind)) {
    return `<div class="opt-row ${o.sub ? 'opt-sub' : ''}">${label}<span class="opt-in"><input type="${o.kind}" ${o.kind === 'number' ? 'inputmode="decimal" min="0" step="any"' : ''}
      data-optin="${esc(`${fid}|${o.id}`)}" value="${esc(v ?? '')}" placeholder="${esc(o.placeholder || '')}" aria-label="${esc(o.label)}">${o.unit ? `<span>${esc(o.unit)}</span>` : ''}</span></div>`;
  }
  if (o.kind === 'stepper') {
    const k = esc(`${fid}|${o.id}`);
    return `<div class="opt-row opt-step ${o.sub ? 'opt-sub' : ''}">${label}<span class="opt-stepper"><button data-optstep="${k}|-1" aria-label="Less">−</button>
      <input type="number" inputmode="numeric" min="${o.min}" max="${o.max}" step="${o.step || 1}" data-optin="${k}" value="${esc(v ?? '')}" aria-label="${esc(o.label)}">${o.unit ? `<span>${esc(o.unit)}</span>` : ''}<button data-optstep="${k}|1" aria-label="More">+</button></span></div>`;
  }
  if (o.kind === 'switch') return `<div class="opt-row">${label}<button class="switch ${v ? 'on' : ''}" role="switch" aria-checked="${!!v}" aria-label="${esc(o.label)}" data-opt="${esc(`${fid}|${o.id}|!`)}"><span></span></button></div>`;
  return `<div class="opt-row">${label}<button class="opt-tick ${v ? 'on' : ''}" role="checkbox" aria-checked="${!!v}" aria-label="${esc(o.label)}" data-opt="${esc(`${fid}|${o.id}|!`)}"></button></div>`;
}

// The whole settings HTML of one feature (or one Arrange block), '' when it has none.
export function optionsHtml(fid) {
  const list = optionsOf(fid);
  if (!list.length) return '';
  const seg = list.some(o => o.def === 'd') ? `<div class="panel opt-mode"><div class="opt-seg" role="group" aria-label="Simple or Detailed">
      ${['simple', 'detailed'].map(m => `<button class="${mode(fid) === m ? 'on' : ''}" aria-pressed="${mode(fid) === m}" data-optmode="${fid}|${m}">${m === 'simple' ? 'Simple' : 'Detailed'}</button>`).join('')}</div>
      <p class="fine">This phone. Simple hides the extra lines; Detailed shows them all.</p></div>` : '';
  const secs = SECS[fid] || PARTS.map(([key, title, scope]) => ({ key, title, scope }));
  return seg + secs.map(({ key, title, scope: sc, fold }) => {
    const open = !fold || store.get(`optfold.${fid}.${key}`) === '1';
    const rows = list.filter(o => (o.sec || o.part) === key && !o.elsewhere).map(o => rowHtml(fid, o, sc)).join('');
    if (!rows) return '';
    const head = fold
      ? `<button class="opt-h opt-fold" data-optfold="${fid}|${key}" aria-expanded="${open}"><h3>${title}</h3><span class="opt-sc">${SCOPE[sc]}</span><span class="opt-chev">${open ? '▴' : '▾'}</span></button>`
      : `<div class="opt-h"><h3>${title}</h3><span class="opt-sc">${SCOPE[sc]}</span></div>`;
    return `<div class="panel opt-sec opt-${key}">${head}${open ? rows : ''}</div>`;
  }).join('');
}

// Taps on the settings rows. Returns true when handled.
export function optTap(ds) {
  if (ds.optmode) { const [fid, m] = ds.optmode.split('|'); setMode(fid, m); render(); return true; }
  if (ds.optfold) { const k = `optfold.${ds.optfold.replace('|', '.')}`; store.set(k, store.get(k) === '1' ? '' : '1'); render(); return true; }
  if (ds.optstep) {
    const [fid, id, d] = ds.optstep.split('|'), o = spec(fid, id);
    if (o) { setOpt(fid, id, clampStep(o, (+opt(fid, id) || 0) + (+d) * (o.step || 1))); o.after?.(); render(); }
    return true;
  }
  if (!ds.opt) return false;
  const [fid, id, raw] = ds.opt.split('|'), o = spec(fid, id);
  if (!o) return true;
  if (raw === '!') setOpt(fid, id, !opt(fid, id));
  else { const c = choicesOf(o).find(([cv]) => String(cv) === raw); if (c) setOpt(fid, id, c[0]); }
  o.after?.();
  render();
  return true;
}

const clampStep = (o, n) => Math.min(o.max ?? Infinity, Math.max(o.min ?? 0, Math.round(Number.isFinite(n) ? n : o.def)));

// Some rows live on another page (elsewhere: true), e.g. the night hours on Settings → Baby (Dec 26): drawn there by id.
export const optionRows = (fid, ids) => ids.map(id => spec(fid, id)).filter(Boolean).map(o => rowHtml(fid, o, scopeOf(o))).join('');

// A feature's settings page body: its options, then anything else it draws itself (settings()).
export const featureSettings = f => optionsHtml(f.id) + (f.settings?.() || '');

// A box on a settings page changed (data-optin). Returns true when handled.
export function optChange(ev) {
  const k = ev.target?.dataset?.optin;
  if (!k) return false;
  const [fid, id] = k.split('|'), o = spec(fid, id);
  if (!o) return true;
  const raw = ev.target.value.trim();
  if (o.kind === 'stepper') setOpt(fid, id, raw === '' ? o.def : clampStep(o, +raw));
  else setOpt(fid, id, o.kind === 'number' ? (raw === '' ? null : Math.max(0, +raw || 0)) : raw);
  o.after?.();
  render();
  return true;
}
