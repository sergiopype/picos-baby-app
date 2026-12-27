// Pediatrician report: one page to show (or send) the doctor, for the last 7 days, the last 30 days or since the
// last doctor visit. Share it as text (WhatsApp, email…) or print it / save it as PDF.
//
// It reads what the other features keep, and only shows a section when that feature is on and has something:
// allergies, growth, feeding / sleep / diapers per day, supplements, vaccines, illness (temperatures and medicines),
// milestones, and the last visit with the next appointment.
//
// The app only keeps the last 7 days of feeds, sleeps and diapers live; for 30 days (or a visit longer ago) the
// report loads the older days once when it opens.

import { vol } from '../units.js';
import * as db from '../db.js';
import * as L from '../logic.js';
import * as FT from './ftypes.js';
import { S, esc, toast, render, all, dur, navRow, onBaby, hm } from '../core.js';
import { dateText, chips, pageTop } from './kit.js';
import { isOn } from '../features.js';
import { defineOptions, opt } from '../opts.js';
import { allergies } from './allergies.js';
import { measurements, summary as growthSummary, changeLine, pctLine } from './growth.js';
import { plan as vacPlan, doses as vacDoses } from './vaccines.js';
import { illnesses, records as illRecs, tempText, isFever, SYMPTOMS } from './illness.js';
import { milestones, ageAt } from './milestones.js';
import { past as pastVisits, nextAppointment, asks, askLine, askText, visitOf, rxText } from './visits.js';
import { setups as supSetups } from './supplement.js';
import { meals as solidMeals, foods as solidFoods, reactionText } from './solids.js';

const r1 = n => Math.round(n * 10) / 10;

// ---------- The period ----------
export function periodOf(kind, now = Date.now(), lastVisit = pastVisits(S.entries, now)[0]) { // a visit still to come today isn't the last one
  if (kind === 'visit' && lastVisit) return { kind, from: lastVisit.start, label: `Since the last visit (${dateText(lastVisit.start)})` };
  const n = kind === '30' ? 30 : 7, from = L.startOfDay(now) - (n - 1) * L.DAY;
  return { kind: String(n), from, label: `Last ${n} days (${dateText(from, false)} – ${dateText(now)})` };
}

// Older records loaded for the report (beyond what the phone already has).
let extra = { from: Infinity, list: [], failed: false };
onBaby.push(() => { extra = { from: Infinity, list: [], failed: false }; });
async function ensureLoaded(from) {
  const have = Math.min(S.olderFrom ?? Infinity, extra.from);
  if (from >= have || extra.loading || (extra.failed && db.loadPaused())) return;
  const own = extra; own.loading = true;
  try {
    const more = await db.loadEntries(from, have);
    if (own !== extra) return; // another baby is on screen by now
    extra = { from, list: [...extra.list, ...more], failed: false };
  } catch { if (own !== extra) return render(); extra = { ...extra, failed: true }; }
  extra.loading = false;
  render();
}
const everything = () => { const byId = new Map(); for (const e of [...extra.list, ...all()]) byId.set(e.id, e); return L.visible([...byId.values()]); };

// Per-day averages over the full days in the period (from the first record on, today left out unless it's all there is).
export function dailyAverages(list, from, now = Date.now()) {
  const first = Math.min(...list.filter(e => ['feed', 'diaper', 'sleep'].includes(e.type)).map(e => e.start));
  if (!Number.isFinite(first)) return null;
  let day = L.startOfDay(Math.max(from, first)); const today = L.startOfDay(now), days = [];
  while (day < today) { days.push(L.dayTotals(list, day, L.nextDay(day), now)); day = L.nextDay(day); }
  const n = days.length || 1, use = days.length ? days : [L.dayTotals(list, today, L.nextDay(today), now)];
  const sum = k => use.reduce((a, d) => a + d[k], 0);
  return { days: days.length, feeds: r1(sum('feeds') / n), bottleMl: Math.round(sum('bottleMl') / n), breastMin: Math.round(sum('breastMin') / n),
    wet: r1(sum('wet') / n), dirty: r1(sum('dirty') / n), sleepMs: sum('sleepMs') / n };
}

