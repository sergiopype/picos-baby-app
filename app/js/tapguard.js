// Double taps (persona round 2, Dec 23 2026): a tired or unsure thumb often taps twice. The second tap then lands on
// whatever just appeared in the same spot: the pop-up's Undo right where Wet was (a diaper saved and undone at once),
// "Tap again to delete", or the same colour chip again (White / pale switched back off). So on things that flip or
// confirm (chips, ticks, switches, the red Delete / Cancel links) a second tap within 400 ms, within a thumb's width
// of the first, is dropped. Buttons that move you on (←, tabs, Save) are left alone, and so are steppers (− / +) and the
// date and time wheels, because quick repeated taps are how they are used. The pop-up's own buttons wait a moment
// before they take a tap (core.js toastFresh).
const GAP_MS = 400, NEAR_PX = 30;
let last = null;

const quickOnPurpose = el => !!el && (
  Object.keys(el.dataset || {}).some(k => /step$/i.test(k) || /^pk/.test(k)) || !!el.closest('.picker, .pk-card, .pk'));

// Automated tests tap far faster than a person, so the guard is off under test automation (navigator.webdriver)
// unless a test turns it on (window.__tapGuard = true, as tests/round2.test.mjs and the persona phones do).
export const guardOn = () => !navigator.webdriver || !!window.__tapGuard;
export function tapGuard(ev) {
  if (!ev.isTrusted || ev.detail === 0 || !guardOn()) return; // keyboard and programmatic clicks
  const now = ev.timeStamp, x = ev.clientX, y = ev.clientY;
  const quick = !!last && now - last.at < GAP_MS && Math.hypot(x - last.x, y - last.y) < NEAR_PX;
  const el = ev.target.closest?.('.chip, .dellink, label, input[type="checkbox"], input[type="radio"], [role="switch"], .switch, .opt-tick, .sup-tick, [data-sup]');
  last = { at: now, x, y };
  if (!quick || !el || quickOnPurpose(el)) return;
  ev.stopImmediatePropagation(); ev.preventDefault();
}

window.addEventListener('click', tapGuard, true);
