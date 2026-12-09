// Settings restructure (PR #51): a round ⚙️ gear at the top right of every tab and page opens Settings, an
// overview of rows that each open their own page. More keeps only extras (no Settings row).
import { chromium } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

check(await visible('.topbar .gearbtn'), 'Today has the ⚙️ gear');
for (const t of ['health', 'milestones', 'stock', 'more']) { await A.click(`[data-tab="${t}"]`); await sleep(200); check(await visible('.topbar .gearbtn'), `${t} tab has the gear`); }
check(!(await visible('.screen [data-nav="settings"]:not(.gearbtn)')), 'More has no Settings row');
check(await visible('.li.later:has-text("Reminders")') && await visible('.li.later:has-text("Baby journal")'), 'More shows Reminders and Baby journal as Later');
await A.click('[data-nav="supplies"]'); await sleep(200);
check(await visible('.topbar .gearbtn'), 'A page (Supplies list) has the gear');
await A.click('.gearbtn'); await sleep(300);
const rows = (await A.locator('.settings-screen .li b').allTextContents()).map(s => s.trim());
check(JSON.stringify(rows) === JSON.stringify(['Baby', 'Family & sharing', 'Features', 'Layout', 'Appearance', 'General', 'Notifications', 'Account & Subscription', 'Data & privacy', 'Help & resources']), `Settings overview rows (${rows})`);
check(!(await visible('.gearbtn')), 'No gear on Settings itself');
await A.click('[data-nav="set-features"]'); await sleep(300);
const groups = (await A.locator('.panel.features .section-label').allTextContents()).map(s => s.trim());
check(JSON.stringify(groups) === JSON.stringify(['Essentials', 'Activities', 'Baby care', 'Health', 'Logs', 'Tools', 'Reports']), `Feature groups (${groups})`);
await A.click('[data-featpage="tummy"]'); await sleep(300);
check(!(await visible('.gearbtn')), 'No gear on a feature\'s settings page');
await A.goBack(); await sleep(300);
check(await visible('.panel.features'), 'Back from a feature page returns to Features');
await A.goBack(); await sleep(300);
check(await visible('.settings-screen'), 'Back again returns to the Settings overview');
await A.click('[data-nav="set-account"]'); await sleep(300);
check(await visible('h1:has-text("Account & Subscription")') && await visible('.plan:has-text("Free")'), 'Account & Subscription: profile and Free plan');
await A.goBack(); await sleep(300);
await A.click('[data-nav="set-data"]'); await sleep(300);
check(await visible('[data-act="csv"]') && await visible('text=Family ID'), 'Data & privacy: backup and the family ID for Notion');
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
