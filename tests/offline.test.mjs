// A bad night with no WiFi, on two simulated phones (local emulator).
// Phone A loses signal, the app is fully closed and opened again from scratch (not just reloaded),
// logs a diaper and a sleep, opens Reports pages, is closed again, then signal returns:
// nothing is lost, nothing hangs, B gets everything.
// Run: emulator + `node scripts/serve.mjs` must be running.
import { chromium, devices } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots';
import fs from 'node:fs'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2 };
const has = async (p, text, ms = 8000) => { try { await p.getByText(text, { exact: false }).first().waitFor({ timeout: ms }); return true; } catch { return false; } };
const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(300); } return false; };

const browser = await chromium.launch();
const ctxA = await browser.newContext(phone), ctxB = await browser.newContext(phone);
let A = await ctxA.newPage(); const B = await ctxB.newPage();
const watch = (n, p) => p.on('pageerror', e => { console.log(n, 'pageerror', e.message); fails++; });
watch('A', A); watch('B', B);

await A.goto(URL0);
await A.fill('#su-name', 'Pico'); await A.fill('#su-birth', '2026-11-01'); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-family"]');
if (!(await A.isVisible('#invite'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-family"]'); }
const link = (await A.textContent('#invite')).trim();
if (!(await A.isVisible('[data-feat]'))) { await A.click('.topbar [data-nav="home"]'); await A.click('[data-nav="set-features"]'); }
await B.goto(link.replace('localhost:5173/', 'localhost:5173/?emu=1')); await has(B, 'Join the baby log'); await B.click('[data-setup="Ana Rita"]'); await B.locator('.now').waitFor();
for (let i = 0; i < 4 && !(await A.isVisible('.tabbar')); i++) { await A.goBack(); await sleep(300); } if (!(await A.isVisible('.now'))) await A.click('[data-tab="home"]'); await A.locator('.now').waitFor();
check(await until(() => A.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.active)), 'A: the app\'s files are saved on the phone (service worker ready)');
check(await A.evaluate(() => typeof navigator.storage?.persisted === 'function'), 'A: the browser offers "keep my data" storage (asked for on start)');
await sleep(1500);

const wet = p => p.evaluate(() => [...document.querySelectorAll('.activity-screen .row .what')].filter(e => /^Wet/.test(e.textContent)).length);
const toAct = async p => { await p.click('[data-tab="more"]'); await p.click('[data-nav="activity"]'); await p.locator('.activity-screen').waitFor(); };
await toAct(B);

// 3 AM, no WiFi. The app was closed earlier; it's opened again from scratch.
await ctxA.setOffline(true);
await A.close();
A = await ctxA.newPage(); watch('A', A);
let t0 = Date.now();
await A.goto(URL0).catch(e => console.log('goto', e.message));
check(await has(A, 'Pico', 5000), `A offline: app opens from scratch with no connection (${Date.now() - t0} ms)`);
check(await has(A, 'Offline', 3000), 'A offline: says "Offline · saved on phone"');
await A.screenshot({ path: shots + '/offline-today.png' });

t0 = Date.now();
await A.click('[data-act="diaper"]'); await A.click('[data-diaper="wet"]');
check(await has(A, '1 waiting to sync', 2000), `A offline: diaper saved at once, shows "1 waiting to sync" (${Date.now() - t0} ms)`);
await A.click('[data-act="sleep"]'); await sleep(300);
await A.click('[data-act="close"]').catch(() => {});
check(await has(A, '2 waiting to sync', 2000), 'A offline: sleep started, "2 waiting to sync"');

// Reports pages that look further back must not hang or loop while offline.
await A.click('[data-tab="more"]'); await A.click('[data-nav="reports"]'); await A.click('[data-nav="rhythm"]'); await A.click('[data-rhn="30"]');
let reqs = 0; const count = () => reqs++; A.on('request', count);
await sleep(4000); A.off('request', count);
check(await A.isVisible('.rh-row'), 'A offline: Daily rhythm, Last 30 days still shows the days it has');
check(await has(A, 'Offline: only the days already on this phone', 1000), 'A offline: it says older days need signal (not shown as empty days)');
check(reqs < 20, `A offline: no endless retrying (${reqs} requests in 4 s)`);
await A.screenshot({ path: shots + '/offline-rhythm.png' });

// Closed again before any signal comes back.
await sleep(500);
await A.close();
await sleep(1500);
check(await wet(B) === 0, 'B: nothing yet (A is offline)');

await ctxA.setOffline(false);
A = await ctxA.newPage(); watch('A', A);
await A.goto(URL0);
check(await until(async () => (await wet(B)) === 1), 'B: receives the diaper once A has signal again');
check(await until(() => B.locator('.activity-screen .row .what', { hasText: /sleep/i }).count().then(n => n > 0)), 'B: receives the sleep too');
check(await has(A, 'Synced', 15000), 'A: back to "Synced"');
await toAct(A);
check(await until(async () => (await wet(A)) === 1), 'A: exactly one wet diaper, no duplicate');

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nALL PASSED');
process.exit(fails ? 1 : 0);
