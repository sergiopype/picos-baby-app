// Text size: Small, Standard, Large or Extra large, per phone (Settings → Appearance).
// One self-contained module: its sizes, its Settings panel and its tap handler live here, so the panel
// can move to another Settings page later by calling textSizePanel() there.
// It only changes --text-scale (see styles.css): every text token (--fs-*) grows or shrinks with it;
// icons, buttons and spacing stay put. index.html applies the saved size before the page draws.
import { store } from './core.js';

// Standard = Sergio's chosen look (92% of the original design). The others are relative to it.
export const TEXT_SIZES = [
  ['small', 'Small', 0.85],      // about 8% smaller than Standard
  ['standard', 'Standard', 0.92],
  ['large', 'Large', 1.03],      // about 12% bigger
  ['xl', 'Extra large', 1.15],   // about 25% bigger
];
export const textSize = () => (TEXT_SIZES.some(([id]) => id === store.get('textSize')) ? store.get('textSize') : 'standard');
export const textScale = (id = textSize()) => TEXT_SIZES.find(t => t[0] === id)[2];
export const textSizeName = (id = textSize()) => TEXT_SIZES.find(t => t[0] === id)[1];
export function applyTextSize() { document.documentElement.style.setProperty('--text-scale', String(textScale())); }

// "Just for this phone" is said once at the top of each page that shows this panel (Dec 16).
// Each button shows an "A" in the size it gives (no % needed). The bar is fixed px, so it never
// grows or wraps whichever size is picked.
export const textSizePanel = () => `<div class="panel textsize"><h3>Text size</h3>
  <div class="seg ts-seg">${TEXT_SIZES.map(([id, label, k]) => `<button class="chip ${textSize() === id ? 'on' : ''}" data-textsize="${id}"><b style="font-size:${Math.round(20 * k)}px">A</b><small>${label}</small></button>`).join('')}</div>
  <div class="ts-sample"><b>Last feed</b> 2:40 PM · 90 ml<br><span>Sleeping for 1 h 20 min</span></div>
</div>`;

// Returns true when it handled the tap.
export function textSizeTap(ds) {
  if (!ds.textsize) return false;
  store.set('textSize', ds.textsize); applyTextSize(); return true;
}
