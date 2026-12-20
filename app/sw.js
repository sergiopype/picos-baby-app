// Offline support: the app's own files are kept on the phone so it opens with no signal.
// Strategy: show the saved copy instantly, fetch a fresh copy in the background for next time.
// That's how updates arrive by themselves. Bump VERSION when files are added or removed.
const VERSION = 'picos-v98'; // Dec 20: Happened today, Feed-style diaper buttons, Solids inside Feed, own feed-gap minutes, Formula used (formula types), Colostrum feeding settings (v97: Dec 20: drag ≡ to order your own lists (no ↑ ↓), Pump saved page tidied, no page when bag codes are off)
const FILES = ['./', 'index.html', 'styles.css', 'config.js', 'js/app.js', 'js/core.js', 'js/features.js', 'js/db.js', 'js/logic.js', 'js/units.js', 'js/textsize.js', 'js/picker.js', 'js/pagesettings.js', 'js/opts.js', 'js/ownlist.js', 'js/who.js', 'js/blocks.js', 'js/stockrows.js',
  'js/features/breast.js', 'js/features/bottle.js', 'js/features/feeding.js', 'js/features/pumping.js', 'js/features/colostrum.js',
  'js/features/milk-stock.js', 'js/features/sleep.js', 'js/features/diaper.js', 'js/features/dtypes.js', 'js/features/ftypes.js', 'js/features/contacts.js', 'js/features/supplies.js', 'js/features/supplement.js', 'js/features/growth.js', 'js/features/care.js', 'js/features/stats.js', 'js/features/vaccines.js', 'js/features/tummy.js', 'js/features/kit.js', 'js/features/visits.js', 'js/features/cabinet.js', 'js/features/illness.js', 'js/features/milestones.js', 'js/features/allergies.js', 'js/features/pedreport.js', 'js/features/rhythm.js', 'js/features/solids.js', 'js/features/nights.js', 'js/features/play.js', 'js/features/past.js', 'js/testdata.js', 'js/testbaby.js', 'js/layout.js', 'js/help.js', 'js/corner.js', 'js/help/tabs.js', 'js/help/logging.js', 'js/help/health.js', 'js/help/tools.js',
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
