// More than one baby (Sergio, Dec 2026): tap the baby's name on Today, one big button per baby drops down.
//
// With one baby nothing here shows: no arrow, no character, no chip on the cards. "+ Add a baby" is in Settings → Baby.
//
// - Which records belong to whom is decided in db.js (the field `baby`). This file only picks the baby on screen
//   (kept per phone) and draws everything about the choice: the header, the drop-down, the chip on each card and page,
//   and the Add a baby page.
// - Each baby has a character (🦊, 🐻…): it is on every page and card where something is logged or read for one baby,
//   so a record for the wrong baby is hard to make. Household things (milk, supplies, contacts, medicines) have none.
// - A card for a new record: the chip picks who it's for. An edit card: the chip moves the record to the other baby.
//   A running feed or sleep: the chip goes to the other baby's, and "It's Leo's, move it" moves a wrong start.
import * as db from './db.js';
import * as L from './logic.js';
import { S, store, esc, render, drawSheet, closeSheet, toast, hooks, all, dur, ago, onBaby, buzz } from './core.js';
import { isOn, sheetDef, actionFn, ownerOf } from './features.js';
import { stamp as diaperStamp } from './features/dtypes.js';
import { dueForLine } from './features/reminders.js';

export const CHARS = [['🦊', '#fbdcbf'], ['🐻', '#cfe0fb'], ['🐰', '#e6d8f7'], ['🐼', '#d5ecdd'], ['🦁', '#fbeab0']];
const free = () => CHARS.map(c => c[0]).find(c => !S.babies.some(b => charOf(b) === c)) || '🐻';
export const charOf = b => b?.char || CHARS[Math.max(0, S.babies.findIndex(x => x.id === b?.id)) % CHARS.length][0];
export const multi = () => S.babies.length > 1;
export const curId = () => S.baby?.id || '';
export const others = () => S.babies.filter(b => b.id !== curId());
const byId = id => S.babies.find(b => b.id === (id || ''));
export const nameOf = b => b?.name || 'Baby';
export const avatar = (b, cls = '') => `<span class="bb-av ${cls}" style="background:${(CHARS.find(c => c[0] === charOf(b)) || CHARS[0])[1]}" aria-hidden="true">${charOf(b)}</span>`;
const everyWord = () => (S.babies.length === 2 ? 'Both babies' : 'All babies');

export function ageText(birth, now = Date.now()) {
  if (!birth) return '';
  const d = Math.floor((L.startOfDay(now) - new Date(`${birth}T00:00`).getTime()) / L.DAY), n = (x, w) => `${x} ${w}${x === 1 ? '' : 's'}`;
  if (d < 0) return `due in ${n(-d, 'day')}`;
  if (d < 14) return n(d, 'day');
  const m = L.monthsOld(birth);
  return m < 3 ? n(Math.floor(d / 7), 'week') : m < 24 ? n(m, 'month') : n(Math.floor(m / 12), 'year');
}

// ---------- The babies of the family ----------
let first = null, rest = [];
S.babies = [];
function refresh() {
  S.babies = [{ ...(first || {}), id: '' }, ...rest.filter(b => !b.deleted).sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0))];
  const want = store.get('baby') || '', cur = byId(want);
  if (cur) S.baby = want ? cur : first;
}
export function watchBabies() {
  return [db.watchBaby(b => { first = b; refresh(); render(); }),
    db.watchCol('babies', ({ list, fromCache }) => {
      rest = list; refresh();
      if (!byId(store.get('baby')) && !fromCache) switchBaby(''); // removed on the other phone
      else render();
    })];
}
// Before the first records arrive: the baby this phone had on screen last time.
export const startBaby = () => db.setBaby(store.get('baby') || '');
export const forgetBaby = () => { store.set('baby', ''); db.setBaby(''); first = null; rest = []; S.babies = []; };
export const saveCurrentBaby = fields => (curId() ? db.saveOtherBaby(curId(), fields) : db.saveBaby(fields));

