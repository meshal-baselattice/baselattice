/* Excel (.xlsx) to CSV text on the server, as the web page does in the browser (assistant.js
   xlsxToCsv): an .xlsx file is a zip of XML parts. Node's zlib opens the zip; no package needed.
   Reads the first sheet, keeps cell positions, and skips empty rows. */
import zlib from 'node:zlib';

const csvCell = v => (/[",\n\r]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const colIndex = ref => [...ref.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
const unescapeXml = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16))).replace(/&amp;/g, '&');
const textOf = xml => [...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map(m => unescapeXml(m[1])).join('');

function unzip(buf) {
  let end = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('not a zip');
  const files = {};
  let off = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0 && off + 46 <= buf.length && buf.readUInt32LE(off) === 0x02014b50; n--) {
    const nlen = buf.readUInt16LE(off + 28), name = buf.subarray(off + 46, off + 46 + nlen).toString('utf8');
    files[name] = { method: buf.readUInt16LE(off + 10), size: buf.readUInt32LE(off + 20), at: buf.readUInt32LE(off + 42) };
    off += 46 + nlen + buf.readUInt16LE(off + 30) + buf.readUInt16LE(off + 32);
  }
  return name => {
    const f = files[name]; if (!f) return null;
    const start = f.at + 30 + buf.readUInt16LE(f.at + 26) + buf.readUInt16LE(f.at + 28), data = buf.subarray(start, start + f.size);
    return (f.method === 0 ? data : zlib.inflateRawSync(data, { maxOutputLength: 50e6 })).toString('utf8');
  };
}

/** Returns { text, rows, total } or throws an Error with a message for the owner. text holds the heading row and the
    rows after the first `from` data rows, up to maxRows in all; total counts every row of the sheet, heading included,
    so a file that is longer than one import is never cut without a word (B05). */
export function xlsxToCsv(buf, { maxRows = 5000, from = 0 } = {}) {
  let read;
  try { read = unzip(buf); } catch { throw new Error('That Excel file could not be opened. Save it again in Excel, or send it as CSV.'); }
  const shared = [];
  const ss = read('xl/sharedStrings.xml');
  if (ss) for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>/g)) shared.push(textOf(m[1]));
  let sheet = null;
  for (let i = 1; i <= 30 && !sheet; i++) sheet = read(`xl/worksheets/sheet${i}.xml`);
  if (!sheet) throw new Error('No sheet was found in that Excel file.');
  const rows = [];
  let total = 0;
  for (const rm of sheet.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    // Past what this part keeps: only counted, so the owner hears how many rows are left.
    if (rows.length > maxRows) { if (/<v>|<is>/.test(rm[1])) total++; continue; }
    const cells = [];
    for (const cm of rm[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const attrs = cm[1], body = cm[2] || '';
      const t = /\bt="([^"]+)"/.exec(attrs)?.[1], r = /\br="([A-Z]+)\d*"/i.exec(attrs)?.[1] || '';
      const v = unescapeXml(/<v>([\s\S]*?)<\/v>/.exec(body)?.[1] ?? '');
      const val = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? textOf(body) : v;
      const col = r ? colIndex(r) : cells.length;
      cells[col >= 0 ? col : cells.length] = val;
    }
    if (!cells.some(v => String(v ?? '').trim())) continue;
    total++;
    // The heading row always; data rows from `from` on.
    if (total === 1 || total - 1 > from) rows.push(Array.from(cells, v => csvCell(v ?? '')).join(','));
  }
  if (!rows.length) throw new Error('No rows were found in that Excel file.');
  return { text: rows.join('\n'), rows: rows.length, total };
}
