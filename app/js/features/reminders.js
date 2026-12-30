// Reminders (Dec 22): one page with every alert, a switch for each, Quiet hours, and what rings next.
//
// - alertrules.js decides what is due and when, from the records. This file gives it the data and draws the page.
//   The list is worked out fresh from the records each time, so a dose logged on either phone clears its alert on both.
// - The switches are for this phone only and are kept on the phone (store 'alerts').
// - While the app is open, what is due shows as one line on Today (dueBlock) and as a pop-up (tick), below.
// - Nothing rings yet: reaching a closed app needs something outside the phone to send the alerts (parked by Sergio,
//   Dec 22). The page says so. That sender will need the list and each phone's switches in the database.
import * as L from '../logic.js';
import { S, esc, store, render, hm, all, navRow, toast, hooks } from '../core.js';
import { isOn, actionFn } from '../features.js';
import { opt, setOpt, optionsOf } from '../opts.js';
import { infoBtn } from '../pagesettings.js';
import { KINDS, buildAlerts, forPhone } from '../alertrules.js';
import { setups, ended, nameOf, setSkip } from './supplement.js';
import { active as illNow, planOf, planName, planNext, recordsOf, lastTemp, callLine } from './illness.js';
import { plan as vaccinePlan } from './vaccines.js';
import { upcoming } from './visits.js';
import { ownItems, careRecords, setOwnSkip } from './care.js';
import { pooLine, yellowLine } from './diaper.js';

// The feature each alert belongs to: switched off = no alert and no row.
const FEAT = { med: 'illness', temp: 'illness', supp: 'supplement', vaccine: 'vaccines', visit: 'visits', care: 'careown', feed: 'breast' };
const shown = k => (k === 'feed' ? isOn('breast') || isOn('bottle') : isOn(FEAT[k]));

// ---------- This phone's switches ----------
const read = () => { try { return JSON.parse(store.get('alerts') || 'null') || {}; } catch { return {}; } };
export function prefs() {
  const p = read();
  return { kinds: Object.fromEntries(KINDS.map(([k, , , , def]) => [k, p.kinds?.[k] ?? def])), quiet: p.quiet ?? true };
}
function setPrefs(change) {
  const p = prefs();
  store.set('alerts', JSON.stringify({ ...p, ...change, kinds: { ...p.kinds, ...(change.kinds || {}) } }));
}

