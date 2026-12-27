// The feature registry: the ONE place that lists every feature and knows which ones are switched on.
//
// Every feature is one file in features/ that exports an object (a "module"). All parts are optional:
//
//   id, name, emoji, group, about  who it is, shown in Settings → Features
//   defaultOn                      on or off before anyone touches its switch (V1 features: on)
//   toggle: false                  hides its switch (always on)
//   owns(e)                        true for the records it owns (Activity, edit card, handoff, Today)
//   filter: [key, label, order]    its chip in the Activity filter (features with the same key share one chip)
//   describe(e)                    { ic, what } for its records in Activity
//   edit(d)                        how its records look in the shared edit card:
//                                  { title, kinds, hasEnd, hasMl, extra, after, keys, beforeSave, afterSave }
//   tile(ctx)                      its status tile in the handoff summary at the top of home
//   today(ctx)                     its lines in the Today box of the handoff summary
//   card(ctx)                      its card in Daily checks on Today, under the handoff summary
//   care(ctx)                      its cell in the Baby care row on Today (Bath, Massage, Nails)
//   options                        its settings, drawn by the shared pattern (opts.js: Simple·Detailed, Show,
//                                  How it works, Extras); made with defineOptions(id, [...])
//   settings()                     anything else on its settings page (HTML), under the options
//   health(ctx)                    its card on the Health tab (the tab only shows when one is on)
//   soon(ctx)                      its lines under "Coming up" on Today (Vaccines due soon)
//   report(ctx)                    its card at the top of the Reports tab (Stats & Trends)
//   button(ctx)                    its big button in the bottom bar (above the tabs); Colostrum's takes Pump's
//                                  place (slot 'pumping') until colostrum is gone
//   nav                            its row on the More tab: { view, icon, label }
//   views: { name: render(app) }   its full pages
//   sheets: { kind: { body, keep, close } }   its cards; keep() saves typed input before a redraw,
//                                  close() saves anything typed when the card closes
//   actions: { name: fn }          what its data-act="name" buttons do
//   tap(ds, list, helpers)         other taps (data-* attributes); return true when handled
//   openRecord(e)                  tapping one of its records; return true to replace the edit card
//   input(ev), change(ev)          typing / changed fields in its cards; input returns true when handled
//   watch()                        starts listening to its own data in the database; returns the stop function
//
// tile, today, button: return '' (nothing), an HTML string, or { slot, order, html }. Features that share
// one thing on screen (Breast and Bottle share the Feed tile and button) give the same slot; it shows once.
//
// Switched-off features are only hidden: their records stay in the database, keep going to Notion,
// and are all back when the switch goes on again. Their cards, actions and taps keep working inside
// other features (a bottle can still take milk from stock with Milk Stock switched off).

import * as db from './db.js';
import { S, store } from './core.js';
import { syncNight } from './opts.js';
import breast from './features/breast.js';
import bottle from './features/bottle.js';
import pumping from './features/pumping.js';
import colostrum from './features/colostrum.js';
import milkStock from './features/milk-stock.js';
import sleep from './features/sleep.js';
import diaper from './features/diaper.js';
import contacts from './features/contacts.js';
import supplies from './features/supplies.js';
import supplement from './features/supplement.js';
import growth from './features/growth.js';
import { bath, massage, nails, face, earnose, cord, careown } from './features/care.js';
import play from './features/play.js';
import stats from './features/stats.js';
import vaccines from './features/vaccines.js';
import tummy from './features/tummy.js';
import visits from './features/visits.js';
import cabinet from './features/cabinet.js';
import illness from './features/illness.js';
import milestones from './features/milestones.js';
import allergies from './features/allergies.js';
import pedreport from './features/pedreport.js';
import rhythm from './features/rhythm.js';
import solids from './features/solids.js';
import nights from './features/nights.js';
import past from './features/past.js';
import reminders from './features/reminders.js';

// Order here = order in Settings. To add a feature: write features/<name>.js and add it to this list.
export const FEATURES = [breast, bottle, pumping, colostrum, milkStock, sleep, diaper, tummy, play, solids, contacts, supplies, supplement, growth, visits, vaccines, illness, cabinet, milestones, allergies, bath, massage, nails, face, earnose, cord, careown, stats, rhythm, nights, pedreport, past, reminders];

export const GROUPS = ['Activities', 'Baby care', 'Health', 'Reports', 'Tools'];

// ---------- On / off ----------
// Stored once for the family in the database (families/<id>/meta/features, field "on"), so both phones
// show the same features. A copy is kept on the phone so the first screen is right even offline.
//
// Per-person layout (later, if wanted): keep a second map per person, e.g. field "people.Sergio.on",
// and read it first in isOn() below. Nothing else needs to change.
const saved = (() => { try { return JSON.parse(store.get('features') || 'null'); } catch { return null; } })();
S.features = saved || { on: {} };
syncNight(); // the night hours (Sleep settings) before anything draws