// Puts another baby on screen: every list is handed out again, filtered (db.setBaby), and what was loaded for the
// first one (older days, reports) is dropped. The page stays the same.
export function switchBaby(id = '') {
  if ((byId(id)?.id ?? '') === (store.get('baby') || '')) return;
  store.set('baby', id);
  S.switching = true;
  try {
    S.older = []; S.olderFrom = S.since; S.sel = null; S.ggTip = null;
    refresh(); db.setBaby(id); for (const f of onBaby) f();
  } finally { S.switching = false; }
  render();
}
hooks.switchBaby = switchBaby;

// Reads something as if another baby were on screen (its status, what is due), without switching. Only for reading,
// and never across an await.
const LISTS = { entries: 'entries', supplements: 'supplements', growth: 'type:growth', care: 'type:care', vaccines: 'vaccines', vacDoses: 'type:vaccine', visits: 'type:visit',
  milestones: 'type:milestone', solids: 'type:solid', allergies: 'allergies', illnesses: 'illnesses', illnessRecs: 'type:illness', asks: 'ask' };
export function withBaby(id, fn) {
  if (id === curId()) return fn();
  const keep = { baby: S.baby, older: S.older }; for (const k in LISTS) keep[k] = S[k];
  try {
    for (const k in LISTS) S[k] = db.listFor(LISTS[k], id);
    S.older = []; S.baby = byId(id) || S.baby;
    return fn();
  } finally { Object.assign(S, keep); }
}
hooks.withBaby = withBaby;
hooks.otherBabies = () => others().map(b => b.id);

// What a baby is doing, for the big buttons: the running timer first, then the last feed.
export function statusOf(id, now = Date.now()) {
  return withBaby(id, () => {
    const list = all(), of = L.openFeed(list, now), sl = isOn('sleep') && L.runningSleep(list), last = L.lastFeedSession(list), out = [];
    if (of) out.push(`🍼 Feeding ${dur(now - of.start)}`);
    if (sl) out.push(`😴 Asleep ${dur(now - sl.start)}`);
    if (!of && last) { const a = ago(last.start); out.push(`🍼 Fed ${a === 'just now' ? a : `${a} ago`}`); }
    const { n: due, top } = dueForLine(now); // without what is snoozed on this phone
    if (due) out.push(top ? `${top}${due > 1 ? ` + ${due - 1} due` : ''}` : `🔔 ${due} due now`);
    return { lines: out, feeding: !!of, due, urgent: !!top };
  });
}
const wants = b => { const s = statusOf(b.id); return s.due > 0 || s.feeding; };

// ---------- Header ----------
const CHEV = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 10l5 5 5-5" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// The left of the Today and Health headers: with several babies it is one button that opens the drop-down.
export function headHtml(title, sub) {
  if (!multi()) return `<div class="grow"><h1>${title}</h1><div class="sub">${sub}</div></div>`;
  const mark = others().some(wants);
  return `<button class="bb-head" data-act="babies" aria-haspopup="true" aria-label="${esc(nameOf(S.baby))}. Change baby${mark ? ', something is due or running for the other baby' : ''}">${avatar(S.baby)}<span class="grow"><h1>${title}</h1><span class="sub">${sub}</span></span><i class="bb-ar">${CHEV}${mark ? '<u></u>' : ''}</i></button>`;
}
// One slim line on Today per other baby: awake or asleep, the last feed, and what is due (medicine by name), so
// nothing hides behind the switch and one look covers both. A tap goes to that baby.
export function otherLines(now = Date.now()) {
  return multi() ? others().map(b => ({ b, s: statusOf(b.id, now) }))
    .map(({ b, s }) => `<button class="bb-line ${s.urgent ? 'urgent' : ''}" data-babygo="${b.id}">${avatar(b, 'xs')}<span class="m"><b>${esc(nameOf(b))}</b> · ${s.lines.length ? s.lines.map(esc).join(' · ') : 'nothing logged yet'}</span><span class="chev">›</span></button>`).join('') : '';
}