// ---------- The list ----------
function gather(now) {
  const list = all(), d = {};
  const ill = isOn('illness') ? illNow() : null;
  if (ill) {
    const recs = recordsOf(ill.id, S.entries);
    d.meds = planOf(ill).map(p => ({ p, n: planNext(p, recs) })).filter(({ p, n }) => p.remind !== false && n.at && !n.done)
      .map(({ p, n }) => ({ id: `${ill.id}/${p.medId || planName(p)}`, name: planName(p), dose: p.dose, last: n.last.start, at: n.at, demo: ill.demo, needed: !!p.needed }));
    const t = ill.tempEveryH ? lastTemp(recs) : null;
    if (t) d.temp = { id: ill.id, last: t.start, at: t.start + ill.tempEveryH * L.HOUR, demo: ill.demo };
  }
  if (isOn('supplement')) d.sups = setups().filter(s => !s.paused && !ended(s)).map(s => ({ id: s.id, name: nameOf(s), dose: s.dose, until: s.until || '', demo: s.demo, skips: s.skips,
    times: Array.from({ length: Math.min(3, Math.max(1, +s.perDay || 1)) }, (_, i) => s.times?.[i] || ''), doses: list.filter(e => e.type === 'supplement' && e.supId === s.id) }));
  if (isOn('vaccines')) d.vaccines = vaccinePlan(S.entries, now).filter(v => !v.dose && v.date && v.due != null && !v.visit).map(v => ({ id: v.id, name: v.name, day: v.due, demo: v.demo }));
  if (isOn('visits')) d.visits = upcoming(S.entries, now).map(v => ({ id: v.from.id, title: v.title, at: v.at, hasTime: !!v.time, timeText: v.time ? hm(v.at) : '', place: v.location, demo: v.from.demo }));
  d.care = ownItems().filter(x => x.times?.some(Boolean)).map(x => ({ id: x.id, name: x.n, e: x.e, often: x.often, times: x.times, demo: x.demo, skips: x.skips, done: careRecords(S.entries, `own:${x.id}`) }));
  if ((isOn('breast') || isOn('bottle')) && !L.openFeed(list, now) && !L.runningBottle(list)) {
    const last = L.feedStarts(list).at(-1), at = L.feedAgainAt(list, +opt('breast', 'againGap') || 0, now);
    if (at) d.feed = { last, at, asleep: !!L.runningSleep(list), demo: list.find(L.isBreast)?.demo || list.find(L.isBottle)?.demo };
  }
  return d;
}
// Each alert's key starts with its baby (nothing for the first one), so two babies' care items never clear each other.
export const alertsNow = (now = Date.now(), how) => { const l = buildAlerts(gather(now), now, how), id = S.baby?.id; return id ? l.map(a => ({ ...a, k: parts(a).map(k => `${id}~${k}`).join('+') })) : l; };
// The other babies' too, for the pop-up: what is due must not hide behind the switch.
const everyAlert = now => [...alertsNow(now).map(a => (S.babies.length > 1 ? { ...a, baby: S.baby?.id || '', title: `${S.baby?.name || 'Baby'} · ${a.title}` } : a)), ...hooks.otherBabies().flatMap(id => hooks.withBaby(id, () => alertsNow(now).map(a => ({ ...a, baby: id, title: `${S.baby?.name || 'Baby'} · ${a.title}` }))))];

// ---------- Due now: the line on Today and the pop-up ----------
// Today shows one slim line while something is due; a tap unfolds a row for each, with the button that logs it and 💤.
// The pop-up slides in while the app is open, at the moment something becomes due. Snooze is for this phone only: the
// row stays on Today, dimmed, and the pop-up comes back 15 min later. Logging it on either phone clears everything.
const SNOOZE = 15 * L.MIN, FRESH = 10 * L.MIN; // FRESH: a pop-up only for what became due just now, the line has the rest
const loadMap = k => { try { return JSON.parse(store.get(k) || '{}') || {}; } catch { return {}; } };
const saveMap = (k, m) => store.set(k, JSON.stringify(Object.fromEntries(Object.entries(m).filter(([, t]) => t > Date.now() - L.DAY)))); // forgets old ones
const parts = a => a.k.split('+'); // a grouped alert keeps the key of each one in it
const snoozedTo = (a, now) => { const m = loadMap('alertSnooze'), t = Math.min(...parts(a).map(k => m[k] || 0)); return t > now ? t : 0; };
function snooze(list) {
  const m = loadMap('alertSnooze'), was = { ...m }, t = Date.now() + SNOOZE;
  for (const a of list) for (const k of parts(a)) m[k] = t;
  saveMap('alertSnooze', m); render();
  toast(`Snoozed until ${hm(t)} · this phone`, [{ label: 'Undo', fn: () => { store.set('alertSnooze', JSON.stringify(was)); render(); } }]);
}
// Due and not logged. Vaccines and visits are not here: Coming up already has them.
// Baby care waits for the morning in the night look (it's never urgent at 3 AM).
const dark = () => document.documentElement.dataset.theme === 'dark';
export const dueNow = now => forPhone(alertsNow(now, { split: true }), prefs()).filter(a => a.at <= now && a.kind !== 'visit' && a.kind !== 'vaccine' && !(a.kind === 'care' && dark())).sort((a, b) => b.urgent - a.urgent || a.at - b.at);
// For the line about the baby that isn't on screen: how much is due (not snoozed here) and the urgent one by name.
export function dueForLine(now = Date.now()) {
  const l = dueNow(now).filter(a => a.kind !== 'feed' && !snoozedTo(a, now)), top = l.find(a => a.urgent);
  return { n: l.reduce((n, a) => n + a.n, 0), top: top ? `${icon(top.kind)} ${short(top).split(', ')[0]} due` : '' };
}
const short = a => ({ temp: 'Temperature', feed: 'Next feed' }[a.kind] || a.detail);
// A supplement's alert comes after its time: the time itself is the last HH:MM before the alert.
const slotTime = (at, slot) => { const d = new Date(at), [h, m] = slot.split(':').map(Number); d.setHours(h, m, 0, 0); if (d.getTime() > at) d.setDate(d.getDate() - 1); return d.getTime(); };
const since = (a, now) => { const slot = a.k.split('+')[0].match(/\d{1,2}:\d{2}$/)?.[0], t = slot && a.kind === 'supp' ? slotTime(a.at, slot) : a.at;
  const y = L.startOfDay(t) < L.startOfDay(now) ? ' yesterday' : '';
  // A medicine given only when needed: allowed from then, not an order to give (persona round 3).
  if (a.kind === 'med' && a.needed) return `can give from ${hm(t)}${y} if needed`;
  return `${{ med: 'can give since', temp: 'due since', feed: 'usual gap passed at' }[a.kind] || 'was due'} ${hm(t)}${y}`; };
