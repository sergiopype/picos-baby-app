// Doctor visits to book (Dec 17): Add visit opens with no date; saved without one it goes under "To book" with its
// aim (baby's age or a month), stays off Today and the live records; questions can be picked for it; 📅 Set date
// makes it Planned; Clear date sends it back.
import { chromium, devices } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const phone = { ...devices['Galaxy S9+'], viewport: { width: 384, height: 832 }, deviceScaleFactor: 1, colorScheme: 'light' };
const browser = await chromium.launch();
const A = await (await browser.newContext(phone)).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const until = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(200); } return false; };
const visible = (p, sel) => p.locator(sel).count().then(n => n > 0);
const text = async (p, sel) => ((await p.locator(sel).first().textContent()) || '').replace(/\s+/g, ' ').trim();
const ymd = d => { const t = new Date(); t.setDate(t.getDate() + d); return t.toLocaleDateString('en-CA'); };
const go = view => A.evaluate(async v => { const { S, hooks } = await import('./js/core.js'); S.view = v; hooks.render(); }, view);

await A.goto(URL0);
await A.fill('#su-name', 'Test baby'); await A.fill('#su-birth', ymd(-30)); await A.click('[data-setup="Sergio"]');
await A.locator('.now').waitFor();
await go('visits'); await sleep(300);

// 1. A check-up aimed at 2 months, no date.
await A.click('[data-act="addvisit"]');
check((await A.inputValue('#vi-date')) === '' && !(await visible(A, '#vi-done')) && !(await visible(A, '#vi-conf')), 'Add visit: no date, no Already happened, no Confirmed');
check(await visible(A, '.vi-hint') && await visible(A, '.vi-aim') && await visible(A, '[data-vtoday]'), 'Hint, Aim for and the Today chip');
await A.click('[data-vaim="m2"]'); await sleep(150);
check((await text(A, '.vi-aimline')).startsWith('🎯 At 2 months · around'), 'Aim line: "At 2 months · around …"');
await A.fill('#vi-title', '2-month check-up'); await A.click('[data-act="savevisit"]');
check(await until(async () => (await text(A, '#toast')).includes('2-month check-up · to book')), 'Toast "… · to book"');
check(await until(async () => (await text(A, '.topbar .sub')).includes('1 to book')), 'Header: "1 to book"');
check(await until(() => visible(A, '.vx-tb:has-text("2-month check-up") .vpill:has-text("To book")')), 'To book group (open), card with the To book label');
check((await text(A, '.vx-tb')).includes('At 2 months'), 'Card shows its aim');
check(await A.evaluate(async () => { const { S } = await import('./js/core.js'); return S.entries.every(e => e.type !== 'visit') && (S.visits || []).some(v => v.start === null); }), 'Saved with no date (start = null): not among the live records (Activity, Last 24 h, Reports, Notion)');

// 2. A re-test aimed at this month: first in the list, amber "book soon".
await A.click('[data-act="addvisit"]'); await A.click('[data-vkind="other"]'); await A.click('[data-vaimmode="month"]'); await sleep(100);
await A.locator('[data-vaim]').first().click(); await A.fill('#vi-title', 'Hearing re-test'); await A.click('[data-act="savevisit"]');
check(await until(async () => (await A.locator('.vx-tb').count()) === 2), 'Two visits to book');
check((await text(A, '.vx-tb')).includes('Hearing re-test') && await visible(A, '.vx-tb .vpill.soon'), 'Soonest aim first, amber "book soon"');
await A.click('[data-vxfold="tobook"]'); await sleep(200);
check(!(await visible(A, '.vx-tb')) && (await text(A, '[data-vxfold="tobook"]')).includes('2 visits'), 'To book folds to one line');
await A.click('[data-vxfold="tobook"]'); await sleep(200);

// 3. Not on Today.
await go('home'); await sleep(300);
check(!(await text(A, '#app')).includes('2-month check-up'), 'Visits to book stay off Today');
await go('visits'); await sleep(300);

// 4. Open it: Set date, no countdown; a question picked for it stays with it.
await A.click('.vx-tb:has-text("2-month check-up") .vx-h');
check(await until(() => visible(A, '#sheet [data-vsetdate]')) && !(await visible(A, '#sheet .vx-big')), 'Open: 📅 Set date at the bottom, no countdown');
check((await text(A, '#sheet .vx-sum')).includes('No date yet') && (await text(A, '#sheet .vx-sum')).includes('To book'), 'Summary: "No date yet", To book');
await A.click('#sheet [data-askpick]'); await A.fill('#vq-new', 'How much sleep is normal now?'); await A.click('[data-newq]'); await sleep(400);
await A.click('.vx-done[data-act="pickdone"]'); await sleep(300);
check(await until(async () => (await text(A, '#sheet')).includes('Questions to ask · 1')), 'A question added to a visit to book stays on it');

// 5. Set date: Planned, Next visit, the question comes along.
await A.click('#sheet [data-vsetdate]'); await sleep(400);
await A.evaluate(() => document.querySelector('.pk')?.remove?.());
await A.evaluate(v => { const i = document.querySelector('#vi-date'); i.value = v; i.dispatchEvent(new Event('change', { bubbles: true })); }, ymd(10)); await sleep(200);
check(await visible(A, '#vi-conf') && await visible(A, '[data-vcleardate]') && !(await visible(A, '.vi-aim')), 'With a date: Confirmed tick and Clear date, no Aim for');
await A.click('#sheet [data-act="savevisit"]'); await sleep(300); await A.click('#sheet [data-act="close"]').catch(() => {});
check(await until(async () => (await text(A, '.vx.hero')).includes('2-month check-up') && (await text(A, '.vx.hero')).includes('Planned')), 'It is the Next visit, Planned');
check((await text(A, '.vx.hero')).includes('How much sleep is normal now?'), 'Its question came along');
check((await text(A, '.topbar .sub')).includes('1 to book'), 'One left to book');

// 6. Clear date: back to To book.
await A.click('.vx.hero .vx-open'); await A.click('#sheet [data-vedit]'); await A.click('[data-vcleardate]'); await sleep(150);
check(await visible(A, '.vi-aim'), 'Clear date: Aim for comes back');
await A.click('#sheet [data-act="savevisit"]');
check(await until(async () => (await text(A, '#toast')).includes('Back to To book')), 'Toast "Back to To book"');
await A.click('#sheet [data-act="close"]').catch(() => {});
check(await until(async () => (await A.locator('.vx-tb').count()) === 2 && !(await visible(A, '.vx.hero'))), 'Back under To book');

await browser.close();
console.log(fails ? `${fails} FAILED` : 'All passed');
process.exit(fails ? 1 : 0);