// Settings → Features: whose switches these are, one tap to the other baby's.
export const babySwitches = () => (multi() ? `<div class="bb-pick" style="--n:${Math.min(3, S.babies.length)}">${S.babies.map(b => `<button class="${b.id === curId() ? 'on' : ''}" data-babygo="${b.id}" data-stay="1">${avatar(b)}<b>${esc(nameOf(b))}</b></button>`).join('')}</div>
  <p class="fine">These switches are for ${esc(nameOf(S.baby))}. Pumping, colostrum, milk stock, supplies, medicines, contacts, reminders and night shifts are the same for ${everyWord().toLowerCase()}.</p>` : '');

// ---------- The drop-down ----------
export const dropOpen = () => !!document.querySelector('.bb-drop');
export function closeDrop(fromBack = false) {
  if (!dropOpen()) return;
  document.querySelector('.bb-drop').remove(); document.querySelector('.bb-dim')?.remove();
  if (!fromBack) { S.ignorePop = true; history.back(); }
}
function openDrop() {
  if (dropOpen()) return closeDrop();
  history.pushState({ drop: true }, '');
  const now = Date.now(), wide = S.babies.length > 2;
  const tile = b => { const on = b.id === curId();
    return `<button class="bb-tile ${on ? 'on' : ''}" data-babygo="${b.id}" aria-pressed="${on}">${avatar(b, 'big')}<span><b>${esc(nameOf(b))}</b><small>${esc(ageText(b.birth, now))}</small>${statusOf(b.id, now).lines.map(l => `<em>${esc(l)}</em>`).join('')}</span>${on ? '<u>✓</u>' : ''}</button>`; };
  document.body.insertAdjacentHTML('beforeend', `<div class="bb-dim"></div><div class="bb-drop" role="dialog" aria-label="Choose a baby">
    <div class="bb-top"><h2>Which baby?</h2><button class="iconbtn" data-babyclose aria-label="Close">${CHEV}</button></div>
    <div class="bb-tiles ${wide ? 'rows' : ''}">${S.babies.map(tile).join('')}</div><button class="notebtn bb-add" data-nav="set-addbaby">＋ Add a baby</button></div>`);
}

