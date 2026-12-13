// Supplies list: a shared, free-form shopping list of baby things to restock (diapers, wipes, cloths…).
// Either phone adds items and ticks them off when bought. A ticked item moves to "Got it", where one tap
// brings it back when it runs out again (no retyping). On purpose it doesn't show who added or bought what.
// Data: the "supplies" collection ({ name, bought, boughtAt, addedAt, deleted }), not entries, so it never
// shows in Activity, reports or Notion. Its page is a row on More; the switch in Settings hides it, items stay.

import * as db from '../db.js';
import { S, $, esc, toast, render } from '../core.js';
import { buyHint, lineOn } from './dtypes.js';

const SUGGEST = ['Diapers', 'Wipes', 'Cloths', 'Bottles', 'Nappy cream', 'Milk bags', 'Formula'];
const key = s => s.trim().toLowerCase();
const live = () => (S.supplies || []).filter(x => !x.deleted);

function add(name) {
  name = name.trim().replace(/\s+/g, ' ');
  if (!name) return;
  const same = live().find(x => key(x.name) === key(name));
  if (same && !same.bought) return toast(`${same.name} is already on the list`, []);
  if (same) db.saveItem('supplies', same.id, { bought: false, boughtAt: null, addedAt: Date.now() }); // back from Got it
  else db.saveItem('supplies', db.newItemId('supplies'), { name, bought: false, boughtAt: null, addedAt: Date.now(), deleted: false });
  S.supDraft = '';
}

// Under "Diapers": the brand and size used lately (Diaper used line), so whoever shops buys the right one.
const diaperHint = name => { if (!/^diapers?$|^nappies$/i.test(name.trim()) || !lineOn()) return ''; const h = buyHint(); return h ? `<small class="sup-hint">🧷 ${esc(h)}</small>` : ''; };

function page(app) {
  const all = live(), want = all.filter(x => !x.bought).sort((a, b) => a.addedAt - b.addedAt),
    got = all.filter(x => x.bought).sort((a, b) => b.boughtAt - a.boughtAt);
  const onList = new Set(want.map(x => key(x.name)));
  const sugg = SUGGEST.filter(s => !onList.has(key(s)));
  app.innerHTML = `<div class="screen supplies-screen" style="padding-bottom:40px">
    <div class="topbar"><button class="iconbtn" data-nav="home" aria-label="Back">←</button><div class="grow"><h1>Supplies list</h1>
      <div class="sub">${want.length ? `${want.length} to buy` : 'Nothing to buy'}</div></div></div>
    <div class="sup-add"><input id="sup-new" placeholder="Add something to buy…" autocomplete="off" enterkeyhint="done" value="${esc(S.supDraft || '')}">
      <button class="btn primary" data-act="supadd">Add</button></div>
    ${sugg.length ? `<div class="chips sup-sugg">${sugg.map(s => `<button class="chip" data-supsugg="${esc(s)}">+ ${esc(s)}</button>`).join('')}</div>` : ''}
    <div class="section-label">To buy</div>
    ${want.length ? `<div class="list sup-list">${want.map(x => `<div class="li sup-row"><button class="sup-tick" data-supbuy="${x.id}" aria-label="Got ${esc(x.name)}"></button>
        <span class="m"><b>${esc(x.name)}</b>${diaperHint(x.name)}</span><button class="sup-x" data-suprm="${x.id}" aria-label="Remove ${esc(x.name)}">✕</button></div>`).join('')}</div>`
      : `<div class="empty">All stocked up. Add anything that's running low.</div>`}
    ${got.length ? `<div class="section-label">Got it <span class="sl-hint">tap to add again</span></div>
      <div class="list sup-list got">${got.map(x => `<button class="li sup-row done" data-supback="${x.id}"><span class="sup-tick on">✓</span><span class="m"><b>${esc(x.name)}</b></span></button>`).join('')}</div>
      <button class="btn wide sup-clear" data-act="supclear">Clear the Got it list</button>` : ''}
  </div>`;
}

document.addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && ev.target.id === 'sup-new') { ev.preventDefault(); add(ev.target.value); render(); setTimeout(() => $('#sup-new')?.focus()); }
});
document.addEventListener('input', ev => { if (ev.target.id === 'sup-new') S.supDraft = ev.target.value; });

export default {
  id: 'supplies', name: 'Supplies list', emoji: '🛒', group: 'Tools', defaultOn: true,
  about: 'A shared list of things to restock: diapers, wipes, cloths, bottles. Tick them off when bought.',
  nav: { view: 'supplies', icon: '🛒', label: 'Supplies list' },
  watch: () => db.watchCol('supplies', ({ list }) => { S.supplies = list; if (S.view === 'supplies') render(); }),
  views: { supplies: page },
  actions: {
    supadd: () => { add($('#sup-new')?.value || ''); render(); },
    supclear: () => {
      const got = live().filter(x => x.bought);
      for (const x of got) db.saveItem('supplies', x.id, { deleted: true });
      toast(`${got.length} cleared`, [{ label: 'Undo', fn: () => { for (const x of got) db.saveItem('supplies', x.id, { deleted: false }); } }]);
    },
  },
  tap(ds) {
    if (ds.supsugg) { add(ds.supsugg); render(); return true; }
    const id = ds.supbuy || ds.suprm || ds.supback;
    if (!id) return false;
    const x = live().find(y => y.id === id);
    if (!x) return true;
    if (ds.supbuy) {
      db.saveItem('supplies', id, { bought: true, boughtAt: Date.now() });
      toast(`${x.name} ✓ got it`, [{ label: 'Undo', fn: () => db.saveItem('supplies', id, { bought: false, boughtAt: null }) }]);
    }
    if (ds.supback) db.saveItem('supplies', id, { bought: false, boughtAt: null, addedAt: Date.now() });
    if (ds.suprm) {
      db.saveItem('supplies', id, { deleted: true });
      toast(`${x.name} removed`, [{ label: 'Undo', fn: () => db.saveItem('supplies', id, { deleted: false }) }]);
    }
    return true;
  },
};
