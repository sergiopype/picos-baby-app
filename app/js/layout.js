// Arrange pages (👁 at the top right of Today, Health and More; also Settings → Layout → Arrange Today):
// where things sit on each tab, chosen on each phone.
//
//   Today    Big buttons: up to 4 of the switched-on ones (Feed, Diaper, Sleep, Pump, Solids), in the order picked;
//            they always sit at the bottom, above the tab bar.
//            Blocks: Due now (features/reminders.js), Anniversaries (anniversary.js, only on the day), Happened today, Baby care, Coming up and each Daily check card (Supplements, Tummy Time, Play, Solids).
//            While the baby is ill the Illness card sits right under the Happened today (on top if it's hidden).
//   Health   Blocks: Health handoff (last 24 h and what's due), Coming up, and each health feature's block.
//   More     Rows: Activity, Reports, and each feature's page (Contacts, Supplies list…). "Later" rows stay last.
//
// On every tab (one look for all three pages, Sergio Dec 16): ⓘ beside the title opens the tab's help; drag ≡ to
// reorder; each block has a switch like the big buttons (off = greyed in place, "Not on <tab>", the feature stays
// on; any block can be switched off, the handoff cards too); View: Tiles or List for the whole tab; Text size;
// a ⚙️ Settings row to the main Settings page.
// Grouped blocks (Today: Baby care, Play) have a ▾ button beside the switch: it opens ticks for what shows inside
// (Baby care: which tiles; Play: which activities on the Play page). Tapping a block's name opens its settings.
// List view never adds a tap: each row keeps its quick button on the right (Give, ＋ Measure, 🌡️ Temp…).
//
// Stored on this phone only: the records are shared by both phones, the layout is not, so neither parent
// changes the other's screen. Nothing saved = the standard layout. A block that is new since the order was
// saved (a feature switched on later) goes after the block before it in the standard order.
//
// Feature parts used here (all optional): card/cardRow (Today tile/row), cardInfo ({ icon, name, note } of its row on
// Arrange when that isn't the feature's own name), cardOn (false = no row, the card is an extra that isn't on), care, soon, health + quick (the quick
// button), hand (Health handoff rows: { order, html } or { items }), nav (a row on More).

import { S, esc, store, toast, render, navRow } from './core.js';
import { FEATURES, isOn, active, collectItems } from './features.js';
import { textSizePanel } from './textsize.js';
import { coloActive } from './features/colostrum.js';
import { allTypes as playTypes } from './features/play.js';
import { ownItems } from './features/care.js';
import { opt } from './opts.js';
import { INFO_SVG } from './help.js';
import { rowSettings } from './pagesettings.js';
import { hhandShown } from './blocks.js';

export const MAX_BUTTONS = 4;
const read = k => { try { const v = JSON.parse(store.get(k) || 'null'); return Array.isArray(v) ? v : null; } catch { return null; } };
const write = (k, v) => store.set(k, JSON.stringify(v));

// The three tabs that can be arranged, and their keys on this phone.
export const TABS = {
  home: { name: 'Today', order: 'todayOrder', hide: 'todayHide', view: 'todayView', def: 'tiles', page: 'arrange' },
  health: { name: 'Health', order: 'healthOrder', hide: 'healthHide', view: 'healthView', def: 'tiles', page: 'arrange-health' },
  more: { name: 'More', order: 'moreOrder', hide: 'moreHide', view: 'moreView', def: 'list', page: 'arrange-more' },
};
export const tabOfPage = view => Object.keys(TABS).find(t => TABS[t].page === view);
export const viewOf = tab => (['list', 'tiles'].includes(store.get(TABS[tab].view)) ? store.get(TABS[tab].view) : TABS[tab].def);
// Hidden until switched on: pinned contacts sit on Health; their row on Arrange Today starts off.
const DEF_HIDE = { home: ['contacts'], health: [], more: [] };
const hiddenOf = tab => read(TABS[tab].hide) || DEF_HIDE[tab];
// Showing or hiding on a tab is only set here (Sergio, Dec 21). Settings that used to do it in a feature's own page
// move over once, so what was off on this phone stays off.
function moveOldSwitches() {
  const flip = (tab, id, off) => { const h = hiddenOf(tab); if (h.includes(id) !== off) write(TABS[tab].hide, off ? [...h, id] : h.filter(x => x !== id)); };
  if (store.get('supToday') === 'off') flip('home', 'supplement', true);
  store.set('supToday', '');
  if (store.get('opt.milkstock.card') === 'false') flip('home', 'milkstock', true);
  store.set('opt.milkstock.card', '');
  if (store.get('arrMoved')) return;
  let pin = 'health'; try { pin = JSON.parse(store.get('opt.contacts.pin') || '"health"'); } catch { /* the default */ }
  flip('home', 'contacts', pin !== 'today'); flip('health', 'contacts', pin !== 'health');
  store.set('opt.contacts.pin', ''); store.set('arrMoved', '1');
}
moveOldSwitches();

