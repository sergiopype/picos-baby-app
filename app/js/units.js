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
