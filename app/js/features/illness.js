// Illness: when the baby is unwell, one place for the temperatures taken and the medicines given.
//
// - An illness is an item in the "illnesses" collection: symptoms (list: SYMPTOMS keys, or typed ones from "Other"),
//   startDay and endDay ("YYYY-MM-DD"; endDay '' while it's still going), note (the "What is it?" box), name (its
//   title, worked out on save: the first words of the note, else the symptoms, else "Unwell"), askDoc, deleted,
//   plan (Dec 16, the Treatment: [{ medId, name, dose, everyH }], the medicines the pediatrician said to give for it).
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
import { S, $, esc, toast, closeSheet, drawSheet, openSheet, render, logEntry, clock, toInput, fromInput, askDocBox, readMile, mileState, hooks, timeChips, sheetStart, store, initials, confirmBox } from '../core.js';
import { today, dayOf, dateText, daysFromNow, agoText, allOf, chips, healthRow, pageTop, delBtn, hrow, qbtn, listRow, inDay } from './kit.js';
import { items as cabinetItems, status as medStatus, addMedicine, medById, useOf, USES, stockLine, latestRx, everyOf } from './cabinet.js';
import { isOn } from '../features.js';
import { matchMedicine } from './allergies.js';
import { defineOptions, opt } from '../opts.js';
import { listOption, shownItems } from '../ownlist.js';

export const SYMPTOMS = [['fever', 'Fever'], ['cough', 'Cough'], ['nose', 'Runny or blocked nose'], ['vomit', 'Vomiting'], ['diarrhoea', 'Diarrhoea'],
  ['rash', 'Rash'], ['feeding', 'Not feeding well'], ['fussy', 'Fussy'], ['sleepy', 'Very sleepy']];
export const SITES = [['armpit', 'Armpit'], ['ear', 'Ear'], ['forehead', 'Forehead'], ['rectal', 'Rectal']];
export const FEVER_C = 38; // the call-the-doctor line under 3 months: always 38 °C (AAP), whatever the setting
// Illness settings → Fever from (both phones): when a temperature turns amber. 38.0 °C by default.
export const feverC = () => +opt('illness', 'fever') || FEVER_C;
export const symName = k => SYMPTOMS.find(x => x[0] === k)?.[1] || k;
// Your own symptom chips (Illness settings → Extras, off): the list on the settings page (add, rename, hide, order).
const symptomChoices = () => (opt('illness', 'ownsym') ? shownItems('illness', 'sym').map(x => [x.v, x.l]) : SYMPTOMS);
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
// The illness a doctor visit is for: the one picked on the visit (illnessId; '' = none), else the illness going on
// that day, up to today (so visits logged before Dec 16 link by date too).
export function linkOf(v) {
  if (v.illnessId != null) return illnesses().some(i => i.id === v.illnessId) ? v.illnessId : '';
  if (v.start == null) return ''; // a visit still to book (no date) links only when picked (or booked from the illness)
  if (dayOf(v.start) > today()) return ''; // an appointment still to come links only when picked (or booked from the illness)
  if (v.kind !== 'sick') return ''; // a check-up, vaccines or other visit links only when picked on the visit
  return illnesses().find(i => inDays(i, v.start))?.id || '';
}
// Illnesses a visit on this day could be for: going on that day, or ended up to 14 days before.
export function illsNear(t) {
  const d = dayOf(t), lo = dayOf(t - 14 * L.DAY);
  return illnesses().filter(i => i.startDay <= d && (!i.endDay || i.endDay >= lo)).slice(0, 3);
}
export const lastTemp = recs => recs.find(e => e.kind === 'temp' && e.tempC != null) || null;
export const isFever = c => c != null && c >= feverC();
export const tempText = c => temp(c);
// The fever line in this phone's units: "38 °C" or "100.4 °F".
const feverText = () => `${tempNum(feverC())} ${tempUnit()}`;
const callText = () => `${tempNum(FEVER_C)} ${tempUnit()}`; // under 3 months: always 38 °C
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
// Give every chips + "Other": any whole number of hours (1–72) typed in a box under the chips. A typed number
// that isn't one of the chips shows on the Other chip ("Every 3 h").
const isStd = h => EVERY.some(([v]) => v === h);
function everyChips(h, attr, open) {
  const own = h && !isStd(h), on = open || own;
  return chips([...EVERY, ['other', own ? `Every ${h} h` : 'Other']], on ? 'other' : h, attr)
    + (on ? `<label class="field ev-other"><span>Every how many hours?</span><input id="ev-h" inputmode="numeric" maxlength="2" value="${own ? h : ''}" placeholder="e.g. 3" autocomplete="off"></label>` : '');
}
function everyTap(v) {
  const sh = S.sheet, d = sh.draft;
  if (v === 'other') { const on = sh.everyOpen || (d.everyH && !isStd(d.everyH)); sh.everyOpen = !on; if (on) d.everyH = null; else if (isStd(d.everyH)) d.everyH = null; drawSheet(); if (sh.everyOpen) $('#ev-h')?.focus(); return; }
  sh.everyOpen = false; d.everyH = d.everyH === +v ? null : +v; drawSheet();
}
const typedEvery = () => { const n = parseInt($('#ev-h')?.value, 10); return n >= 1 && n <= 72 ? n : null; };
export const TEMP_EVERY = [[0, 'Off'], [2, '2 h'], [4, '4 h']];
const lastEvery = name => records().filter(e => e.kind === 'med' && e.medName === name && e.everyH).sort((a, b) => b.start - a.start)[0]?.everyH || null;
// [{ text, due }] for the active illness: one line per medicine with an interval, then the temperature check.
export function timings(ill, list, now = Date.now()) {
  if (!ill) return [];
  const recs = recordsOf(ill.id, list), out = [], inPlan = new Set();
  const line = (name, at, extra) => (at <= now ? { due: true, med: name, short: 'can be given now', text: `💊 ${name} can be given now`, ...extra }
    : { due: false, med: name, short: `next at ${clock(at)}`, text: `💊 ${name} next at ${clock(at)}`, at, ...extra });
  // The Treatment first, in its order: not given yet = "can be given now".
  for (const p of planOf(ill)) {
    const name = planName(p), { last, h, at, done } = planNext(p, recs);
    recs.filter(e => isDose(p, e)).forEach(e => inPlan.add(e.medName)); inPlan.add(name);
    if (done) { const t = `finished · ${p.days} day${p.days === 1 ? '' : 's'} done`; out.push({ due: false, done: true, med: name, plan: p, last, short: t, text: `💊 ${name} ${t}` }); continue; }
    out.push(!last ? line(name, 0, { plan: p }) : h ? line(name, at, { plan: p, last }) : { due: false, med: name, plan: p, last, short: `given ${clock(last.start)}`, text: `💊 ${name} given ${clock(last.start)}` });
  }
  // A medicine outside the Treatment (an old record, or a one-off "Other medicine") has no timer: it shows on the
  // illness page as history only, with ＋ Add to treatment.
  if (ill.tempEveryH) {
    const t = lastTemp(recs), at = t ? t.start + ill.tempEveryH * L.HOUR : 0;
    out.push(!t || at <= now ? { due: true, text: '🌡️ Temperature check due' } : { due: false, text: `🌡️ Next check at ${clock(at)}` });
  }
  return out;
}
const timingHtml = ts => ts.map(x => (x.med ? `<div class="ill-time ${x.due ? 'due' : ''}"><span class="nm">💊 ${esc(x.med)}</span><span class="st">${esc(x.short)}</span></div>`
  : `<div class="ill-time ${x.due ? 'due' : ''}">${esc(x.text)}</div>`)).join('');