// ---------- Pure rules (tested in tests/layout.test.mjs) ----------
// The order to show `ids` (standard order) in, given the saved order (or null).
export function orderIds(ids, saved) {
  if (!saved) return [...ids];
  const out = saved.filter((id, i) => ids.includes(id) && saved.indexOf(id) === i);
  ids.forEach((id, i) => {
    if (out.includes(id)) return;
    const prev = ids.slice(0, i).reverse().find(x => out.includes(x));
    out.splice(prev ? out.indexOf(prev) + 1 : 0, 0, id);
  });
  return out;
}
// Which big buttons show, in order: the saved pick (only the available ones), else the first 4.
export function pickButtons(ids, saved) {
  return (saved ? saved.filter(id => ids.includes(id)) : ids).slice(0, MAX_BUTTONS);
}

// ---------- Small HTML helpers ----------
const parse = html => { const t = document.createElement('template'); t.innerHTML = html; return t.content; };
const TINT = { supplement: 'var(--diaper)', growth: 'var(--sleep)', visits: 'var(--sergio)', vaccines: 'var(--warn)', illness: 'var(--danger)',
  cabinet: 'var(--pump)', allergies: 'var(--feed)', milestones: 'var(--warn)', activity: 'var(--sergio)', reports: 'var(--sleep)' };
// A row (.li: icon, title, small lines, badges, chevron) + its quick button, as a List row or a tile.
// Returns { html, extra }: extra = anything that came after the row (the Growth nudge), shown under the group.
function fromRow(html, quick, id, as) {
  const frag = parse(html), el = frag.querySelector('.li, .actbtn');
  if (!el) return { html, extra: '' };
  el.remove();
  const extra = [...frag.childNodes].map(n => n.outerHTML || n.textContent.trim()).join('');
  const attrs = ['data-nav', 'data-act'].filter(a => el.hasAttribute(a)).map(a => `${a}="${esc(el.getAttribute(a))}"`).join(' ');
  const ic = el.querySelector('.ic')?.textContent || '', title = el.querySelector('b')?.textContent || '';
  const smalls = [...el.querySelectorAll('.m small')].map(s => esc(s.textContent)).filter(Boolean);
  const badges = [...el.querySelectorAll(':scope > .badge')].map(b => b.outerHTML).join('');
  const cls = esc([...el.classList].filter(c => c !== 'li' && c !== 'actbtn').join(' ')); // growline, vacline…: kept for styles and tests
  if (as === 'list') {
    return { html: `<div class="li lrow ${cls}" ${attrs} role="button"><span class="ic">${ic}</span>
      <span class="m"><b>${esc(title)}</b>${smalls.map(s => `<small>${s}</small>`).join('')}</span>${badges}${quick || '<span class="chev">›</span>'}</div>`, extra };
  }
  return { html: `<div class="dc htile ${cls}" ${attrs} role="button" style="--dc-c:${TINT[id] || 'var(--accent)'}"><span class="dc-e">${ic}</span><span class="dc-t">${esc(title)}</span>
    ${smalls.length ? `<span class="dc-s">${smalls.join('<br>')}</span>` : ''}${badges ? `<span class="ht-badges">${badges}</span>` : ''}${quick ? quick.replace('class="act-r', 'class="act-r mini') : ''}</div>`, extra };
}
// Small things next to each other (tiles or list rows) share one container, under one section title.
function grouper(view, label) {
  let out = '', run = '', extra = '', labelled = false;
  const flush = () => {
    if (!run) return;
    out += `${labelled || !label ? '' : `<div class="section-label">${label}</div>`}<div class="${view === 'list' ? 'list' : 'daily two'}">${run}</div>${extra}`;
    labelled = true; run = ''; extra = '';
  };
  return { add: (html, ex = '') => { run += html; extra += ex; }, put: html => { flush(); out += html; }, done: () => { flush(); return out; } };
}

