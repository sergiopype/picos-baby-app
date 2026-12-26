// Settings → 🧪 Test baby: load made-up records with one tap (pick an age first), remove them with one tap.
// The records themselves are made in testdata.js. This file is the page and the buttons.
//
// Load:   saves what it will change (baby name and birth date, feature switches, the settings it turns on, your own
//         list items, pump-code counters) in families/<id>/meta/testdata, then writes every test document (all have
//         demo: true) and turns on every Extra that is off for a new family (TEST_OPTS), so its signal can be seen.
// Remove: finds every demo: true document in the cloud, deletes them for good, and puts the saved things back.
//         Records you logged yourself while the test baby was loaded are kept.

import * as db from './db.js';
import { S, esc, toast, confirmBox, render, store, hm } from './core.js';
import { itemsOf } from './ownlist.js';
import { switchBaby } from './babies.js';
import { makeSecond, BABY2, SECOND, makeTestData, storyFor, COLLECTIONS, TEST_ON, TEST_OPTS, TEST_LISTS, BABY_NAME, AGES, DAYS, onFor } from './testdata.js';

let info; // meta/testdata once read: { loaded, loadedAt, birth, age, prev… }; undefined = not read yet
let busy = '';
let age = DAYS; // the age picked on the page (this visit)
let second = ''; // a second test baby: '' none, 'twin' the same age, 'new' 2 weeks old

async function readInfo() {
  try { info = (await db.readMeta('testdata')) || { loaded: false }; } catch { info = { loaded: false }; }
  render();
}

const dateOf = (day0, d) => { const x = new Date(day0); x.setDate(x.getDate() + d); return x.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }); };
const ageLabel = a => AGES.find(x => x.age === a)?.label || `${a} days`;

export function testLine() {
  if (info === undefined) readInfo();
  return info?.loaded ? `Loaded · ${BABY_NAME}, ${ageLabel(info.age ?? DAYS)}, born ${info.birth}` : 'Practice data: pick an age, try every screen';
}

export function testPage() {
  if (info === undefined) { readInfo(); return '<div class="panel"><p class="fine" style="margin:0">Checking…</p></div>'; }
  if (busy) return `<div class="panel"><h3>${esc(busy)}</h3><p>Keep the app open until this says it's done. It can take a few minutes.</p></div>`;
  if (!info.loaded) {
    const a = AGES.find(x => x.age === age) || AGES[1];
    return `<div class="panel"><h3>Try the whole app with a made-up baby</h3>
      <p>Loads the records of <b>${BABY_NAME}</b> from birth to the age you pick, logged by both of you: feeds, sleep, diapers, pumping and milk bags,
      supplements, growth, vaccines, doctor visits with questions, illnesses, milestones, allergies, baby care, tummy time, contacts and night shifts.</p>
      <div class="section-label">How old is the test baby today?</div>
      <div class="timeline-chips">${AGES.map(x => `<button class="chip ${x.age === a.age ? 'on' : ''}" data-act="testage" data-age="${x.age}">${esc(x.label)}</button>`).join('')}</div>
      <div class="section-label">A second baby?</div>
      <div class="timeline-chips">${SECOND.filter(([k]) => k !== 'new' || a.age > 14).map(([k, l]) => `<button class="chip ${k === second ? 'on' : ''}" data-act="testsecond" data-second="${k}">${esc(l)}</button>`).join('')}</div>
      <p class="fine">${esc(a.about)} Each age also has things due right now, timed from when you tap Load: see "What happened when" once it's loaded.</p>
      <p>It switches on every feature${a.age >= 170 ? '' : ' except Solid food'} and every Extra that starts off, and sets the baby's name and birth date to the test baby's.
      <b>Remove test data</b> takes all of it away again and puts your name, birth date, switches and settings back.</p>
      <p class="fine">The Notion copy skips test records. Both phones see them. Needs signal.</p>
      <button class="btn primary wide" data-act="testload">🧪 Load test data · ${esc(a.label)}</button></div>`;
  }
  const day0 = new Date(`${info.birth}T00:00`).getTime(), a = info.age ?? DAYS;
  return `<div class="panel"><h3>${BABY_NAME} is loaded · ${esc(ageLabel(a))}</h3>
      <p>Born ${esc(dateOf(day0, 0))}, loaded ${esc(`${new Date(info.loadedAt).toLocaleDateString([], { day: 'numeric', month: 'short' })}, ${hm(info.loadedAt)}`)}.
      Records you add yourself now are real ones: Remove keeps them. To try another age, remove this one first.</p>
      <button class="btn wide" data-act="testremove">🗑 Remove test data</button></div>
    <div class="panel"><h3>What happened when</h3><p class="fine" style="margin-top:0">Use these dates to check the reports and pages against the test checklist. The last ones are due right now.</p>
      <div class="list story">${storyFor(a).map(([d, text]) => `<div class="li"><span class="m"><b>${d === a ? 'Now' : `Day ${d} · ${esc(dateOf(day0, d))}`}</b><small>${esc(text)}</small></span></div>`).join('')}</div></div>`;
}

