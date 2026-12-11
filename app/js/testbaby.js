// Settings → 🧪 Test baby: load nine weeks of made-up records with one tap, remove them with one tap.
// The records themselves are made in testdata.js. This file is the page and the two buttons.
//
// Load:   saves what it will change (baby name and birth date, feature switches, pump-code counters) in
//         families/<id>/meta/testdata, then writes every test document (all have demo: true).
// Remove: finds every demo: true document in the cloud, deletes them for good, and puts the saved things back.
//         Records you logged yourself while the test baby was loaded are kept.

import * as db from './db.js';
import { S, esc, toast, confirmBox, render, store } from './core.js';
import { makeTestData, STORY, COLLECTIONS, TEST_ON, BABY_NAME } from './testdata.js';

let info; // meta/testdata once read: { loaded, loadedAt, birth, prev… }; undefined = not read yet
let busy = '';

async function readInfo() {
  try { info = (await db.readMeta('testdata')) || { loaded: false }; } catch { info = { loaded: false }; }
  render();
}

const dateOf = (day0, d) => { const x = new Date(day0); x.setDate(x.getDate() + d); return x.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }); };

export function testLine() {
  if (info === undefined) readInfo();
  return info?.loaded ? `Loaded · ${BABY_NAME}, born ${info.birth}` : 'Practice data: birth to 9 weeks';
}

export function testPage() {
  if (info === undefined) { readInfo(); return '<div class="panel"><p class="fine" style="margin:0">Checking…</p></div>'; }
  if (busy) return `<div class="panel"><h3>${esc(busy)}</h3><p>Keep the app open until this says it's done. It can take a minute.</p></div>`;
  if (!info.loaded) return `<div class="panel"><h3>Try the whole app with a made-up baby</h3>
      <p>Loads about 3,000 records for <b>${BABY_NAME}</b>, from birth to 9 weeks old today, logged by both of you: feeds, sleep, diapers, pumping and milk bags,
      vitamin D, growth, vaccines, doctor visits with questions, a fever, milestones, a cow's milk allergy, baby care, tummy time, contacts and night shifts.</p>
      <p>It switches on every feature except Solid food, and sets the baby's name and birth date to the test baby's.
      <b>Remove test data</b> takes all of it away again and puts your name, birth date and switches back.</p>
      <p class="fine">The Notion copy skips test records. Both phones see them. Needs signal.</p>
      <button class="btn primary wide" data-act="testload">🧪 Load test data</button></div>`;
  const day0 = new Date(`${info.birth}T00:00`).getTime();
  return `<div class="panel"><h3>${BABY_NAME} is loaded</h3>
      <p>Born ${esc(dateOf(day0, 0))}, loaded ${esc(new Date(info.loadedAt).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }))}.
      Records you add yourself now are real ones: Remove keeps them.</p>
      <button class="btn wide" data-act="testremove">🗑 Remove test data</button></div>
    <div class="panel"><h3>What happened when</h3><p class="fine" style="margin-top:0">Use these dates to check the reports and pages against the test checklist.</p>
      <div class="list story">${STORY.map(([d, text]) => `<div class="li"><span class="m"><b>Day ${d} · ${esc(dateOf(day0, d))}</b><small>${esc(text)}</small></span></div>`).join('')}</div></div>`;
}

function load() {
  if (!navigator.onLine) return toast('Needs signal: try again when online', []);
  confirmBox(`Load 9 weeks of test records for ${BABY_NAME}? Your baby's name, birth date and feature switches change until you remove it.`, 'Load', async () => {
    busy = 'Loading test data…'; render();
    try {
      const now = Date.now();
      const { birth, out, counter } = makeTestData(now);
      const milkCounter = await db.readMeta('milk').catch(() => null);
      const prev = {
        prevBaby: { name: S.baby?.name ?? '', birth: S.baby?.birth ?? '' },
        prevOn: Object.fromEntries(TEST_ON.map(k => [k, S.features?.on?.[k] ?? null])),
        prevCounter: { L: milkCounter?.L ?? 0, R: milkCounter?.R ?? 0, LR: milkCounter?.LR ?? 0 },
      };
      db.saveMeta('testdata', { loaded: true, loadedAt: now, birth, ...prev });
      const docs = [];
      for (const [col, list] of Object.entries(out)) for (const d of list) docs.push({ col, id: d.id, fields: d });
      await db.saveMany(docs, (done, total) => { busy = `Loading test data… ${done.toLocaleString()} of ${total.toLocaleString()}`; render(); });
      db.saveBaby({ name: BABY_NAME, birth });
      const on = Object.fromEntries(TEST_ON.map(k => [k, true]));
      db.saveFeatures({ on });
      S.features = { ...S.features, on: { ...S.features?.on, ...on } }; store.set('features', JSON.stringify(S.features));
      db.saveMeta('milk', { L: Math.max(counter.L, prev.prevCounter.L), R: Math.max(counter.R, prev.prevCounter.R), LR: Math.max(counter.LR, prev.prevCounter.LR) });
      info = { loaded: true, loadedAt: now, birth, ...prev };
      busy = '';
      render();
      toast(`${docs.length} test records loaded`, []);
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
      for (const col of COLLECTIONS) for (const id of await db.demoIds(col)) items.push({ col, id });
      await db.deleteMany(items, (done, total) => { busy = `Removing test data… ${done.toLocaleString()} of ${total.toLocaleString()}`; render(); });
      const p = info || {};
      if (p.prevBaby) db.saveBaby(p.prevBaby);
      if (p.prevOn) {
        db.saveFeatures({ on: p.prevOn });
        S.features = { ...S.features, on: { ...S.features?.on, ...p.prevOn } }; store.set('features', JSON.stringify(S.features));
      }
      if (p.prevCounter) db.saveMeta('milk', p.prevCounter);
      db.saveMeta('testdata', { loaded: false, removedAt: Date.now() });
      info = { loaded: false };
      busy = '';
      S.older = []; S.olderFrom = null; // older days loaded before may still hold test records
      render();
      toast(`${items.length} test records removed`, []);
    } catch (err) {
      console.error(err); busy = ''; render();
      toast(err.message === 'offline' ? 'Needs signal: try again when online' : 'Couldn\'t remove: try again', []);
    }
  });
}

export const testActions = { testload: load, testremove: remove };