// ---------- Groups: ticks for what shows inside a block (this phone) ----------
// Baby care = its features' tiles (Bath, Massage…), Play = its activities. Unticked = not shown on this phone;
// the records stay and the other phone keeps its own ticks.
export const GROUPS = { care: 'careHide', play: 'playHide' };
// Your own care items had a "Show on Today" tick on their card (both phones): one that was off starts unticked here,
// until this phone changes its ticks (ownSeen = the ones already carried over).
const oldOff = () => ownItems().filter(x => x.show === false).map(x => `own:${x.id}`);
const seenOwn = () => store.set('ownSeen', JSON.stringify([...new Set([...(read('ownSeen') || []), ...oldOff()])]));
export const subHidden = blk => { const h = read(GROUPS[blk]) || []; if (blk !== 'care') return h;
  const seen = read('ownSeen') || []; return [...new Set([...h, ...oldOff().filter(id => !seen.includes(id))])]; };
function groupItems(blk, ctx) { // Baby care: only the tiles Today can show now (Cord goes once the cord has fallen off)
  if (blk === 'care') { const ids = collectItems('care', ctx).map(c => c.id);
    return [...active().filter(f => f.care && f.toggle !== false && ids.includes(f.id)).map(f => ({ id: f.id, e: f.emoji, n: f.name })),
      ...ownItems().filter(x => ids.includes(`own:${x.id}`)).map(x => ({ id: `own:${x.id}`, e: x.e || '✨', n: x.n }))]; }
  if (blk === 'play') return playTypes().filter(t => !t.h).map(t => ({ id: t.k, e: t.e, n: t.n }));
  return [];
}
// Today's Baby care tiles, without the unticked ones.
// Baby care settings → Show tiles: Only when due (this phone) keeps just the amber tiles (and the 🦷 suggestion).
export function careItems(ctx) { const off = subHidden('care'), dueOnly = opt('care', 'when') === 'due';
  return collectItems('care', ctx).filter(c => !off.includes(c.id) && (!dueOnly || /class="wk [^"]*\bdue\b/.test(c.html))); }

// ---------- Big buttons (Today) ----------
const BTN = { feed: ['🍼', 'Feed'], pumping: ['🫙', 'Pump'], solid: ['🥣', 'Solids'] };
// Pump's place shows Colostrum while colostrum is collected (colostrum.js).
const btnInfo = id => (id === 'pumping' && coloActive() ? ['🍯', 'Colostrum'] : null) || BTN[id] || [FEATURES.find(f => f.id === id)?.emoji || '', FEATURES.find(f => f.id === id)?.name || id];
const btnCls = id => ({ pumping: 'pump' }[id] || id);

export function bigButtons(ctx) {
  const items = collectItems('button', ctx), shown = pickButtons(items.map(x => x.id), read('bigBtns'));
  return shown.map(id => items.find(x => x.id === id).html).join('');
}
// Switched on, but its big button isn't on Today (all 4 places taken): Settings says so with a pop-up.
export function buttonLeftOut(featId, ctx) {
  const items = collectItems('button', ctx), item = items.find(x => x.id === featId);
  return !!item && !pickButtons(items.map(x => x.id), read('bigBtns')).includes(featId);
}