// ---------- The report, as sections of lines (drawn as a page and as text) ----------
export function build(kind = S.pedPeriod || opt('pedreport', 'period'), now = Date.now()) {
  const sec = k => opt('pedreport', `sec_${k}`) !== false;
  const p = periodOf(kind, now), list = everything(), inP = e => e.start >= p.from && e.start <= now;
  // Lines are joined from what the parents typed, so "…2 h after" + " after Scrambled egg" and "if needed." + "." can meet
// (persona round 3): one tidy pass on every line.
const tidy = t => (typeof t === 'string' ? t.replace(/\.(\s*\.)+/g, '.').replace(/\b(after|before|with|and|or|the|a|of|on|at|to) \1\b/gi, '$1').replace(/,\s*,/g, ',').replace(/\s+([.,])/g, '$1') : t);
const sections = [], add = (icon, title, lines, cls = '') => { if (lines.length) sections.push({ icon, title, lines: lines.map(tidy), cls }); };
  const name = S.baby?.name || 'Baby', age = S.baby?.birth ? ageAt(now) : '';

  if (isOn('allergies') && sec('allergies')) add('⚠️', 'Allergies / Reactions', allergies().map(a => `${a.name}${a.reaction ? `: ${a.reaction}` : ''}${a.serious ? ' (serious)' : ''}`), 'warn');

  if (isOn('growth') && sec('growth')) {
    const ms = measurements(list);
    if (ms.length) add('📏', 'Growth', [`${growthSummary(ms[0])} on ${dateText(ms[0].start)}${ageAt(ms[0].start) ? ` (at ${ageAt(ms[0].start)})` : ''}`, pctLine(ms[0]), changeLine(ms)].filter(Boolean));
  }

  // Formula (Formula used, ftypes.js): every formula given in the period, newest first, with its kind.
  const formulaLine = es => {
    const seen = new Map();
    for (const e of [...es].filter(e => inP(e) && e.type === 'feed' && e.kind === 'bottle' && e.fname).sort((a, b) => b.start - a.start))
      if (!seen.has(e.fname)) seen.set(e.fname, e.fkind ? `${e.fname} (${FT.kindName(e.fkind) || e.fkind})` : e.fname);
    return seen.size ? `Formula: ${[...seen.values()].join(', ')}` : '';
  };
  const avg = dailyAverages(list, p.from, now), feedOn = isOn('breast') || isOn('bottle');
  if (avg) {
    const per = avg.days ? `a day, over ${avg.days} full day${avg.days === 1 ? '' : 's'}` : 'today so far';
    add('🍼', 'Feeding, sleep and diapers', [
      feedOn && sec('feeds') && `Feeds: ${avg.feeds} ${per}${avg.bottleMl ? ` · bottle ${vol(avg.bottleMl)}` : ''}${avg.breastMin ? ` · breast ${avg.breastMin} min` : ''}`,
      feedOn && sec('feeds') && formulaLine(list),
      isOn('sleep') && sec('sleep') && `Sleep: ${dur(avg.sleepMs)} ${per}`,
      isOn('diaper') && sec('diapers') && `Diapers: ${avg.wet} wet · ${avg.dirty} dirty ${per}`,
    ].filter(Boolean));
  }

  if (isOn('solid')) {
    const ms = solidMeals(list).filter(m => m.start <= now), fs = solidFoods(ms), fresh = fs.filter(f => f.first >= p.from).reverse();
    const reacted = ms.filter(m => inP(m) && reactionText(m)).reverse();
    add('🥣', 'Solid food', fs.length ? [
      `Foods tried: ${fs.length} in total`,
      fresh.length && `New in this period: ${fresh.map(f => `${f.name} (${dateText(f.first, false)})`).join(', ')}`,
      ...reacted.map(m => `Reaction: ${reactionText(m)} after ${(m.foods || []).map(f => f.name).join(', ')} on ${dateText(m.start, false)}`),
    ].filter(Boolean) : []);
  }

  if (isOn('supplement')) {
    // Days in the period since the supplement was set up (a new one isn't "given on 2 of 30 days").
    const daysSince = t => Math.max(1, Math.round((L.startOfDay(now) - L.startOfDay(t)) / L.DAY) + 1);
    add('💊', 'Supplements', supSetups().filter(s => !s.paused || list.some(e => e.type === 'supplement' && e.supId === s.id && inP(e))).map(s => {
      const days = daysSince(Math.max(p.from, s.createdAt || 0));
      const given = new Set(list.filter(e => e.type === 'supplement' && e.supId === s.id && inP(e)).map(e => L.startOfDay(e.start))).size;
      return `${s.name}${s.dose ? ` (${s.dose})` : ''}: given on ${given} of ${days} day${days === 1 ? '' : 's'}`;
    }));
  }

  if (isOn('vaccines')) {
    const given = vacDoses(list).filter(inP).map(e => `${e.name} given ${dateText(e.start)}`);
    const next = vacPlan(list, now).find(v => !v.dose && v.due != null);
    add('💉', 'Vaccines', [...given, next && `Next: ${next.name}, due ${dateText(next.due)}`].filter(Boolean));
  }

  if (isOn('illness') && sec('illness')) {
    const recs = illRecs(list).filter(inP), lines = [];
    for (const i of illnesses().filter(i => !i.endDay || new Date(`${i.endDay}T23:59`).getTime() >= p.from)) {
      const r = recs.filter(e => e.illnessId === i.id), temps = r.filter(e => e.kind === 'temp').map(e => e.tempC);
      const meds = [...new Set(r.filter(e => e.kind === 'med').map(e => e.medName))].map(m => `${m} ×${r.filter(e => e.medName === m).length}`);
      lines.push(`${i.name} (from ${dateText(new Date(`${i.startDay}T12:00`).getTime(), false)}${i.endDay ? ` to ${dateText(new Date(`${i.endDay}T12:00`).getTime(), false)}` : ', still going'})`
        + `${i.symptoms?.length ? ` · ${i.symptoms.map(k => (SYMPTOMS.find(x => x[0] === k)?.[1] || k).toLowerCase()).join(', ')}` : ''}${temps.length ? ` · highest ${tempText(Math.max(...temps))}` : ''}${meds.length ? ` · ${meds.join(', ')}` : ''}`);
    }
    const loose = recs.filter(e => !e.illnessId && e.kind === 'temp' && isFever(e.tempC));
    if (loose.length) lines.push(`Fever outside an illness: ${loose.map(e => `${tempText(e.tempC)} on ${dateText(e.start, false)}`).join(', ')}`);
    add('🤒', 'Illness', lines);
  }

  if (isOn('milestones')) add('⭐', 'New milestones', milestones(list).filter(inP).reverse().map(m => `${m.title}, ${dateText(m.start, false)}${ageAt(m.start) ? ` (at ${ageAt(m.start)})` : ''}`));

  if (isOn('visits')) {
    const last = pastVisits(list, now)[0], next = nextAppointment(list, now);
    add('🩺', 'Doctor visits', [last && `Last: ${last.title || 'Visit'} on ${dateText(last.start)}${last.doctor ? ` with ${last.doctor}` : ''}${last.note ? `. ${last.note}` : ''}${rxText(last) ? `. Prescribed: ${rxText(last)}` : ''}`,
      next && `Next appointment: ${next.legacy ? '' : `${next.title} on `}${dateText(next.at)}${next.time ? ` at ${hm(next.at)}` : ''}${next.doctor ? ` with ${next.doctor}` : ''}`].filter(Boolean));
  }
  const qs = asks();
  if (qs.length && sec('asks')) add('❓', 'To ask the doctor', qs.map(e => `${askText(e)} (${askLine(e)}${visitOf(e) ? ` · for ${visitOf(e).title}` : ''})`));

  return { title: `${name} · Pediatrician report`, sub: [S.baby?.birth ? `Born ${dateText(new Date(`${S.baby.birth}T12:00`).getTime())}` : '', age ? `${age} old` : ''].filter(Boolean).join(' · '),
    period: p.label, sections, from: p.from };
}

