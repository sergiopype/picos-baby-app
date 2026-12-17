// Offline support: the app's own files are kept on the phone so it opens with no signal.
// Strategy: show the saved copy instantly, fetch a fresh copy in the background for next time.
// That's how updates arrive by themselves. Bump VERSION when files are added or removed.
const VERSION = 'picos-v95'; // Dec 17 night: Doctor visits to book (no date yet, Aim for age or month, Today chip, 📅 Set date, Clear date) (v94: Dec 17 eve: Milk stock refresh (Fridge / Freezer bands that fold, amount-first rows, Colostrum tab alike, own bag codes, Row size, Show on each bag, time of day words) (v93: Dec 17: Reports, Milk stock, Supplies, Handoff, Coming up, Health handoff and Activity settings (v92: Dec 17: Visits, Vaccines, Illness and Milestones settings (corrected age, after-vaccine watch) (v91: Dec 17: Baby care own items, Supplements, Growth (WHO lines), Cabinet, Allergies and Contacts settings (v90: Dec 17: Sleep, Diaper, Tummy, Play and Solids settings (own places, covers, sounds, activities) (v89: Dec 17: Feed, Pump and Colostrum settings (v88: Dec 17: feature settings, one shared pattern (Simple·Detailed, Show, How it works, Extras) + one "Night is from … to …" (v87: Dec 16 night: illness: only Sick visits link by date, other medicines = history + ＋ Add to treatment (v86: Dec 16 late: red Cancel this feed / sleep / pump for timers started by mistake (asks first, Undo) (v85: Dec 16 night: Health records refresh (Growth weight first + coloured chips, Vaccines progress + green Mark given + Given fold, Medicine cabinet tags + group folds, livelier Allergies, bold section titles, + Add a note folded, Save full width, initials only) (v84: Dec 16 late: Give medicine: full-width dose box, ＋ Add a medicine, Give every Other (typed hours) (v83: Dec 16 eve: settings behind every Arrange row (Feed, Baby care folds, Handoff, Coming up…), ⓘ on every settings page (v82: illness ↔ doctor visits (For illness, prescribed → Treatment, ＋ Book), Give card always, Check temperature, Past illnesses fold (v81: Dec 16: ✨ Personalize (tab bar order + switches, Layout, Appearance and General on one page) (v80: Arrange pages tidy (ⓘ in the title, switches on blocks, ▾ ticks for Baby care and Play, shorter Text size, ⚙️ Settings row) (v79: past visits locked (✏️ Edit visit, Save/Cancel), doctor's instructions on prescribed medicines, cabinet shows them (v78: illness Treatment (planned medicines, Give medicine card, next-at lines) (v77, Dec 14: Medicine cabinet = the medicine stock (Used for groups, Contains, Supplements pick from it + Until, one Supplies fold, visit 💊 Prescribed) (v76: visit done, today's visit on Today, Feed 'ago', equal Daily check cards, ⓘ help, red-text Delete) (v75: Supplies list with categories, diaper types edited there, v74: compact Last 24 hours, v72: Colostrum)))))))))
const FILES = ['./', 'index.html', 'styles.css', 'config.js', 'js/app.js', 'js/core.js', 'js/features.js', 'js/db.js', 'js/logic.js', 'js/units.js', 'js/textsize.js', 'js/picker.js', 'js/pagesettings.js', 'js/opts.js', 'js/ownlist.js', 'js/who.js', 'js/blocks.js', 'js/stockrows.js',
  'js/features/breast.js', 'js/features/bottle.js', 'js/features/feeding.js', 'js/features/pumping.js', 'js/features/colostrum.js',
  'js/features/milk-stock.js', 'js/features/sleep.js', 'js/features/diaper.js', 'js/features/dtypes.js', 'js/features/contacts.js', 'js/features/supplies.js', 'js/features/supplement.js', 'js/features/growth.js', 'js/features/care.js', 'js/features/stats.js', 'js/features/vaccines.js', 'js/features/tummy.js', 'js/features/kit.js', 'js/features/visits.js', 'js/features/cabinet.js', 'js/features/illness.js', 'js/features/milestones.js', 'js/features/allergies.js', 'js/features/pedreport.js', 'js/features/rhythm.js', 'js/features/solids.js', 'js/features/nights.js', 'js/features/play.js', 'js/features/past.js', 'js/testdata.js', 'js/testbaby.js', 'js/layout.js', 'js/help.js', 'js/help/tabs.js', 'js/help/logging.js', 'js/help/health.js', 'js/help/tools.js',
  'vendor/firebase.js', 'manifest.webmanifest', 'icons/icon-192.png', 'icons/icon-512.png', 'fonts/comfortaa.woff2', 'fonts/nunito.woff2', 'fonts/plus-jakarta-sans.woff2'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(VERSION).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' }))) /* skip the browser's 10-min cache */).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== VERSION).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return; // database traffic goes straight through
  e.respondWith(caches.open(VERSION).then(async cache => {
    const key = url.pathname.endsWith('/') ? './' : e.request;
    const cached = await cache.match(key, { ignoreSearch: true });
    const fresh = fetch(new Request(e.request.url, { cache: 'no-cache' })).then(r => { if (r.ok) cache.put(key, r.clone()); return r; }).catch(() => cached);
    return cached || fresh;
  }));
});