// ---------- The blocks of each tab ----------
// [{ id, icon, name, note }] in the standard order.
function blockDefs(tab, ctx) {
  const has = part => active().some(f => f[part]);
  const fname = f => (f.id === 'supplement' ? 'Supplements' : f.name);
  // cardOn: a card that only exists while something is on (Cloth diapers, Wash parts…) has no row before that.
  const inOrder = (part, skip = []) => { const shown = collectItems(part, ctx).map(c => c.id), w = active().filter(f => f[part] && !skip.includes(f.id) && (!f.cardOn || f.cardOn()));
    return [...w.filter(f => shown.includes(f.id)).sort((a, b) => shown.indexOf(a.id) - shown.indexOf(b.id)), ...w.filter(f => !shown.includes(f.id))]; };
  if (tab === 'health') {
    return [...(has('hand') ? [{ id: 'hhand', icon: '🔁', name: 'Health handoff', note: "Last 24 h and what's due" }] : []),
      ...(has('soon') ? [{ id: 'soon', icon: '⏰', name: 'Coming up', note: 'Next appointment and vaccines' }] : []),
      ...inOrder('health').map(f => ({ id: f.id, icon: f.emoji, name: f.id === 'contacts' ? f.cardInfo.name : fname(f), note: f.id === 'contacts' ? f.cardInfo.note : 'Health record' }))];
  }
  if (tab === 'more') {
    return [{ id: 'activity', icon: '📋', name: 'Activity', note: 'All records · filter by type or person' },
      { id: 'reports', icon: '📊', name: 'Reports', note: 'Stats, rhythm, night shifts, reports' },
      ...active().filter(f => f.nav).map(f => ({ id: f.id, icon: f.nav.icon, name: f.nav.label, note: f.about || '' }))];
  }
  return [{ id: 'due', icon: '🔔', name: 'Due now', note: 'One line, only while something is due' },
    { id: 'anniv', icon: '🎈', name: 'Anniversaries', note: 'Weeks, months and birthdays, only on the day' },
    { id: 'handoff', icon: '🔁', name: 'Happened today', note: "Last feed, diaper, sleep and Today's totals" },
    ...(has('care') ? [{ id: 'care', icon: '🛁', name: 'Baby care', note: 'Bath, Massage, Nails and the others, in one block' }] : []),
    ...inOrder('card', ['illness']).map(f => ({ id: f.id, icon: f.emoji, name: fname(f), note: 'Daily check card', ...f.cardInfo })),
    ...(has('soon') ? [{ id: 'soon', icon: '⏰', name: 'Coming up', note: 'Vaccines due and the next appointment' }] : [])];
}
const shownIds = (tab, ctx) => { const hide = hiddenOf(tab); return orderIds(blockDefs(tab, ctx).map(b => b.id), read(TABS[tab].order)).filter(id => !hide.includes(id)); };

// Today's middle part. parts = { due, anniv(ill), handoff, care, soon } (HTML with their section titles; care = the tiles).
// While the baby is ill the anniversary card goes right under the Illness card, in its gentler form.
export function todayBlocks(ctx, parts) {
  const view = viewOf('home'), tiles = collectItems('card', ctx), rows = view === 'list' ? collectItems('cardRow', ctx) : [], ids = shownIds('home', ctx);
  const pick = id => rows.find(c => c.id === id) || tiles.find(c => c.id === id); // a card with no row form keeps its tile
  const illItem = pick('illness'), ill = illItem ? `<div class="${view === 'list' && rows.some(r => r.id === 'illness') ? 'list' : 'daily'} ill-pin">${illItem.html}</div>${ids.includes('anniv') ? parts.anniv(true) : ''}` : '';
  const g = grouper(view, 'Daily checks');
  if (!ids.includes('handoff') && ill) g.put(ill);
  for (const id of ids) {
    const card = id !== 'illness' && pick(id);
    if (card) { g.add(card.html); continue; }
    if (id === 'anniv') { if (!ill) g.put(parts.anniv(/class="[^"]*(due-call|poo-warn)/.test(parts.due))); continue; }
    if (id === 'handoff') g.put(parts.handoff + ill);
    else if (id === 'care') g.put(view === 'list' ? careList(ctx) : parts.care || '');
    else g.put(parts[id] || '');
  }
  return g.done();
}
// Baby care in List view: one row each, with its Log button (the same tap as the tile).
function careList(ctx) {
  const rows = careItems(ctx).map(c => {
    const el = parse(c.html).querySelector('[data-care]');
    if (!el) return '';
    const e = el.querySelector('.wk-e')?.textContent || '', b = el.querySelector('b')?.textContent || '', s = el.querySelector('small')?.textContent || '';
    return `<div class="li lrow"><span class="ic">${e}</span><span class="m"><b>${esc(b)}</b><small>${esc(s)}</small></span><button class="act-r" data-care="${esc(el.dataset.care)}">Log</button></div>`;
  }).join('');
  return rows ? `<div class="section-label">Baby care <span class="sl-hint">tap Log</span></div><div class="list">${rows}</div>` : '';
}