export function reportText(r = build()) {
  return [r.title, r.sub, r.period, '', ...r.sections.flatMap(s => [`${s.icon} ${s.title}`, ...s.lines.map(l => `• ${l}`), '']), 'Made with the baby app'].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n').trim();
}

// ---------- The page ----------
function renderPage(app) {
  const hasVisit = isOn('visits') && pastVisits().length > 0, want = S.pedPeriod || opt('pedreport', 'period'), kind = want === 'visit' && !hasVisit ? '7' : want;
  const r = build(kind);
  ensureLoaded(r.from);
  const periods = [['7', 'Last 7 days'], ['30', 'Last 30 days'], ...(hasVisit ? [['visit', 'Since last visit']] : [])];
  app.innerHTML = `<div class="screen report-screen" style="padding-bottom:40px">${pageTop('Pediatrician report', '')}
    <div class="noprint">${chips(periods, kind, 'pedperiod')}</div>
    <div class="panel report-doc ped-doc"><h2>${esc(r.title)}</h2>${r.sub ? `<p>${esc(r.sub)}</p>` : ''}<p class="ped-period">${esc(r.period)}</p>
      ${extra.loading ? '<p class="fine">Loading the older days…</p>' : extra.failed ? '<p class="fine">Offline: older days could not be loaded, so the averages only use the days on this phone.</p>' : ''}
      ${r.sections.map(s => `<section class="ped-sec ${s.cls}"><h3>${s.icon} ${esc(s.title)}</h3><ul>${s.lines.map(l => `<li>${esc(l)}</li>`).join('')}</ul></section>`).join('')
        || '<div class="empty">Nothing recorded for this period yet.</div>'}</div>
    <div class="btn-row noprint"><button class="btn" data-act="pedshare">Share as text</button><button class="btn" data-act="pedprint">Print or PDF</button></div>
    <p class="fine noprint">Shows only what's switched on in Settings and has records. Averages use full days and leave today out.</p>
  </div>`;
}

