// Long-press app icon shortcuts (manifest "shortcuts" → ./?do=feed|diaper|sleep) on simulated phones (local emulator):
// each one does what a tap on that quick button does, once the log has loaded; the ?do= is removed so a reload
// doesn't repeat it; a running sleep is stopped (never a second timer); a switched-off feature does nothing.
import { chromium, devices } from 'playwright';
import fs from 'node:fs';
const URL0 = 'http://localhost:5173/?emu=1';
const shots = process.env.SHOTS || '/tmp/shots'; fs.mkdirSync(shots, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 2, colorScheme: 'light' };
const browser = await chromium.launch();
const A = await (await browser.newContext(phone)).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const sleeps = () => A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.entries.filter(e => e.type === 'sleep' && !e.deleted).map(e => ({ start: e.start, end: e.end ?? null })); });

// The manifest lists the three shortcuts, each with an icon that exists.
const man = await (await fetch('http://localhost:5173/manifest.webmanifest')).json();
check(JSON.stringify(man.shortcuts.map(s => s.url)) === JSON.stringify(['./?do=feed', './?do=diaper', './?do=sleep']), 'Manifest: Feed, Diaper, Sleep shortcuts');
for (const s of man.shortcuts) check((await fetch('http://localhost:5173/' + s.icons[0].src)).ok, `Shortcut icon ${s.icons[0].src} is served`);

await A.goto(URL0);
await A.fill('#su-name', 'Pico'); await A.fill('#su-birth', '2026-11-01');
await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

// Feed
await A.goto(URL0 + '&do=feed');
check(await until(() => A.isVisible('#sheet h2:has-text("Feed")')), 'Feed shortcut opens the feed card');
check(!A.url().includes('do=') && A.url().includes('emu=1'), 'The do= is removed from the address (other parts kept)');
await A.screenshot({ path: shots + '/shortcut-feed.png' });

// Diaper
await A.goto(URL0 + '&do=diaper');
check(await until(() => A.isVisible('#sheet h2:has-text("Diaper")')), 'Diaper shortcut opens the diaper card');

// Sleep: starts the timer and opens the card
await A.goto(URL0 + '&do=sleep');
check(await until(() => A.isVisible('#sheet h2:has-text("Sleep")')), 'Sleep shortcut opens the sleep card');
check(await until(async () => { const s = await sleeps(); return s.length === 1 && s[0].end === null; }), 'Sleep shortcut started one sleep timer');
await A.screenshot({ path: shots + '/shortcut-sleep.png' });

// A reload doesn't repeat it
await A.reload(); await A.locator('.now').waitFor(); await sleep(1500);
check((await sleeps()).length === 1 && !(await A.isVisible('#sheet')), 'Reloading does not run the shortcut again');

// Sleep while asleep = Woke up (stops it, no second timer)
await A.goto(URL0 + '&do=sleep');
check(await until(async () => { const s = await sleeps(); return s.length === 1 && s[0].end !== null; }), 'Sleep shortcut while asleep stops the running sleep (no second timer)');

// Switched off: nothing happens
await A.click('[data-tab="more"]'); await A.click('[data-nav="settings"]'); await A.click('[data-nav="set-features"]'); await A.click('[data-feat="diaper"]');
await A.goto(URL0 + '&do=diaper'); await A.locator('.now').waitFor(); await sleep(1500);
check(!(await A.isVisible('#sheet')), 'Diaper shortcut does nothing while Diaper is switched off');

await browser.close();
console.log(fails ? `\n${fails} FAILED` : '\nAll passed');
process.exit(fails ? 1 : 0);