// Health: the Health handoff, Coming up, then each health feature's block, in this phone's order.
export function healthBlocks(ctx, parts) {
  const view = viewOf('health'), items = collectItems('health', ctx), g = grouper(view, 'Health records');
  for (const id of shownIds('health', ctx)) {
    if (id === 'hhand') { g.put(healthHandoff(ctx, shownIds('health', ctx).includes('soon') && parts.soon)); continue; }
    if (id === 'soon') { g.put(parts.soon || ''); continue; }
    const it = items.find(x => x.id === id); if (!it) continue;
    const r = fromRow(it.html, FEATURES.find(f => f.id === id)?.quick?.(ctx) || '', id, view);
    g.add(r.html, r.extra);
  }
  return g.done();
}
// Overdue vaccines (order 51) only show here when Coming up isn't on the page: no reading the same thing twice.
export function healthHandoff(ctx, soonShown = false) {
  const rows = collectItems('hand', ctx).filter(hhandShown).filter(x => !(soonShown && x.id === 'vaccines' && x.order === 51)).map(x => x.html).join('');
  return `<div class="section-label">Health handoff <span class="sl-hint">tap for the last 24 h ›</span></div>
    <div class="now handoff hhand" data-l24="health" role="button" tabindex="0" aria-label="Open the last 24 hours, health only">${rows || '<div class="hh-empty">✓ Nothing new in health in the last 24 hours</div>'}</div>`;
}

// More: Activity, Reports and the features' pages, in this phone's order; the "Later" rows stay last.
export function moreBlocks(ctx, laterHtml) {
  const view = viewOf('more'), g = grouper(view, '');
  const rowOf = id => id === 'activity' ? navRow('activity', '📋', 'Activity', 'All records · filter by type or person')
    : id === 'reports' ? navRow('reports', '📊', 'Reports', 'Stats, daily rhythm, night shifts, pediatrician and milestone reports')
    : (f => f && navRow(f.nav.view, f.nav.icon, f.nav.label, f.about || ''))(FEATURES.find(x => x.id === id));
  for (const id of shownIds('more', ctx)) { const h = rowOf(id); if (!h) continue; const r = fromRow(h, '', id, view); g.add(r.html, r.extra); }
  return g.done() + `<div class="list">${laterHtml}</div>`;
}