export function isOn(id) {
  const f = FEATURES.find(x => x.id === id);
  if (!f) return false;
  if (f.toggle === false) return true;
  return ofBaby(id, onFor()) ?? f.defaultOn ?? false;
}
// With several babies each has its own switches (solids for the older one only); what belongs to the household has one.
// The first baby's are in "on"; another baby's own ones in "onB.<baby id>", and what isn't there follows the first baby.
export const HOUSE_FEATURES = ['pumping', 'colostrum', 'milkstock', 'contacts', 'supplies', 'cabinet', 'reminders', 'nights'];
const onFor = () => (S.baby ? S.baby.id || '' : store.get('baby') || '');
const ofBaby = (id, baby) => (baby && !HOUSE_FEATURES.includes(id) ? S.features?.onB?.[baby]?.[id] : undefined) ?? S.features?.on?.[id];
export const active = () => FEATURES.filter(f => isOn(f.id));

export function setOn(id, on) {
  const baby = onFor(), fields = {};
  if (HOUSE_FEATURES.includes(id) || !baby) {
    // The babies that followed the first one keep what they had.
    const keep = HOUSE_FEATURES.includes(id) ? [] : (S.babies || []).filter(b => b.id && S.features?.onB?.[b.id]?.[id] == null);
    if (keep.length) { const was = isOn(id); fields.onB = Object.fromEntries(keep.map(b => [b.id, { [id]: was }])); }
    fields.on = { [id]: on };
  } else fields.onB = { [baby]: { [id]: on } };
  const onB = { ...S.features.onB }; for (const b in fields.onB) onB[b] = { ...onB[b], ...fields.onB[b] };
  S.features = { ...S.features, on: { ...S.features.on, ...fields.on }, onB };
  store.set('features', JSON.stringify(S.features));
  db.saveFeatures(fields);
}

// A feature's gap in days (Baby care: how often before it shows "due"), shared like the switches.
export const gapOf = (id, fallback) => S.features?.gap?.[id] ?? fallback;
export function setGap(id, days) {
  S.features = { ...S.features, gap: { ...(S.features.gap || {}), [id]: days } };
  store.set('features', JSON.stringify(S.features));
  db.saveFeatures({ gap: { [id]: days } });
}

// A feature's goal (Tummy Time: minutes a day; 0 or missing = its own default), shared the same way.
export const goalOf = (id, fallback) => S.features?.goal?.[id] || fallback;
export function setGoal(id, n) {
  S.features = { ...S.features, goal: { ...(S.features.goal || {}), [id]: n } };
  store.set('features', JSON.stringify(S.features));
  db.saveFeatures({ goal: { [id]: n } });
}

// Called when the other phone (or this one) changes a switch.
export function gotFeatures(doc) {
  S.features = { on: { ...(doc?.on || {}) }, onB: { ...(doc?.onB || {}) }, gap: { ...(doc?.gap || {}) }, goal: { ...(doc?.goal || {}) }, opt: { ...(doc?.opt || {}) } };
  store.set('features', JSON.stringify(S.features));
  syncNight();
}

// ---------- Lookups ----------
// The feature that owns a record (null when none does).
export const ownerOf = e => FEATURES.find(f => f.owns?.(e)) || null;
// The records Today, Activity, Reports and the reports use. RULE (Sergio, Dec 27): switching a feature off hides its
// buttons and cards, never its records: "records need to stay even if the features are turned off, because it
// actually happened". Until then a formula family that switched off Breast feeding lost a week of feeds from Reports
// and Activity (persona round 3). Kept as a function so every page goes through one place.
export const shownRecords = list => list;

export function sheetDef(kind) {
  for (const f of FEATURES) if (f.sheets?.[kind]) return f.sheets[kind];
  return null;
}
export function viewDef(name) {
  for (const f of FEATURES) if (f.views?.[name]) return { render: f.views[name], feature: f };
  return null;
}
export function actionFn(name) {
  for (const f of FEATURES) if (f.actions?.[name]) return f.actions[name];
  return null;
}

// Collects one part (tile, today, button, card, health) from the switched-on features, in order, once per slot.
export function collect(part, ctx) {
  return collectItems(part, ctx).map(x => x.html).join('');
}
// The same, one item each: [{ id, order, html }]; id = the item's slot (Feed) or the feature's id.
// Today uses it to place each card and big button where this phone put it (layout.js).
export function collectItems(part, ctx) {
  const seen = new Set(), out = [];
  active().forEach((f, i) => {
    let r = f[part]?.(ctx);
    if (!r) return;
    if (typeof r === 'string') r = { html: r };
    for (const item of [].concat(r.items || r)) {
      if (!item?.html) continue;
      if (item.slot) { if (seen.has(item.slot)) continue; seen.add(item.slot); }
      out.push({ id: item.slot || f.id, order: item.order ?? i * 10, html: item.html });
    }
  });
  return out.sort((a, b) => a.order - b.order);
}
