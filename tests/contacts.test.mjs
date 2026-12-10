// Contacts (Dec 10): 📇 From phone contacts (Chrome on Android's Contact Picker; faked here), 📍 Location instead of
// "When to call" with a 📍 Map link to Google Maps, and the note folded as "+ Add a note". An older contact's
// "When to call" text moves into its note.
import { chromium } from 'playwright';
const URL0 = 'http://localhost:5173/?emu=1';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0; const check = (ok, m) => { console.log((ok ? 'PASS ' : 'FAIL ') + m); if (!ok) fails++; };
const browser = await chromium.launch();
const A = await (await browser.newContext({ viewport: { width: 360, height: 780 } })).newPage();
A.on('pageerror', e => { console.log('pageerror', e.message); fails++; });
const visible = sel => A.locator(sel).count().then(n => n > 0);
await A.goto(URL0); await A.fill('#su-name', 'Test baby'); await A.click('[data-setup="Sergio"]'); await A.locator('.now').waitFor();
await A.evaluate(async () => { const c = await import('./js/core.js'); c.S.view = 'contacts'; c.render(); }); await sleep(300);

await A.click('.fab'); await sleep(300);
check(!(await visible('#sheet [data-act="pickcontact"]')), 'No "From phone contacts" where the phone can\'t do it');
check(!(await visible('#c-when')) && await visible('#c-loc') && !(await visible('#c-note')) && await visible('[data-act="cshownote"]'), '📍 Location instead of When to call; note folded');
await A.click('[data-act="close"]'); await sleep(200);
await A.evaluate(async () => { (await import('./js/core.js')).S.fakePicker = { name: ['Dr. Sample'], tel: ['+000 111 2222'], email: ['dr@example.com'], address: [{ addressLine: ['1 Clinic Street'], city: 'Sample City', country: 'AE' }] }; });
await A.click('.fab'); await sleep(300);
check(await visible('#sheet [data-act="pickcontact"]'), 'Where it works: 📇 From phone contacts');
await A.click('[data-act="pickcontact"]'); await sleep(300);
check((await A.inputValue('#c-name')) === 'Dr. Sample' && (await A.inputValue('#c-phone')) === '+000 111 2222' && (await A.inputValue('#c-loc')) === '1 Clinic Street, Sample City, AE', 'Picked: name, phone, email and the address as Location');
await A.click('[data-act="cshownote"]'); await A.fill('#c-note', 'Ask for the nurse'); await A.click('[data-act="savecontact"]'); await sleep(500);
const href = await A.getAttribute('.contact:has-text("Dr. Sample") a:has-text("Map")', 'href');
check(await visible('.ccard:has-text("Dr. Sample") .cc-acts a:has-text("Map") + a:has-text("Call")'), 'Card: 📍 Map above 📞 Call on the right');
await A.click('.ccard:has-text("Dr. Sample") .cc-info'); await sleep(300);
check(await visible('#sheet .cv-row:has-text("+000 111 2222")') && await visible('#sheet .cv-btns [data-act="close"]:has-text("Back") + [data-act="editcontact"]'), 'Tap the card: its details, with ← Back and Edit at the bottom');
await A.click('[data-act="editcontact"]'); await sleep(300);
check((await A.inputValue('#c-note')) === 'Ask for the nurse', 'Edit opens the edit card');
await A.click('[data-act="close"]'); await sleep(200);
check(href === 'https://www.google.com/maps/search/?api=1&query=1%20Clinic%20Street%2C%20Sample%20City%2C%20AE', `📍 Map opens Google Maps (${href})`);
// An older contact with "When to call"
await A.evaluate(async () => { const db = await import('./js/db.js'); await db.saveContact('old', { name: 'Hospital', role: 'Hospital', phone: '1', when: 'fever over 38', note: '', deleted: false }); }); await sleep(400);
await A.click('.contact:has-text("Hospital") .cc-info'); await sleep(300); await A.click('[data-act="editcontact"]'); await sleep(300);
check((await A.inputValue('#c-note')) === 'Call when: fever over 38', 'Older contact: "When to call" shows in its note');
await A.fill('#c-loc', 'https://maps.app.goo.gl/abc'); await A.click('[data-act="savecontact"]'); await sleep(500);
check((await A.getAttribute('.contact:has-text("Hospital") a:has-text("Map")', 'href')) === 'https://maps.app.goo.gl/abc' , 'A pasted maps link opens as it is; "Call when" now lives in the note');
await browser.close();
console.log(fails ? `${fails} FAILED` : 'ALL PASS');
process.exit(fails ? 1 : 0);