// ---------- The Arrange page ----------
// Tapping any row's name opens its settings page (Sergio, Dec 13; every row since Dec 16, pagesettings.js).
const featOf = id => rowSettings(id, coloActive());
let openGroup = ''; // the block whose ▾ is open (one at a time; closes when the page is left)
export function renderArrange(app, ctx, tab = 'home') {
  const T = TABS[tab], defs = blockDefs(tab, ctx), hide = hiddenOf(tab), order = orderIds(defs.map(b => b.id), read(T.order)), def = id => defs.find(b => b.id === id);
  if (!defs.some(b => b.id === openGroup && GROUPS[b.id])) openGroup = '';
  const sw = (on, attr, label) => `<button class="switch ${on ? 'on' : ''}" role="switch" aria-checked="${on}" aria-label="${esc(label)}" ${attr}><span></span></button>`;
  const blkRow = id => { const b = def(id), on = !hide.includes(id), items = tab === 'home' && GROUPS[id] ? groupItems(id, ctx) : [], off = items.length ? subHidden(id) : [];
    const note = !on ? `Not on ${T.name}` : items.length ? `${items.filter(x => !off.includes(x.id)).length} of ${items.length} on ${T.name}` : b.note;
    const row = `<div class="ar-row ${on ? '' : 'off'}" ${items.length ? '' : `data-drag="blk" data-id="${id}"`}><span class="drag-h" aria-label="Drag to move">≡</span><span class="ar-e">${b.icon}</span>
      ${featOf(id) ? `<button class="ar-m ar-name" data-featset="${featOf(id)}" aria-label="${esc(b.name)} settings"><b>${esc(b.name)} <span class="chev">›</span></b><small>${esc(note)}</small></button>` : `<span class="ar-m"><b>${esc(b.name)}</b><small>${esc(note)}</small></span>`}
      ${items.length ? `<button class="ar-exp ${openGroup === id ? 'open' : ''}" data-grpopen="${id}" aria-expanded="${openGroup === id}" aria-label="Choose what shows in ${esc(b.name)}">▾</button>` : ''}
      ${sw(on, `data-blkon="${id}"`, `${b.name} on ${T.name}`)}</div>`;
    if (!items.length) return row;
    const ticks = openGroup === id ? `<div class="ar-sub">${items.map(x => { const t = !off.includes(x.id);
      return `<button class="tk ${t ? 'on' : ''}" data-grptick="${id}:${esc(x.id)}" role="checkbox" aria-checked="${t}"><span class="e">${x.e}</span><span class="n">${esc(x.n)}</span><span class="bx">${t ? '✓' : ''}</span></button>`; }).join('')}
      <p class="fine">${id === 'care' ? 'Ticked ones get a tile in the Baby care block on this phone. Unticked keeps its records.' : 'Ticked ones show on the Play page, to log with one tap on this phone. Unticked keeps its records.'}</p></div>` : '';
    return `<div class="ar-grp" data-drag="blk" data-id="${id}">${row.replace('class="ar-row', 'class="ar-row ar-in')}${ticks}</div>`; };
  let buttons = '';
  if (tab === 'home') {
    const items = collectItems('button', ctx), ids = items.map(x => x.id), on = pickButtons(ids, read('bigBtns'));
    const tile = id => { const [e, n] = btnInfo(id); return `<div class="ab-tile ${btnCls(id)}"><span>${e}</span>${esc(n)}</div>`; };
    const btnRow = id => { const [e, n] = btnInfo(id), isOnNow = on.includes(id);
      return `<div class="ar-row ${isOnNow ? '' : 'off'}" data-drag="btn" data-id="${id}"><span class="drag-h" aria-label="Drag to move">≡</span><span class="ar-e">${e}</span>
        ${featOf(id) ? `<button class="ar-m ar-name" data-featset="${featOf(id)}" aria-label="${esc(n)} settings"><b>${esc(n)} <span class="chev">›</span></b><small>${isOnNow ? 'On Today' : 'Not on Today'}</small></button>` : `<span class="ar-m"><b>${esc(n)}</b><small>${isOnNow ? 'On Today' : 'Not on Today'}</small></span>`}
        <button class="switch ${isOnNow ? 'on' : ''}" role="switch" aria-checked="${isOnNow}" aria-label="${esc(n)} button on Today" data-bigbtn="${id}"><span></span></button></div>`; };
    buttons = `<div class="section-label">Big buttons · up to ${MAX_BUTTONS}</div>
      <div class="ab-preview">${on.map(tile).join('') || '<p class="fine">No big buttons. Switch one on below.</p>'}</div>
      <div class="ar-list" data-list="btn">${[...on, ...ids.filter(id => !on.includes(id))].map(btnRow).join('')}</div>`;
  }
  const v = viewOf(tab), viewCard = (id, label, note) => `<button class="vpick ${v === id ? 'on' : ''}" data-viewpick="${id}" aria-pressed="${v === id}"><i class="vp-${id}"></i><b>${label}</b><small>${note}</small></button>`;
  const custom = (tab === 'home' && (read('bigBtns') || Object.values(GROUPS).some(k => read(k)?.length))) || read(T.order) || [...hide].sort().join() !== DEF_HIDE[tab].join() || store.get(T.view);
  app.innerHTML = `<div class="screen arrange-screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Arrange ${T.name}</h1><div class="sub">Just for this phone</div></div>
      <button class="ar-info" data-help="${tab === 'home' ? 'today' : tab}" aria-label="How this page works">${INFO_SVG}</button></div>
    <p class="fine ar-note">Drag ≡ to move a row. The other phone keeps its own layout; the records are shared.</p>
    ${buttons}
    <div class="section-label">${tab === 'more' ? 'Rows' : 'Blocks'} on ${T.name}</div>
    <div class="ar-list" data-list="blk">${order.map(blkRow).join('')}</div>
    ${tab === 'home' && isOn('illness') ? '<p class="fine ar-note">📌 While the baby is ill, the Illness card sits right under the Happened today card (on top if it is hidden).</p>' : ''}
    ${tab === 'more' ? '<p class="fine ar-note">🔒 The coming-later row (Baby journal) stays at the bottom.</p>' : ''}
    <div class="section-label">View</div>
    <div class="vpicks">${viewCard('tiles', 'Tiles', 'Cards side by side')}${viewCard('list', 'List', 'One row each')}</div>
    <p class="fine ar-note">For the whole ${T.name} tab.${tab === 'home' ? ' The Happened today card and the big buttons look the same in both.' : tab === 'health' ? ' The Health handoff looks the same in both.' : ''}</p>
    <div class="section-label">Text size</div>${textSizePanel().replace('<h3>Text size</h3>', '')}
    <div class="list" style="margin-top:14px">${navRow('settings', '⚙️', 'Settings', 'All settings: features on or off, each feature, look, family')}</div>
    <button class="btn primary wide ar-done" data-nav="home">Done</button>
    ${custom ? '<button class="arrange-link" data-act="layoutreset">↺ Back to the standard layout</button>' : ''}
  </div>`;
}