// The button that logs it. A care item is logged at once (like its tile, with Undo); the others open their card.
const GO = { med: ['Give', 'data-act="illgive"'], temp: ['Check', 'data-act="addtemp"'], supp: ['Give', 'data-act="supgive"'], feed: ['Feed', 'data-act="feed"'] };
// A supplement or care item says which time it is for, so the row that was tapped is the one that clears.
const slotKey = k => { const m = k.match(/^(?:.*~)?(supp|care):(.+):(\d{4}-\d{2}-\d{2}):(\d{1,2}:\d{2})$/); return m ? { kind: m[1], id: m[2], d: m[3], t: m[4] } : null; };
const goBtn = a => { const s = slotKey(a.k), [l, at] = s ? (s.kind === 'supp' ? ['Give', `data-give="${esc(s.id)}" data-slot="${s.t}"`] : ['Done', `data-care="own:${esc(s.id)}" data-slot="${s.t}"`]) : GO[a.kind];
  return `<button class="due-go" ${at}>${l}</button>`; };
// Not now: the row's buttons change to 💤 15 min and Skip, for a few seconds. Medicines, temperature checks and feeds
// can only be snoozed: nobody should switch those off with one tap.
let later = { k: '', at: 0 };
function skip(k) {
  const s = slotKey(k); if (!s) return;
  const set = s.kind === 'supp' ? setSkip : setOwnSkip, name = set(s.id, s.d, s.t, true); later.k = ''; render();
  toast(`${name} skipped`, [{ label: 'Undo', fn: () => { set(s.id, s.d, s.t, false); render(); } }]);
}
// The red "call your pediatrician" line always comes above any reminder.
let open = false;
export function dueBlock(now = Date.now()) {
  const list = dueNow(now).map(a => ({ a, z: snoozedTo(a, now) })), poo = isOn('diaper') ? pooLine(S.entries, now) + yellowLine(now) : ''; // the poo and yellow skin lines (Diaper's newborn checks)
  if (!list.length) { open = false; return callLine(now) + poo; }
  const act = list.filter(x => !x.z), zz = list.filter(x => x.z), count = l => l.reduce((n, x) => n + x.a.n, 0);
  const title = act.length ? `${count(act)} due now` : `${count(zz)} snoozed`;
  const sub = act.length ? act.map(x => short(x.a).split(', ').map(n => n.split(' · ')[0]).join(', ')).join(', ') : `Until ${hm(Math.min(...zz.map(x => x.z)))}`;
  if (Date.now() - later.at > 20000) later.k = '';
  const row = ({ a, z }) => { const zzBtn = `<button class="due-zz" data-rmsnooze="${esc(a.k)}" aria-label="Snooze ${esc(short(a))} for 15 minutes">💤 15 min</button>`, own = a.kind === 'care' && short(a).match(/^(\p{Extended_Pictographic}\S*) (.+)$/u); // its own emoji is the icon
    return `<div class="due-row ${z ? 'zz' : ''}" data-due="${a.kind}"><span class="ic">${own ? esc(own[1]) : icon(a.kind)}</span>
      ${later.k === a.k && !z ? `<button class="m" data-rmlater="" aria-label="Back to ${esc(short(a))}">` : '<span class="m">'}<b>${esc(own ? own[2] : short(a))}</b><small>${z ? `snoozed until ${hm(z)}` : since(a, now)}</small>${later.k === a.k && !z ? '</button>' : '</span>'}
      ${z ? goBtn(a) : !slotKey(a.k) ? zzBtn + goBtn(a) : later.k === a.k ? `${zzBtn}<button class="due-zz" data-rmskip="${esc(a.k)}" aria-label="Skip ${esc(short(a))}">Skip</button>`
    : `<button class="due-later" data-rmlater="${esc(a.k)}" aria-label="Not now, ${esc(short(a))}">Not now</button>${goBtn(a)}`}</div>`; };
  return `${callLine(now)}${poo}<div class="due-now ${act.length ? '' : 'quiet'}"><button class="due-line" data-act="duefold" aria-expanded="${open}"><span class="ic">${act.length ? '🔔' : '💤'}</span>
      <span class="m"><b>${title}</b>${open && act.length ? '' : `<small>${esc(sub)}</small>`}</span><span class="chev">${open ? '▴' : '▾'}</span></button>
    ${open ? [...act, ...zz].map(row).join('') : ''}</div>`;
}

