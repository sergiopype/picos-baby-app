// Two phones, tapping the real screens. Needs the emulators and `node accounts/serve.mjs`: node accounts/tests/phones.test.mjs [screenshot folder]
import { chromium } from 'playwright';
const URL0 = 'http://localhost:5190/?emu=1', out = process.argv[2];
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch(), run = Math.random().toString(36).slice(2, 8);
async function phone(name) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 700 }, deviceScaleFactor: 2 }), p = await ctx.newPage();
  p.on('pageerror', e => check(false, `${name}: page error ${e.message}`)); p.setDefaultTimeout(12000); return { ctx, p, name };
}
const on = (p, s) => p.locator(`#phone[data-screen="${s}"]`).waitFor().then(() => true, async () => (console.log('   on screen', await p.getAttribute('#phone', 'data-screen'), (await p.innerText('#phone')).slice(0, 300)), false));
const shot = (p, n) => out && p.screenshot({ path: `${out}/${n}.png` });
// Google's own window can't open in the test, so this signs in the way Google's answer would.
const google = (p, name, email) => p.evaluate(([n, e]) => window.lab.api.pretendGoogle(n, e).then(() => {}), [name, email]);
const A = await phone('mom'), B = await phone('dad'), a = A.p, b = B.p;
await a.goto(URL0); check(await on(a, 'welcome'), 'first open shows Welcome'); await shot(a, '1-welcome');
await google(a, 'Sara Lee', `sara-${run}@gmail.com`);
check(await on(a, 'choose'), 'mom signs in with Google and is asked: new log or join'); await shot(a, '2-choose');
await a.click('[data-go=new]'); check(await a.inputValue('#me') === 'Sara', 'her first name is filled in from Google');
await a.click('.btn.primary'); check((await a.innerText('.ac-err')).includes('baby'), 'a missing baby name is explained');
check(await a.inputValue('#me') === 'Sara', 'what was typed stays after a mistake');
await a.fill('#baby', 'Bean'); await a.fill('#birth', '2027-01-12'); await shot(a, '3-new'); await a.click('.btn.primary');
check(await on(a, 'invite'), 'the family is made, then the invite screen'); await a.click('[data-do=invite]'); await a.locator('.ac-code').waitFor(); await shot(a, '4-invite');
const code = (await a.innerText('.ac-code')).replace(/\s/g, '');
check(await a.evaluate(() => document.querySelector('.ac-code').getBoundingClientRect().bottom < document.querySelector('[data-do=share]').getBoundingClientRect().top), 'the code is above the share button');
await A.ctx.grantPermissions(['clipboard-read', 'clipboard-write']); await a.click('[data-do=copy]'); await a.locator('[data-do=copy][aria-label=Copied]').waitFor();
check((await a.evaluate(() => navigator.clipboard.readText())).replace(/\s/g, '') === code, 'Copy puts the code on the clipboard');
await a.evaluate(() => { navigator.share = async d => { window.sent = d; }; }); await a.click('[data-do=share]'); await a.waitForFunction(() => window.sent);
const sent = await a.evaluate(() => window.sent); check(sent.url.includes(`#join=${code}`) && sent.text.replace(/\s/g, '').includes(code), 'Share hands the link and the code to the phone\'s own share menu');
await a.evaluate(() => { navigator.share = async () => { throw new DOMException('closed', 'AbortError'); }; }); await a.click('[data-do=share]'); await a.waitForTimeout(300); check(await a.locator('.ac-note, .ac-err').count() === 0, 'closing the share menu without picking shows no error');
await a.click('[data-go=home] >> nth=-1'); check(await on(a, 'home'), 'Done goes to the baby\'s log');
await a.click('[data-add=feed]'); await a.locator('.ac-recs em', { hasText: 'S' }).waitFor();

await b.goto(`${URL0}#join=${code}`); check(await on(b, 'invited') && (await b.innerText('#phone')).includes('Join Bean'), 'dad\'s link shows whose log it is before signing in'); await shot(b, '5-invited');
await b.click('[data-go=signup]'); await b.fill('#email', `omar-${run}@example.com`); await b.fill('#pw', 'short'); await b.click('.btn.primary');
check((await b.innerText('.ac-err')).includes('8 characters'), 'a short password is explained');
await b.fill('#pw', 'longenough1'); await b.click('.btn.primary');
check(await on(b, 'name'), 'dad signs up with email and is asked only his name'); await b.fill('#me', 'Omar'); await shot(b, '6-name'); await b.click('.btn.primary');
check(await on(b, 'home'), 'dad is in'); await b.locator('.ac-recs em').first().waitFor();
check((await b.innerText('.ac-recs')).includes('Feed'), 'dad sees the feed mom logged');
check(!b.url().includes('join='), 'the used invite is gone from the address');
await b.click('[data-add=diaper]'); await a.locator('.ac-recs', { hasText: 'Diaper' }).waitFor(); check(true, 'mom sees dad\'s diaper live'); await shot(a, '7-home');

await B.ctx.setOffline(true); await b.click('[data-add=sleep]'); await b.locator('.ac-recs', { hasText: 'waiting for signal' }).waitFor(); check(true, 'with no signal the record is kept on the phone, marked as waiting');
await B.ctx.setOffline(false); await a.locator('.ac-recs', { hasText: 'Sleep' }).waitFor({ timeout: 30000 }); check(true, 'and reaches mom when the signal is back');