// Taps on an Arrange page. Returns true when handled.
export function layoutTap(ds, ctx) {
  const tab = tabOfPage(S.view);
  if (!tab) return false;
  const T = TABS[tab];
  if (ds.bigbtn) {
    const ids = collectItems('button', ctx).map(x => x.id), on = pickButtons(ids, read('bigBtns'));
    if (on.includes(ds.bigbtn)) {
      if (on.length === 1) { toast('Keep at least one big button', []); return true; }
      write('bigBtns', on.filter(id => id !== ds.bigbtn));
    } else {
      if (on.length >= MAX_BUTTONS) { toast(`Up to ${MAX_BUTTONS} big buttons: switch one off first`, []); return true; }
      write('bigBtns', [...on, ds.bigbtn]);
    }
    render(); return true;
  }
  if (ds.blkon) { const h = hiddenOf(tab); write(T.hide, h.includes(ds.blkon) ? h.filter(id => id !== ds.blkon) : [...h, ds.blkon]); render(); return true; }
  if (ds.grpopen) { openGroup = openGroup === ds.grpopen ? '' : ds.grpopen; render(); return true; }
  if (ds.grptick) {
    const blk = ds.grptick.split(':')[0], item = ds.grptick.slice(blk.length + 1), off = subHidden(blk);
    if (!off.includes(item) && groupItems(blk, ctx).filter(x => !off.includes(x.id)).length === 1) { toast('Keep at least one ticked, or switch the block off', []); return true; }
    write(GROUPS[blk], off.includes(item) ? off.filter(x => x !== item) : [...off, item]); if (blk === 'care') seenOwn(); render(); return true;
  }
  if (ds.viewpick) { store.set(T.view, ds.viewpick); render(); return true; }
  if (ds.act === 'layoutreset') {
    for (const k of [T.order, T.hide, T.view, ...(tab === 'home' ? ['bigBtns', ...Object.values(GROUPS)] : [])]) store.set(k, '');
    if (tab === 'home') seenOwn();
    toast('Back to the standard layout', []); render(); return true;
  }
  return false;
}

// ---------- Dragging (≡ handle) ----------
// The row follows the finger inside its own list; the others move out of the way. Saved when the finger lifts.
let drag = null;
document.addEventListener('pointerdown', ev => {
  const h = ev.target.closest('.arrange-screen .drag-h, .pz-screen .drag-h');
  if (!h) return;
  const row = h.closest('[data-drag]');
  ev.preventDefault();
  drag = { row, list: row.parentElement, id: ev.pointerId };
  S.dragging = true;
  row.classList.add('lift');
  navigator.vibrate?.(10);
});
document.addEventListener('pointermove', ev => {
  if (!drag || ev.pointerId !== drag.id) return;
  ev.preventDefault();
  const rows = [...drag.list.children].filter(r => r !== drag.row && r.dataset.drag);
  const next = rows.find(r => { const b = r.getBoundingClientRect(); return ev.clientY < b.top + b.height / 2; });
  if (next) { if (drag.row.nextElementSibling !== next) drag.list.insertBefore(drag.row, next); }
  else if (drag.list.lastElementChild !== drag.row) drag.list.append(drag.row);
}, { passive: false });
for (const t of ['pointerup', 'pointercancel']) document.addEventListener(t, ev => {
  if (!drag || ev.pointerId !== drag.id) return;
  const { list } = drag, ids = [...list.children].filter(r => r.dataset.drag).map(r => r.dataset.id), tab = tabOfPage(S.view) || 'home';
  drag.row.classList.remove('lift'); drag = null; S.dragging = false;
  if (list.dataset.list === 'tabs') write('tabOrder', ids); // Personalize → Tab bar (app.js)
  else if (list.dataset.list === 'btn') write('bigBtns', [...list.querySelectorAll('.ar-row:not(.off)')].map(r => r.dataset.id).slice(0, MAX_BUTTONS));
  else write(TABS[tab].order, ids);
  render();
});
