// Illness: when the baby is unwell, one place for the temperatures taken and the medicines given.
//
// - An illness is an item in the "illnesses" collection: symptoms (list: SYMPTOMS keys, or typed ones from "Other"),
//   startDay and endDay ("YYYY-MM-DD"; endDay '' while it's still going), note (the "What is it?" box), name (its
//   title, worked out on save: the first words of the note, else the symptoms, else "Unwell"), askDoc, deleted.
//   At most one is "active" (no endDay).
// - Its temperatures and medicines: the ones logged while it was active (illnessId), plus any other one whose day
//   falls between its Started and Ended days (joined by date, Sergio 2026-12-10), so ones added afterwards count too.
// - Each temperature or medicine is a record in "entries" (type 'illness'), so it shows in Reports, Notion and the
//   Pediatrician report: kind 'temp' (tempC, site) or 'med' (medName, dose, medId from the Medicine cabinet), and
//   illnessId / illnessName of the illness active when it was logged ('' if none).
//
// Health tab: "Illness · Nothing active", or "Cold · day 2 · 38.2 °C at 14:10" with an amber "ill" badge.
// Today: while one is active, a Daily checks card with the last temperature (amber from 38 °C).
// Its page: the active illness on top with + Temperature / + Medicine / Better now, its records, then past ones.

import { temp, tempNum, tempIn, tempUnit } from '../units.js';
import * as db from '../db.js';
import * as L from '../logic.js';
import { S, $, esc, toast, closeSheet, drawSheet, openSheet, render, logEntry, clock, toInput, fromInput, askDocBox, readMile, mileState, hooks } from '../core.js';
import { today, dayOf, dateText, daysFromNow, agoText, allOf, chips, healthRow, pageTop, delBtn, hrow, qbtn, listRow, inDay } from './kit.js';
import { items as cabinetItems, status as medStatus } from './cabinet.js';
import { isOn } from '../features.js';
import { matchMedicine } from './allergies.js';

export const SYMPTOMS = [['fever', 'Fever'], ['cough', 'Cough'], ['nose', 'Runny or blocked nose'], ['vomit', 'Vomiting'], ['diarrhoea', 'Diarrhoea'],
  ['rash', 'Rash'], ['feeding', 'Not feeding well'], ['fussy', 'Fussy'], ['sleepy', 'Very sleepy']];
export const SITES = [['armpit', 'Armpit'], ['ear', 'Ear'], ['forehead', 'Forehead'], ['rectal', 'Rectal']];
export const FEVER_C = 38;
export const symName = k => SYMPTOMS.find(x => x[0] === k)?.[1] || k;
const siteName = k => SITES.find(x => x[0] === k)?.[1] || '';

export const illnesses = () => S.illnesses.filter(i => !i.deleted).sort((a, b) => b.startDay.localeCompare(a.startDay) || (b.createdAt || 0) - (a.createdAt || 0));
export const active = () => illnesses().find(i => !i.endDay) || null;
export const records = (list = S.entries) => allOf('illness', list, S.illnessRecs || []);
// Its title: the first line of "What is it?" (up to 6 words), else the symptoms, else "Unwell".
export function illTitle(note = '', symptoms = []) {
  const words = String(note).trim().split('\n')[0].trim().split(/\s+/).filter(Boolean), t = words.slice(0, 6).join(' ').replace(/[,;:.\-–]+$/, '');
  if (t) return t[0].toUpperCase() + t.slice(1) + (words.length > 6 ? '…' : '');
  return symptoms.length ? symptoms.map(symName).join(', ') : 'Unwell';
}
const inDays = (ill, t) => { const d = dayOf(t); return d >= ill.startDay && (!ill.endDay || d <= ill.endDay); };
// Its records: logged under it, or (not under another illness that still exists) on one of its days.
export function recordsOf(id, list) {
  const ill = (S.illnesses || []).find(i => i.id === id && !i.deleted), live = new Set(illnesses().map(i => i.id));
  return records(list).filter(e => e.illnessId === id || (ill && !live.has(e.illnessId) && inDays(ill, e.start)));
}
export const lastTemp = recs => recs.find(e => e.kind === 'temp' && e.tempC != null) || null;
export const isFever = c => c != null && c >= FEVER_C;
export const tempText = c => temp(c);
// The fever line in this phone's units: "38 °C" or "100.4 °F".
const feverText = () => `${tempNum(FEVER_C)} ${tempUnit()}`;
// Day 1 = the day it started.
export const dayNum = (ill, now = Date.now()) => -daysFromNow(new Date(`${ill.startDay}T12:00`).getTime(), now) + 1;
// Under 3 months old. No birth date in Settings: treated as under 3 months, to be safe.
export function under3Months(now = Date.now(), birth = S.baby?.birth) {
  if (!birth) return true;
  const d = new Date(`${birth}T00:00`); d.setMonth(d.getMonth() + 3);
  return now < d.getTime();
}
// Medicine names to pick from: the cabinet (not expired), then names given before.
const medChoices = () => [...new Set([...(isOn('cabinet') ? cabinetItems().filter(m => medStatus(m) !== 'expired').map(m => m.name) : []),
  ...records().filter(e => e.kind === 'med').map(e => e.medName).filter(Boolean)])];