// ---------- The chip on pages and cards ----------
// Pages about the household or the app itself have no baby.
const HOUSE_VIEWS = ['stock', 'supplies', 'contacts', 'cabinet', 'nights', 'pumptrend', 'settings', 'feature', 'reminders', 'home', 'health'];
const HOUSE_CARDS = ['pump', 'pumped', 'colo', 'colosaved', 'milk', 'med', 'contact', 'contactview', 'supitem', 'dtform', 'ftedit', 'careown'];
const MOVES = ['feed', 'sleep', 'diaper', 'tummy', 'play', 'care', 'growth']; // the others point to a baby's own list (a supplement, a vaccine, an illness)
const BOTH = ['diaper']; // cards that can save for every baby at once
const REOPEN = { supgive: 'supgive', illgive: 'illgive' }; // cards filled in from the baby's own lists start again
const houseType = t => db.HOUSE_TYPES.includes(t);
// What the chip on a card does: 'pick' (a new record), 'move' (a saved one), 'go' (a running timer), 'fixed' or '' (no chip).
function chipMode(sh) {
  if (!sh || sh.back || HOUSE_CARDS.includes(sh.kind)) return '';
  if (sh.kind === 'edit') return houseType(sh.draft?.type) ? '' : MOVES.includes(sh.draft?.type) ? 'move' : 'fixed';
  if (sh.kind === 'sleep' || (sh.kind === 'feed' && L.openFeed(all()))) return 'go';
  if (sh.kind === 'pastone' && sh.what === 'pump') return '';
  if (sh.id || (sh.draft?.id && !sh.draft.isNew) || ['vacgive', 'vacedit'].includes(sh.kind)) return 'fixed';
  return 'pick';
}
const chip = (inner, attr, label) => `<button class="forb" ${attr} aria-label="${esc(label)}">${inner}</button>`;
export function decorateBaby() {
  if (!multi() || !S.fid || !S.me) return;
  const top = document.querySelector('#app .topbar');
  if (top && !top.classList.contains('selbar') && !top.querySelector('.forb, .bb-head') && !HOUSE_VIEWS.includes(S.view) && !/^(set-|arrange)/.test(S.view)) {
    top.insertAdjacentHTML('beforeend', chip(`${avatar(S.baby, 'sm')}<i class="bb-ar">${CHEV}</i>`, 'data-act="babies"', `${nameOf(S.baby)}. Change baby`));
    // The name goes first on the small line under the title.
    const box = top.querySelector('.grow'); let sub = box?.querySelector('.sub');
    if (box && !sub) { box.insertAdjacentHTML('beforeend', '<div class="sub"></div>'); sub = box.querySelector('.sub'); }
    if (sub) { sub.classList.add('bb-sub'); sub.insertAdjacentHTML('afterbegin', `<b>${esc(nameOf(S.baby))}</b>${sub.textContent.trim() ? ' · ' : ''}`); }
  }
  const head = document.querySelector('#sheet:not([hidden]) .sheet-title'), mode = chipMode(S.sheet);
  if (!head || !mode || head.querySelector('.forb')) return;
  head.classList.toggle('bb-long', (head.querySelector('h2')?.textContent || '').split(/\s+/).some(w => w.length > 9)); // "Add measurement": room for the long word beside the name
  const sh = S.sheet;
  head.insertAdjacentHTML('beforeend', mode === 'fixed' ? `<span class="forb fixed">${avatar(S.baby, 'sm')}<span>${esc(nameOf(S.baby))}</span></span>`
    : chip(sh.both ? `<span class="bb-pair">${S.babies.map(b => avatar(b, 'sm')).join('')}</span><span>${everyWord().split(' ')[0]}</span><i class="bb-ar">${CHEV}</i>` : `${avatar(S.baby, 'sm')}<span>${esc(nameOf(S.baby))}</span><i class="bb-ar">${CHEV}</i>`, 'data-act="babypick"', sh.both ? `${everyWord()}. Change` : `For ${nameOf(S.baby)}. Change`));
  if (!sh.babyOpen || document.querySelector('#sheet .bb-pick')) return;
  const cell = (inner, name, on, attr) => `<button class="${on ? 'on' : ''}" aria-pressed="${on}" ${attr}>${inner}<b>${esc(name)}</b></button>`;
  const cells = S.babies.map(b => cell(avatar(b), nameOf(b), !sh.both && b.id === curId(), `data-babyfor="${b.id}"`));
  if (BOTH.includes(sh.kind)) cells.push(cell(`<span class="bb-pair">${S.babies.map(b => avatar(b)).join('')}</span>`, everyWord(), !!sh.both, 'data-babyfor="*"'));
  const what = sh.kind === 'sleep' ? 'sleep' : 'feed';
  head.insertAdjacentHTML('afterend', `<div class="bb-pick" style="--n:${Math.min(3, cells.length)}">${mode === 'move' ? '<p>Whose is it? Tap to move it.</p>' : ''}${cells.join('')}
    ${mode === 'go' ? others().map(b => `<button class="bb-move" data-babymove="${b.id}">This ${what} is ${esc(nameOf(b))}'s, not ${esc(nameOf(S.baby))}'s: move it</button>`).join('') : ''}</div>`);
}