// ---------- Treatment (Dec 16) ----------
// The medicines the pediatrician said to give for this illness, each with its dose and Give every (4/6/8/12 h).
// Picked from the Medicine cabinet (medId; the name is kept too, for a cabinet item removed later). The 💊 Medicine
// button then gives these (ticks, doses filled in), and the card says when each one is next due. It stops with the
// illness ("Better now"). Daily vitamins stay in Supplements.
export const planOf = ill => (ill?.plan || []).filter(p => p && (p.medId || p.name));
export const planName = p => medById(p.medId)?.name || p.name || 'Medicine';
const isDose = (p, e) => e.kind === 'med' && ((p.medId && e.medId === p.medId) || e.medName === planName(p) || (p.name && e.medName === p.name));
// Its next dose: { last, h, at, end, done }. at = last dose + Give every (null: nothing given yet, or no interval).
// "For how long" (p.days, optional) counts from its first dose in this illness: once the next dose would fall after
// that, it's done and stops asking, even if the illness goes on.
export function planNext(p, recs) {
  const doses = recs.filter(e => isDose(p, e)).sort((a, b) => b.start - a.start);
  const last = doses[0] || null, h = p.everyH || last?.everyH || null;
  const end = p.days && doses.length ? doses.at(-1).start + p.days * L.DAY : null, at = last && h ? last.start + h * L.HOUR : null;
  // Half an interval of slack: doses drift later each day, and that must not add or drop the last one.
  return { last, h, at, end, done: end != null && (at != null ? at > end - h * L.HOUR / 2 : Date.now() >= end) };
}
export const DAYS = [[0, 'Until better'], [3, '3 days'], [5, '5 days'], [7, '7 days'], [10, '10 days']];
const planSub = p => [p.dose, p.everyH && `every ${p.everyH} h`, p.days && `for ${p.days} days`].filter(Boolean).join(' · ') || 'Add the dose';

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
// "Tue, Dec 15"
const sinceDay = ill => new Date(`${ill.startDay}T12:00`).toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
function todayCard({ list, now }) {
  const ill = active();
  if (!ill) return '';
  const t = lastTemp(recordsOf(ill.id, list)), fever = t && isFever(t.tempC), ts = timings(ill, list, now);
  // Full width while an illness is going: tap it for the page; 🌡️ and 💊 log from Today; amber when something is due.
  return { order: 5, html: `<div class="dc illcard ${ts.some(x => x.due) ? 'due' : ''}"><button class="ill-open" data-nav="illness">
      <span class="dc-e">🤒</span><span class="ill-mid"><span class="dc-t">${esc(ill.name)}</span><span class="dc-s">Day ${dayNum(ill, now)} · since ${esc(sinceDay(ill))}</span></span>
      <span class="ill-pill"><span class="dc-st ${fever ? 'fever' : 'ok'}">${t ? `🌡️ ${tempText(t.tempC)}` : 'No temp yet'}</span>${t ? `<small>at ${clock(t.start)}${dayOf(t.start) !== dayOf(now) ? ` · ${esc(dateText(t.start, false))}` : ''}</small>` : ''}</span></button>
    ${timingHtml(ts)}${(l => (l.length ? `<div class="ill-warn red">${esc(callWords(l, now))}</div>` : ''))(toCall(recordsOf(ill.id, list), now))}
    <div class="ill-acts"><button class="btn" data-act="addtemp">🌡️ Temp</button><button class="btn" data-act="illgive">💊 Medicine</button></div></div>` };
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
  if (c >= FEVER_C && under3Months(now)) return `Under 3 months with ${callText()} or more: call your pediatrician now.`;
  if (c >= 39 && under6Months(now)) return `3 to 6 months with ${tempNum(39)} ${tempUnit()} or more: call your pediatrician.`;
  return '';
}
// Temperatures of the last 24 h that need a call and that nobody has marked "✓ Called" yet, newest first. A lower reading
// afterwards doesn't take the line away: only ✓ Called does (on both phones), or a day going by.
const toCall = (recs, now) => recs.filter(e => e.kind === 'temp' && !e.deleted && !e.called && now - e.start < L.DAY && e.start <= now && callAdvice(e.tempC, now)).sort((a, b) => b.start - a.start);
const pediatrician = () => (S.contacts || []).find(c => !c.deleted && c.role === 'Pediatrician' && c.phone) || null;
const callBtn = () => { const p = pediatrician(); return p ? `<a class="btn vx-call" href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">📞 Call ${esc(p.name)}</a>` : ''; };
const calledBtn = l => `<button class="btn" data-ilcalled="${esc(l.map(e => e.id).join(','))}">✓ Called</button>`;
const callWords = (l, now) => `${S.babies?.length > 1 ? `${S.baby?.name || 'Baby'}: ` : ''}${tempText(l[0].tempC)} at ${clock(l[0].start)}. ${callAdvice(l[0].tempC, now)}`;
// The red line on Today, above anything due, like the poo colour line.
// plain = words only, for the pop-up.
export function callLine(now = Date.now(), plain = false) {
  const ill = isOn('illness') ? active() : null, l = ill ? toCall(recordsOf(ill.id, S.entries), now) : []; if (!l.length) return '';
  if (plain) return `<div class="ill-warn red due-call">${esc(callWords(l, now))}</div>`;
  const p = pediatrician();
  // How it clears (persona round 3: grandma logged a lower temperature and didn't know about ✓ Called).
  return `<div class="ill-warn red poo-warn due-call"><button class="call-t" data-nav="illness">${esc(callWords(l, now))}<small class="call-how">Tap ✓ Called once you've spoken to the doctor.</small></button>
    <span class="poo-btns">${p ? `<a class="btn" href="tel:${esc(p.phone.replace(/[^\d+]/g, ''))}">📞 Call</a>` : '<button class="btn" data-nav="contacts">📇 Contacts</button>'}${calledBtn(l)}</span></div>`;
}
function callBanner(recs, now) {
  const l = toCall(recs, now);
  return l.length ? `<div class="vx-part ill-call"><b>${esc(callWords(l, now))}</b><small class="call-how">Tap ✓ Called once you've spoken to the doctor.</small>${calledBtn(l)}${callBtn() || '<small>Add your pediatrician in Contacts for a Call button.</small>'}</div>` : '';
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
  return `<svg class="ill-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><line x1="0" x2="${w}" y1="${y(feverC())}" y2="${y(feverC())}" class="fl"/>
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
  const plan = planOf(ill), planned = new Set(recs.filter(e => plan.some(p => isDose(p, e))).map(e => e.id));
  const meds = [...new Map(recs.filter(e => e.kind === 'med' && !planned.has(e.id)).map(e => [e.medName, e])).values()]; // last dose of each other medicine
  const today0 = L.startOfDay(now), dr = drinking(ill, S.entries, now), check = ts.find(x => !x.med);
  return `<div class="vx k-ill hero">
    <button class="vx-h" data-illedit="${ill.id}"><span class="vx-ic">🤒</span><span class="m"><b>${esc(ill.name)}</b>
      <small>since ${esc(dateText(new Date(`${ill.startDay}T12:00`).getTime(), false))}</small>
      ${ill.symptoms?.length ? `<span class="vx-mini">${ill.symptoms.map(s => `<span>${esc(symName(s))}</span>`).join('')}</span>` : ''}</span>
      <span class="vx-big"><small>Day</small><b>${n}</b></span></button>
    ${callBanner(recs, now)}
    ${vpart('🌡️', 'Temperature', peak != null && temps.length > 1 ? `highest ${esc(tempText(peak))}` : '',
      t ? `<div class="ill-now ${isFever(t.tempC) ? 'fever' : ''}"><b>${esc(tempText(t.tempC))}</b><span>${esc(clock(t.start))}${t.site ? ` · ${esc(siteName(t.site))}` : ''}${dayOf(t.start) !== dayOf(now) ? ` · ${esc(dateText(t.start, false))}` : ''}</span></div>${spark(temps.slice(0, 12).reverse())}` : '<small class="muted">No temperature yet.</small>',
      '') }
    ${check ? `<div class="ill-time vx-tline ${check.due ? 'due' : ''}">${esc(check.text)}</div>` : ''}
    ${vpart('💊', 'Treatment', plan.length ? `<button class="ill-editplan" data-illedit="${ill.id}">Edit plan</button>` : '', plan.length ? plan.map(p => {
      const tm = ts.find(x => x.plan === p), doses = recs.filter(e => isDose(p, e)), today = doses.filter(e => e.start >= today0).length, last = doses.sort((a, b) => b.start - a.start)[0];
      return `<div class="ill-medrow ${tm?.due ? 'due' : ''}"><span class="t">${esc(planName(p))}${p.dose ? ` · ${esc(p.dose)}` : ''}${p.rxFrom ? rxChip(p.rxFrom) : ''}<small>${[p.everyH && `every ${p.everyH} h`, last ? `last ${clock(last.start)}${dayOf(last.start) !== dayOf(now) ? ` ${dateText(last.start, false)}` : ''}` : 'not given yet', `${today} today`].filter(Boolean).map(esc).join(' · ')}</small></span>${tm ? `<span class="nx">${esc(tm.short.replace('next at ', 'next '))}</span>` : ''}</div>`; }).join('')
      : '<p class="ill-empty">No medicines planned yet. Add what the doctor said to give, from the cabinet or new.</p><button class="ill-addln" data-act="ilplanquick">＋ Add a medicine</button>')}
    ${visitsPart(ill)}
    ${meds.length ? vpart('💊', plan.length ? 'Other medicines' : 'Medicines', '', meds.map(m => { const tm = ts.find(x => x.med === m.medName), today = recs.filter(e => e.kind === 'med' && e.medName === m.medName && e.start >= today0).length;
      const n = recs.filter(e => e.kind === 'med' && e.medName === m.medName).length;
      return `<div class="ill-medrow ill-other"><span class="t">${esc(m.medName)}${m.dose ? ` · ${esc(m.dose)}` : ''}<small>given ${esc(dateText(m.start, false))} at ${esc(clock(m.start))}${n > 1 ? ` · ${n} times` : ''}</small></span><button class="ill-toplan" data-iltoplan="${esc(m.medName)}">＋ Add to treatment</button></div>`; }).join('')) : ''}
    ${vpart('🍼', 'Drinking', 'last 24 h', `<div class="ill-drink ${dr.low ? 'low' : ''}"><span><b>${dr.feeds}</b> feeds${dr.base ? ` <small>usual ${dr.base.feeds}</small>` : ''}</span><span><b>${dr.wet}</b> wet diapers${dr.base ? ` <small>usual ${dr.base.wet}</small>` : ''}</span></div>
      ${dr.low ? '<div class="ill-time due">Fewer than usual. Offer feeds more often, and call your pediatrician if wet diapers keep dropping.</div>' : ''}`)}
    ${ill.note ? vpart('📝', 'Notes', '', `<div class="vx-note">${esc(ill.note)}</div>`) : ''}
    <div class="vx-part vx-btns"><button class="btn" data-act="addtemp">🌡️ Temperature</button><button class="btn" data-act="illgive">💊 Medicine</button></div>
    <div class="vx-part"><button class="btn wide ill-end" data-act="illend">Better now: end this illness</button></div>
  </div>`;
}
// 🩺 Doctor visits (Dec 16): the visits linked to this illness (visit.illnessId: set by itself when a visit is dated
// while it's going, changeable on the visit). What the doctor said (visit notes), what they prescribed; tap = the visit.
// ＋ Book opens a new appointment card, already a Sick visit for this illness (Doctor visits handles it).
const shortDate = t => new Date(t).toLocaleDateString([], { month: 'short', day: 'numeric' });
const visitsOf = ill => allOf('visit', S.entries, S.visits || []).filter(v => linkOf(v) === ill.id).sort((a, b) => (a.start ?? Infinity) - (b.start ?? Infinity));
const rxChip = id => { const v = (S.visits || []).find(x => x.id === id); return v ? `<span class="tp-tag">🩺 ${esc(shortDate(v.start))}</span>` : ''; };
function visitsPart(ill) {
  if (!isOn('visits')) return '';
  const vs = visitsOf(ill), now = Date.now();
  return vpart('🩺', 'Doctor visits', `<button class="vx-link" data-act="illbook">＋ Book</button>`, vs.length ? vs.map(v => {
    const rx = (v.rx || []).filter(r => r && r.name).map(r => r.name), when = v.start == null ? 'To book' : `${dayOf(v.start) === dayOf(now) ? 'Today' : dateText(v.start, false)}${v.time ? ` ${clock(v.start)}` : ''}`;
    return `<button class="ill-visit" data-visit="${v.id}"><span class="ic">${v.kind === 'sick' ? '🤒' : '🩺'}</span><span class="m"><b>${esc(v.title || 'Doctor visit')}</b>
      <small>${esc([v.start > now && !v.done ? `${when} · coming up` : when, v.doctor].filter(Boolean).join(' · '))}</small>
      ${v.note ? `<span class="said">“${esc(v.note)}”</span>` : ''}${rx.length ? `<small>💊 Prescribed: ${esc(rx.join(', '))}</small>` : ''}</span><span class="chev">›</span></button>`; }).join('')
    : '<p class="ill-empty">No visit for this illness yet.</p>');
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
// Past illnesses fold away (Dec 16, Sergio): closed by default, remembered per phone.
const pastOpen = () => store.get('illPast') === '1';
function renderPage(app) {
  const ill = active(), now = Date.now(), past = illnesses().filter(i => i.endDay);
  const taken = new Set(illnesses().flatMap(i => recordsOf(i.id).map(e => e.id))), loose = records().filter(e => !taken.has(e.id)).slice(0, 12); // outside every illness
  const months = []; for (const i of past) { const t = new Date(`${i.startDay}T12:00`), m = t.toLocaleDateString([], { month: 'long', ...(t.getFullYear() !== new Date(now).getFullYear() ? { year: 'numeric' } : {}) });
    (months.at(-1)?.[0] === m ? months.at(-1)[1] : (months.push([m, []]), months.at(-1)[1])).push(i); }
  app.innerHTML = `<div class="screen vx-page" style="padding-bottom:40px">${pageTop('Illness', ill ? `${ill.name} · day ${dayNum(ill, now)}` : 'Nothing active', ill ? '' : 'addill')}
    ${ill ? `${activeCard(ill, now)}<div class="vx-sec">Temperatures and medicines</div>${byDay(recordsOf(ill.id)) || '<div class="empty">Nothing yet. Add a temperature or a medicine.</div>'}`
    : `<div class="vx-sec">Quick check</div>
      <div class="vx k-ill"><div class="vx-part vx-btns" style="border-top:0"><button class="btn" data-act="addtemp">🌡️ Temperature</button><button class="btn" data-act="addmedgiven">💊 Medicine</button></div>${callBanner(loose, now)}</div>
      ${loose.length ? `<div class="vx-sec">Quick checks</div>${byDay(loose)}` : ''}`}
    ${past.length ? `<button class="vfold vx-sec vx-fold ill-pastfold" data-illpastfold="1" aria-expanded="${pastOpen()}"><b>Past illnesses</b><small>${past.length} · last ${esc(shortDate(new Date(`${past[0].startDay}T12:00`).getTime()))}</small><span class="chev">${pastOpen() ? '▴' : '▾'}</span></button>
      ${pastOpen() ? months.map(([m, is]) => `<div class="vx-month">${esc(m)}</div>${is.map(pastCard).join('')}`).join('') : ''}` : ''}
    <p class="fine">${ill ? '' : 'When the baby is unwell, tap + to start an illness: the temperatures and medicines then group under it. '}A temperature of ${feverText()} or more shows amber. Call your pediatrician: under 3 months with ${callText()} or more, 3 to 6 months with ${tempNum(39)} ${tempUnit()} or more. This is general guidance, not a diagnosis; always follow their advice on medicines and doses.</p>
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
  const base = symptomChoices(), custom = d.symptoms.filter(k => !base.some(x => x[0] === k));
  return `<div class="sheet-title"><h2>${d.isNew ? 'Start an illness' : 'Edit illness'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <div class="flabel">Symptoms</div>${chips([...base, ...custom.map(k => [k, symName(k)]), ['other', '+ Other']], d.symptoms, 'ilsym')}
    ${S.sheet.otherOpen ? `<div class="so-add"><input id="il-other" placeholder="Which symptom?" autocomplete="off" enterkeyhint="done"><button class="btn" data-act="iladdsym">Add</button></div>` : ''}
    <div class="two"><label class="field"><span>Started</span><input type="date" id="il-start" value="${esc(d.startDay)}"></label>
      <label class="field"><span>Ended</span><input type="date" id="il-end" value="${esc(d.endDay)}"></label></div>
    ${d.endDay ? '' : `<div class="flabel">Check temperature every</div>${chips(TEMP_EVERY, d.tempEveryH || 0, 'iltemp')}`}
    <div class="flabel">💊 Treatment <small class="muted">(as your pediatrician said)</small></div>
    ${(d.plan || []).map((p, i) => `<button class="tp-row" data-ilplan="${i}"><span class="ic">🧴</span><span class="m"><b>${esc(planName(p))}</b><small>${esc(planSub(p))}</small></span><span class="chev">›</span></button>`).join('')}
    <button class="tp-add" data-act="ilplanadd">＋ Add a medicine</button>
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
  const note = d.note.trim(), fields = { name: illTitle(note, d.symptoms), symptoms: d.symptoms, plan: (d.plan || []).map(p => ({ ...p, medId: p.medId || '', name: p.name || '', dose: p.dose || '', everyH: p.everyH || null })), tempEveryH: d.tempEveryH || 0, startDay: d.startDay || today(), endDay: d.endDay || '', note, askDoc: !!d.askDoc, deleted: false };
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
  const noteOpen = d.id || S.sheet.noteOpen || d.note || d.askDoc;
  return `<div class="sheet-title"><h2>${d.id ? `Edit ${temp ? 'temperature' : 'medicine'}` : temp ? 'Check temperature' : 'Add medicine'}</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    ${ill ? `<div class="fine" style="margin-top:0">For: <b>${esc(ill.name)}</b></div>` : ''}
    ${temp ? `<label class="field"><span>Temperature (${tempUnit()})</span><input id="ir-temp" inputmode="decimal" autocomplete="off" value="${esc(d.tempC ?? '')}" placeholder="e.g. ${tempNum(37.8)}"></label>
      <div class="flabel">Measured at</div>${chips(SITES, d.site, 'irsite')}`
    : `<label class="field"><span>Medicine</span><input id="ir-med" value="${esc(d.medName)}" list="ir-meds" placeholder="${names.length ? 'Pick or type a name' : 'e.g. Paracetamol'}" autocomplete="off">
        <datalist id="ir-meds">${names.map(n => `<option value="${esc(n)}">`).join('')}</datalist></label>
      ${names.length ? chips(names.slice(0, 6).map(n => [n, n]), d.medName, 'irmed') : ''}
      <div id="ir-notcab" class="ir-notcab">${notCab(d.medName)}</div>
      <div id="ir-allergy">${allergyWarn(d.medName)}</div>
      <label class="field"><span>Dose given</span><input id="ir-dose" value="${esc(d.dose)}" placeholder="e.g. 2.5 ml" autocomplete="off"></label>
      <div class="flabel">Give every <small class="muted">(as your pediatrician said)</small></div>${everyChips(d.everyH ?? lastEvery(d.medName), 'ilevery', S.sheet.everyOpen)}`}
    <label class="field"><span>When</span><input type="datetime-local" id="ir-when" value="${esc(d.when)}"></label>
    ${noteOpen ? `<label class="field"><span>Note (optional)</span><textarea id="ir-note" placeholder="${temp ? 'e.g. after the bath' : 'e.g. as the doctor said'}">${esc(d.note)}</textarea></label>${askDocBox(d.askDoc, { noteId: 'ir-note' })}`
      : '<button class="notebtn" data-act="irnote">+ Add a note</button>'}
    <div class="btn-row">${d.id ? delBtn('delillrec', S.sheet.confirmDelete) : ''}<button class="btn primary" data-act="saveillrec">Save</button></div>`;
}
function recKeep() {
  const d = S.sheet?.draft;
  if (!d || !$('#ir-when')) return;
  if (d.kind === 'temp') d.tempC = $('#ir-temp').value; else { d.medName = $('#ir-med').value; d.dose = $('#ir-dose').value; }
  if ($('#ev-h')) d.everyH = typedEvery();
  d.when = $('#ir-when').value; if ($('#ir-note')) { d.note = $('#ir-note').value; d.askDoc = !!$('#askdoc')?.checked; }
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
  if (more.kind === 'med' && !d.id && !d.sure) {
    const near = tooEarly(more.medName, records().filter(e => e.kind === 'med' && e.medName === more.medName), more.everyH, start);
    if (near) return askEarly([near], () => { d.sure = true; recSave(); });
  }
  if (more.kind === 'temp' && d.id && records().find(e => e.id === d.id)?.tempC !== more.tempC) more.called = false; // a corrected number counts anew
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
// ---------- Treatment: pick a medicine, then its dose and Give every ----------
// Cards on top of the Edit illness card (back = that card); the plan is saved with the illness (its Save).
function planPickBody() {
  const sh = S.sheet, plan = sh.back.draft.plan || [], cur = sh.idx >= 0 ? plan[sh.idx]?.medId : null;
  const taken = new Set(plan.map(p => p.medId).filter(id => id && id !== cur)), list = cabinetItems();
  const row = m => { const exp = medStatus(m) === 'expired', off = exp || taken.has(m.id), warn = matchMedicine(m.name);
    return `<button class="li sup-pick ${off ? 'off' : ''}" ${off ? 'disabled' : `data-ilpick="${m.id}"`}><span class="m"><b>${warn ? '⚠️ ' : ''}${esc(m.name)}</b>
      <small class="${exp ? 'sup-warn' : ''}">${esc(taken.has(m.id) ? 'Already in this treatment' : stockLine(m) || 'In the cabinet')}</small></span>${off ? '' : '<span class="chev">›</span>'}</button>`; };
  return `<div class="sheet-title"><h2>Pick from the cabinet</h2><button class="iconbtn" data-act="ilplanback" aria-label="Close">✕</button></div>
    <div class="list sup-picks">${USES.map(([k, label, ic]) => { const ms = list.filter(m => useOf(m) === k); return ms.length ? `<div class="section-label tp-grp">${ic} ${esc(label)}</div>${ms.map(row).join('')}` : ''; }).join('')
      || '<div class="empty">The cabinet is empty. Add the medicine first.</div>'}
      <button class="li sup-pick sup-newmed" data-act="ilplannew"><span class="m"><b>＋ New medicine</b></span></button></div>
    <p class="fine">＋ New medicine adds it to the Medicine cabinet, then comes back here.</p>`;
}
const rxTag = id => { const v = (S.visits || []).find(x => x.id === id);
  return v ? `<div class="from-tag">🩺 Filled in from ${esc(v.title || 'a doctor visit')} · ${esc(new Date(v.start).toLocaleDateString([], { month: 'short', day: 'numeric' }))}</div>` : ''; };
function planMedBody() {
  const sh = S.sheet, d = sh.draft, m = medById(d.medId), ill = sh.back.draft, allergy = allergyWarn(m?.name || d.name);
  const top = d.medId || isOn('cabinet')
    ? `<div class="sup-medbox"><span class="ic">🧴</span><span class="m"><b>${esc(m?.name || d.name || 'Pick a medicine')}</b><small>${esc(m ? stockLine(m) || 'In the Medicine cabinet' : d.medId ? 'In the Medicine cabinet' : 'Not in the cabinet')}</small></span>
        <button class="sup-change" data-act="ilplanchange">Change</button></div>`
    : `<label class="field"><span>Medicine</span><input id="tp-name" value="${esc(d.name)}" placeholder="e.g. Paracetamol" autocomplete="off"></label>`;
  return `<div class="sheet-title"><h2>${sh.idx >= 0 ? 'Edit treatment' : 'Add to treatment'}</h2><button class="iconbtn" data-act="ilplanback" aria-label="Close">✕</button></div>
    ${ill.name || ill.note ? `<div class="fine" style="margin-top:0">For: <b>${esc(illTitle(ill.note || '', ill.symptoms || []))}</b></div>` : ''}
    ${top}${d.rxFrom ? rxTag(d.rxFrom) : ''}${m?.note ? `<div class="fine">Cabinet note: ${esc(m.note)}</div>` : ''}${allergy}
    <label class="field"><span>Dose</span><input id="tp-dose" value="${esc(d.dose)}" placeholder="e.g. 2.5 ml" autocomplete="off"></label>
    <div class="flabel">Give every <small class="muted">(as your pediatrician said)</small></div>${everyChips(d.everyH, 'ilpevery', S.sheet.everyOpen)}
    <div class="flabel">For how long <small class="muted">(from the first dose)</small></div>${chips([...DAYS, ...(d.days && !DAYS.some(([v]) => v === d.days) ? [[d.days, `${d.days} days`]] : [])], d.days || 0, 'ilpdays')}
    <label class="check"><input type="checkbox" id="tp-remind" ${d.remind === false ? '' : 'checked'}><span>🔔 Remind us when the next dose can be given</span></label>
    <p class="fine">It stays with this illness and stops when you tap Better now, or after the days above. Untick 🔔 for a medicine given only when needed. Daily vitamins go in Supplements.</p>
    <div class="btn-row">${sh.idx >= 0 ? '<button class="dellink" data-act="ilplandel">Remove</button>' : ''}<button class="btn primary" data-act="ilplansave">${sh.idx >= 0 ? 'Save' : 'Add to treatment'}</button></div>`;
}
function planMedKeep() {
  const d = S.sheet?.draft; if (!d || !$('#tp-dose')) return;
  d.dose = $('#tp-dose').value; if ($('#tp-name')) d.name = $('#tp-name').value;
  if ($('#ev-h')) d.everyH = typedEvery();
  if ($('#tp-remind')) d.remind = $('#tp-remind').checked;
}
// What the doctor said at the newest visit that prescribed it fills in the dose and Give every (times of day count:
// Morning + Night = every 12 h); otherwise the last dose given of this medicine does.
function planDraft(medId, name, keep = {}) {
  const last = records().filter(e => e.kind === 'med' && ((medId && e.medId === medId) || (name && e.medName === name))).sort((a, b) => b.start - a.start)[0];
  const rx = latestRx(medId), h = rx?.r.how;
  const fromRx = rx && keep.dose == null && keep.everyH == null ? { rxFrom: rx.v.id } : {};
  return { medId, name, dose: keep.dose ?? (h?.dose || last?.dose) ?? '', everyH: keep.everyH ?? everyOf(h) ?? last?.everyH ?? lastEvery(name) ?? null, ...fromRx,
    days: keep.days ?? (h?.days || 0), remind: keep.remind ?? !h?.whenNeeded, needed: keep.needed ?? !!h?.whenNeeded }; // needed: only when needed (from the doctor's how)
}
function planPick(back, idx, medId, keep) {
  const m = medById(medId) || S.medicines.find(x => x.id === medId);
  S.sheet = { kind: 'illplanmed', back, idx, draft: { ...(idx >= 0 ? back.draft.plan[idx] : {}), ...planDraft(medId, m?.name || keep?.name || '', keep || {}) } };
  drawSheet();
}
function planAdd() {
  illKeep();
  const back = S.sheet;
  back.draft.plan ||= [];
  if (isOn('cabinet')) { S.sheet = { kind: 'illplanpick', back, idx: -1 }; drawSheet(); }
  else { S.sheet = { kind: 'illplanmed', back, idx: -1, draft: { medId: '', name: '', dose: '', everyH: null } }; drawSheet(); }
}
function planSave() {
  planMedKeep();
  const sh = S.sheet, d = sh.draft, name = (medById(d.medId)?.name || d.name || '').trim();
  if (!name) return toast('Pick the medicine first', []);
  const item = { ...d, name, dose: (d.dose || '').trim(), everyH: d.everyH || null, days: d.days || 0, remind: d.remind !== false }, plan = sh.back.draft.plan ||= [];
  if (sh.idx >= 0) plan[sh.idx] = item; else plan.push(item);
  S.sheet = sh.back;
  if (sh.back.quick) return quickDone(sh.back);
  drawSheet();
}
// ＋ Add a medicine on the illness page, ＋ Add medicines on the Give card: straight to the cabinet list; the medicine
// is saved with the illness at once (no Edit illness card in between), then back to the page or the Give card.
function planQuick(name = '') {
  const ill = active(), from = S.sheet?.kind === 'illgive' ? 'give' : '';
  if (!ill) return;
  if (name) { // ＋ Add to treatment on a medicine given outside the plan: straight to its dose and Give every
    const draft = { ...ill, symptoms: [...(ill.symptoms || [])], plan: (ill.plan || []).map(p => ({ ...p })), note: boxText(ill), endDay: ill.endDay || '' };
    const m = (S.medicines || []).find(x => !x.deleted && x.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (!S.sheet) history.pushState({ sheet: true }, '');
    S.sheet = { kind: 'illplanmed', back: { kind: 'ill', draft, confirmDelete: false, quick: 'page' }, idx: -1, draft: planDraft(m?.id || '', m?.name || name) };
    drawSheet(); $('#sheet').hidden = false; document.documentElement.classList.add('sheet-open'); $('#sheet').scrollTop = 0; return;
  }
  const draft = { ...ill, symptoms: [...(ill.symptoms || [])], plan: (ill.plan || []).map(p => ({ ...p })), note: boxText(ill), endDay: ill.endDay || '' };
  const back = { kind: 'ill', draft, confirmDelete: false, quick: from || 'page' };
  if (!S.sheet) history.pushState({ sheet: true }, '');
  S.sheet = isOn('cabinet') ? { kind: 'illplanpick', back, idx: -1 } : { kind: 'illplanmed', back, idx: -1, draft: { medId: '', name: '', dose: '', everyH: null } };
  drawSheet(); $('#sheet').hidden = false; document.documentElement.classList.add('sheet-open'); $('#sheet').scrollTop = 0;
}
function quickDone(back) {
  const d = back.draft, ill = illnesses().find(i => i.id === d.id); if (!ill) return closeSheet();
  db.saveItem('illnesses', d.id, { plan: d.plan.map(p => ({ ...p, medId: p.medId || '', name: p.name || '', dose: p.dose || '', everyH: p.everyH || null })) });
  ill.plan = d.plan; // show it now, before the copy comes back
  toast(`${d.plan.at(-1)?.name || 'Medicine'} added to the treatment`, []);
  if (back.quick === 'give') { S.sheet = null; openGive(); const sh = S.sheet, i = d.plan.length - 1; // the new one comes ticked
    if (sh?.kind === 'illgive' && i >= 0 && !sh.picks.includes(i)) { sh.picks.push(i); drawSheet(); } return; }
  closeSheet();
}

// ---------- 💊 Medicine button: give the Treatment ----------
// One tick per planned medicine (ticked to start: the ones that can be given now), its dose filled in (Change edits
// only this dose), the usual 5/10/15 min / Pick a time chips. A medicine ticked before its next time gets an amber
// warning, but it still saves (the doctor may have said so). "Other medicine" = the Add medicine card, for a
// one-off dose that isn't in the plan. No Treatment: straight to Add medicine, as before.
function giveBody() {
  const sh = S.sheet, ill = illnesses().find(i => i.id === sh.illId), ts = timings(ill, S.entries), plan = planOf(ill);
  const rows = plan.map((p, i) => {
    const tm = ts.find(x => x.plan === p), on = sh.picks.includes(i), dose = sh.doses[i] ?? p.dose ?? '', early = on && tm && !tm.due && tm.at;
    const sub = [tm?.last ? `last ${clock(tm.last.start)}` : 'not given yet', tm?.due ? '<b class="gv-due">can be given now</b>' : tm ? esc(tm.short) : ''].filter(Boolean).join(' · ');
    return `<label class="check givepick"><input type="checkbox" data-ilgive="${i}" ${on ? 'checked' : ''}><span><b>${esc(planName(p))}</b>
      ${sh.editDose === i ? `<span class="gv-dosebox"><span class="gv-doselbl">Dose this time</span><input class="gv-doseinput" id="gv-dose" value="${esc(dose)}" placeholder="Dose, e.g. 2.5 ml" autocomplete="off"><small>Just this dose.${p.dose ? ` The plan keeps ${esc(p.dose)}.` : ''}</small></span>`
        : `<small class="gv-doseline">${esc(dose || 'No dose set')}<button class="gv-dose" data-ilgivedose="${i}">Change</button></small>`}
      <small>${sub}</small></span></label>
      ${early ? `<div class="gv-early">⚠️ Early: last given ${esc(agoShort(tm.last.start))} ago, every ${p.everyH || tm.last.everyH} h means next at ${esc(clock(tm.at))}. You can still save if the doctor said so.</div>` : ''}`;
  }).join('');
  const n = sh.picks.length, top = `<div class="sheet-title"><h2>💊 Give medicine</h2><button class="iconbtn" data-act="close" aria-label="Close">✕</button></div>
    <div class="fine" style="margin-top:0">For: <b>${esc(ill?.name || '')}</b></div>`;
  if (!plan.length) return `${top}<div class="gv-empty"><b>No medicines for this illness yet</b><small>Add the ones the doctor said to give. Next time they show here as ticks, dose filled in, like Supplements.</small>
      <button class="btn primary wide" data-act="ilplanquick">＋ Add medicines</button></div>
    <button class="gv-other" data-act="ilgiveother">Give a one-off medicine (not in the plan) ›</button>`;
  return `${top}
    ${rows}
    <button class="notebtn gv-add" data-act="ilplanquick">＋ Add a medicine</button>
    <div class="section-label">Gave medicine earlier?</div>${timeChips()}
    ${sh.noteOpen ? `<label class="field"><span>Note (optional)</span><textarea id="gv-note" placeholder="e.g. as the doctor said">${esc(sh.note || '')}</textarea></label>${askDocBox(sh.askDoc, { noteId: 'gv-note', mile: false })}`
      : '<button class="notebtn" data-act="ilgivenote">+ Add a note</button>'}
    <button class="gv-other" data-act="ilgiveother">Other medicine (not in the plan) ›</button>
    <button class="btn primary wide" data-act="ilgiveconfirm" ${n ? '' : 'disabled'}>${n ? `Confirm ${n} given` : 'Tick what was given'}</button>`;
}
const agoShort = t => { const m = Math.max(0, Math.round((Date.now() - t) / L.MIN)); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
function giveKeep() {
  const sh = S.sheet; if (sh?.kind !== 'illgive') return;
  if ($('#gv-dose') && sh.editDose != null) sh.doses[sh.editDose] = $('#gv-dose').value;
  if ($('#gv-note')) { sh.note = $('#gv-note').value; sh.askDoc = !!$('#askdoc')?.checked; }
}
function openGive() {
  const ill = active(), plan = planOf(ill);
  if (!ill) return openSheet('illrec', { draft: newRec('med'), confirmDelete: false });
  const ts = timings(ill, S.entries);
  openSheet('illgive', { illId: ill.id, picks: plan.map((p, i) => (ts.find(x => x.plan === p)?.due ? i : -1)).filter(i => i >= 0), doses: {}, editDose: null, startOffset: null });
}
// A dose less than its "Give every" away from another one (this phone may show an old time: the other parent can have
// given it since). Returns { name, dose, h } or null. 10 minutes of slack, so a dose a moment early isn't asked about.
function tooEarly(name, doses, everyH, start) {
  const near = doses.filter(e => !e.deleted).sort((a, b) => Math.abs(a.start - start) - Math.abs(b.start - start))[0], h = everyH || near?.everyH;
  return near && h && Math.abs(near.start - start) < h * L.HOUR - 10 * L.MIN ? { name, dose: near, h } : null;
}
function askEarly(list, onOk) {
  const line = x => `${x.name}: ${givenAt(x.dose)}. Every ${x.h} h means next at ${clock(x.dose.start + x.h * L.HOUR)}.`;
  confirmBox(`Too early for ${list.map(x => x.name).join(' and ')}?`, 'Give anyway', onOk, { sub: `${list.map(line).join(' ')} Give it only if the doctor said so. If it was already given, Give anyway records it.`, no: 'Go back' });
}
const givenAt = e => { const by = initials(e.by); return `last given at ${clock(e.start)}${by ? ` by ${by}` : ''}`; };
function giveConfirm() {
  giveKeep();
  const sh = S.sheet, ill = illnesses().find(i => i.id === sh.illId), plan = planOf(ill), start = Math.min(sheetStart(), Date.now());
  if (!ill || !sh.picks.length) return;
  if (!sh.sure) {
    const recs = recordsOf(ill.id, S.entries), early = sh.picks.map(i => plan[i]).filter(Boolean).map(p => tooEarly(planName(p), recs.filter(e => isDose(p, e)), p.everyH, start)).filter(Boolean);
    if (early.length) drawSheet(); // the card shows the other parent's dose too
    if (early.length) return askEarly(early, () => { sh.sure = true; giveConfirm(); });
  }
  closeSheet();
  const made = sh.picks.map(i => plan[i]).filter(Boolean).map((p, k) => {
    const i = sh.picks[k], dose = String(sh.doses[i] ?? p.dose ?? '').trim();
    return logEntry({ type: 'illness', start, end: start, note: (sh.note || '').trim(), askDoc: !!sh.askDoc && k === 0, more: { kind: 'med', medName: planName(p), dose, medId: medById(p.medId) ? p.medId : '', everyH: p.everyH || null, illnessId: ill.id, illnessName: ill.name } }, { undo: false, extra: () => [] });
  });
  toast(made.length === 1 ? `${planName(plan[sh.picks[0]])} given` : `${made.length} given`, [{ label: 'Undo', fn: () => made.forEach(id => db.saveEntry(id, { deleted: true })) }]);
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
const newRec = kind => ({ kind, tempC: '', site: S.illSite || opt('illness', 'site') || 'armpit', medName: '', dose: '', when: toInput(Date.now()), note: '', illnessId: active()?.id || '' });
const openRec = e => openSheet('illrec', { draft: { ...e, tempC: e.tempC != null ? tempNum(e.tempC) : '', site: e.site || '', medName: e.medName || '', dose: e.dose || '', when: toInput(e.start), note: e.note || '' }, confirmDelete: false, ...mileState(e) });
// An illness saved before the "What is it?" box: its old name goes on the box's first line, the old note below it.
const boxText = i => { const n = (i.name || '').trim(), t = (i.note || '').trim(), auto = !n || n === 'Unwell' || n === illTitle(t, i.symptoms || []);
  return auto ? t : t ? `${n}\n${t}` : n; };
const openIll = i => openSheet('ill', { draft: { ...i, symptoms: [...(i.symptoms || [])], plan: (i.plan || []).map(p => ({ ...p })), note: boxText(i), endDay: i.endDay || '' }, confirmDelete: false, ...mileState(i) });

export default {
  id: 'illness', name: 'Illness', emoji: '🤒', group: 'Health', defaultOn: true,
  about: 'When the baby is unwell: temperatures and medicines given, in one place.',
  owns: e => e.type === 'illness',
  filter: ['illness', '🤒 Illness', 63],
  describe: e => ({ ic: recIcon(e), what: recWhat(e) }),
  openRecord: e => (openRec(e), true),
  health: card,
  card: todayCard,
  options: defineOptions('illness', [
    { id: 'fever', part: 'rule', kind: 'chips', label: 'Fever from', def: 38, choices: () => [37.8, 38, 38.3].map(c => [c, `${tempNum(c)} ${tempUnit()}`]),
      note: 'A temperature from this line shows amber. Under 3 months the card always says "Call the doctor" at 38.0 °C (AAP): that can\'t be changed.' },
    { id: 'site', part: 'rule', kind: 'chips', label: 'Usual thermometer', def: 'armpit', choices: SITES, note: 'Picked first on a new temperature, saved with each one so the doctor knows how it was taken.' },
    { id: 'every', part: 'rule', kind: 'chips', label: 'Check temperature every', def: 4, choices: TEMP_EVERY, note: 'The start for a new illness; each illness can still change it.' },
    { id: 'ownsym', part: 'extra', kind: 'switch', label: 'Your own symptom chips', def: false, note: 'Add symptoms you use often, rename, hide or reorder them.' },
    { ...listOption('illness', 'sym', { title: 'Symptoms', emoji: '🤒', builtins: SYMPTOMS.map(([v, l]) => ({ v, l, e: '' })), part: 'extra', extra: { addWord: 'a symptom' } }), when: () => !!opt('illness', 'ownsym') },
  ]),
  hand, quick, cardRow,
  watch: () => [db.watchCol('illnesses', ({ list }) => { S.illnesses = list; render(); }), db.watchType('illness', ({ list }) => { S.illnessRecs = list; render(); })],
  views: { illness: renderPage },
  sheets: { ill: { body: illBody, keep: illKeep }, illrec: { body: recBody, keep: recKeep }, illplanpick: { body: planPickBody },
    illplanmed: { body: planMedBody, keep: planMedKeep }, illgive: { body: giveBody, keep: giveKeep } },
  actions: {
    addill: () => openSheet('ill', { draft: { id: db.newItemId('illnesses'), isNew: true, name: '', symptoms: [], plan: [], startDay: today(), endDay: '', note: '', tempEveryH: +opt('illness', 'every') || 0 }, confirmDelete: false }),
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
    illgive: () => openGive(),
    ilgiveconfirm: () => giveConfirm(),
    ilgiveother: () => { const id = S.sheet.illId; S.sheet = null; openSheet('illrec', { draft: { ...newRec('med'), illnessId: id }, confirmDelete: false }); },
    ilplanadd: () => planAdd(),
    ilplanback: () => { planMedKeep(); S.sheet = S.sheet.back; if (S.sheet.quick) { if (S.sheet.quick === 'give') { S.sheet = null; return openGive(); } return closeSheet(); } drawSheet(); },
    ilplanquick: () => planQuick(),
    irnote: () => { recKeep(); S.sheet.noteOpen = true; drawSheet(); setTimeout(() => $('#ir-note')?.focus(), 50); },
    ilgivenote: () => { giveKeep(); S.sheet.noteOpen = true; drawSheet(); setTimeout(() => $('#gv-note')?.focus(), 50); },
    ilplansave: () => planSave(),
    ilplandel: () => { const sh = S.sheet; sh.back.draft.plan.splice(sh.idx, 1); S.sheet = sh.back; drawSheet(); },
    ilplanchange: () => { planMedKeep(); const sh = S.sheet; S.sheet = { kind: 'illplanpick', back: sh.back, idx: sh.idx, keep: { dose: sh.draft.dose, everyH: sh.draft.everyH, days: sh.draft.days, remind: sh.draft.remind } }; drawSheet(); },
    ilplannew: () => { const here = S.sheet; addMedicine({}, { ...here, onMed: (id, name) => planPick(here.back, here.idx, id, { ...(here.keep || {}), name }) }); },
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
  change(ev) {
    const i = ev.target.dataset?.ilgive; if (i == null || S.sheet?.kind !== 'illgive') return false;
    giveKeep(); const p = new Set(S.sheet.picks); ev.target.checked ? p.add(+i) : p.delete(+i); S.sheet.picks = [...p].sort((x, y) => x - y); drawSheet(); return true;
  },
  input(ev) {
    if (ev.target.id !== 'ir-med' || !$('#ir-allergy')) return false;
    $('#ir-allergy').innerHTML = allergyWarn(ev.target.value);
    if ($('#ir-notcab')) $('#ir-notcab').innerHTML = notCab(ev.target.value);
    return true;
  },
  tap(ds) {
    if (ds.ilcalled) { const ids = ds.ilcalled.split(','), set = v => ids.forEach(id => db.saveEntry(id, { called: v })); set(true); toast('Called · cleared on both phones', [{ label: 'Undo', fn: () => set(false) }]); return true; }
    if (ds.illpastfold) { store.set('illPast', pastOpen() ? '0' : '1'); render(); return true; }
    if (ds.illopen) { const o = S.illOpen ||= {}; o[ds.illopen] = !o[ds.illopen]; render(); return true; }
    if (ds.iltemp != null) { illKeep(); S.sheet.draft.tempEveryH = +ds.iltemp; drawSheet(); return true; }
    if (ds.ilplan != null) { illKeep(); const back = S.sheet; S.sheet = { kind: 'illplanmed', back, idx: +ds.ilplan, draft: { ...back.draft.plan[+ds.ilplan] } }; drawSheet(); return true; }
    if (ds.iltoplan) { planQuick(ds.iltoplan); return true; }
    if (ds.ilpick) { const sh = S.sheet; planPick(sh.back, sh.idx, ds.ilpick, sh.keep); return true; }
    if (ds.ilpevery != null) { planMedKeep(); everyTap(ds.ilpevery); return true; }
    if (ds.ilpdays != null) { planMedKeep(); S.sheet.draft.days = +ds.ilpdays; drawSheet(); return true; }
    if (ds.ilgivedose != null) { giveKeep(); S.sheet.editDose = +ds.ilgivedose; drawSheet(); $('#gv-dose')?.focus(); return true; }
    if (ds.ilevery != null) { recKeep(); everyTap(ds.ilevery); return true; }
    if (ds.ilsym === 'other') { illKeep(); S.sheet.otherOpen = !S.sheet.otherOpen; drawSheet(); $('#il-other')?.focus(); return true; }
    if (ds.ilsym) { illKeep(); const s = S.sheet.draft.symptoms; S.sheet.draft.symptoms = s.includes(ds.ilsym) ? s.filter(x => x !== ds.ilsym) : [...s, ds.ilsym]; drawSheet(); return true; }
    if (ds.irsite) { recKeep(); S.sheet.draft.site = S.illSite = ds.irsite; drawSheet(); return true; }
    if (ds.irmed) { recKeep(); S.sheet.draft.medName = ds.irmed; drawSheet(); return true; }
    if (ds.illedit) { const i = illnesses().find(x => x.id === ds.illedit); if (i) openIll(i); return true; }
    if (ds.illrec) { const e = records().find(x => x.id === ds.illrec); if (e) openRec(e); return true; }
    return false;
  },
};