let pop = null; // { el, list, until }
function hidePop() { pop?.el.remove(); pop = null; }
function tick() {
  if (document.hidden || !S.fid || !S.me || !S.entries) return;
  const now = Date.now();
  if (pop) { // logged meanwhile (on either phone), or left alone for a while: it goes, the line on Today stays
    const live = new Set(everyAlert(now).flatMap(parts));
    if (now > pop.until || !pop.list.some(a => parts(a).some(k => live.has(k)))) hidePop();
    return;
  }
  if (S.sheet || S.dragging || document.querySelector('.confirm, .pk')) return; // never over something being logged
  const seen = loadMap('alertSeen'), zz = loadMap('alertSnooze');
  // Its time on this phone: later when snoozed; never while silent in quiet hours.
  const list = forPhone(everyAlert(now), prefs()).filter(a => a.ring != null).filter(a => { const t = Math.max(a.ring, ...parts(a).map(k => zz[k] || 0));
    return t <= now && t > now - FRESH && parts(a).some(k => !(seen[k] >= t)); });
  if (!list.length) return;
  for (const a of list) for (const k of parts(a)) seen[k] = now;
  saveMap('alertSeen', seen);
  const one = list.length === 1 ? list[0] : null, el = document.createElement('div');
  el.className = 'rm-pop'; el.setAttribute('role', 'alert');
  el.innerHTML = `${list.some(a => a.kind === 'med' || a.kind === 'temp') ? callLine(now, true) : ''}
    <div class="rm-pop-t"><span class="ic">${one ? icon(one.kind) : '🔔'}</span><span class="m"><b>${list.some(a => a.demo) ? 'Test · ' : ''}${one ? esc(one.title) : `${list.reduce((n, a) => n + a.n, 0)} due now`}</b><small>${esc(one ? one.detail : list.map(a => a.detail || a.title).join(', '))}</small></span></div>
    <div class="btn-row"><button class="btn" data-act="rmpopzz">💤 Snooze 15 min</button><button class="btn primary" data-act="rmpopopen">Open</button></div>`;
  document.body.append(el); pop = { el, list, until: now + L.MIN };
}
setTimeout(tick, 4000); setInterval(tick, 10000); // the first one waits for the records to load
document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(tick, 1500); });
// Open: the card that logs it; a care item, or several at once, opens Today with the rows unfolded.
function openPop() {
  const { list } = pop || { list: [] }, one = list.length === 1 && list[0]; hidePop();
  if (list.length && list.every(a => a.baby != null && a.baby === list[0].baby)) hooks.switchBaby(list[0].baby); // it's the other baby's
  if (one && (one.kind === 'visit' || one.kind === 'vaccine')) return go(one.view);
  const act = one && GO[one.kind]?.[1].match(/"(.*)"/)[1];
  if (act) return actionFn(act)?.();
  open = true; go('home');
}
function go(view) {
  if (S.view !== view) { if (view === 'home') { S.stack = []; S.tab = 'home'; } else { S.stack = [...(S.stack || []), S.view]; history.pushState({ view }, ''); } S.view = view; }
  window.scrollTo(0, 0); render();
}