// Moves saved records to another baby (their ⭐ milestones too) and follows them there. Undo brings everything back.
function move(list, to) {
  const from = curId(), ids = list.flatMap(e => [e.id, ...(e.mileId ? [e.mileId] : [])]);
  const set = b => { for (const id of ids) db.saveEntry(id, { baby: b }); };
  set(to); switchBaby(to); buzz();
  toast(`Moved to ${nameOf(byId(to))} · now on ${nameOf(byId(to))}`, [{ label: 'Undo', fn: () => { if (S.sheet) closeSheet(); set(from); switchBaby(from); } }]);
}
function pickFor(id) {
  const sh = S.sheet, mode = chipMode(sh); if (!sh) return;
  sheetDef(sh.kind)?.keep?.();
  if (document.querySelector('#note')) sh.note = document.querySelector('#note').value;
  sh.babyOpen = false;
  if (id === '*') { sh.both = true; return drawSheet(); }
  sh.both = false;
  if (id === curId()) return drawSheet();
  if (mode === 'move') { const e = all().find(x => x.id === sh.draft.id) || sh.draft; move([e], id); return S.sheet && drawSheet(); }
  if (mode === 'go') { // a running timer: over to the other baby's own
    const kind = sh.kind, was = nameOf(S.baby); closeSheet(); switchBaby(id);
    toast(`Now on ${nameOf(S.baby)} · ${was}'s ${kind} keeps running`, []);
    const run = kind === 'feed' || L.runningSleep(all());
    return run && setTimeout(() => actionFn(kind)?.(), 80); // after the card's own history step
  }
  switchBaby(id);
  if (REOPEN[sh.kind]) { closeSheet(); return setTimeout(() => actionFn(REOPEN[sh.kind])?.(), 80); }
  if (sh.kind === 'feed') { const { startOffset, customTime, note, showNote, askDoc } = sh; actionFn('feed')?.(); Object.assign(S.sheet, { startOffset, customTime, note, showNote, askDoc }); }
  drawSheet();
}

// ---------- One record for every baby ----------
// Chosen on the card ("Both babies"), or after a one-tap record with "＋ 🐻" on the pop-up. Each baby gets its own copy.
const SHARE = ['diaper', 'sleep', 'care', 'tummy', 'play'];
function copyTo(e, id) {
  const { mileId, ...c } = e, n = { ...c, id: db.newId(), baby: id };
  if (e.type === 'diaper' && e.dbrand !== 'Cloth') { for (const k of ['dtype', 'dbrand', 'dline', 'dsize']) delete n[k]; Object.assign(n, withBaby(id, () => diaperStamp())); }
  db.saveEntry(n.id, n); return n.id;
}
// Whose record a pop-up is about: the baby whose record was written just before it. '' = more than one, or none.
hooks.toastBaby = text => { const t = multi() ? db.justTouched() : []; return t.length === 1 && byId(t[0]) && !S.babies.some(b => text.includes(nameOf(b))) && !text.startsWith(everyWord()) ? nameOf(byId(t[0])) : ''; };
hooks.babyOnLog = (e, both) => {
  if (!multi() || houseType(e.type)) return { both: '', actions: [], undo: () => {} };
  const made = both ? others().map(b => copyTo(e, b.id)) : [], other = others()[0];
  const busy = id => withBaby(id, () => (e.type === 'sleep' && L.runningSleep(all())) || (e.type === 'tummy' && e.end == null && all().some(x => x.type === 'tummy' && x.end == null)));
  const add = !both && S.babies.length === 2 && SHARE.includes(e.type) && !busy(other.id);
  return { both: both ? everyWord() : '', undo: () => made.forEach(id => db.saveEntry(id, { deleted: true })),
    actions: add ? [{ label: `${nameOf(other)} too`, fn: () => { const id = copyTo(e, other.id); render(); toast(`Saved for ${nameOf(other)} too`, [{ label: 'Undo', fn: () => db.saveEntry(id, { deleted: true }) }]); } }] : [] };
};

// ---------- Settings → Baby, and Add a baby ----------
let pickChar = null; // the character tapped on the page, until Save
const taken = (c, id) => S.babies.some(b => b.id !== id && charOf(b) === c);
const charRow = (cur, id) => `<div class="section-label">Pick a character</div><div class="bb-chars">${CHARS.map(([c, bg]) => `<button class="${c === cur ? 'on' : ''}" data-babychar="${c}" ${taken(c, id) ? 'disabled' : ''} aria-label="Character ${c}${taken(c, id) ? ', taken' : ''}" aria-pressed="${c === cur}" style="background:${bg}">${c}</button>`).join('')}</div>`;
const fields = b => `<label class="field"><span>Name or nickname</span><input id="s-name" value="${esc(b?.name || '')}" autocomplete="off"></label>
      <label class="field"><span>Birth date (or due date)</span><input id="s-birth" type="date" value="${esc(b?.birth || '')}"></label>`;
