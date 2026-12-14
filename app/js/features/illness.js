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
import { items as cabinetItems, status as medStatus, addMedicine } from './cabinet.js';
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
    ${timingHtml(ts)}${t && now - t.start < L.DAY && callAdvice(t.tempC, now) ? `<div class="ill-warn red">${esc(callAdvice(t.tempC, now))}</div>` : ''}
    <div class="ill-acts"><button class="btn" data-act="addtemp">🌡️ Temp</button><button class="btn" data-act="addmedgiven">💊 Medicine</button></div></div>` };
}

// ---------- Page (Dec 13: same style as Doctor visits) ----------
// The active illness is one big Card (amber stripe, "Day 2") with its parts: 🌡️ Temperatures (last, highest, a small
// line), 💊 Medicines (last given, next OK at, doses today), 🍼 Drinking (feeds and wet diapers in the last 24 h against a
// normal day before it started), 📝 Notes. Quick checks (outside an illness) are grouped by day; past illnesses by month,
// folded until tapped.

// "When to call the doctor" by age (NHS): under 3 months 38 °C or more = call now; 3 to 6 months 39 °C or more = call.
// General guidance, not a diagnosis. No birth date: treated as under 3 months, to be safe.
function under6Months(now = Date.now(), birth = S.baby?.birth) {
  if (!birth) return true;
  const d = new Date(`${birth}T00:00`); d.setMonth(d.getMonth() + 6);
  return now < d.getTime();
}
export function callAdvice(c, now = Date.now()) {
  if (c == null) return '';
  if (c >= FEVER_C && under3Months(now)) return `Under 3 months with ${feverText()} or more: call your pediatrician now.`;
  if (c >= 39 && under6Months(now)) return `3 to 6 months with ${tempNum(39)} ${tempUnit()} or more: call your pediatrician.`;
  return '';
}
const pediatrician = () => (S.contacts || []).find(c => !c.deleted && c.role === 'Pediatrician' && c.phone) || null;
const callBtn = () => { const p = pediatrician(); return p ? `<a class="btn vx-call" href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">📞 Call ${esc(p.name)}</a>` : ''; };
function callBanner(t, now) {
  const adv = t && now - t.start < L.DAY ? callAdvice(t.tempC, now) : '';
  return adv ? `<div class="vx-part ill-call"><b>${esc(adv)}</b>${callBtn() || '<small>Add your pediatrician in Contacts for a Call button.</small>'}</div>` : '';
}

// Feeds and wet diapers in the last 24 h, against the average day before the illness started (days kept on the phone).
export function drinking(ill, list = S.entries, now = Date.now()) {
  const last = L.dayTotals(list, now - L.DAY, now, now), start = new Date(`${ill.startDay}T00:00`).getTime();
  const days = []; for (let from = L.startOfDay(start - 2 * L.HOUR); from >= L.startOfDay(now) - 8 * L.DAY && days.length < 7; from = L.startOfDay(from - 2 * L.HOUR)) {
    const t = L.dayTotals(list, from, L.nextDay(from), now); if (t.feeds) days.push(t); }
  const base = days.length >= 2 ? { feeds: Math.round(days.reduce((a, t) => a + t.feeds, 0) / days.length), wet: Math.round(days.reduce((a, t) => a + t.wet, 0) / days.length) } : null;
  const low = !!base && ((base.feeds && last.feeds < base.feeds * 0.75) || (base.wet && last.wet < base.wet * 0.75));
  return { feeds: last.feeds, wet: last.wet, base, low };
}