// Settings changed while the test baby is loaded: [feature, setting, value]. Lists get your own item before "Other".
function testSettings() {
  const lists = {};
  for (const [fid, key, item] of TEST_LISTS) {
    const k = `${fid}|${key}`;
    const cur = lists[k] || itemsOf(fid, key).filter(x => x.v !== item.v).map(({ v, l, e, own, h }) => ({ v, l, e: e || '', ...(own ? { own } : {}), ...(h ? { h } : {}) }));
    const oi = cur.findIndex(x => x.v === 'other');
    cur.splice(oi < 0 ? cur.length : oi, 0, item);
    lists[k] = cur;
  }
  return [...TEST_OPTS, ...Object.entries(lists).map(([k, v]) => [...k.split('|').map((x, i) => (i ? `list_${x}` : x)), v])];
}
// Writes settings to the features doc (both phones) and to this phone's copy. value null = back to "not picked yet".
function writeOpts(list) {
  const opt = {};
  for (const [fid, key, v] of list) (opt[fid] ||= {})[key] = v;
  const all = { ...(S.features?.opt || {}) };
  for (const [fid, vals] of Object.entries(opt)) all[fid] = { ...(all[fid] || {}), ...vals };
  S.features = { ...S.features, opt: all }; store.set('features', JSON.stringify(S.features));
  db.saveFeatures({ opt });
}
function writeOn(on) {
  db.saveFeatures({ on });
  S.features = { ...S.features, on: { ...S.features?.on, ...on } }; store.set('features', JSON.stringify(S.features));
}