export function babyPage() {
  const seg = multi() ? `<div class="bb-pick" style="--n:${Math.min(3, S.babies.length)}">${S.babies.map(b => `<button class="${b.id === curId() ? 'on' : ''}" data-babygo="${b.id}" data-stay="1">${avatar(b)}<b>${esc(nameOf(b))}</b></button>`).join('')}</div>` : '';
  return `${seg}<div class="panel">${fields(S.baby)}${multi() ? charRow(pickChar || charOf(S.baby), curId()) : ''}
      <button class="btn primary wide" data-act="savebaby">Save</button></div>
      <div class="list"><button class="li" data-nav="set-addbaby"><span class="ic">👶</span><span class="m"><b>＋ Add a baby</b><small>Twins or a new sibling: own records, same family</small></span><span class="chev">›</span></button></div>
      ${curId() ? `<button class="dellink bb-del" data-act="babydel">Remove ${esc(nameOf(S.baby))}</button>` : ''}`;
}
export function addPage() {
  const who = nameOf(S.babies[0]);
  return `<div class="panel">${fields(null)}${charRow(pickChar || free())}</div>
    <div class="panel"><h3>Shared with ${esc(who)}</h3><p style="margin-bottom:0">Milk stock, pumping, supplies, medicines and contacts belong to the household. Feeds, sleep, diapers and health records are kept apart for each baby. Nobody needs a new link.</p></div>
    <button class="btn primary wide" data-act="babyadd">Add baby</button>`;
}
export const pageLeft = () => { pickChar = null; };
export const babyActions = {
  babies: openDrop,
  babypick: () => { const sh = S.sheet; if (!sh) return; sheetDef(sh.kind)?.keep?.(); if (document.querySelector('#note')) sh.note = document.querySelector('#note').value; sh.babyOpen = !sh.babyOpen; drawSheet(); },
  savebaby: () => {
    const name = document.querySelector('#s-name').value.trim();
    if (multi() && !name) return toast('Type a name first', []);
    saveCurrentBaby({ name, birth: document.querySelector('#s-birth').value, ...(multi() ? { char: pickChar || charOf(S.baby) } : {}) }); pickChar = null; toast('Saved', []);
  },
  babyadd: () => {
    const name = document.querySelector('#s-name').value.trim(), birth = document.querySelector('#s-birth').value;
    if (!name) { document.querySelector('#s-name').focus(); return toast('Type a name first', []); }
    if (S.babies.some(b => nameOf(b).toLowerCase() === name.toLowerCase())) return toast(`There is already a ${name}: use another name`, []);
    const id = db.newBabyId(), char = pickChar || free(), b = { name, birth, char, createdAt: Date.now(), by: S.me, deleted: false };
    if (!S.baby?.char && !curId()) db.saveBaby({ char: charOf(S.babies[0]) }); // the first baby keeps the character it had on this page
    db.saveOtherBaby(id, b); rest = [...rest.filter(x => x.id !== id), { ...b, id }]; refresh(); pickChar = null;
    switchBaby(id); S.stack = []; S.view = S.tab = 'home'; history.replaceState(null, ''); window.scrollTo(0, 0); render();
    toast(`${name} added · tap the name to switch`, []);
  },
  babydel: () => {
    const b = S.baby, id = curId();
    import('./core.js').then(({ confirmBox }) => confirmBox(`Remove ${nameOf(b)} from the app?`, 'Remove', () => {
      db.saveOtherBaby(id, { deleted: true }); switchBaby('');
      toast(`${nameOf(b)} removed`, [{ label: 'Undo', fn: () => { db.saveOtherBaby(id, { deleted: false }); } }]);
    }, { sub: 'Its records are kept and come back if you undo this.', danger: true }));
  },
};
export function babyTap(ds) {
  if (ds.forbaby != null) { switchBaby(ds.forbaby); return false; } // a row about one baby that opens a page: first that baby, then the page
  if (ds.babyclose != null) { closeDrop(); return true; }
  if (ds.babygo != null) { const go = () => { switchBaby(ds.babygo); if (!ds.stay) window.scrollTo(0, 0); }; pickChar = null; closeDrop(); go(); return true; }
  if (ds.babyfor != null) { pickFor(ds.babyfor); return true; }
  if (ds.babymove != null) { // a feed or sleep started on the wrong baby: every part of it goes over, still running
    const sh = S.sheet, list = all(), of = sh.kind === 'feed' && L.openFeed(list), recs = of ? of.parts : list.filter(e => e.id === sh.runningId), to = ds.babymove;
    const taken = withBaby(to, () => (of ? L.openFeed(all()) : L.runningSleep(all())));
    if (taken) { toast(`${nameOf(byId(to))} already has a ${of ? 'feed' : 'sleep'} running`, []); return true; }
    closeSheet(); move(recs, to); return true;
  }
  if (ds.babychar) { const n = document.querySelector('#s-name')?.value, d = document.querySelector('#s-birth')?.value; pickChar = ds.babychar; render();
    if (n != null) document.querySelector('#s-name').value = n; if (d != null) document.querySelector('#s-birth').value = d; return true; }
  return false;
}
document.addEventListener('click', ev => { if (ev.target.closest?.('.bb-dim')) closeDrop(); });

