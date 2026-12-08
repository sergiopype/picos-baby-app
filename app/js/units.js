// Units: Metric (ml, kg, cm, °C) or Imperial (oz, lb, in, °F), per phone (Settings → Units).
// Records are always saved in metric; only what's shown and typed is converted, so Notion, reports and the
// other phone stay the same whichever choice each phone makes.
import { store } from './core.js';

export const units = () => store.get('units') || 'metric';
export const imperial = () => units() === 'imperial';

const r1 = n => Math.round(n * 10) / 10;
export const vol = ml => imperial() ? `${r1(ml / 29.5735)} oz` : `${Math.round(ml)} ml`;
export const volNum = ml => imperial() ? r1(ml / 29.5735) : Math.round(ml);
export const volUnit = () => imperial() ? 'oz' : 'ml';
export function weight(g) {
  if (!imperial()) return `${(g / 1000).toFixed(2)} kg`;
  const oz = g / 28.3495, lb = Math.floor(oz / 16);
  return `${lb} lb ${Math.round(oz - lb * 16)} oz`;
}
export const length = cmv => imperial() ? `${r1(cmv / 2.54)} in` : `${Number(cmv.toFixed(1))} cm`;
export const tempNum = c => imperial() ? r1(c * 9 / 5 + 32) : c;
export const tempIn = v => imperial() ? r1((v - 32) * 5 / 9) : v; // typed value → °C
export const tempUnit = () => imperial() ? '°F' : '°C';
export const temp = c => `${Number(tempNum(c)).toFixed(1)} ${tempUnit()}`;
// Typed amounts: what goes in a box (oz with one decimal, or whole ml) and back to whole ml.
export const volIn = v => { const n = parseFloat(String(v ?? '').replace(',', '.')); return Number.isFinite(n) ? Math.round(imperial() ? n * 29.5735 : n) : NaN; };
// Stepper sizes: ±5 ml becomes ±½ oz (15 ml), ±10 ml becomes ±1 oz (30 ml).
export const stepMl = d => imperial() ? Math.sign(d) * (Math.abs(d) <= 5 ? 15 : 30) : d;
// A message written in ml ("40 ml still to put in a bag") in this phone's units.
export const mlText = s => (s && imperial() ? s.replace(/(\d+) ml\b/g, (_, n) => vol(+n)) : s);
