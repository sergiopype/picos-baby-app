// Settings restructure (PR #51): Settings is an overview of rows that each open their own page. Since Dec 10: only More
// keeps the ⚙️ gear; a feature's page (or a tab that is one) has ⋮, which opens "<Feature> settings" with a ⚙️ Settings
// button at the bottom; Today, Health, Last 24 h, Activity and Reports have no gear or ⋮ (since Dec 13 Activity,
// Last 24 h and Reports carry only the small ? for their help: tests/help.test.mjs).
import { chromium } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();

check(await visible('.topbar .dotsbtn[data-nav="arrange"]') && (await A.locator('.topbar button').count()) === 1, 'Today: only ⋮ in the corner (opens Arrange Today)');
await A.click('[data-tab="health"]'); await sleep(200); check(await visible('.topbar .dotsbtn[data-nav="arrange-health"]'), 'Health: ⋮ (Arrange Health)');
for (const t of ['milestones', 'stock']) { await A.click(`[data-tab="${t}"]`); await sleep(200); check(await visible('.topbar .dotsbtn[data-featset]'), `${t} tab has ⋮`); }
await A.click('[data-tab="milestones"]'); await sleep(200); await A.click('.dotsbtn'); await sleep(300);
check(await visible('h1:has-text("Milestones settings")') && await visible('.allset:has-text("Settings")'), '⋮ opens "Milestones settings" with ⚙️ Settings at the bottom');
await A.goBack(); await sleep(300);
check(await visible('.tab.on[data-tab="milestones"]'), 'Back returns to the Milestones tab');
await A.click('[data-tab="more"]'); await sleep(200); check(await visible('.more-set [data-nav="settings"]') && await visible('.topbar .dotsbtn[data-nav="arrange-more"]') && (await A.locator('.topbar button').count()) === 1, 'More: ⋮ (Arrange More) in the corner, ⚙️ Settings as a row');
await A.click('[data-nav="reports"]'); await sleep(200); check(await visible('.topbar .dotsbtn[data-featset="p:reports"]'), 'Reports: ⋮ opens Reports settings');
await A.click('[data-nav="pedreport"]'); await sleep(200); check(await visible('.topbar .dotsbtn[data-featset="pedreport"]'), 'A report page belongs to its feature: ⋮');
await A.goBack(); await sleep(200); await A.goBack(); await sleep(200);
if (!(await visible('.tab.on[data-tab="more"]'))) await A.click('[data-tab="more"]');
check((await A.locator('.screen [data-nav="settings"]').count()) === 1, 'More has one ⚙️ Settings row');
check(await visible('[data-nav="reminders"]') && !(await visible('.li.later:has-text("Reminders")')) && await visible('.li.later:has-text("Baby journal")'), 'More opens Reminders and shows Baby journal as Later');
await A.click('[data-nav="supplies"]'); await sleep(200);
check(await visible('.topbar .dotsbtn'), 'A feature page (Supplies list) has ⋮');
await A.click('.dotsbtn'); await sleep(300);
check(await visible('h1:has-text("Supplies list settings")') || await visible('h1:has-text("settings")'), '⋮ opens its own settings');
await A.click('.allset'); await sleep(300);
const rows = (await A.locator('.settings-screen .li b').allTextContents()).map(s => s.trim());
check(JSON.stringify(rows) === JSON.stringify(['Baby', 'Family & sharing', 'Features', 'Personalize', 'Reminders', 'Account & Subscription', 'Data & privacy', 'Help & resources', 'Test baby']), `Settings overview rows (${rows})`);
check(!(await visible('.dotsbtn')), 'No ⋮ on Settings itself');
await A.click('[data-nav="set-features"]'); await sleep(300);
const groups = (await A.locator('.panel.features .section-label').allTextContents()).map(s => s.trim());
check(JSON.stringify(groups) === JSON.stringify(['Essentials', 'Activities', 'Baby care', 'Health', 'Logs', 'Tools', 'Reports']), `Feature groups (${groups})`);
await A.click('[data-featpage="tummy"]'); await sleep(300);
check(!(await visible('.dotsbtn')) && await visible('h1:has-text("Tummy Time settings")'), 'Feature settings page: "Tummy Time settings", no ⋮');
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