await b.click('[data-go=family]'); await on(b, 'family'); check((await b.innerText('#phone')).includes('confirm your email'), 'dad is reminded to confirm his email'); await shot(b, '8-family');
const oob = (await (await fetch('http://127.0.0.1:9099/emulator/v1/projects/demo-picos-accounts/oobCodes')).json()).oobCodes.filter(o => o.email === `omar-${run}@example.com`).pop();
check(oob?.requestType === 'VERIFY_EMAIL', 'the confirmation email was sent'); await fetch(oob.oobLink); await b.click('[data-do=confirmed]');
await b.locator('.ac-note').waitFor({ state: 'detached' }); check(true, 'after opening the link the reminder goes away');
await b.click('[data-go=myname]'); await b.fill('#newname', 'Papa Omar'); await b.click('[data-form=rename] .btn.primary'); check(await on(b, 'family'), 'saving a name goes back to the family page'); await a.click('[data-go=family]'); await a.locator('.ac-p', { hasText: 'Papa Omar' }).waitFor(); check(true, 'a new name shows on the other phone');
await a.click('[data-go=home]'); check((await a.locator('.ac-recs em').allInnerTexts()).includes('PO'), 'and on the records he already logged');

const C = await phone('stranger'), c = C.p; await c.goto(`${URL0}#join=${code}`); check(await on(c, 'ended') && (await c.innerText('h1')).includes('ended'), 'a used invite says it has ended'); await shot(c, '9-ended');
await c.goto('about:blank'); await c.goto(`${URL0}#join=ABCDEFGH`); check(await on(c, 'ended') && (await c.innerText('h1')).includes('isn\'t right'), 'a wrong code says so');

// Grandma: added as a member, made nothing more, then removed.
const G = await phone('grandma'), g = G.p, row = (p, n) => p.locator('.ac-row1', { hasText: n });
await a.click('[data-go=family]'); await a.click('[data-go=invite]'); check(await a.locator('.ac-role[aria-checked=true]').innerText().then(t => t.includes('Family or helper')), 'with both parents in, a new person starts as a member'); await shot(a, '10-role');
await a.click('[data-do=invite]'); await a.locator('.ac-code').waitFor(); check((await a.innerText('.ac-inv')).includes('Member'), 'the invite says the role'); const code2 = (await a.innerText('.ac-code')).replace(/\s/g, ''); await a.click('[data-go=family] >> nth=-1');
await g.goto(`${URL0}#join=${code2}`); await on(g, 'invited'); await google(g, 'Leila', `leila-${run}@gmail.com`); await on(g, 'name'); await g.click('.btn.primary'); check(await on(g, 'home'), 'grandma joins');
await g.click('[data-add=feed]'); await a.click('[data-go=home]'); await a.locator('.ac-recs em[title=Leila]').waitFor(); check(true, 'mom sees what grandma logged');
await g.click('[data-go=family]'); check(await g.locator('.ac-row1, [data-go=invite]').count() === 0, 'grandma can\'t open people or add anyone'); await shot(g, '11-member');
await a.click('[data-go=family]'); await row(a, 'Leila').waitFor(); await shot(a, '12-admin');
await row(a, 'Papa Omar').click(); await on(a, 'person'); check(await a.locator('.ac-role, [data-go=remove]').count() === 0, 'mom can\'t change or remove dad'); await a.click('.iconbtn');
await row(a, 'Leila').click(); await on(a, 'person'); await shot(a, '13-person'); await a.click('[data-do=ask]'); await a.locator('[data-do=makeAdmin]').waitFor(); await shot(a, '14-ask'); await a.click('[data-do=makeAdmin]');
await g.locator('[data-go=invite]').waitFor(); check(true, 'mom makes grandma an admin, and the button appears on grandma\'s phone');
await row(g, 'Leila').click(); await g.click('[data-do=ask]'); await g.click('[data-do=stepDown]'); await on(g, 'family'); check(await g.locator('[data-go=invite]').count() === 0, 'grandma goes back to being a member');
await a.locator('[data-go=remove]').click(); await on(a, 'remove'); await shot(a, '15-remove'); await a.click('[data-do=remove]'); await on(a, 'family');
check(await on(g, 'choose') && (await g.innerText('#phone')).includes('no longer in'), 'removed: grandma\'s phone closes the log and says why'); await shot(g, '16-removed');
await g.reload(); check(await on(g, 'choose'), 'and it stays closed after reopening');
await a.click('[data-go=home]'); check(await a.locator('.ac-recs em[title=Leila]').count() === 1, 'what grandma logged stays, with the name');

await b.click('[data-do=signout]'); check(await on(b, 'welcome'), 'dad signs out');
const D = await phone('dad\'s new phone'), d = D.p; await d.goto(URL0); await on(d, 'welcome'); await d.click('[data-go=signup]'); await d.click('[data-go=signin]');
await d.fill('#email', `omar-${run}@example.com`); await d.fill('#pw', 'wrongpass1'); await d.click('.btn.primary'); await d.locator('.ac-err').waitFor(); check((await d.innerText('.ac-err')).includes('don\'t match'), 'a wrong password is explained');
await d.fill('#pw', 'longenough1'); await d.click('.btn.primary'); check(await on(d, 'home'), 'a new phone needs only the sign-in'); await d.locator('.ac-recs div').nth(2).waitFor(); check(true, 'and all the records are there');
await d.click('[data-go=family]'); await d.click('[data-go=leave]'); await d.click('[data-do=leave]'); check(await on(d, 'choose'), 'dad leaves the family');
await a.click('[data-go=family]'); await a.locator('.ac-p', { hasText: 'Papa Omar' }).waitFor({ state: 'detached' }); check(!(await a.innerText('#phone')).includes('Leave this family'), 'the last parent is not offered Leave');
console.log(fails ? `${fails} FAILED` : 'All passed'); await browser.close(); process.exit(fails ? 1 : 0);