// ---------- The page ----------
const dayWord = (t, now) => { const n = Math.round((L.startOfDay(t) - L.startOfDay(now)) / L.DAY);
  return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : new Date(t).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }); };
const icon = k => KINDS.find(x => x[0] === k)[1];
let more = false;
const who = a => (a.baby == null ? '' : `data-forbaby="${esc(a.baby)}"`); // the page it opens is that baby's

function nextUp(now) {
  // Repeating ones (daily vitamins) show once here: their next time.
  // Already due and not logged yet comes first, in amber.
  const mine = forPhone(everyAlert(now), prefs()), sorted = mine.sort((a, b) => a.at - b.at), due = sorted.filter(a => a.at <= now && a.kind !== 'visit' && a.kind !== 'vaccine');
  const seen = new Set(), list = mine.filter(a => a.at > now).filter(a => {
    if (a.kind !== 'supp' && a.kind !== 'care') return true;
    const id = a.k.replace(/\d{4}-\d{2}-\d{2}/g, ''); if (seen.has(id)) return false; seen.add(id); return true; });
  if (!list.length && !due.length) return '<div class="panel"><p class="fine" style="margin:0">Nothing coming up. Alerts appear here by themselves from supplements with a time, treatments, vaccines and visits with a date.</p></div>';
  const rows = (more ? list : list.slice(0, 5)).map(a => `<button class="li rm-next ${a.ring == null ? 'silent' : ''}" ${who(a)} data-nav="${a.view}"><span class="ic">${icon(a.kind)}</span>
      <span class="m"><b>${a.demo ? 'Test · ' : ''}${esc(a.title)}</b><small>${a.detail ? `${esc(a.detail)}<br>` : ''}${a.ring == null ? `${dayWord(a.at, now)}, ${hm(a.at)} · 🔕 silent, in quiet hours`
        : `${dayWord(a.ring, now)}, ${hm(a.ring)}${a.ring !== a.at ? ' · waits for the morning' : ''}`}</small></span><span class="chev">›</span></button>`).join('');
  const dueRows = due.map(a => `<button class="li rm-next rm-due" ${who(a)} data-nav="${a.view}"><span class="ic">${icon(a.kind)}</span>
      <span class="m"><b>${a.demo ? 'Test · ' : ''}${esc(a.title)}</b><small>${a.detail ? `${esc(a.detail)}<br>` : ''}Due since ${hm(a.at)}${dayWord(a.at, now) === 'Today' ? '' : ' yesterday'}</small></span><span class="chev">›</span></button>`).join('');
  return `<div class="list">${dueRows}${rows}</div>${list.length > 5 ? `<button class="notebtn" data-act="rmmore">${more ? 'Show less' : `Show all ${list.length + due.length}`}</button>` : ''}`;
}
const sw = (on, label, attr) => `<button class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" ${attr}><span></span></button>`;