// A small line of the temperatures (oldest left), the fever line dashed.
function spark(temps) {
  if (temps.length < 2) return '';
  const w = 300, h = 54, lo = Math.min(36, ...temps.map(e => e.tempC)), hi = Math.max(39.5, ...temps.map(e => e.tempC));
  const x = i => 4 + i * (w - 8) / (temps.length - 1), y = c => h - 4 - (c - lo) / (hi - lo) * (h - 8);
  return `<svg class="ill-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="${w}" y1="${y(FEVER_C)}" y2="${y(FEVER_C)}" class="fl"/>
    <polyline points="${temps.map((e, i) => `${x(i)},${y(e.tempC)}`).join(' ')}"/>${temps.map((e, i) => `<circle cx="${x(i)}" cy="${y(e.tempC)}" r="3.5" class="${isFever(e.tempC) ? 'f' : ''}"/>`).join('')}</svg>`;
}
const vpart = (icon, title, right, inner, cls = '') => `<div class="vx-part ${cls}"><div class="vx-ph">${icon} ${title}${right ? `<span class="r">${right}</span>` : ''}</div>${inner}</div>`;
// Records grouped by day: "Today", "Yesterday", "Dec 8".
function byDay(recs) {
  const groups = []; for (const e of recs) { const d = dayOf(e.start); (groups.at(-1)?.[0] === d ? groups.at(-1)[1] : (groups.push([d, []]), groups.at(-1)[1])).push(e); }
  const label = d => { const n = -daysFromNow(new Date(`${d}T12:00`).getTime(), Date.now()); return n === 0 ? 'Today' : n === 1 ? 'Yesterday' : dateText(new Date(`${d}T12:00`).getTime(), false); };
  return groups.map(([d, es]) => `<div class="vx-month">${esc(label(d))}</div><div class="vx-box">${es.map(e => `<button class="ill-row ${e.kind === 'temp' && isFever(e.tempC) ? 'fever' : ''}" data-illrec="${e.id}"><span class="ic">${recIcon(e)}</span>
    <span class="t">${esc(recWhat(e))}${e.note ? `<small>${esc(e.note)}</small>` : ''}</span><span class="tm">${esc(clock(e.start))}</span></button>`).join('')}</div>`).join('');
}
function activeCard(ill, now) {
  const recs = recordsOf(ill.id), temps = recs.filter(e => e.kind === 'temp' && e.tempC != null), t = temps[0] || null, ts = timings(ill, S.entries, now);
  const peak = temps.length ? Math.max(...temps.map(e => e.tempC)) : null, n = dayNum(ill, now);
  const meds = [...new Map(recs.filter(e => e.kind === 'med').map(e => [e.medName, e])).values()]; // last dose of each medicine
  const today0 = L.startOfDay(now), dr = drinking(ill, S.entries, now), check = ts.find(x => !x.med);
  return `<div class="vx k-ill hero">
    <button class="vx-h" data-illedit="${ill.id}"><span class="vx-ic">🤒</span><span class="m"><b>${esc(ill.name)}</b>
      <small>since ${esc(dateText(new Date(`${ill.startDay}T12:00`).getTime(), false))}</small>
      ${ill.symptoms?.length ? `<span class="vx-mini">${ill.symptoms.map(s => `<span>${esc(symName(s))}</span>`).join('')}</span>` : ''}</span>
      <span class="vx-big"><small>Day</small><b>${n}</b></span></button>
    ${callBanner(t, now)}
    ${vpart('🌡️', 'Temperature', peak != null && temps.length > 1 ? `highest ${esc(tempText(peak))}` : '',
      t ? `<div class="ill-now ${isFever(t.tempC) ? 'fever' : ''}"><b>${esc(tempText(t.tempC))}</b><span>${esc(clock(t.start))}${t.site ? ` · ${esc(siteName(t.site))}` : ''}${dayOf(t.start) !== dayOf(now) ? ` · ${esc(dateText(t.start, false))}` : ''}</span></div>${spark(temps.slice(0, 12).reverse())}` : '<small class="muted">No temperature yet.</small>',
      '') }
    ${check ? `<div class="ill-time vx-tline ${check.due ? 'due' : ''}">${esc(check.text)}</div>` : ''}
    ${meds.length ? vpart('💊', 'Medicines', '', meds.map(m => { const tm = ts.find(x => x.med === m.medName), today = recs.filter(e => e.kind === 'med' && e.medName === m.medName && e.start >= today0).length;
      return `<div class="ill-medrow ${tm?.due ? 'due' : ''}"><span class="t">${esc(m.medName)}${m.dose ? ` · ${esc(m.dose)}` : ''}<small>last given ${esc(sinceText(m.start))} · ${today} today</small></span>${tm ? `<span class="nx">${esc(tm.short)}</span>` : ''}</div>`; }).join('')) : ''}
    ${vpart('🍼', 'Drinking', 'last 24 h', `<div class="ill-drink ${dr.low ? 'low' : ''}"><span><b>${dr.feeds}</b> feeds${dr.base ? ` <small>usual ${dr.base.feeds}</small>` : ''}</span><span><b>${dr.wet}</b> wet diapers${dr.base ? ` <small>usual ${dr.base.wet}</small>` : ''}</span></div>
      ${dr.low ? '<div class="ill-time due">Fewer than usual. Offer feeds more often, and call your pediatrician if wet diapers keep dropping.</div>' : ''}`)}
    ${ill.note ? vpart('📝', 'Notes', '', `<div class="vx-note">${esc(ill.note)}</div>`) : ''}
    <div class="vx-part vx-btns"><button class="btn" data-act="addtemp">🌡️ Temperature</button><button class="btn" data-act="addmedgiven">💊 Medicine</button></div>
    <div class="vx-part"><button class="btn wide ill-end" data-act="illend">Better now: end this illness</button></div>
  </div>`;
}
function pastCard(i) {
  const open = !!(S.illOpen ||= {})[i.id], r = recordsOf(i.id), temps = r.filter(e => e.kind === 'temp' && e.tempC != null);
  const peak = temps.length ? Math.max(...temps.map(e => e.tempC)) : null, meds = [...new Set(r.filter(e => e.kind === 'med').map(e => e.medName))];
  const days = Math.round((new Date(`${i.endDay}T12:00`) - new Date(`${i.startDay}T12:00`)) / L.DAY) + 1;
  const from = new Date(`${i.startDay}T12:00`).getTime();
  return `<div class="vx k-ill ${open ? 'open' : ''}"><button class="vx-h" data-illopen="${i.id}" aria-expanded="${open}"><span class="vx-ic">🤒</span><span class="m"><b>${esc(i.name)}</b>
      <small>${esc(dateText(from, false))} · ${days} day${days === 1 ? '' : 's'}</small>
      ${open ? '' : `<span class="vx-mini">${[peak != null && `🌡️ highest ${esc(tempText(peak))}`, meds.length && `💊 ${meds.map(esc).join(', ')}`, i.askDoc && '🩺'].filter(Boolean).map(x => `<span>${x}</span>`).join('')}</span>`}</span>
      <span class="chev">${open ? '▴' : '▾'}</span></button>
    ${open ? `${i.symptoms?.length ? `<div class="vx-part"><span class="vx-mini">${i.symptoms.map(s => `<span>${esc(symName(s))}</span>`).join('')}</span></div>` : ''}
      ${temps.length ? vpart('🌡️', 'Temperatures', peak != null ? `highest ${esc(tempText(peak))}` : '', spark(temps.slice(0, 12).reverse()) + `<span class="vx-mini">${temps.slice(0, 8).map(e => `<span>${esc(tempText(e.tempC))} · ${esc(dateText(e.start, false))}</span>`).join('')}</span>`) : ''}
      ${meds.length ? vpart('💊', 'Medicines', '', `<span class="vx-mini">${meds.map(m => `<span>${esc(m)} · ${r.filter(e => e.medName === m).length}×</span>`).join('')}</span>`) : ''}
      ${i.note ? vpart('📝', 'Notes', '', `<div class="vx-note">${esc(i.note)}</div>`) : ''}
      <div class="vx-part vx-btns"><button class="btn" data-illedit="${i.id}">Open</button></div>` : ''}</div>`;
}
function renderPage(app) {
  const ill = active(), now = Date.now(), past = illnesses().filter(i => i.endDay);
  const taken = new Set(illnesses().flatMap(i => recordsOf(i.id).map(e => e.id))), loose = records().filter(e => !taken.has(e.id)).slice(0, 12); // outside every illness
  const months = []; for (const i of past) { const t = new Date(`${i.startDay}T12:00`), m = t.toLocaleDateString([], { month: 'long', ...(t.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) });
    (months.at(-1)?.[0] === m ? months.at(-1)[1] : (months.push([m, []]), months.at(-1)[1])).push(i); }
  const lt = lastTemp(loose);
  app.innerHTML = `<div class="screen vx-page" style="padding-bottom:40px">${pageTop('Illness', ill ? `${ill.name} · day ${dayNum(ill, now)}` : 'Nothing active', ill ? '' : 'addill')}
    ${ill ? `${activeCard(ill, now)}<div class="vx-sec">Temperatures and medicines</div>${byDay(recordsOf(ill.id)) || '<div class="empty">Nothing yet. Add a temperature or a medicine.</div>'}`
    : `<div class="vx-sec">Quick check</div>
      <div class="vx k-ill"><div class="vx-part vx-btns" style="border-top:0"><button class="btn" data-act="addtemp">🌡️ Temperature</button><button class="btn" data-act="addmedgiven">💊 Medicine</button></div>${callBanner(lt, now)}</div>
      ${loose.length ? `<div class="vx-sec">Quick checks</div>${byDay(loose)}` : ''}`}
    ${past.length ? `<div class="vx-sec">Past illnesses</div>${months.map(([m, is]) => `<div class="vx-month">${esc(m)}</div>${is.map(pastCard).join('')}`).join('')}` : ''}
    <p class="fine">${ill ? '' : 'When the baby is unwell, tap + to start an illness: the temperatures and medicines then group under it. '}A temperature of ${feverText()} or more shows amber. Call your pediatrician: under 3 months with ${feverText()} or more, 3 to 6 months with ${tempNum(39)} ${tempUnit()} or more. This is general guidance, not a diagnosis; always follow their advice on medicines and doses.</p>
  </div>`;
}