function load() {
  if (!navigator.onLine) return toast('Needs signal: try again when online', []);
  const label = ageLabel(age);
  confirmBox(`Load test records for ${BABY_NAME}, ${label} old today? Your baby's name, birth date, feature switches and some settings change until you remove it.`, 'Load', async () => {
    busy = 'Loading test data…'; render();
    try {
      const now = Date.now();
      const { birth, out, counter } = makeTestData(now, age);
      const milkCounter = await db.readMeta('milk').catch(() => null);
      const settings = testSettings();
      const prev = {
        prevBaby: { name: S.babies[0]?.name ?? '', birth: S.babies[0]?.birth ?? '' },
        prevOn: Object.fromEntries(TEST_ON.map(k => [k, S.features?.on?.[k] ?? null])),
        prevOpt: settings.map(([fid, key]) => [fid, key, S.features?.opt?.[fid]?.[key] ?? null]).map(([fid, key, v]) => ({ fid, key, v })),
        prevCounter: { L: milkCounter?.L ?? 0, R: milkCounter?.R ?? 0, LR: milkCounter?.LR ?? 0 },
      };
      db.saveMeta('testdata', { loaded: true, loadedAt: now, birth, age, ...prev });
      const docs = [];
      for (const [col, list] of Object.entries(out)) for (const d of list) docs.push({ col, id: d.id, fields: d });
      const two = second && (second === 'twin' || age > 14) ? makeSecond(now, second === 'twin' ? age : 14) : null;
      if (two) {
        const have = new Set(docs.map(d => `${d.col}/${d.id}`));
        for (const [col, list] of Object.entries(two.out)) for (const d of list) if (!have.has(`${col}/${d.id}`)) docs.push({ col, id: d.id, fields: d });
        const using = two.out.diapertypes.filter(d => !d.hidden).sort((x, y) => y.pickedAt - x.pickedAt)[0]; // the size this baby wears
        if (using) docs.push({ col: 'diapertypes', id: using.id, fields: { [`pickedAt_${BABY2.id}`]: using.pickedAt } });
      }
      await db.saveMany(docs, (done, total) => { busy = `Loading test data… ${done.toLocaleString()} of ${total.toLocaleString()}`; render(); });
      db.saveBaby({ name: BABY_NAME, birth });
      if (two) { const { id, ...b } = BABY2; db.saveOtherBaby(id, { ...b, birth: two.birth, createdAt: now, deleted: false, demo: true }); }
      writeOn(onFor(age));
      writeOpts(settings);
      db.saveMeta('milk', { L: Math.max(counter.L, prev.prevCounter.L), R: Math.max(counter.R, prev.prevCounter.R), LR: Math.max(counter.LR, prev.prevCounter.LR) });
      // One awaited write last: the cloud confirms writes in order, so once it is in, so are the name, birth date,
      // switches and settings above. "Loaded" only shows then (persona pilot: closing the app at once lost them).
      await db.saveMany([{ col: 'meta', id: 'testdata', fields: { loaded: true } }]);
      info = { loaded: true, loadedAt: now, birth, age, ...prev };
      busy = '';
      render();
      toast(`${docs.length.toLocaleString()} test records loaded`, []);
    } catch (err) {
      console.error(err); busy = ''; render();
      toast('Couldn\'t load: check the signal and try again', []);
    }
  });
}

function remove() {
  if (!navigator.onLine) return toast('Needs signal: try again when online', []);
  confirmBox('Remove every test record? Records you logged yourself stay.', 'Remove', async () => {
    busy = 'Removing test data…'; render();
    try {
      const items = [];
      for (const col of [...COLLECTIONS, 'babies']) for (const id of await db.demoIds(col)) {
        items.push({ col, id });
        // Supplies adds expired or running-out items by itself ("low_med_…", "low_sup_…"): take the test ones away too.
        if (col === 'medicines' || col === 'supplements') items.push({ col: 'supplies', id: `low_${col === 'medicines' ? 'med' : 'sup'}_${id.replace(/\W+/g, '_')}` });
      }
      await db.deleteMany(items, (done, total) => { busy = `Removing test data… ${done.toLocaleString()} of ${total.toLocaleString()}`; render(); });
      const p = info || {};
      if (S.baby?.id === BABY2.id) switchBaby('');
      if (p.prevBaby) db.saveBaby(p.prevBaby);
      if (p.prevOn) writeOn(p.prevOn);
      if (p.prevOpt) writeOpts(p.prevOpt.map(({ fid, key, v }) => [fid, key, v]));
      if (p.prevCounter) db.saveMeta('milk', p.prevCounter);
      db.saveMeta('testdata', { loaded: false, removedAt: Date.now() });
      info = { loaded: false };
      busy = '';
      S.older = []; S.olderFrom = null; // older days loaded before may still hold test records
      render();
      toast(`${items.filter(x => !x.id.startsWith('low_')).length.toLocaleString()} test records removed`, []);
    } catch (err) {
      console.error(err); busy = ''; render();
      toast(err.message === 'offline' ? 'Needs signal: try again when online' : 'Couldn\'t remove: try again', []);
    }
  });
}

const pickAge = ds => { age = +ds.age || DAYS; render(); };
export const testActions = { testload: load, testremove: remove, testage: pickAge, testsecond: ds => { second = ds.second; render(); } };