function page(app) {
  const now = Date.now(), p = prefs(), gaps = optionsOf('breast').find(o => o.id === 'againGap')?.choices || [], gap = opt('breast', 'againGap');
  const row = ([k, ic, name, when]) => `<div class="opt-row"><span class="ic">${ic}</span><span class="opt-l"><b>${name}</b><small>${esc(when)}</small></span>${sw(p.kinds[k], name, `data-rmkind="${k}"`)}</div>
    ${k === 'feed' && p.kinds.feed ? `<div class="opt-row opt-ch opt-sub"><span class="opt-l"><b>Gap between feeds</b> <span class="opt-sc">Both phones</span><small>From the start of the last feed, breast or bottle. Same gap as the hint on the Feed button.</small></span>
      <div class="gap-opts">${(typeof gaps === 'function' ? gaps() : gaps).map(([v, l]) => `<button class="chip ${String(v) === String(gap) ? 'on' : ''}" data-rmgap="${v}">${esc(l)}</button>`).join('')}</div></div>` : ''}`;
  app.innerHTML = `<div class="screen reminders-screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Reminders</h1><div class="sub">Switches are just for this phone</div></div>${infoBtn('reminders')}</div>
    <div class="panel rm-status"><b>🔕 Phones don't ring yet</b><p>With the app open, a pop-up shows when something is due and Today lists it under Due now. Making a phone ring while the app is closed needs one more piece, which is parked for now.</p></div>
    <div class="section-label">Next up</div>${nextUp(now)}
    <div class="section-label">Tell me about</div><div class="panel">${KINDS.filter(([k]) => shown(k)).map(row).join('')}</div>
    <div class="section-label">Quiet hours</div><div class="panel"><div class="opt-row"><span class="ic">🌙</span><span class="opt-l"><b>${L.nightText()}</b><small>Only medicine doses, temperature checks and the next feed can ring. The rest waits until ${L.hourText(L.NIGHT.to)}; a night supplement stays silent.</small></span>${sw(p.quiet, 'Quiet hours', 'data-rmquiet="1"')}</div>
      <p class="fine" style="margin:8px 0 0">The hours are the app's night: change them in Settings → Baby.</p></div>
    <p class="fine center">For a medicine where the exact time matters, set a phone alarm too.</p>
  </div>`;
}

// The 🔔 row on a feature's settings page that opens Reminders.
const LINKED = { supplement: 1, vaccines: 1, visits: 1, illness: 1, 'p:feed': 1, 'p:care': 1 };
export const reminderLink = id => (LINKED[id] ? `<div class="list">${navRow('reminders', '🔔', 'Reminders', 'What will ring on this phone, and when')}</div>` : '');
export const remindersLine = () => { const p = prefs(), n = KINDS.filter(([k]) => shown(k) && p.kinds[k]).length; return `${n} alert${n === 1 ? '' : 's'} on · this phone`; };

export default {
  id: 'reminders', name: 'Reminders', emoji: '🔔', group: 'Tools', toggle: false, about: 'What will ring on this phone, and when.',
  nav: { view: 'reminders', icon: '🔔', label: 'Reminders' },
  views: { reminders: page },
  actions: { rmmore: () => { more = !more; render(); }, duefold: () => { open = !open; render(); }, rmpopopen: () => openPop(),
    rmpopzz: () => { const l = pop?.list || []; hidePop(); snooze(l); } },
  tap(ds) {
    if (ds.rmsnooze) { later.k = ''; snooze([{ k: ds.rmsnooze }]); return true; }
    if (ds.rmlater != null) { later = { k: ds.rmlater, at: Date.now() }; render(); return true; }
    if (ds.rmskip) { skip(ds.rmskip); return true; }
    if (ds.rmkind) { setPrefs({ kinds: { [ds.rmkind]: !prefs().kinds[ds.rmkind] } }); render(); return true; }
    if (ds.rmquiet) { setPrefs({ quiet: !prefs().quiet }); render(); return true; }
    if (ds.rmgap != null) { setOpt('breast', 'againGap', +ds.rmgap); render(); return true; }
    return false;
  },
};
