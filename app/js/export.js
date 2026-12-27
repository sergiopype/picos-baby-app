// Settings → Data & privacy → ⬇️ Download everything (design batch 3, Dec 23): every record since birth, one
// spreadsheet (CSV) per kind, in one zip file. The quick CSV next to it stays (last week only). Records the parents
// deleted and 🧪 Test baby records are left out. Reads each collection once from the cloud, so it needs signal.
import * as db from './db.js';
import { S } from './core.js';

// Where everything lives. Records (feeds, diapers, sleep, visits…) are split by type, one file each.
const COLS = [['milk', 'milk-stock'], ['contacts', 'contacts'], ['vaccines', 'vaccines-list'], ['supplements', 'supplements-list'],
  ['allergies', 'allergies'], ['illnesses', 'illnesses'], ['medicines', 'medicine-cabinet'], ['supplies', 'supplies'],
  ['diapertypes', 'diapers-used'], ['formulatypes', 'formulas-used']];
const TYPES = { feed: 'feeds', diaper: 'diapers', sleep: 'sleep', pump: 'pumping', pumpsession: 'pumping-sessions', growth: 'growth',
  care: 'baby-care', tummy: 'tummy-time', play: 'play', solid: 'solid-food', supplement: 'supplement-doses', vaccine: 'vaccines-given',
  visit: 'doctor-visits', illness: 'illness-records', allergy: 'allergy-records', vaccineplan: 'vaccine-plans', pumpwash: 'pump-washes', question: 'questions-for-the-doctor', milestone: 'milestones', colostrum: 'colostrum' };
const FIRST = ['baby_name', 'type', 'kind', 'start', 'end', 'minutes', 'by'];
const isTime = (k, v) => typeof v === 'number' && v > 1e12 && v < 1e13 && /^(start|end)$|At$/.test(k);
const local = t => { const d = new Date(t); return new Date(t - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 16).replace('T', ' '); };
function cell(k, v) {
  if (v == null) return '';
  if (isTime(k, v)) return local(v);
  if (typeof v === 'object' && typeof v.toDate === 'function') return local(v.toDate().getTime()); // a cloud timestamp
  if (typeof v === 'object') return JSON.stringify(v);
  return String(v);
}
// One CSV: a column for every field any of the rows has, the usual ones first. Excel reads it as UTF-8 (the BOM).
// With several babies a column says whose record it is, by name (household things stay empty).
let names = null; // baby id → name, only with several babies
const OWN = ['vaccines', 'supplements', 'allergies', 'illnesses'];
function withName({ _c, baby, ...r }) {
  if (!names) return r;
  const own = OWN.includes(_c) || (_c === 'entries' && !db.HOUSE_TYPES.includes(r.type));
  return own ? { ...r, baby_name: names[baby || ''] || '' } : r;
}
export function csvOf(rows) {
  rows = rows.map(withName);
  const keys = new Set(); rows.forEach(r => Object.keys(r).forEach(k => keys.add(k)));
  ['id', 'deleted', 'demo', 'syncedAt', 'notionId'].forEach(k => keys.delete(k));
  const hasMin = rows.some(r => r.end != null && r.start != null && r.end > r.start);
  const cols = [...FIRST.filter(k => keys.has(k) || (k === 'minutes' && hasMin)), ...[...keys].filter(k => !FIRST.includes(k)).sort()];
  const q = s => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  const line = r => cols.map(k => q(k === 'minutes' ? (r.end > r.start ? String(Math.round((r.end - r.start) / 6e4)) : '') : cell(k, r[k]))).join(',');
  return '\ufeff' + [cols.join(','), ...rows.map(line)].join('\r\n');
}
let skipped = 0; // Test baby records left out of the last download (the pop-up says so)
export const testLeftOut = () => skipped;
const keep = r => !r.deleted && !r.demo && !String(r.id || '').startsWith('demo-');
// files: [{ name, text }] → the zip as a Blob ("stored", no compression: every phone and computer opens it).
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
const crc32 = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
export function zip(files, when = new Date()) {
  const enc = new TextEncoder(), parts = [], dir = []; let off = 0;
  const dt = ((when.getHours() << 11) | (when.getMinutes() << 5) | (when.getSeconds() >> 1)) & 0xffff;
  const dd = (((when.getFullYear() - 1980) << 9) | ((when.getMonth() + 1) << 5) | when.getDate()) & 0xffff;
  for (const f of files) {
    const name = enc.encode(f.name), data = enc.encode(f.text), crc = crc32(data);
    const head = (sig, extra) => { const h = new DataView(new ArrayBuffer(extra)); h.setUint32(0, sig, true); return h; };
    const lh = head(0x04034b50, 30); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(10, dt, true); lh.setUint16(12, dd, true);
    lh.setUint32(14, crc, true); lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, name.length, true);
    const ch = head(0x02014b50, 46); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true); ch.setUint16(12, dt, true); ch.setUint16(14, dd, true);
    ch.setUint32(16, crc, true); ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, name.length, true); ch.setUint32(42, off, true);
    parts.push(lh, name, data); dir.push(ch, name); off += 30 + name.length + data.length;
  }
  const size = dir.reduce((n, p) => n + p.byteLength, 0), end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true); end.setUint32(12, size, true); end.setUint32(16, off, true);
  return new Blob([...parts, ...dir, end], { type: 'application/zip' });
}
// Everything, as the files for the zip, plus how many records went in.
export async function everything(read0 = db.readAll) {
  const files = [], byType = {}, babies = (S.babies || []);
  names = babies.length > 1 ? Object.fromEntries(babies.map(b => [b.id, b.name || 'Baby'])) : null;
  const read = names ? async c => (await read0(c)).map(r => ({ ...r, _c: c })) : read0;
  let n = 0;
  const entries = await read('entries'); skipped = entries.filter(r => !r.deleted && !keep(r)).length;
  for (const e of entries.filter(keep)) (byType[e.type || 'other'] ||= []).push(e);
  for (const [t, rows] of Object.entries(byType).sort()) { rows.sort((a, b) => (a.start || 0) - (b.start || 0)); files.push({ name: `${TYPES[t] || t}.csv`, text: csvOf(rows) }); n += rows.length; }
  for (const [c, name] of COLS) {
    const rows = (await read(c)).filter(keep); if (!rows.length) continue;
    files.push({ name: `${name}.csv`, text: csvOf(rows) }); n += rows.length;
  }
  files.unshift({ name: 'README.txt', text: `Picos Baby App: everything, downloaded ${local(Date.now())}.\r\n${n} records in ${files.length} spreadsheets (CSV), one per kind. Open them in Excel, Google Sheets or Numbers.\r\nTimes are this phone's local time (YYYY-MM-DD HH:MM). "by" is who logged it. Deleted records and Test baby records are left out.\r\n` });
  return { files, n };
}
// The button: reads everything, makes the zip and downloads it. Returns the number of records, or throws 'offline'.
export async function downloadEverything() {
  const { files, n } = await everything();
  const a = document.createElement('a'), day = new Date().toISOString().slice(0, 10);
  a.href = URL.createObjectURL(zip(files)); a.download = `picos-baby-everything-${day}.zip`; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return n;
}