// ---------- Illness card (start / edit) ----------
// Its temperatures and medicines, one row each (inside the card).
function recRows(recs) {
  return recs.map(e => `<button class="row ill-rec ${e.kind === 'temp' && isFever(e.tempC) ? 'fever' : ''}" data-illrec="${e.id}"><span class="ic">${recIcon(e)}</span>
    <span class="main"><div class="what">${esc(recWhat(e))}</div>${e.note ? `<div class="note">${esc(e.note)}</div>` : ''}</span>
    <span class="time">${esc(clock(e.start))}<br><small>${esc(dateText(e.start, false))}</small></span></button>`).join('');
}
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

// A medicine typed that isn't in the cabinet: one quiet link to add it (never added by itself: a dose given at the
// clinic or from grandma's bottle isn't home stock).
const inCabinet = name => { const n = (name || '').trim().toLowerCase(); return !n || S.medicines.some(m => !m.deleted && m.name.trim().toLowerCase() === n); };
const notCab = name => (isOn('cabinet') && !inCabinet(name) ? `Not in the cabinet · <button class="ir-addcab" data-act="iraddcab">Add it ›</button>` : '');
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
      <div id="ir-notcab" class="ir-notcab">${notCab(d.medName)}</div>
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
  // A temperature over the line for the baby's age: the pop-up says so, with 📞 Call when the pediatrician has a number.
  const adv = more.kind === 'temp' && Date.now() - start < L.DAY ? callAdvice(more.tempC) : '', ped = adv && pediatrician();
  logEntry({ type: 'illness', start, end: start, note: d.note.trim(), askDoc, mile, more },
    { toastText: more.kind === 'temp' ? `${tempText(more.tempC)} saved${adv ? `. ${adv}` : ''}` : `${more.medName} given`,
      extra: () => (ped ? [{ label: '📞 Call', fn: () => { location.href = `tel:${ped.phone.replace(/[^\d+]/g, '')}`; } }] : []) });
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
    // "Not in the cabinet · Add it": Add medicine with the name filled in, then back to this card.
    iraddcab: () => { recKeep(); const here = S.sheet; addMedicine({ name: here.draft.medName.trim() }, { ...here, onMed: (id, name) => { here.draft.medName = name; } }); },
  },
  input(ev) {
    if (ev.target.id !== 'ir-med' || !$('#ir-allergy')) return false;
    $('#ir-allergy').innerHTML = allergyWarn(ev.target.value);
    if ($('#ir-notcab')) $('#ir-notcab').innerHTML = notCab(ev.target.value);
    return true;
  },
  tap(ds) {
    if (ds.illopen) { const o = S.illOpen ||= {}; o[ds.illopen] = !o[ds.illopen]; render(); return true; }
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