// Settings (both phones): the usual period the page opens on (Since last visit, falling back to 7 days when there's
// no visit yet) and which sections go in. Solids, supplements, vaccines, milestones and visits always show when on.
const SECS = [['feeds', 'Feeds'], ['sleep', 'Sleep'], ['diapers', 'Diapers'], ['growth', 'Growth'], ['illness', 'Illness and medicines'],
  ['allergies', 'Allergies'], ['asks', 'Questions to ask']];
const options = defineOptions('pedreport', [
  { id: 'period', part: 'rule', kind: 'chips', label: 'Usual period', def: 'visit', choices: [['7', '7 days'], ['30', '30 days'], ['visit', 'Since last visit']],
    note: 'With no visit yet, it opens on 7 days' },
  { id: 'secnote', part: 'rule', kind: 'note', label: 'Sections to include:' },
  ...SECS.map(([k, l]) => ({ id: `sec_${k}`, part: 'rule', kind: 'tick', label: l, def: true })),
]);

export default {
  id: 'pedreport', options, name: 'Pediatrician report', emoji: '🩺', group: 'Reports', defaultOn: true,
  about: 'One page for the doctor: last 7 or 30 days or since the last visit, to share or print.',
  reportrow: () => ({ order: 10, html: navRow('pedreport', '🩺', 'Pediatrician report', 'For check-ups · share or print') }),
  views: { pedreport: renderPage },
  actions: {
    pedshare: () => {
      const text = reportText();
      if (navigator.share) return navigator.share({ title: 'Pediatrician report', text }).catch(() => {});
      navigator.clipboard?.writeText(text).then(() => toast('Copied: paste it in a message', []));
    },
    pedprint: () => window.print(),
  },
  tap(ds) {
    if (ds.pedperiod) { S.pedPeriod = ds.pedperiod; render(); return true; }
    return false;
  },
};