// Its look lives here with it.
document.head.insertAdjacentHTML('beforeend', `<style id="babies-css">
.bb-av { flex: none; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; font-size: 27px; line-height: 1; }
.bb-av.sm { width: 32px; height: 32px; font-size: 19px; } .bb-av.xs { width: 26px; height: 26px; font-size: 16px; } .bb-av.big { width: 64px; height: 64px; font-size: 40px; }
.bb-head { flex: 1; min-width: 0; display: flex; align-items: center; gap: 10px; text-align: left; background: none; border: 0; padding: 0; min-height: 48px; color: var(--text); }
.bb-head .grow { flex: 0 1 auto; min-width: 0; display: block; } .bb-head h1 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin: 0; }
.bb-ar { flex: none; position: relative; width: 32px; height: 32px; border-radius: 50%; background: var(--card); display: grid; place-items: center; } .bb-ar svg, .bb-top svg { width: 20px; height: 20px; }
.bb-ar u { position: absolute; right: -1px; top: -1px; width: 11px; height: 11px; border-radius: 50%; background: var(--feed); border: 2px solid var(--bg); }
.bb-dim { position: fixed; inset: 0; z-index: 40; background: rgb(0 0 0 / .4); }
.bb-drop { position: fixed; left: 0; right: 0; top: 0; z-index: 41; max-height: 92vh; overflow: auto; background: var(--bg); border-radius: 0 0 22px 22px; padding: calc(10px + env(safe-area-inset-top)) 16px 14px; box-shadow: 0 14px 34px rgb(0 0 0 / .25); animation: bb-in .16s ease-out; }
@keyframes bb-in { from { transform: translateY(-24px); opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .bb-drop { animation: none; } }
.bb-top { display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px; } .bb-top h2 { margin: 0; font-size: var(--fs-title); } .bb-top svg { transform: rotate(180deg); }
.bb-tiles { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.bb-tile { position: relative; min-width: 0; background: var(--card); color: var(--text); border: 2.5px solid transparent; border-radius: 16px; padding: 16px 8px 14px; display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; }
.bb-tile.on { border-color: var(--text); } .bb-tile > span:not(.bb-av) { min-width: 0; max-width: 100%; }
.bb-tile b { display: block; font: 700 var(--fs-title)/1.2 var(--font-head); overflow-wrap: anywhere; } .bb-tile small { display: block; color: var(--muted); font-size: var(--fs-small); }
.bb-tile em { display: block; margin-top: 5px; font-style: normal; font-weight: 700; font-size: var(--fs-small); line-height: 1.3; }
.bb-tile > u { position: absolute; right: 8px; top: 8px; width: 24px; height: 24px; border-radius: 50%; background: var(--text); color: var(--bg); text-decoration: none; font: 800 14px/24px var(--font-body); }
.bb-tiles.rows { grid-template-columns: 1fr; } .rows .bb-tile { flex-direction: row; text-align: left; padding: 10px 44px 10px 12px; gap: 14px; } .rows .bb-av.big { width: 52px; height: 52px; font-size: 32px; }
.bb-add { display: block; margin: 8px auto 0; min-height: 44px; }
.forb { flex: none; margin-left: auto; display: flex; align-items: center; gap: 7px; min-height: 44px; max-width: 150px; background: var(--card); color: var(--text); border: 0; border-radius: 999px; padding: 4px 13px 4px 6px; font: 800 var(--fs-small)/1.2 var(--font-body); }
.forb > span:not(.bb-av):not(.bb-pair) { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .topbar .forb { padding: 4px 6px; gap: 1px; } .forb .bb-ar { width: 22px; height: 22px; background: none; } .forb .bb-ar svg { width: 18px; height: 18px; }
.topbar .bb-sub { display: block !important; max-height: 2.7em; overflow: hidden; line-height: 1.3; }
.topbar:has(.filterbtn) .forb .bb-ar { display: none; } .sheet-title .forb { max-width: 124px; } .bb-long h2 { font-size: var(--fs-body); min-width: 0; } .bb-long .forb .bb-ar { display: none; } .bb-long .forb { max-width: 108px; padding-right: 10px; }
.forb.fixed { background: none; padding-right: 4px; }
.forb + .dotsbtn, .topbar .forb + .dotsbtn { margin-left: 8px !important; } .topbar .filterbtn + .forb { margin-left: 8px; }
.bb-pair { display: flex; justify-content: center; } .bb-pair .bb-av + .bb-av { margin-left: -12px; }
.bb-pick { display: grid; grid-template-columns: repeat(var(--n, 2), minmax(0, 1fr)); gap: 8px; margin: 2px 0 14px; } .bb-pick p, .bb-pick .bb-move { grid-column: 1 / -1; margin: 0; }
.bb-pick p { color: var(--muted); font-size: var(--fs-small); }
.bb-pick > button:not(.bb-move) { display: flex; flex-direction: column; align-items: center; gap: 5px; min-width: 0; background: var(--card); color: var(--text); border: 2.5px solid transparent; border-radius: 14px; padding: 10px 4px; }
.bb-pick > button.on { border-color: var(--text) !important; } .bb-pick b { font-size: var(--fs-small); overflow-wrap: anywhere; }
.bb-move { min-height: 48px; background: var(--card); border: 1.5px solid var(--line); border-radius: 12px; padding: 6px 10px; color: var(--text); font: 700 var(--fs-small)/1.3 var(--font-body); }
.bb-line { width: 100%; min-height: 44px; display: flex; align-items: center; gap: 10px; margin: 0 0 10px; padding: 7px 12px; background: var(--card); color: var(--text); border: 0; border-radius: 14px; text-align: left; font-size: var(--fs-small); } .bb-line .m { flex: 1; min-width: 0; line-height: 1.35; } .bb-line.urgent { box-shadow: inset 0 0 0 2px var(--feed); }
.tab-screen .topbar:has(.bb-head) { position: sticky; top: 0; z-index: 5; background: var(--bg); margin-left: -16px; margin-right: -16px; padding-left: 16px; padding-right: 16px; }
html.page-slim .tab-screen .topbar:has(.bb-head) { padding-top: 4px; padding-bottom: 4px; border-bottom: 1px solid var(--line); } html.page-slim .bb-head .sub { display: none; } html.page-slim .bb-head h1 { font-size: var(--fs-title); }
html.page-slim .bb-head .bb-av { width: 34px; height: 34px; font-size: 20px; }
.bb-chars { display: flex; justify-content: space-between; gap: 6px; margin-bottom: 14px; } .bb-chars button { width: 52px; height: 52px; border-radius: 50%; border: 3px solid transparent; font-size: 30px; line-height: 1; padding: 0; opacity: .75; } .bb-chars button:disabled { opacity: .25; filter: grayscale(1); } .bb-chars .on { border-color: var(--text); opacity: 1; }
.bb-del { display: block; margin: 18px auto 0; }
</style>`);