// "Paracetamol · last given 3 h 20 min ago"
const sinceText = t => { const m = Math.max(0, Math.floor((Date.now() - t) / L.MIN)); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''} ago`; };

// ---------- When the next dose / temperature check is ----------
// A medicine dose can carry everyH (Give every… 4/6/8/12 h, picked on the Medicine card, remembered per medicine).
// An illness can carry tempEveryH (Check temperature every… 2/4 h, or 0 = off). Nothing here suggests a dose:
// it only says when the time since the last one has passed.
export const EVERY = [[4, '4 h'], [6, '6 h'], [8, '8 h'], [12, '12 h']];
export const TEMP_EVERY = [[0, 'Off'], [2, '2 h'], [4, '4 h']];
const lastEvery = name => records().filter(e => e.kind === 'med' && e.medName === name && e.everyH).sort((a, b) => b.start - a.start)[0]?.everyH || null;
// [{ text, due }] for the active illness: one line per medicine with an interval, then the temperature check.
export function timings(ill, list, now = Date.now()) {
  if (!ill) return [];
  const recs = recordsOf(ill.id, list), out = [];
  const meds = [...new Map(recs.filter(e => e.kind === 'med').sort((a, b) => a.start - b.start).map(e => [e.medName, e])).values()];
  for (const m of meds) {
    const h = m.everyH || lastEvery(m.medName); if (!h) continue;
    const at = m.start + h * L.HOUR;
    out.push(at <= now ? { due: true, med: m.medName, short: 'can be given now', text: `💊 ${m.medName} can be given now` } : { due: false, med: m.medName, short: `OK again at ${clock(at)}`, text: `💊 ${m.medName} OK again at ${clock(at)}` });
  }
  if (ill.tempEveryH) {
    const t = lastTemp(recs), at = t ? t.start + ill.tempEveryH * L.HOUR : 0;
    out.push(!t || at <= now ? { due: true, text: '🌡️ Temperature check due' } : { due: false, text: `🌡️ Next check at ${clock(at)}` });
  }
  return out;
}
const timingHtml = ts => ts.map(x => `<div class="ill-time ${x.due ? 'due' : ''}">${esc(x.text)}</div>`).join('');

const recIcon = e => (e.kind === 'temp' ? '🌡️' : '💊');
const recWhat = e => e.kind === 'temp' ? `${tempText(e.tempC)}${e.site ? ` · ${siteName(e.site)}` : ''}` : `${e.medName || 'Medicine'}${e.dose ? ` · ${e.dose}` : ''}`;

// ---------- Health tab, Today ----------
function summary(ill, list, now) {
  const t = lastTemp(recordsOf(ill.id, list));
  return `${ill.name} · day ${dayNum(ill, now)}${t ? ` · ${tempText(t.tempC)} at ${clock(t.start)}` : ''}`;
}
function card({ list, now }) {
  const ill = active();
  return { order: 40, html: healthRow('illness', '🤒', 'Illness', ill ? summary(ill, list, now) : 'Nothing active', { badge: ill ? '<span class="badge late">ill</span>' : '' }) };
}
// Arrange views: Health handoff rows (last temperature, each medicine's next dose), the quick 🌡️ Temp button
// and the List-view row on Today.
function hand({ list, now }) {
  const ill = active(); if (!ill) return '';
  const t = lastTemp(recordsOf(ill.id, list)), out = [];
  out.push({ order: 20, html: t && inDay(t.start, now)
    ? hrow('var(--danger)', `🌡️ <b>${esc(tempText(t.tempC))}</b> ${clock(t.start)} <span class="m">· ${esc(ill.name)}, day ${dayNum(ill, now)}</span>`, t.by)
    : hrow('var(--danger)', `🤒 ${esc(ill.name)} <b>day ${dayNum(ill, now)}</b>`) });
  for (const x of timings(ill, list, now)) out.push({ order: 21, html: hrow(x.due ? 'var(--warn)' : 'var(--muted)', x.med ? `💊 ${esc(x.med)} <b>${esc(x.short)}</b>` : `<b>${esc(x.text)}</b>`) });
  return { items: out };
}
const quick = () => (active() ? qbtn('🌡️ Temp', 'data-act="addtemp"') : '');
function cardRow({ list, now }) {
  const ill = active(); if (!ill) return '';
  const t = lastTemp(recordsOf(ill.id, list)), ts = timings(ill, list, now);
  return { order: 5, html: listRow('illness', '🤒', `${ill.name} · day ${dayNum(ill, now)}`, [t ? `${tempText(t.tempC)} at ${clock(t.start)}` : 'No temp yet', ...ts.map(x => x.text.replace(/^\S+ /, ''))].join(' · '), quick()) };
}
function todayCard({ list, now }) {
  const ill = active();
  if (!ill) return '';
  const t = lastTemp(recordsOf(ill.id, list)), fever = t && isFever(t.tempC), ts = timings(ill, list, now);
  // Full width while an illness is going: tap it for the page; 🌡️ and 💊 log from Today; amber when something is due.
  return { order: 5, html: `<div class="dc illcard ${ts.some(x => x.due) ? 'due' : ''}"><button class="ill-open" data-nav="illness">
      <span class="dc-e">🤒</span><span class="ill-mid"><span class="dc-t">${esc(ill.name)}</span><span class="dc-s">Day ${dayNum(ill, now)}${t ? ` · at ${clock(t.start)}` : ''}</span></span>
      <span class="dc-st ${fever ? 'fever' : 'ok'}">${t ? tempText(t.tempC) : 'No temp yet'}</span></button>
    ${timingHtml(ts)}
    <div class="ill-acts"><button class="btn" data-act="addtemp">🌡️ Temp</button><button class="btn" data-act="addmedgiven">💊 Medicine</button></div></div>` };
}

// ---------- Page ----------
function recRows(recs) {
  return recs.map(e => `<button class="row ill-rec ${e.kind === 'temp' && isFever(e.tempC) ? 'fever' : ''}" data-illrec="${e.id}"><span class="ic">${recIcon(e)}</span>
    <span class="main"><div class="what">${esc(recWhat(e))}</div>${e.note ? `<div class="note">${esc(e.note)}</div>` : ''}</span>
    <span class="time">${esc(clock(e.start))}<br><small>${esc(dateText(e.start, false))}</small></span></button>`).join('');
}
function renderPage(app) {
  const ill = active(), now = Date.now(), past = illnesses().filter(i => i.endDay);
  const recs = ill ? recordsOf(ill.id) : [], t = lastTemp(recs), ts = timings(ill, S.entries, now);
  const meds = [...new Map(recs.filter(e => e.kind === 'med').map(e => [e.medName, e])).values()]; // last dose of each medicine
  const taken = new Set(illnesses().flatMap(i => recordsOf(i.id).map(e => e.id))), loose = records().filter(e => !taken.has(e.id)).slice(0, 10); // outside every illness
  app.innerHTML = `<div class="screen" style="padding-bottom:40px">${pageTop('Illness', ill ? `Day ${dayNum(ill, now)}` : 'Nothing active', ill ? '' : 'addill')}
    ${ill ? `<div class="panel ill-active">
        <button class="ill-head" data-illedit="${ill.id}"><b>${esc(ill.name)}</b><span>since ${esc(dateText(new Date(`${ill.startDay}T12:00`).getTime(), false))} · day ${dayNum(ill, now)}</span></button>
        ${ill.symptoms?.length ? `<div class="ill-sym">${ill.symptoms.map(s => `<span class="tag">${esc(symName(s))}</span>`).join('')}</div>` : ''}
        ${t ? `<div class="ill-temp ${isFever(t.tempC) ? 'fever' : ''}"><b>${tempText(t.tempC)}</b><span>${esc(agoText(t.start, now) === 'today' ? `at ${clock(t.start)}` : dateText(t.start, false))}</span></div>` : ''}
        ${meds.map(m => { const tm = ts.find(x => x.med === m.medName);
          return `<div class="ill-med ${tm?.due ? 'due' : ''}">💊 ${esc(m.medName)}${m.dose ? ` · ${esc(m.dose)}` : ''} · last given <b>${esc(sinceText(m.start))}</b>${tm ? `<small>${esc(tm.short)}</small>` : ''}</div>`; }).join('')}
        ${timingHtml(ts.filter(x => !x.med))}
        ${t && isFever(t.tempC) && under3Months(now) ? `<div class="ill-warn">Under 3 months with ${feverText()} or more: call your pediatrician now.</div>` : ''}
        <div class="btn-row ill-btns"><button class="btn" data-act="addtemp">🌡️ Temperature</button><button class="btn" data-act="addmedgiven">💊 Medicine</button></div>
        <button class="btn wide ill-end" data-act="illend">Better now: end this illness</button>
      </div>
      <div class="section-label">Temperatures and medicines</div>
      ${recRows(recs) || '<div class="empty">Nothing yet. Add a temperature or a medicine.</div>'}`
    : `<div class="btn-row ill-btns"><button class="btn" data-act="addtemp">🌡️ Temperature</button><button class="btn" data-act="addmedgiven">💊 Medicine</button></div>
      ${loose.length ? `<div class="section-label">Quick checks</div>${recRows(loose)}` : ''}`}
    ${past.length ? `<div class="section-label">Past</div>${past.map(i => {
      const r = recordsOf(i.id), peak = Math.max(...r.filter(e => e.kind === 'temp').map(e => e.tempC));
      const days = Math.round((new Date(`${i.endDay}T12:00`) - new Date(`${i.startDay}T12:00`)) / L.DAY) + 1;
      return `<button class="contact rec-row" data-illedit="${i.id}"><div class="head"><span class="name">${esc(i.name)}</span><span class="role">${esc(dateText(new Date(`${i.startDay}T12:00`).getTime()))}</span></div>
        <div class="when">${days} day${days === 1 ? '' : 's'}${Number.isFinite(peak) ? ` · highest ${tempText(peak)}` : ''}${r.some(e => e.kind === 'med') ? ` · ${[...new Set(r.filter(e => e.kind === 'med').map(e => e.medName))].map(esc).join(', ')}` : ''}</div>
        ${i.symptoms?.length ? `<div class="note">${esc(i.symptoms.map(symName).join(', '))}</div>` : ''}</button>`;
    }).join('')}` : ''}
    <p class="fine">${ill ? '' : 'When the baby is unwell, tap + Add to start an illness: the temperatures and medicines then group under it. '}A temperature of ${feverText()} or more shows amber. Under 3 months old, ${feverText()} or more means call your pediatrician straight away. Always follow their advice on medicines and doses.</p>
  </div>`;
}

// ---------- Illness card (start / edit) ----------
function illBody() {
  const d = S.sheet.draft, recs = d.isNew ? [] : recordsOf(d.id);
  const custom = d.symptoms.filter(k => !SYMPTOMS.some(x => x[0] === k));
  return `<div class="sheet-title"><h2>${d.isNew ? 'Start an illness' : 'Edit illness'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <div class="flabel">Symptoms</div>${chips([...SYMPTOMS, ...custom.map(k => [k, k]), ['other', '+ Other']], d.symptoms, 'ilsym')}
    ${S.sheet.otherOpen ? `<div class="so-add"><input id="il-other" placeholder="Which symptom?" autocomplete="off" enterkeyhint="done"><button class="btn" data-act="iladdsym">Add</button></div>` : ''}
    <div class="two"><label class="field"><span>Started</span><input type="date" id="il-start" value="${esc(d.startDay)}"></label>
      <label class="field"><span>Ended</span><input type="date" id="il-end" value="${esc(d.endDay)}"></label></div>
    ${d.endDay ? '' : `<div class="flabel">Check temperature every</div>${chips(TEMP_EVERY, d.tempEveryH || 0, 'iltemp')}`}
    <label class="field"><span>What is it?</span><textarea id="il-note" rows="3" placeholder="e.g. Fever since the morning, not finishing his bottles">${esc(d.note)}</textarea></label>
    ${askDocBox(d.askDoc, { noteId: 'il-note' })}
    ${d.isNew ? '' : `<div class="flabel">Temperatures and medicines</div>
      ${recRows(recs) || '<p class="fine" style="margin:0 0 8px">None on these days.</p>'}
      <div class="btn-row ill-btns"><button class="btn" data-act="illaddtemp">🌡️ Temperature</button><button class="btn" data-act="illaddmed">💊 Medicine</button></div>`}
    <div class="btn-row">${d.isNew ? '' : delBtn('delill', S.sheet.confirmDelete)}<button class="btn primary" data-act="saveill">Save</button></div>`;
}
function illKeep() {
  const d = S.sheet?.draft;
  if (!d || !$('#il-start')) return;
  d.startDay = $('#il-start').value; d.endDay = $('#il-end').value; d.note = $('#il-note').value; d.askDoc = !!$('#askdoc')?.checked;
}
function illSave(stay = false) {
  illKeep();
  const d = S.sheet.draft;
  const note = d.note.trim(), fields = { name: illTitle(note, d.symptoms), symptoms: d.symptoms, tempEveryH: d.tempEveryH || 0, startDay: d.startDay || today(), endDay: d.endDay || '', note, askDoc: !!d.askDoc, deleted: false };
  if (fields.endDay && fields.endDay < fields.startDay) return toast('It ended before it started', []);
  if (!fields.endDay && illnesses().some(i => !i.endDay && i.id !== d.id)) return toast('Another illness is still going: end it first', []);
  if (d.isNew) Object.assign(fields, { createdAt: Date.now(), by: S.me });
  db.saveItem('illnesses', d.id, fields);
  const mile = readMile();
  if (mile.on || d.mileId) hooks.linkMile({ id: d.id, type: 'illness', start: new Date(`${fields.startDay}T12:00`).getTime(), mileId: d.mileId }, mile, fields.note, f => db.saveItem('illnesses', d.id, f));
  if (stay) return true;
  closeSheet();
  toast(d.isNew ? `${fields.name} started` : 'Saved', []);
}

// ---------- Temperature / medicine card ----------
const allergyWarn = name => { const a = matchMedicine(name); return a ? `<div class="allergy-banner"><b>⚠️ Allergy: ${esc(a.name)}</b>${a.reaction ? `<span>${esc(a.reaction)}</span>` : ''}${a.serious ? '<span><em>serious</em></span>' : ''}</div>` : ''; };
function recBody() {
  const d = S.sheet.draft, temp = d.kind === 'temp', ill = d.illnessId ? illnesses().find(i => i.id === d.illnessId) : null;
  const names = medChoices();
  return `<div class="sheet-title"><h2>${d.id ? 'Edit' : 'Add'} ${temp ? 'temperature' : 'medicine'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    ${ill ? `<div class="fine" style="margin-top:0">For: <b>${esc(ill.name)}</b></div>` : ''}
    ${temp ? `<label class="field"><span>Temperature (${tempUnit()})</span><input id="ir-temp" inputmode="decimal" autocomplete="off" value="${esc(d.tempC ?? '')}" placeholder="e.g. ${tempNum(37.8)}"></label>
      <div class="flabel">Measured at</div>${chips(SITES, d.site, 'irsite')}`
    : `<label class="field"><span>Medicine</span><input id="ir-med" value="${esc(d.medName)}" list="ir-meds" placeholder="${names.length ? 'Pick or type a name' : 'e.g. Paracetamol'}" autocomplete="off">
        <datalist id="ir-meds">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
      ${names.length ? chips(names.slice(0, 6).map(n => [n, n]), d.medName, 'irmed') : ''}
      <div id="ir-allergy">${allergyWarn(d.medName)}</div>
      <label class="field"><span>Dose given</span><input id="ir-dose" value="${esc(d.dose)}" placeholder="e.g. 2.5 ml" autocomplete="off"></label>
      <div class="flabel">Give every <small class="muted">(as your pediatrician said)</small></div>${chips(EVERY, d.everyH ?? lastEvery(d.medName), 'ilevery')}`}
    <label class="field"><span>When</span><input type="datetime-local" id="ir-when" value="${esc(d.when)}"></label>
    <label class="field"><span>Note (optional)</span><textarea id="ir-note" placeholder="${temp ? 'e.g. after the bath' : 'e.g. as the doctor said'}">${esc(d.note)}</textarea></label>${askDocBox(d.askDoc, { noteId: 'ir-note' })}
    <div class="btn-row">${d.id ? delBtn('delillrec', S.sheet.confirmDelete) : ''}<button class="btn primary" data-act="saveillrec">Save</button></div>`;
}
function recKeep() {
  const d = S.sheet?.draft;
  if (!d || !$('#ir-when')) return;
  if (d.kind === 'temp') d.tempC = $('#ir-temp').value; else { d.medName = $('#ir-med').value; d.dose = $('#ir-dose').value; }
  d.when = $('#ir-when').value; d.note = $('#ir-note').value; d.askDoc = !!$('#askdoc')?.checked;
}
function recSave() {
  recKeep();
  const d = S.sheet.draft, start = Math.min(fromInput(d.when) || Date.now(), Date.now());
  let more;
  if (d.kind === 'temp') {
    const c = Math.round(tempIn(parseFloat(String(d.tempC).replace(',', '.'))) * 10) / 10; // typed in this phone's units, kept in °C
    if (!(c >= 34 && c <= 43)) return toast(`Type the temperature in ${tempUnit()}, e.g. ${tempNum(37.8)}`, []);
    more = { kind: 'temp', tempC: c, site: d.site || '' };
  } else {
    const name = d.medName.trim();
    if (!name) return toast('Add the medicine first', []);
    const m = S.medicines.find(x => !x.deleted && x.name === name);
    more = { kind: 'med', medName: name, dose: d.dose.trim(), medId: m?.id || '', everyH: d.everyH ?? lastEvery(name) ?? null };
  }
  const mile = readMile();
  closeSheet();
  const askDoc = !!d.askDoc;
  if (d.id) {
    db.saveEntry(d.id, { ...more, start, end: start, note: d.note.trim(), askDoc });
    if (mile.on || d.mileId) hooks.linkMile({ id: d.id, type: 'illness', start, mileId: d.mileId }, mile, d.note.trim());
    return toast('Saved', []);
  }
  const ill = d.illnessId ? illnesses().find(i => i.id === d.illnessId) : active();
  Object.assign(more, { illnessId: ill?.id || '', illnessName: ill?.name || '' });
  logEntry({ type: 'illness', start, end: start, note: d.note.trim(), askDoc, mile, more },
    { toastText: more.kind === 'temp' ? `${tempText(more.tempC)} saved` : `${more.medName} given`, extra: () => [] });
}
function addSym() {
  illKeep();
  const v = ($('#il-other')?.value || '').trim(), d = S.sheet.draft;
  if (v && !d.symptoms.some(k => symName(k).toLowerCase() === v.toLowerCase())) d.symptoms = [...d.symptoms, v[0].toUpperCase() + v.slice(1)];
  S.sheet.otherOpen = false; drawSheet();
}
function recFor(kind) {
  const d = S.sheet.draft;
  if (!illSave(true)) return;
  const when = d.endDay ? new Date(`${d.endDay}T12:00`).getTime() : Date.now();
  openSheet('illrec', { draft: { ...newRec(kind), when: toInput(Math.min(when, Date.now())), illnessId: d.id }, confirmDelete: false });
}
const newRec = kind => ({ kind, tempC: '', site: S.illSite || 'armpit', medName: '', dose: '', when: toInput(Date.now()), note: '', illnessId: active()?.id || '' });
const openRec = e => openSheet('illrec', { draft: { ...e, tempC: e.tempC != null ? tempNum(e.tempC) : '', site: e.site || '', medName: e.medName || '', dose: e.dose || '', when: toInput(e.start), note: e.note || '' }, confirmDelete: false, ...mileState(e) });
// An illness saved before the "What is it?" box: its old name goes on the box's first line, the old note below it.
const boxText = i => { const n = (i.name || '').trim(), t = (i.note || '').trim(), auto = !n || n === 'Unwell' || n === illTitle(t, i.symptoms || []);
  return auto ? t : t ? `${n}\n${t}` : n; };
const openIll = i => openSheet('ill', { draft: { ...i, symptoms: [...(i.symptoms || [])], note: boxText(i), endDay: i.endDay || '' }, confirmDelete: false, ...mileState(i) });

export default {
  id: 'illness', name: 'Illness', emoji: '🤒', group: 'Health', defaultOn: true,
  about: 'When the baby is unwell: temperatures and medicines given, in one place.',
  owns: e => e.type === 'illness',
  filter: ['illness', '🤒 Illness', 63],
  describe: e => ({ ic: recIcon(e), what: recWhat(e) }),
  openRecord: e => (openRec(e), true),
  health: card,
  card: todayCard,
  hand, quick, cardRow,
  watch: () => [db.watchCol('illnesses', ({ list }) => { S.illnesses = list; render(); }), db.watchType('illness', ({ list }) => { S.illnessRecs = list; render(); })],
  views: { illness: renderPage },
  sheets: { ill: { body: illBody, keep: illKeep }, illrec: { body: recBody, keep: recKeep } },
  actions: {
    addill: () => openSheet('ill', { draft: { id: db.newItemId('illnesses'), isNew: true, name: '', symptoms: [], startDay: today(), endDay: '', note: '' }, confirmDelete: false }),
    saveill: () => illSave(),
    illend: () => {
      const ill = active(); if (!ill) return;
      db.saveItem('illnesses', ill.id, { endDay: today() });
      toast(`${ill.name} ended. Hope everyone sleeps well tonight`, [{ label: 'Undo', fn: () => db.saveItem('illnesses', ill.id, { endDay: '' }) }]);
    },
    delill: () => {
      if (!S.sheet.confirmDelete) { illKeep(); S.sheet.confirmDelete = true; return drawSheet(); }
      const { id, name } = S.sheet.draft;
      db.saveItem('illnesses', id, { deleted: true }); closeSheet();
      toast(`${name} deleted (its temperatures and medicines stay in Reports)`, [{ label: 'Undo', fn: () => db.saveItem('illnesses', id, { deleted: false }) }]);
    },
    addtemp: () => openSheet('illrec', { draft: newRec('temp'), confirmDelete: false }),
    // From inside an illness card: save it first, then add a temperature or medicine to it (on its last day if it's over).
    illaddtemp: () => recFor('temp'),
    illaddmed: () => recFor('med'),
    iladdsym: () => addSym(),
    addmedgiven: () => openSheet('illrec', { draft: newRec('med'), confirmDelete: false }),
    saveillrec: () => recSave(),
    delillrec: () => {
      if (!S.sheet.confirmDelete) { recKeep(); S.sheet.confirmDelete = true; return drawSheet(); }
      const { id } = S.sheet.draft;
      db.saveEntry(id, { deleted: true }); closeSheet();
      toast('Deleted', [{ label: 'Undo', fn: () => db.saveEntry(id, { deleted: false }) }]);
    },
  },
  input(ev) {
    if (ev.target.id !== 'ir-med' || !$('#ir-allergy')) return false;
    $('#ir-allergy').innerHTML = allergyWarn(ev.target.value);
    return true;
  },
  tap(ds) {
    if (ds.iltemp != null) { illKeep(); S.sheet.draft.tempEveryH = +ds.iltemp; drawSheet(); return true; }
    if (ds.ilevery != null) { recKeep(); S.sheet.draft.everyH = S.sheet.draft.everyH === +ds.ilevery ? null : +ds.ilevery; drawSheet(); return true; }
    if (ds.ilsym === 'other') { illKeep(); S.sheet.otherOpen = !S.sheet.otherOpen; drawSheet(); $('#il-other')?.focus(); return true; }
    if (ds.ilsym) { illKeep(); const s = S.sheet.draft.symptoms; S.sheet.draft.symptoms = s.includes(ds.ilsym) ? s.filter(x => x !== ds.ilsym) : [...s, ds.ilsym]; drawSheet(); return true; }
    if (ds.irsite) { recKeep(); S.sheet.draft.site = S.illSite = ds.irsite; drawSheet(); return true; }
    if (ds.irmed) { recKeep(); S.sheet.draft.medName = ds.irmed; drawSheet(); return true; }
    if (ds.illedit) { const i = illnesses().find(x => x.id === ds.illedit); if (i) openIll(i); return true; }
    if (ds.illrec) { const e = records().find(x => x.id === ds.illrec); if (e) openRec(e); return true; }
    return false;
  },
};
